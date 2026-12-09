import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  ApplicationStatus,
  Direction,
  GradeLevel,
  Internship,
  MarketRegion,
  SourceRunResult,
  SourceType,
  WorkFormat,
} from '../types/internship.ts';
import { DIRECTION_OPTIONS, WORK_FORMAT_OPTIONS } from '../types/internship.ts';
import { normalizeCity } from '../utils/city.ts';
import {
  addExcludedCompanies,
  deduplicateInternships,
  filterOutLegacySeeds,
  isCompanyExcluded,
  normalizeCompanyKey,
} from '../utils/internshipFilters.ts';

export interface PersistedPreferences {
  hideExpired: boolean;
  pinNewFirst: boolean;
  excludedCompanies: string[];
  recentNewIds: string[];
  enabledSourceIds: string[] | null;
}

export interface AppDbState {
  internships: Internship[];
  preferences: PersistedPreferences;
  lastParsedAt: string | null;
  lastRunResults: SourceRunResult[];
}

export interface UpsertOptions {
  markAsNew?: boolean;
  respectExclusions?: boolean;
  nowIso?: string;
}

export interface UpsertResult {
  internships: Internship[];
  addedCount: number;
  updatedCount: number;
  addedIds: string[];
  recentNewIds: string[];
}

export interface ExcludeResult {
  excludedCompanies: string[];
  addedNames: string[];
  removedItems: Internship[];
  internships: Internship[];
  recentNewIds: string[];
}

export interface LocalMigrationPayload {
  internships?: unknown[];
  preferences?: {
    hideExpired?: unknown;
    pinNewFirst?: unknown;
    excludedCompanies?: unknown;
    recentNewIds?: unknown;
    enabledSourceIds?: unknown;
  };
}

export interface MigrationResult {
  migrated: boolean;
  importedCount: number;
  state: AppDbState;
}

export interface StazhTrekDb {
  readonly dbPath: string;
  getState(): AppDbState;
  listInternships(): Internship[];
  getInternship(id: string): Internship | null;
  upsertInternships(incoming: Internship[], options?: UpsertOptions): UpsertResult;
  updateInternship(id: string, patch: Partial<Internship>): Internship | null;
  deleteInternship(id: string): boolean;
  restoreInternships(items: Internship[]): Internship[];
  getPreferences(): PersistedPreferences;
  updatePreferences(
    patch: Partial<{
      hideExpired: boolean;
      pinNewFirst: boolean;
      enabledSourceIds: string[];
    }>
  ): PersistedPreferences;
  clearNewMarkers(): string[];
  addExcludedCompanies(rawInputs: string[]): ExcludeResult;
  removeExcludedCompany(companyName: string): string[];
  clearExcludedCompanies(): string[];
  recordParseRun(run: {
    parsedAt: string;
    totalFetched: number;
    addedCount: number;
    updatedCount: number;
    sources: SourceRunResult[];
  }): void;
  migrateFromLocal(payload: LocalMigrationPayload): MigrationResult;
  close(): void;
}

const ALLOWED_DIRECTIONS = new Set<string>(DIRECTION_OPTIONS);
const ALLOWED_WORK_FORMATS = new Set<string>(WORK_FORMAT_OPTIONS);
const ALLOWED_GRADES = new Set<GradeLevel>(['intern', 'junior', 'intern_junior']);
const ALLOWED_MARKETS = new Set<MarketRegion>(['ru', 'global']);
const ALLOWED_STATUSES = new Set<ApplicationStatus>([
  'not_applied',
  'planned',
  'applied',
  'test_task',
  'interview',
  'offer',
  'rejected',
]);
const ALLOWED_SOURCE_TYPES = new Set<SourceType>([
  'hh_api',
  'habr_career',
  'company_portal',
  'greenhouse',
  'ashby',
  'lever',
  'arbeitnow',
  'hnhiring',
  'amodo',
  'amazon',
  'netflix',
  'custom_url',
  'manual',
]);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NEW_MARKERS = 300;
const MAX_PARSE_RUN_HISTORY = 50;

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export function sanitizeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 2000);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Reject invalid URLs
  }
  return '';
}

function sanitizeIsoDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 10);
  return ISO_DATE_RE.test(trimmed) ? trimmed : null;
}

function sanitizeNullableInt(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 100_000_000) return null;
  return Math.round(num);
}

export function sanitizeIncomingInternship(
  raw: unknown,
  nowIso: string = new Date().toISOString()
): Internship | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const company = clampString(obj.company, 200);
  const title = clampString(obj.title, 300);
  if (!company || !title) return null;

  const id =
    clampString(obj.id, 160) ||
    `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const externalId = clampString(obj.externalId, 200) || id;

  const rawDirection = typeof obj.direction === 'string' ? obj.direction : '';
  const direction: Direction = ALLOWED_DIRECTIONS.has(rawDirection)
    ? (rawDirection as Direction)
    : 'Другое';

  const rawGrade = typeof obj.grade === 'string' ? obj.grade : '';
  const grade: GradeLevel = ALLOWED_GRADES.has(rawGrade as GradeLevel)
    ? (rawGrade as GradeLevel)
    : 'intern';

  const rawMarket = typeof obj.market === 'string' ? obj.market : '';
  const market: MarketRegion = ALLOWED_MARKETS.has(rawMarket as MarketRegion)
    ? (rawMarket as MarketRegion)
    : 'ru';

  const rawFormat = typeof obj.workFormat === 'string' ? obj.workFormat : '';
  const workFormat: WorkFormat = ALLOWED_WORK_FORMATS.has(rawFormat)
    ? (rawFormat as WorkFormat)
    : 'Не указано';

  const rawStatus = typeof obj.applicationStatus === 'string' ? obj.applicationStatus : '';
  const applicationStatus: ApplicationStatus = ALLOWED_STATUSES.has(rawStatus as ApplicationStatus)
    ? (rawStatus as ApplicationStatus)
    : 'not_applied';

  const rawSourceType = typeof obj.sourceType === 'string' ? obj.sourceType : '';
  const sourceType: SourceType = ALLOWED_SOURCE_TYPES.has(rawSourceType as SourceType)
    ? (rawSourceType as SourceType)
    : 'manual';

  const parsedAt = clampString(obj.parsedAt, 64) || nowIso;
  const addedAt = clampString(obj.addedAt, 64) || parsedAt;

  return {
    id,
    externalId,
    company,
    title,
    direction,
    grade,
    market,
    city: normalizeCity(clampString(obj.city, 120), market),
    workFormat,
    salaryText: clampString(obj.salaryText, 120) || 'Не указана',
    salaryFrom: sanitizeNullableInt(obj.salaryFrom),
    salaryTo: sanitizeNullableInt(obj.salaryTo),
    deadline: sanitizeIsoDate(obj.deadline),
    deadlineIsExact: Boolean(obj.deadlineIsExact),
    publishedAt: sanitizeIsoDate(obj.publishedAt),
    sourceUrl: sanitizeHttpUrl(obj.sourceUrl),
    sourceName: clampString(obj.sourceName, 160) || 'Вручную',
    sourceType,
    requirements: clampString(obj.requirements, 10000),
    applicationStatus,
    notes: clampString(obj.notes, 10000),
    isStarred: Boolean(obj.isStarred),
    parsedAt,
    addedAt,
  };
}

interface InternshipRow {
  id: string;
  external_id: string;
  company: string;
  title: string;
  direction: string;
  grade: string;
  market: string;
  city: string;
  work_format: string;
  salary_text: string;
  salary_from: number | null;
  salary_to: number | null;
  deadline: string | null;
  deadline_is_exact: number;
  published_at: string | null;
  source_url: string;
  source_name: string;
  source_type: string;
  requirements: string;
  application_status: string;
  notes: string;
  is_starred: number;
  parsed_at: string;
  added_at: string;
}

function rowToInternship(row: InternshipRow): Internship {
  return {
    id: row.id,
    externalId: row.external_id,
    company: row.company,
    title: row.title,
    direction: (ALLOWED_DIRECTIONS.has(row.direction) ? row.direction : 'Другое') as Direction,
    grade: (ALLOWED_GRADES.has(row.grade as GradeLevel) ? row.grade : 'intern') as GradeLevel,
    market: (ALLOWED_MARKETS.has(row.market as MarketRegion) ? row.market : 'ru') as MarketRegion,
    city: normalizeCity(
      row.city,
      (ALLOWED_MARKETS.has(row.market as MarketRegion) ? row.market : 'ru') as MarketRegion
    ),
    workFormat: (ALLOWED_WORK_FORMATS.has(row.work_format)
      ? row.work_format
      : 'Не указано') as WorkFormat,
    salaryText: row.salary_text,
    salaryFrom: row.salary_from,
    salaryTo: row.salary_to,
    deadline: row.deadline,
    deadlineIsExact: row.deadline_is_exact === 1,
    publishedAt: row.published_at,
    sourceUrl: row.source_url,
    sourceName: row.source_name,
    sourceType: (ALLOWED_SOURCE_TYPES.has(row.source_type as SourceType)
      ? row.source_type
      : 'manual') as SourceType,
    requirements: row.requirements,
    applicationStatus: (ALLOWED_STATUSES.has(row.application_status as ApplicationStatus)
      ? row.application_status
      : 'not_applied') as ApplicationStatus,
    notes: row.notes,
    isStarred: row.is_starred === 1,
    parsedAt: row.parsed_at,
    addedAt: row.added_at,
  };
}

export function createInternshipDatabase(dbPath: string): StazhTrekDb {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS internships (
      id TEXT PRIMARY KEY,
      external_id TEXT NOT NULL,
      company TEXT NOT NULL,
      title TEXT NOT NULL,
      direction TEXT NOT NULL,
      grade TEXT NOT NULL DEFAULT 'intern',
      market TEXT NOT NULL DEFAULT 'ru',
      city TEXT NOT NULL DEFAULT '',
      work_format TEXT NOT NULL DEFAULT 'Не указано',
      salary_text TEXT NOT NULL DEFAULT '',
      salary_from INTEGER,
      salary_to INTEGER,
      deadline TEXT,
      deadline_is_exact INTEGER NOT NULL DEFAULT 0,
      published_at TEXT,
      source_url TEXT NOT NULL DEFAULT '',
      source_name TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL DEFAULT 'manual',
      requirements TEXT NOT NULL DEFAULT '',
      application_status TEXT NOT NULL DEFAULT 'not_applied',
      notes TEXT NOT NULL DEFAULT '',
      is_starred INTEGER NOT NULL DEFAULT 0,
      parsed_at TEXT NOT NULL,
      added_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_internships_external_id ON internships(external_id);
    CREATE INDEX IF NOT EXISTS idx_internships_company ON internships(company);
    CREATE INDEX IF NOT EXISTS idx_internships_deadline ON internships(deadline);
    CREATE INDEX IF NOT EXISTS idx_internships_added_at ON internships(added_at);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS excluded_companies (
      normalized_key TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recent_new_ids (
      internship_id TEXT PRIMARY KEY,
      marked_at TEXT NOT NULL,
      FOREIGN KEY (internship_id) REFERENCES internships(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS parse_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parsed_at TEXT NOT NULL,
      total_fetched INTEGER NOT NULL,
      added_count INTEGER NOT NULL,
      updated_count INTEGER NOT NULL,
      sources_json TEXT NOT NULL
    );
  `);

  // Normalize any pre-existing raw city strings stored in SQLite in place (idempotent).
  const normalizeExistingCitiesTx = db.transaction(() => {
    const rows = db
      .prepare<[], { id: string; city: string; market: string }>(
        'SELECT id, city, market FROM internships'
      )
      .all();
    const updateCityStmt = db.prepare<[string, string]>(
      'UPDATE internships SET city = ? WHERE id = ?'
    );
    for (const row of rows) {
      const market: MarketRegion = ALLOWED_MARKETS.has(row.market as MarketRegion)
        ? (row.market as MarketRegion)
        : 'ru';
      const normalized = normalizeCity(row.city, market);
      if (normalized !== row.city) {
        updateCityStmt.run(normalized, row.id);
      }
    }
  });
  normalizeExistingCitiesTx();

  const stmtListAll = db.prepare<[], InternshipRow>(
    'SELECT * FROM internships ORDER BY added_at DESC, id ASC'
  );
  const stmtGetById = db.prepare<[string], InternshipRow>(
    'SELECT * FROM internships WHERE id = ?'
  );
  const stmtUpsertRow = db.prepare(`
    INSERT INTO internships (
      id, external_id, company, title, direction, grade, market, city, work_format,
      salary_text, salary_from, salary_to, deadline, deadline_is_exact, published_at,
      source_url, source_name, source_type, requirements, application_status, notes,
      is_starred, parsed_at, added_at
    ) VALUES (
      @id, @external_id, @company, @title, @direction, @grade, @market, @city, @work_format,
      @salary_text, @salary_from, @salary_to, @deadline, @deadline_is_exact, @published_at,
      @source_url, @source_name, @source_type, @requirements, @application_status, @notes,
      @is_starred, @parsed_at, @added_at
    )
    ON CONFLICT(id) DO UPDATE SET
      external_id = excluded.external_id,
      company = excluded.company,
      title = excluded.title,
      direction = excluded.direction,
      grade = excluded.grade,
      market = excluded.market,
      city = excluded.city,
      work_format = excluded.work_format,
      salary_text = excluded.salary_text,
      salary_from = excluded.salary_from,
      salary_to = excluded.salary_to,
      deadline = excluded.deadline,
      deadline_is_exact = excluded.deadline_is_exact,
      published_at = excluded.published_at,
      source_url = excluded.source_url,
      source_name = excluded.source_name,
      source_type = excluded.source_type,
      requirements = excluded.requirements,
      application_status = excluded.application_status,
      notes = excluded.notes,
      is_starred = excluded.is_starred,
      parsed_at = excluded.parsed_at,
      added_at = excluded.added_at
  `);
  const stmtDeleteById = db.prepare<[string]>('DELETE FROM internships WHERE id = ?');
  const stmtGetSetting = db.prepare<[string], { value: string }>(
    'SELECT value FROM app_settings WHERE key = ?'
  );
  const stmtSetSetting = db.prepare<[string, string, string]>(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );
  const stmtListExcluded = db.prepare<[], { name: string }>(
    'SELECT name FROM excluded_companies ORDER BY created_at ASC, name ASC'
  );
  const stmtInsertExcluded = db.prepare<[string, string, string]>(
    `INSERT OR IGNORE INTO excluded_companies (normalized_key, name, created_at) VALUES (?, ?, ?)`
  );
  const stmtDeleteExcluded = db.prepare<[string]>(
    'DELETE FROM excluded_companies WHERE normalized_key = ?'
  );
  const stmtClearExcluded = db.prepare('DELETE FROM excluded_companies');
  const stmtListRecentNew = db.prepare<[number], { internship_id: string }>(
    'SELECT internship_id FROM recent_new_ids ORDER BY marked_at DESC, internship_id ASC LIMIT ?'
  );
  const stmtInsertRecentNew = db.prepare<[string, string]>(
    `INSERT INTO recent_new_ids (internship_id, marked_at) VALUES (?, ?)
     ON CONFLICT(internship_id) DO UPDATE SET marked_at = excluded.marked_at`
  );
  const stmtTrimRecentNew = db.prepare<[number]>(
    `DELETE FROM recent_new_ids WHERE internship_id NOT IN (
       SELECT internship_id FROM recent_new_ids ORDER BY marked_at DESC, internship_id ASC LIMIT ?
     )`
  );
  const stmtClearRecentNew = db.prepare('DELETE FROM recent_new_ids');
  const stmtInsertParseRun = db.prepare<[string, number, number, number, string]>(
    `INSERT INTO parse_runs (parsed_at, total_fetched, added_count, updated_count, sources_json)
     VALUES (?, ?, ?, ?, ?)`
  );
  const stmtTrimParseRuns = db.prepare<[number]>(
    `DELETE FROM parse_runs WHERE id NOT IN (
       SELECT id FROM parse_runs ORDER BY id DESC LIMIT ?
     )`
  );
  const stmtLatestParseRun = db.prepare<
    [],
    { parsed_at: string; sources_json: string }
  >('SELECT parsed_at, sources_json FROM parse_runs ORDER BY id DESC LIMIT 1');
  const stmtCountInternships = db.prepare<[], { cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM internships'
  );
  const stmtCountParseRuns = db.prepare<[], { cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM parse_runs'
  );

  function toDbParams(item: Internship) {
    return {
      id: item.id,
      external_id: item.externalId || item.id,
      company: item.company,
      title: item.title,
      direction: item.direction,
      grade: item.grade || 'intern',
      market: item.market || 'ru',
      city: item.city || '',
      work_format: item.workFormat || 'Не указано',
      salary_text: item.salaryText || '',
      salary_from: item.salaryFrom ?? null,
      salary_to: item.salaryTo ?? null,
      deadline: item.deadline ?? null,
      deadline_is_exact: item.deadlineIsExact ? 1 : 0,
      published_at: item.publishedAt ?? null,
      source_url: item.sourceUrl || '',
      source_name: item.sourceName || '',
      source_type: item.sourceType || 'manual',
      requirements: item.requirements || '',
      application_status: item.applicationStatus || 'not_applied',
      notes: item.notes || '',
      is_starred: item.isStarred ? 1 : 0,
      parsed_at: item.parsedAt,
      added_at: item.addedAt || item.parsedAt,
    };
  }

  function listInternships(): Internship[] {
    return stmtListAll.all().map(rowToInternship);
  }

  function getInternship(id: string): Internship | null {
    const row = stmtGetById.get(id);
    return row ? rowToInternship(row) : null;
  }

  function listExcludedCompanies(): string[] {
    return stmtListExcluded.all().map((r) => r.name);
  }

  function listRecentNewIds(): string[] {
    return stmtListRecentNew.all(MAX_NEW_MARKERS).map((r) => r.internship_id);
  }

  function getPreferences(): PersistedPreferences {
    const hideRow = stmtGetSetting.get('hide_expired');
    const pinRow = stmtGetSetting.get('pin_new_first');
    const sourcesRow = stmtGetSetting.get('enabled_source_ids');

    let enabledSourceIds: string[] | null = null;
    if (sourcesRow?.value) {
      try {
        const parsed = JSON.parse(sourcesRow.value);
        if (Array.isArray(parsed)) {
          enabledSourceIds = parsed.filter((entry): entry is string => typeof entry === 'string');
        }
      } catch {
        enabledSourceIds = null;
      }
    }

    return {
      hideExpired: hideRow?.value === 'true',
      pinNewFirst: pinRow ? pinRow.value !== 'false' : true,
      excludedCompanies: listExcludedCompanies(),
      recentNewIds: listRecentNewIds(),
      enabledSourceIds,
    };
  }

  function getLatestParseInfo(): { lastParsedAt: string | null; lastRunResults: SourceRunResult[] } {
    const latest = stmtLatestParseRun.get();
    if (!latest) {
      return { lastParsedAt: null, lastRunResults: [] };
    }
    try {
      const parsed = JSON.parse(latest.sources_json);
      return {
        lastParsedAt: latest.parsed_at,
        lastRunResults: Array.isArray(parsed) ? (parsed as SourceRunResult[]) : [],
      };
    } catch {
      return { lastParsedAt: latest.parsed_at, lastRunResults: [] };
    }
  }

  function getState(): AppDbState {
    const { lastParsedAt, lastRunResults } = getLatestParseInfo();
    return {
      internships: listInternships(),
      preferences: getPreferences(),
      lastParsedAt,
      lastRunResults,
    };
  }

  const upsertInternshipsTx = db.transaction(
    (incoming: Internship[], options: UpsertOptions = {}): UpsertResult => {
      const nowIso = options.nowIso || new Date().toISOString();
      const excluded = options.respectExclusions ? listExcludedCompanies() : [];

      const sanitized = filterOutLegacySeeds(
        incoming
          .map((item) => sanitizeIncomingInternship(item, nowIso))
          .filter((item): item is Internship => item !== null)
      ).filter((item) => !isCompanyExcluded(item.company, excluded));

      if (sanitized.length === 0) {
        return {
          internships: listInternships(),
          addedCount: 0,
          updatedCount: 0,
          addedIds: [],
          recentNewIds: listRecentNewIds(),
        };
      }

      const existing = listInternships();
      const { merged, addedCount, updatedCount, addedIds } = deduplicateInternships(
        existing,
        sanitized,
        nowIso
      );

      for (const item of merged) {
        stmtUpsertRow.run(toDbParams(item));
      }

      if (options.markAsNew && addedIds.length > 0) {
        for (const id of addedIds) {
          stmtInsertRecentNew.run(id, nowIso);
        }
        stmtTrimRecentNew.run(MAX_NEW_MARKERS);
      }

      return {
        internships: listInternships(),
        addedCount,
        updatedCount,
        addedIds,
        recentNewIds: listRecentNewIds(),
      };
    }
  );

  function updateInternship(id: string, patch: Partial<Internship>): Internship | null {
    const current = getInternship(id);
    if (!current) return null;

    const next: Internship = { ...current };

    if (typeof patch.company === 'string') {
      const cleaned = clampString(patch.company, 200);
      if (cleaned) next.company = cleaned;
    }
    if (typeof patch.title === 'string') {
      const cleaned = clampString(patch.title, 300);
      if (cleaned) next.title = cleaned;
    }
    if (typeof patch.direction === 'string' && ALLOWED_DIRECTIONS.has(patch.direction)) {
      next.direction = patch.direction as Direction;
    }
    if (typeof patch.grade === 'string' && ALLOWED_GRADES.has(patch.grade as GradeLevel)) {
      next.grade = patch.grade as GradeLevel;
    }
    if (typeof patch.market === 'string' && ALLOWED_MARKETS.has(patch.market as MarketRegion)) {
      next.market = patch.market as MarketRegion;
    }
    if (typeof patch.city === 'string') {
      next.city = normalizeCity(clampString(patch.city, 120), next.market);
    }
    if (typeof patch.workFormat === 'string' && ALLOWED_WORK_FORMATS.has(patch.workFormat)) {
      next.workFormat = patch.workFormat as WorkFormat;
    }
    if (typeof patch.salaryText === 'string') {
      next.salaryText = clampString(patch.salaryText, 120);
    }
    if ('salaryFrom' in patch) {
      next.salaryFrom = sanitizeNullableInt(patch.salaryFrom);
    }
    if ('salaryTo' in patch) {
      next.salaryTo = sanitizeNullableInt(patch.salaryTo);
    }
    if ('deadline' in patch) {
      next.deadline = sanitizeIsoDate(patch.deadline);
    }
    if (typeof patch.deadlineIsExact === 'boolean') {
      next.deadlineIsExact = patch.deadlineIsExact;
    }
    if ('publishedAt' in patch) {
      next.publishedAt = sanitizeIsoDate(patch.publishedAt);
    }
    if (typeof patch.sourceUrl === 'string') {
      const sanitizedUrl = sanitizeHttpUrl(patch.sourceUrl);
      if (patch.sourceUrl.trim() === '' || sanitizedUrl) {
        next.sourceUrl = sanitizedUrl;
      }
    }
    if (typeof patch.requirements === 'string') {
      next.requirements = clampString(patch.requirements, 10000);
    }
    if (
      typeof patch.applicationStatus === 'string' &&
      ALLOWED_STATUSES.has(patch.applicationStatus as ApplicationStatus)
    ) {
      next.applicationStatus = patch.applicationStatus as ApplicationStatus;
    }
    if (typeof patch.notes === 'string') {
      next.notes = clampString(patch.notes, 10000);
    }
    if (typeof patch.isStarred === 'boolean') {
      next.isStarred = patch.isStarred;
    }

    stmtUpsertRow.run(toDbParams(next));
    return getInternship(id);
  }

  function deleteInternship(id: string): boolean {
    const info = stmtDeleteById.run(id);
    return info.changes > 0;
  }

  const restoreInternshipsTx = db.transaction((items: Internship[]): Internship[] => {
    const nowIso = new Date().toISOString();
    for (const raw of items) {
      const sanitized = sanitizeIncomingInternship(raw, nowIso);
      if (!sanitized) continue;
      stmtUpsertRow.run(toDbParams(sanitized));
    }
    return listInternships();
  });

  const updatePreferencesTx = db.transaction(
    (
      patch: Partial<{
        hideExpired: boolean;
        pinNewFirst: boolean;
        enabledSourceIds: string[];
      }>
    ): PersistedPreferences => {
      const nowIso = new Date().toISOString();
      if (typeof patch.hideExpired === 'boolean') {
        stmtSetSetting.run('hide_expired', String(patch.hideExpired), nowIso);
      }
      if (typeof patch.pinNewFirst === 'boolean') {
        stmtSetSetting.run('pin_new_first', String(patch.pinNewFirst), nowIso);
      }
      if (Array.isArray(patch.enabledSourceIds)) {
        const cleaned = Array.from(
          new Set(
            patch.enabledSourceIds
              .filter((s): s is string => typeof s === 'string')
              .map((s) => s.trim())
              .filter(Boolean)
          )
        ).slice(0, 50);
        stmtSetSetting.run('enabled_source_ids', JSON.stringify(cleaned), nowIso);
      }
      return getPreferences();
    }
  );

  function clearNewMarkers(): string[] {
    stmtClearRecentNew.run();
    return [];
  }

  const addExcludedCompaniesTx = db.transaction((rawInputs: string[]): ExcludeResult => {
    const nowIso = new Date().toISOString();
    const currentExcluded = listExcludedCompanies();
    const combinedRaw = rawInputs.join(', ');
    const nextExcluded = addExcludedCompanies(currentExcluded, combinedRaw);
    const addedNames = nextExcluded.slice(currentExcluded.length);

    for (const name of addedNames) {
      const key = normalizeCompanyKey(name);
      if (!key) continue;
      stmtInsertExcluded.run(key, clampString(name, 160), nowIso);
    }

    const targets = addedNames.length > 0 ? addedNames : rawInputs.map((s) => s.trim()).filter(Boolean);
    const existing = listInternships();
    const removedItems = existing.filter((item) => isCompanyExcluded(item.company, targets));
    for (const item of removedItems) {
      stmtDeleteById.run(item.id);
    }

    return {
      excludedCompanies: listExcludedCompanies(),
      addedNames,
      removedItems,
      internships: listInternships(),
      recentNewIds: listRecentNewIds(),
    };
  });

  function removeExcludedCompany(companyName: string): string[] {
    const key = normalizeCompanyKey(companyName);
    if (key) {
      stmtDeleteExcluded.run(key);
    }
    return listExcludedCompanies();
  }

  function clearExcludedCompanies(): string[] {
    stmtClearExcluded.run();
    return [];
  }

  const recordParseRunTx = db.transaction(
    (run: {
      parsedAt: string;
      totalFetched: number;
      addedCount: number;
      updatedCount: number;
      sources: SourceRunResult[];
    }): void => {
      stmtInsertParseRun.run(
        run.parsedAt,
        Math.max(0, Math.round(run.totalFetched)),
        Math.max(0, Math.round(run.addedCount)),
        Math.max(0, Math.round(run.updatedCount)),
        JSON.stringify(run.sources)
      );
      stmtTrimParseRuns.run(MAX_PARSE_RUN_HISTORY);
    }
  );

  const migrateFromLocalTx = db.transaction(
    (payload: LocalMigrationPayload): MigrationResult => {
      const existingCount = stmtCountInternships.get()?.cnt ?? 0;
      const runCount = stmtCountParseRuns.get()?.cnt ?? 0;

      // Only migrate once into a fresh database so older browser tabs never overwrite server DB
      if (existingCount > 0 || runCount > 0) {
        return {
          migrated: false,
          importedCount: 0,
          state: getState(),
        };
      }

      const nowIso = new Date().toISOString();
      const prefs = payload.preferences;

      if (prefs && typeof prefs === 'object') {
        if (typeof prefs.hideExpired === 'boolean') {
          stmtSetSetting.run('hide_expired', String(prefs.hideExpired), nowIso);
        }
        if (typeof prefs.pinNewFirst === 'boolean') {
          stmtSetSetting.run('pin_new_first', String(prefs.pinNewFirst), nowIso);
        }
        if (Array.isArray(prefs.excludedCompanies)) {
          const cleanedExcluded = addExcludedCompanies(
            [],
            prefs.excludedCompanies.filter((c): c is string => typeof c === 'string').join(', ')
          );
          for (const name of cleanedExcluded) {
            const key = normalizeCompanyKey(name);
            if (key) stmtInsertExcluded.run(key, clampString(name, 160), nowIso);
          }
        }
      }

      const excluded = listExcludedCompanies();
      const rawItems = Array.isArray(payload.internships) ? payload.internships.slice(0, 2000) : [];
      const sanitized = filterOutLegacySeeds(
        rawItems
          .map((item) => sanitizeIncomingInternship(item, nowIso))
          .filter((item): item is Internship => item !== null)
      ).filter((item) => !isCompanyExcluded(item.company, excluded));

      const { merged } = deduplicateInternships([], sanitized, nowIso);
      for (const item of merged) {
        stmtUpsertRow.run(toDbParams(item));
      }

      if (prefs && Array.isArray(prefs.recentNewIds)) {
        const validIds = new Set(merged.map((i) => i.id));
        const idsToMark = prefs.recentNewIds
          .filter((id): id is string => typeof id === 'string' && validIds.has(id))
          .slice(0, MAX_NEW_MARKERS);
        for (const id of idsToMark) {
          stmtInsertRecentNew.run(id, nowIso);
        }
      }

      return {
        migrated: true,
        importedCount: merged.length,
        state: getState(),
      };
    }
  );

  return {
    dbPath,
    getState,
    listInternships,
    getInternship,
    upsertInternships: (incoming, options) => upsertInternshipsTx(incoming, options),
    updateInternship,
    deleteInternship,
    restoreInternships: (items) => restoreInternshipsTx(items),
    getPreferences,
    updatePreferences: (patch) => updatePreferencesTx(patch),
    clearNewMarkers,
    addExcludedCompanies: (rawInputs) => addExcludedCompaniesTx(rawInputs),
    removeExcludedCompany,
    clearExcludedCompanies,
    recordParseRun: (run) => recordParseRunTx(run),
    migrateFromLocal: (payload) => migrateFromLocalTx(payload),
    close: () => {
      db.close();
    },
  };
}
