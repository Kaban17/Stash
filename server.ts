import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_SOURCE_PRESETS,
  GLOBAL_ASHBY_BOARDS,
  GLOBAL_GREENHOUSE_BOARDS,
  GLOBAL_LEVER_BOARDS,
  HNHIRING_TECH_SLUGS,
  RF_DIRECT_PORTALS,
  RF_HH_EMPLOYERS,
} from './src/data/seedInternships.ts';
import { isCompanyExcluded } from './src/utils/internshipFilters.ts';
import {
  isEntryLevelTitle,
  normalizeAmazonJob,
  normalizeArbeitnowJob,
  normalizeAshbyJob,
  normalizeGreenhouseJob,
  normalizeHabrVacancy,
  normalizeHhVacancy,
  normalizeLeverJob,
  normalizeNetflixJob,
  parseAmodoCareersHtml,
  parseHabrCareerHtml,
  parseHnHiringHtml,
  parseHtmlInternshipPage,
} from './src/parser/extractors.ts';
import type {
  AmazonRawJob,
  ArbeitnowRawJob,
  AshbyRawJob,
  GreenhouseRawJob,
  HabrRawVacancy,
  HhRawVacancy,
  LeverRawJob,
  NetflixRawJob,
} from './src/parser/extractors.ts';
import type { Internship, SourceRunResult } from './src/types/internship.ts';
import {
  createInternshipDatabase,
  sanitizeIncomingInternship,
} from './src/db/database.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HH_USER_AGENT = 'StazhTrek/1.0 (rf-internship-tracker@stazhtrek.app)';

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 7500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json, text/html;q=0.9, */*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.7',
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function runHhTopEmployersSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  const activeEmployers = RF_HH_EMPLOYERS.filter(
    (emp) => !isCompanyExcluded(emp.name, excludedCompanies)
  );
  const skippedEmployers = RF_HH_EMPLOYERS.length - activeEmployers.length;

  if (activeEmployers.length === 0) {
    return {
      items: [],
      result: {
        sourceId: 'hh_top_rf',
        sourceName: `HeadHunter: ${RF_HH_EMPLOYERS.length} компания РФ`,
        status: 'ok',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message: 'Все работодатели источника исключены из парсинга',
      },
    };
  }

  try {
    const params = new URLSearchParams();
    params.set('text', query || 'стажировка OR стажёр');
    params.set('area', '113'); // Russia
    params.set('per_page', '100');
    params.set('order_by', 'publication_time');
    for (const emp of activeEmployers) {
      params.append('employer_id', emp.id);
    }

    const res = await fetchWithTimeout(`https://api.hh.ru/vacancies?${params.toString()}`, {
      headers: { 'User-Agent': HH_USER_AGENT, 'HH-User-Agent': HH_USER_AGENT },
    });

    if (!res.ok) {
      return {
        items: [],
        result: {
          sourceId: 'hh_top_rf',
          sourceName: `HeadHunter: ${RF_HH_EMPLOYERS.length} компания РФ`,
          status: 'error',
          fetchedCount: 0,
          durationMs: Date.now() - started,
          message:
            res.status === 403
              ? 'api.hh.ru ограничил запрос с облачного IP (HTTP 403) — используйте Хабр Карьеру или импорт по URL/тексту'
              : `HTTP ${res.status} от api.hh.ru`,
        },
      };
    }

    const data = (await res.json()) as { items?: HhRawVacancy[] };
    const rawItems = Array.isArray(data.items) ? data.items : [];
    const items = rawItems
      .map((v) => normalizeHhVacancy(v, now))
      .filter((item) => !isCompanyExcluded(item.company, excludedCompanies));

    return {
      items,
      result: {
        sourceId: 'hh_top_rf',
        sourceName: `HeadHunter: ${RF_HH_EMPLOYERS.length} компания РФ`,
        status: 'ok',
        fetchedCount: items.length,
        durationMs: Date.now() - started,
        message:
          skippedEmployers > 0
            ? `Загружено ${items.length} стажировок (пропущено исключённых компаний: ${skippedEmployers})`
            : `Загружено ${items.length} стажировок от крупных работодателей РФ`,
      },
    };
  } catch (err) {
    return {
      items: [],
      result: {
        sourceId: 'hh_top_rf',
        sourceName: `HeadHunter: ${RF_HH_EMPLOYERS.length} компания РФ`,
        status: 'error',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message:
          err instanceof Error && err.name === 'AbortError'
            ? 'Таймаут запроса к api.hh.ru'
            : `Ошибка сети: ${err instanceof Error ? err.message : 'неизвестная ошибка'}`,
      },
    };
  }
}

async function runHhGeneralItSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  try {
    const params = new URLSearchParams({
      text: query || 'стажер разработчик OR стажер аналитик OR стажер ML',
      area: '113',
      per_page: '20',
      order_by: 'publication_time',
    });

    const res = await fetchWithTimeout(`https://api.hh.ru/vacancies?${params.toString()}`, {
      headers: { 'User-Agent': HH_USER_AGENT, 'HH-User-Agent': HH_USER_AGENT },
    });

    if (!res.ok) {
      return {
        items: [],
        result: {
          sourceId: 'hh_general_it',
          sourceName: 'HeadHunter: все IT-стажировки РФ',
          status: 'error',
          fetchedCount: 0,
          durationMs: Date.now() - started,
          message:
            res.status === 403
              ? 'api.hh.ru ограничил запрос с облачного IP (HTTP 403)'
              : `HTTP ${res.status} от api.hh.ru`,
        },
      };
    }

    const data = (await res.json()) as { items?: HhRawVacancy[] };
    const rawItems = Array.isArray(data.items) ? data.items : [];
    const normalized = rawItems.map((v) => normalizeHhVacancy(v, now));
    const items = normalized.filter(
      (item) => !isCompanyExcluded(item.company, excludedCompanies)
    );
    const filteredOut = normalized.length - items.length;

    return {
      items,
      result: {
        sourceId: 'hh_general_it',
        sourceName: 'HeadHunter: все IT-стажировки РФ',
        status: 'ok',
        fetchedCount: items.length,
        durationMs: Date.now() - started,
        message:
          filteredOut > 0
            ? `Найдено ${items.length} открытых IT-стажировок по РФ (пропущено исключённых: ${filteredOut})`
            : `Найдено ${items.length} открытых IT-стажировок по РФ`,
      },
    };
  } catch (err) {
    return {
      items: [],
      result: {
        sourceId: 'hh_general_it',
        sourceName: 'HeadHunter: все IT-стажировки РФ',
        status: 'error',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message:
          err instanceof Error && err.name === 'AbortError'
            ? 'Таймаут запроса к api.hh.ru'
            : `Ошибка сети: ${err instanceof Error ? err.message : 'неизвестная ошибка'}`,
      },
    };
  }
}

async function runHabrCareerSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  try {
    const params = new URLSearchParams({
      type: 'all',
      per_page: '40',
    });
    if (query) {
      params.set('q', query);
    } else {
      params.set('qid', '1'); // Official "Стажёр (Intern)" grade on Habr Career
    }

    const jsonRes = await fetchWithTimeout(
      `https://career.habr.com/api/frontend/vacancies?${params.toString()}`,
      { headers: { Accept: 'application/json' } }
    );

    if (jsonRes.ok) {
      const payload = (await jsonRes.json()) as { list?: HabrRawVacancy[] };
      const list = Array.isArray(payload.list) ? payload.list : [];
      const normalized = list.map((v) => normalizeHabrVacancy(v, now));
      const items = normalized.filter(
        (item) => !isCompanyExcluded(item.company, excludedCompanies)
      );
      const filteredOut = normalized.length - items.length;
      return {
        items,
        result: {
          sourceId: 'habr_career',
          sourceName: 'Хабр Карьера: стажировки (РФ)',
          status: items.length > 0 ? 'ok' : 'partial',
          fetchedCount: items.length,
          durationMs: Date.now() - started,
          message:
            items.length > 0
              ? filteredOut > 0
                ? `Загружено ${items.length} актуальных стажировок с career.habr.com (пропущено исключённых: ${filteredOut})`
                : `Загружено ${items.length} актуальных стажировок с career.habr.com`
              : 'По указанному запросу на Хабр Карьере стажировок не найдено',
        },
      };
    }

    // Fallback to HTML scraper if JSON endpoint fails
    const htmlUrl = `https://career.habr.com/vacancies?q=${encodeURIComponent(query || 'стажировка')}&type=all`;
    const htmlRes = await fetchWithTimeout(htmlUrl);
    if (!htmlRes.ok) {
      return {
        items: [],
        result: {
          sourceId: 'habr_career',
          sourceName: 'Хабр Карьера: стажировки (РФ)',
          status: 'error',
          fetchedCount: 0,
          durationMs: Date.now() - started,
          message: `HTTP ${htmlRes.status} от career.habr.com`,
        },
      };
    }

    const html = await htmlRes.text();
    const items = parseHabrCareerHtml(html, now)
      .filter((item) => !isCompanyExcluded(item.company, excludedCompanies))
      .slice(0, 20);
    return {
      items,
      result: {
        sourceId: 'habr_career',
        sourceName: 'Хабр Карьера: стажировки (РФ)',
        status: items.length > 0 ? 'ok' : 'partial',
        fetchedCount: items.length,
        durationMs: Date.now() - started,
        message: `Распарсено ${items.length} карточек (HTML) с career.habr.com`,
      },
    };
  } catch (err) {
    return {
      items: [],
      result: {
        sourceId: 'habr_career',
        sourceName: 'Хабр Карьера: стажировки (РФ)',
        status: 'error',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message:
          err instanceof Error && err.name === 'AbortError'
            ? 'Таймаут ответа от career.habr.com'
            : `Не удалось подключиться: ${err instanceof Error ? err.message : 'ошибка'}`,
      },
    };
  }
}

async function runHabrJuniorBackendMlSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  try {
    const queries = query
      ? [query]
      : ['backend', 'python', 'machine learning'];

    const settled = await Promise.allSettled(
      queries.map(async (q) => {
        const params = new URLSearchParams({
          qid: '3', // Official "Младший (Junior)" grade on Habr Career
          type: 'all',
          per_page: '20',
          q,
        });
        const res = await fetchWithTimeout(
          `https://career.habr.com/api/frontend/vacancies?${params.toString()}`,
          { headers: { Accept: 'application/json' } }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as { list?: HabrRawVacancy[] };
        return Array.isArray(payload.list) ? payload.list : [];
      })
    );

    const seen = new Set<string>();
    const items: Internship[] = [];
    let filteredOut = 0;
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') {
        for (const raw of outcome.value) {
          const normalized = normalizeHabrVacancy(raw, now, 'junior');
          if (!seen.has(normalized.externalId)) {
            seen.add(normalized.externalId);
            if (isCompanyExcluded(normalized.company, excludedCompanies)) {
              filteredOut += 1;
              continue;
            }
            items.push(normalized);
          }
        }
      }
    }

    return {
      items,
      result: {
        sourceId: 'habr_junior_backend_ml',
        sourceName: 'Хабр Карьера: Junior Backend и ML (РФ)',
        status: items.length > 0 ? 'ok' : 'partial',
        fetchedCount: items.length,
        durationMs: Date.now() - started,
        message:
          items.length > 0
            ? filteredOut > 0
              ? `Загружено ${items.length} Junior-вакансий (Backend / ML / Python) с career.habr.com (пропущено исключённых: ${filteredOut})`
              : `Загружено ${items.length} актуальных Junior-вакансий (Backend / ML / Python) с career.habr.com`
            : 'Открытых Junior-вакансий по запросу не найдено',
      },
    };
  } catch (err) {
    return {
      items: [],
      result: {
        sourceId: 'habr_junior_backend_ml',
        sourceName: 'Хабр Карьера: Junior Backend и ML (РФ)',
        status: 'error',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message:
          err instanceof Error && err.name === 'AbortError'
            ? 'Таймаут ответа от career.habr.com (Junior)'
            : `Не удалось подключиться: ${err instanceof Error ? err.message : 'ошибка'}`,
      },
    };
  }
}

async function runDirectPortalsSource(
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  const activePortals = RF_DIRECT_PORTALS.filter(
    (portal) => !isCompanyExcluded(portal.fallbackCompany, excludedCompanies)
  );
  if (activePortals.length === 0) {
    return {
      items: [],
      result: {
        sourceId: 'rf_portals',
        sourceName: `Карьерные порталы РФ (${RF_DIRECT_PORTALS.length} компании)`,
        status: 'ok',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message: 'Все порталы источника исключены из парсинга',
      },
    };
  }

  const settled = await Promise.allSettled(
    activePortals.map(async (portal) => {
      const res = await fetchWithTimeout(portal.url, {}, 5500);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const parsed = parseHtmlInternshipPage(html, portal.url, now);
      return {
        ...parsed,
        company: parsed.company === 'Компания РФ' ? portal.fallbackCompany : parsed.company,
        sourceType: 'company_portal' as const,
      };
    })
  );

  const items: Internship[] = [];
  let succeeded = 0;
  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      succeeded += 1;
      if (!isCompanyExcluded(outcome.value.company, excludedCompanies)) {
        items.push(outcome.value);
      }
    }
  }

  return {
    items,
    result: {
      sourceId: 'rf_portals',
      sourceName: `Карьерные порталы РФ (${RF_DIRECT_PORTALS.length} компании)`,
      status: succeeded === activePortals.length ? 'ok' : succeeded > 0 ? 'partial' : 'error',
      fetchedCount: items.length,
      durationMs: Date.now() - started,
      message:
        succeeded > 0
          ? `Проверено порталов: ${succeeded} из ${activePortals.length}`
          : 'Карьерные порталы недоступны или закрыты защитой от ботов — используйте hh.ru или ручной импорт HTML',
    },
  };
}

function matchesOptionalQuery(text: string, query: string): boolean {
  if (!query) return true;
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2 && t !== 'or' && t !== 'and');
  if (tokens.length === 0) return true;
  const hay = text.toLowerCase();
  return tokens.some((tok) => hay.includes(tok));
}

async function fetchGreenhouseBoardJobs(
  slug: string,
  company: string,
  now: Date,
  query: string,
  limit: number
): Promise<Internship[]> {
  const res = await fetchWithTimeout(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`,
    { headers: { Accept: 'application/json' } },
    9000
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = (await res.json()) as { jobs?: GreenhouseRawJob[] };
  const jobs = Array.isArray(payload.jobs) ? payload.jobs : [];
  return jobs
    .filter((j) => isEntryLevelTitle(j.title || ''))
    .filter((j) =>
      matchesOptionalQuery(
        `${company} ${j.title || ''} ${j.location?.name || ''}`,
        query
      )
    )
    .slice(0, limit)
    .map((j) => normalizeGreenhouseJob(j, company, slug, now));
}

async function fetchAshbyBoardJobs(
  slug: string,
  company: string,
  now: Date,
  query: string,
  limit: number
): Promise<Internship[]> {
  const res = await fetchWithTimeout(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
    { headers: { Accept: 'application/json' } },
    9000
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const payload = (await res.json()) as { jobs?: AshbyRawJob[] };
  const jobs = Array.isArray(payload.jobs) ? payload.jobs : [];
  return jobs
    .filter((j) => isEntryLevelTitle(j.title || ''))
    .filter((j) =>
      matchesOptionalQuery(
        `${company} ${j.title || ''} ${j.location || ''} ${j.department || ''}`,
        query
      )
    )
    .slice(0, limit)
    .map((j) => normalizeAshbyJob(j, company, slug, now));
}

async function fetchLeverBoardJobs(
  slug: string,
  company: string,
  now: Date,
  query: string,
  limit: number
): Promise<Internship[]> {
  const res = await fetchWithTimeout(
    `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
    { headers: { Accept: 'application/json' } },
    10000
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const jobs = (await res.json()) as LeverRawJob[];
  if (!Array.isArray(jobs)) return [];
  return jobs
    .filter((j) => isEntryLevelTitle(j.text || ''))
    .filter((j) =>
      matchesOptionalQuery(
        `${company} ${j.text || ''} ${j.categories?.location || ''} ${j.categories?.team || ''}`,
        query
      )
    )
    .slice(0, limit)
    .map((j) => normalizeLeverJob(j, company, slug, now));
}

async function runGreenhouseGlobalSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  const activeBoards = GLOBAL_GREENHOUSE_BOARDS.filter(
    (b) => !isCompanyExcluded(b.company, excludedCompanies)
  );
  const skippedBoards = GLOBAL_GREENHOUSE_BOARDS.length - activeBoards.length;

  if (activeBoards.length === 0) {
    return {
      items: [],
      result: {
        sourceId: 'greenhouse_global',
        sourceName: 'Greenhouse ATS (22 компании)',
        status: 'ok',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message: 'Все компании Greenhouse исключены из парсинга',
      },
    };
  }

  const settled = await Promise.allSettled(
    activeBoards.map((b) =>
      fetchGreenhouseBoardJobs(b.slug, b.company, now, query, 15)
    )
  );
  const items: Internship[] = [];
  let succeededBoards = 0;
  for (const out of settled) {
    if (out.status === 'fulfilled') {
      succeededBoards += 1;
      items.push(...out.value);
    }
  }
  const skippedSuffix =
    skippedBoards > 0 ? ` (пропущено исключённых компаний: ${skippedBoards})` : '';
  return {
    items,
    result: {
      sourceId: 'greenhouse_global',
      sourceName: 'Greenhouse ATS (22 компании)',
      status:
        items.length > 0
          ? 'ok'
          : succeededBoards > 0
            ? 'partial'
            : 'error',
      fetchedCount: items.length,
      durationMs: Date.now() - started,
      message:
        items.length > 0
          ? `Загружено ${items.length} Intern/New Grad вакансий с ${succeededBoards} из ${activeBoards.length} досок Greenhouse${skippedSuffix}`
          : `Опрошено ${succeededBoards} досок Greenhouse, подходящих позиций по запросу не найдено${skippedSuffix}`,
    },
  };
}

async function runAshbyGlobalSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  const activeBoards = GLOBAL_ASHBY_BOARDS.filter(
    (b) => !isCompanyExcluded(b.company, excludedCompanies)
  );
  const skippedBoards = GLOBAL_ASHBY_BOARDS.length - activeBoards.length;

  if (activeBoards.length === 0) {
    return {
      items: [],
      result: {
        sourceId: 'ashby_global',
        sourceName: 'Ashby ATS (10 компаний)',
        status: 'ok',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message: 'Все компании Ashby исключены из парсинга',
      },
    };
  }

  const settled = await Promise.allSettled(
    activeBoards.map((b) =>
      fetchAshbyBoardJobs(b.slug, b.company, now, query, 15)
    )
  );
  const items: Internship[] = [];
  let succeededBoards = 0;
  for (const out of settled) {
    if (out.status === 'fulfilled') {
      succeededBoards += 1;
      items.push(...out.value);
    }
  }
  const skippedSuffix =
    skippedBoards > 0 ? ` (пропущено исключённых компаний: ${skippedBoards})` : '';
  return {
    items,
    result: {
      sourceId: 'ashby_global',
      sourceName: 'Ashby ATS (10 компаний)',
      status:
        items.length > 0
          ? 'ok'
          : succeededBoards > 0
            ? 'partial'
            : 'error',
      fetchedCount: items.length,
      durationMs: Date.now() - started,
      message:
        items.length > 0
          ? `Загружено ${items.length} Intern/New Grad вакансий с ${succeededBoards} из ${activeBoards.length} досок Ashby${skippedSuffix}`
          : `Опрошено ${succeededBoards} досок Ashby, подходящих позиций по запросу не найдено${skippedSuffix}`,
    },
  };
}

async function runLeverGlobalSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  const activeBoards = GLOBAL_LEVER_BOARDS.filter(
    (b) => !isCompanyExcluded(b.company, excludedCompanies)
  );
  const skippedBoards = GLOBAL_LEVER_BOARDS.length - activeBoards.length;

  if (activeBoards.length === 0) {
    return {
      items: [],
      result: {
        sourceId: 'lever_global',
        sourceName: 'Lever ATS (Palantir, Zoox)',
        status: 'ok',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message: 'Все компании Lever исключены из парсинга',
      },
    };
  }

  const settled = await Promise.allSettled(
    activeBoards.map((b) =>
      fetchLeverBoardJobs(b.slug, b.company, now, query, 20)
    )
  );
  const items: Internship[] = [];
  let succeededBoards = 0;
  for (const out of settled) {
    if (out.status === 'fulfilled') {
      succeededBoards += 1;
      items.push(...out.value);
    }
  }
  const skippedSuffix =
    skippedBoards > 0 ? ` (пропущено исключённых компаний: ${skippedBoards})` : '';
  return {
    items,
    result: {
      sourceId: 'lever_global',
      sourceName: 'Lever ATS (Palantir, Zoox)',
      status:
        items.length > 0
          ? 'ok'
          : succeededBoards > 0
            ? 'partial'
            : 'error',
      fetchedCount: items.length,
      durationMs: Date.now() - started,
      message:
        items.length > 0
          ? `Загружено ${items.length} Intern/New Grad вакансий с ${succeededBoards} из ${activeBoards.length} досок Lever${skippedSuffix}`
          : `Опрошено ${succeededBoards} досок Lever, подходящих позиций по запросу не найдено${skippedSuffix}`,
    },
  };
}

async function runArbeitnowEuSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(
      'https://www.arbeitnow.com/api/job-board-api',
      { headers: { Accept: 'application/json' } },
      7000
    );
    if (!res.ok) {
      return {
        items: [],
        result: {
          sourceId: 'arbeitnow_eu',
          sourceName: 'Arbeitnow (Европа)',
          status: 'error',
          fetchedCount: 0,
          durationMs: Date.now() - started,
          message: `HTTP ${res.status} от arbeitnow.com`,
        },
      };
    }

    const payload = (await res.json()) as { data?: ArbeitnowRawJob[] };
    const rawList = Array.isArray(payload.data) ? payload.data : [];
    const matched = rawList
      .filter((j) => isEntryLevelTitle(j.title || ''))
      .filter((j) =>
        matchesOptionalQuery(
          `${j.company_name || ''} ${j.title || ''} ${(j.tags || []).join(' ')} ${j.location || ''}`,
          query
        )
      )
      .map((j) => normalizeArbeitnowJob(j, now));

    const kept = matched.filter(
      (item) => !isCompanyExcluded(item.company, excludedCompanies)
    );
    const filteredOut = matched.length - kept.length;
    const items = kept.slice(0, 25);

    return {
      items,
      result: {
        sourceId: 'arbeitnow_eu',
        sourceName: 'Arbeitnow (Европа)',
        status: items.length > 0 ? 'ok' : 'partial',
        fetchedCount: items.length,
        durationMs: Date.now() - started,
        message:
          items.length > 0
            ? filteredOut > 0
              ? `Загружено ${items.length} европейских Intern / Working Student / Junior вакансий (пропущено исключённых: ${filteredOut})`
              : `Загружено ${items.length} европейских Intern / Working Student / Junior вакансий`
            : 'Подходящих вакансий на Arbeitnow EU по запросу не найдено',
      },
    };
  } catch (err) {
    return {
      items: [],
      result: {
        sourceId: 'arbeitnow_eu',
        sourceName: 'Arbeitnow (Европа)',
        status: 'error',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message:
          err instanceof Error && err.name === 'AbortError'
            ? 'Таймаут запроса к arbeitnow.com'
            : `Ошибка сети: ${err instanceof Error ? err.message : 'ошибка'}`,
      },
    };
  }
}

async function runHnHiringTechSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  const settled = await Promise.allSettled(
    HNHIRING_TECH_SLUGS.map(async (slug) => {
      const res = await fetchWithTimeout(
        `https://hnhiring.com/technologies/${encodeURIComponent(slug)}`,
        { headers: { Accept: 'text/html' } },
        10000
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      return parseHnHiringHtml(html, slug, now, { entryLevelOnly: true });
    })
  );

  const seen = new Set<string>();
  const items: Internship[] = [];
  let succeededPages = 0;
  let filteredOut = 0;

  for (const out of settled) {
    if (out.status === 'fulfilled') {
      succeededPages += 1;
      for (const item of out.value) {
        if (seen.has(item.externalId)) continue;
        seen.add(item.externalId);
        if (
          !matchesOptionalQuery(
            `${item.company} ${item.title} ${item.city} ${item.requirements}`,
            query
          )
        ) {
          continue;
        }
        if (isCompanyExcluded(item.company, excludedCompanies)) {
          filteredOut += 1;
          continue;
        }
        items.push(item);
      }
    }
  }

  const limited = items.slice(0, 25);
  const skippedSuffix =
    filteredOut > 0 ? ` (пропущено исключённых: ${filteredOut})` : '';

  return {
    items: limited,
    result: {
      sourceId: 'hnhiring_tech',
      sourceName: 'HN Hiring (Hacker News)',
      status:
        limited.length > 0
          ? 'ok'
          : succeededPages > 0
            ? 'partial'
            : 'error',
      fetchedCount: limited.length,
      durationMs: Date.now() - started,
      message:
        limited.length > 0
          ? `Загружено ${limited.length} Intern/Junior/New Grad вакансий с ${succeededPages} из ${HNHIRING_TECH_SLUGS.length} разделов hnhiring.com${skippedSuffix}`
          : succeededPages > 0
            ? `Проверено ${succeededPages} разделов hnhiring.com, подходящих позиций по запросу не найдено${skippedSuffix}`
            : 'Не удалось загрузить страницы hnhiring.com/technologies/*',
    },
  };
}

async function fetchAmodoCareersJobs(now: Date, query: string): Promise<Internship[]> {
  const res = await fetchWithTimeout(
    'https://amododesign.com/careers/',
    { headers: { Accept: 'text/html' } },
    10000
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  return parseAmodoCareersHtml(html, now).filter((item) =>
    matchesOptionalQuery(
      `${item.company} ${item.title} ${item.city} ${item.requirements}`,
      query
    )
  );
}

async function runAmodoCareersSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  if (isCompanyExcluded('Amodo Design', excludedCompanies)) {
    return {
      items: [],
      result: {
        sourceId: 'amodo_careers',
        sourceName: 'Amodo Design (UK)',
        status: 'ok',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message: 'Amodo Design исключена из парсинга',
      },
    };
  }

  try {
    const items = await fetchAmodoCareersJobs(now, query);
    return {
      items,
      result: {
        sourceId: 'amodo_careers',
        sourceName: 'Amodo Design (UK)',
        status: items.length > 0 ? 'ok' : 'partial',
        fetchedCount: items.length,
        durationMs: Date.now() - started,
        message:
          items.length > 0
            ? `Загружено ${items.length} открытых позиций с amododesign.com/careers/`
            : 'На amododesign.com/careers/ подходящих позиций по запросу не найдено',
      },
    };
  } catch (err) {
    return {
      items: [],
      result: {
        sourceId: 'amodo_careers',
        sourceName: 'Amodo Design (UK)',
        status: 'error',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message:
          err instanceof Error && err.name === 'AbortError'
            ? 'Таймаут запроса к amododesign.com'
            : `Ошибка сети: ${err instanceof Error ? err.message : 'ошибка'}`,
      },
    };
  }
}

async function fetchAmazonJobs(
  now: Date,
  query: string,
  limit = 25
): Promise<Internship[]> {
  const queries = query
    ? [query]
    : ['software engineer intern', 'machine learning intern'];

  const settled = await Promise.allSettled(
    queries.map(async (q) => {
      const params = new URLSearchParams({
        base_query: q,
        category_type: 'studentprograms',
        result_limit: String(limit),
      });
      const res = await fetchWithTimeout(
        `https://www.amazon.jobs/en/search.json?${params.toString()}`,
        { headers: { Accept: 'application/json' } },
        8000
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as { jobs?: AmazonRawJob[] };
      return Array.isArray(payload.jobs) ? payload.jobs : [];
    })
  );

  const seen = new Set<string>();
  const items: Internship[] = [];
  for (const out of settled) {
    if (out.status === 'fulfilled') {
      for (const raw of out.value) {
        if (!isEntryLevelTitle(raw.title || '')) continue;
        const normalized = normalizeAmazonJob(raw, now);
        if (seen.has(normalized.externalId)) continue;
        if (
          !matchesOptionalQuery(
            `${normalized.company} ${normalized.title} ${normalized.city} ${normalized.requirements}`,
            query
          )
        ) {
          continue;
        }
        seen.add(normalized.externalId);
        items.push(normalized);
      }
    }
  }
  return items.slice(0, limit);
}

async function fetchNetflixJobs(
  now: Date,
  query: string,
  limit = 20
): Promise<Internship[]> {
  // Handshake with explore.jobs.netflix.net to obtain session cookie for the public Eightfold API
  const initRes = await fetchWithTimeout(
    'https://explore.jobs.netflix.net/careers?Teams=Engineering&domain=netflix.com',
    { headers: { Accept: 'text/html,application/xhtml+xml' } },
    7500
  );
  const rawCookie = initRes.headers.get('set-cookie');
  const cookiePair = rawCookie ? rawCookie.split(';')[0] : '';

  const queries = query ? [query] : ['intern', 'new grad'];
  const settled = await Promise.allSettled(
    queries.map(async (q) => {
      const params = new URLSearchParams({
        domain: 'netflix.com',
        query: q,
        start: '0',
        num: String(limit),
        sort_by: 'relevance',
      });
      const apiRes = await fetchWithTimeout(
        `https://explore.jobs.netflix.net/api/apply/v2/jobs?${params.toString()}`,
        {
          headers: {
            Accept: 'application/json',
            Referer: 'https://explore.jobs.netflix.net/careers?domain=netflix.com',
            ...(cookiePair ? { Cookie: cookiePair } : {}),
          },
        },
        7500
      );
      if (!apiRes.ok) throw new Error(`HTTP ${apiRes.status}`);
      const payload = (await apiRes.json()) as { positions?: NetflixRawJob[] };
      return Array.isArray(payload.positions) ? payload.positions : [];
    })
  );

  const seen = new Set<string>();
  const items: Internship[] = [];
  for (const out of settled) {
    if (out.status === 'fulfilled') {
      for (const raw of out.value) {
        if (!isEntryLevelTitle(raw.name || '')) continue;
        const normalized = normalizeNetflixJob(raw, now);
        if (seen.has(normalized.externalId)) continue;
        if (
          !matchesOptionalQuery(
            `${normalized.company} ${normalized.title} ${normalized.city} ${normalized.requirements}`,
            query
          )
        ) {
          continue;
        }
        seen.add(normalized.externalId);
        items.push(normalized);
      }
    }
  }
  return items.slice(0, limit);
}

async function runBigTechDirectSource(
  query: string,
  now: Date,
  excludedCompanies: string[]
): Promise<{ items: Internship[]; result: SourceRunResult }> {
  const started = Date.now();
  const includeAmazon = !isCompanyExcluded('Amazon / AWS', excludedCompanies);
  const includeNetflix = !isCompanyExcluded('Netflix', excludedCompanies);

  if (!includeAmazon && !includeNetflix) {
    return {
      items: [],
      result: {
        sourceId: 'bigtech_direct',
        sourceName: 'Amazon и Netflix (прямые порталы)',
        status: 'ok',
        fetchedCount: 0,
        durationMs: Date.now() - started,
        message: 'Amazon / AWS и Netflix исключены из парсинга',
      },
    };
  }

  const tasks: Array<{ name: string; run: Promise<Internship[]> }> = [];
  if (includeAmazon) tasks.push({ name: 'Amazon / AWS', run: fetchAmazonJobs(now, query, 25) });
  if (includeNetflix) tasks.push({ name: 'Netflix', run: fetchNetflixJobs(now, query, 20) });

  const settled = await Promise.allSettled(tasks.map((t) => t.run));
  const items: Internship[] = [];
  const counts: string[] = [];
  let succeeded = 0;

  settled.forEach((out, idx) => {
    if (out.status === 'fulfilled') {
      succeeded += 1;
      items.push(...out.value);
      counts.push(`${tasks[idx].name}: ${out.value.length}`);
    }
  });

  return {
    items,
    result: {
      sourceId: 'bigtech_direct',
      sourceName: 'Amazon и Netflix (прямые порталы)',
      status:
        items.length > 0
          ? 'ok'
          : succeeded > 0
            ? 'partial'
            : 'error',
      fetchedCount: items.length,
      durationMs: Date.now() - started,
      message:
        counts.length > 0
          ? `Загружено ${items.length} Intern/New Grad вакансий (${counts.join(', ')})`
          : 'Не удалось получить ответ от порталов Amazon / Netflix',
    },
  };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  const DB_PATH = process.env.DATABASE_PATH
    ? path.resolve(process.env.DATABASE_PATH)
    : path.resolve(__dirname, 'data', 'stazhtrek.db');
  const db = createInternshipDatabase(DB_PATH);

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/sources', (_req, res) => {
    res.json({
      presets: DEFAULT_SOURCE_PRESETS,
      employers: RF_HH_EMPLOYERS,
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json(db.getState());
  });

  app.post('/api/migrate-local', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = db.migrateFromLocal(body);
    res.json(result);
  });

  app.post('/api/internships', (req, res) => {
    const rawItem = req.body?.item ?? req.body;
    const sanitized = sanitizeIncomingInternship(rawItem);
    if (!sanitized) {
      res.status(400).json({ error: 'Укажите название компании и программы стажировки.' });
      return;
    }
    const result = db.upsertInternships([sanitized], {
      markAsNew: true,
      respectExclusions: false,
      nowIso: new Date().toISOString(),
    });
    const saved =
      result.internships.find(
        (i) => i.id === sanitized.id || i.externalId === sanitized.externalId
      ) ?? sanitized;
    res.status(201).json({
      item: saved,
      ...result,
    });
  });

  app.patch('/api/internships/:id', (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!id) {
      res.status(400).json({ error: 'Некорректный идентификатор записи.' });
      return;
    }
    const patch = req.body && typeof req.body === 'object' ? req.body : {};
    const updated = db.updateInternship(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Запись не найдена.' });
      return;
    }
    res.json({ item: updated });
  });

  app.delete('/api/internships/:id', (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!id) {
      res.status(400).json({ error: 'Некорректный идентификатор записи.' });
      return;
    }
    const deleted = db.deleteInternship(id);
    res.json({
      deleted,
      id,
      recentNewIds: db.getPreferences().recentNewIds,
    });
  });

  app.post('/api/internships/restore', (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 500) : [];
    const internships = db.restoreInternships(items);
    res.json({
      internships,
      recentNewIds: db.getPreferences().recentNewIds,
    });
  });

  app.patch('/api/preferences', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const preferences = db.updatePreferences({
      hideExpired: typeof body.hideExpired === 'boolean' ? body.hideExpired : undefined,
      pinNewFirst: typeof body.pinNewFirst === 'boolean' ? body.pinNewFirst : undefined,
      enabledSourceIds: Array.isArray(body.enabledSourceIds) ? body.enabledSourceIds : undefined,
    });
    res.json({ preferences });
  });

  app.delete('/api/new-markers', (_req, res) => {
    const recentNewIds = db.clearNewMarkers();
    res.json({ recentNewIds });
  });

  app.post('/api/excluded-companies', (req, res) => {
    const rawInputs: string[] = [];
    if (typeof req.body?.company === 'string') {
      rawInputs.push(req.body.company);
    }
    if (typeof req.body?.rawInput === 'string') {
      rawInputs.push(req.body.rawInput);
    }
    if (Array.isArray(req.body?.companies)) {
      for (const entry of req.body.companies) {
        if (typeof entry === 'string') rawInputs.push(entry);
      }
    }
    if (rawInputs.length === 0) {
      res.status(400).json({ error: 'Укажите название компании для исключения.' });
      return;
    }
    const result = db.addExcludedCompanies(rawInputs);
    res.json(result);
  });

  app.delete('/api/excluded-companies', (req, res) => {
    if (req.query.all === '1' || req.body?.all === true) {
      const excludedCompanies = db.clearExcludedCompanies();
      res.json({ excludedCompanies });
      return;
    }
    const name =
      typeof req.query.name === 'string'
        ? req.query.name
        : typeof req.body?.name === 'string'
          ? req.body.name
          : '';
    if (!name.trim()) {
      res.status(400).json({ error: 'Укажите название компании.' });
      return;
    }
    const excludedCompanies = db.removeExcludedCompany(name);
    res.json({ excludedCompanies });
  });

  app.post('/api/parse', async (req, res) => {
    const enabledSources: string[] = Array.isArray(req.body?.sources)
      ? req.body.sources
      : DEFAULT_SOURCE_PRESETS.filter((s) => s.enabled).map((s) => s.id);
    const query: string = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const dbExcluded = db.getPreferences().excludedCompanies;
    const reqExcluded: string[] = Array.isArray(req.body?.excludedCompanies)
      ? req.body.excludedCompanies
          .filter((entry: unknown): entry is string => typeof entry === 'string')
          .map((entry: string) => entry.trim())
          .filter((entry: string) => entry.length > 0)
      : [];
    const excludedCompanies = Array.from(new Set([...dbExcluded, ...reqExcluded]));

    const now = new Date();
    const tasks: Array<Promise<{ items: Internship[]; result: SourceRunResult }>> = [];

    if (enabledSources.includes('hh_top_rf')) {
      tasks.push(runHhTopEmployersSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('hh_general_it')) {
      tasks.push(runHhGeneralItSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('habr_career')) {
      tasks.push(runHabrCareerSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('habr_junior_backend_ml')) {
      tasks.push(runHabrJuniorBackendMlSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('rf_portals')) {
      tasks.push(runDirectPortalsSource(now, excludedCompanies));
    }
    if (enabledSources.includes('greenhouse_global')) {
      tasks.push(runGreenhouseGlobalSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('ashby_global')) {
      tasks.push(runAshbyGlobalSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('lever_global')) {
      tasks.push(runLeverGlobalSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('arbeitnow_eu')) {
      tasks.push(runArbeitnowEuSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('hnhiring_tech')) {
      tasks.push(runHnHiringTechSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('amodo_careers')) {
      tasks.push(runAmodoCareersSource(query, now, excludedCompanies));
    }
    if (enabledSources.includes('bigtech_direct')) {
      tasks.push(runBigTechDirectSource(query, now, excludedCompanies));
    }

    const outputs = await Promise.all(tasks);
    const allItems: Internship[] = [];
    const sources: SourceRunResult[] = [];
    const seenIds = new Set<string>();

    for (const out of outputs) {
      sources.push(out.result);
      for (const item of out.items) {
        if (isCompanyExcluded(item.company, excludedCompanies)) continue;
        if (!seenIds.has(item.externalId)) {
          seenIds.add(item.externalId);
          allItems.push(item);
        }
      }
    }

    const parsedAt = now.toISOString();
    const hadExisting = db.listInternships().length > 0;
    const saved = db.upsertInternships(allItems, {
      markAsNew: hadExisting,
      respectExclusions: true,
      nowIso: parsedAt,
    });
    db.recordParseRun({
      parsedAt,
      totalFetched: allItems.length,
      addedCount: saved.addedCount,
      updatedCount: saved.updatedCount,
      sources,
    });

    res.json({
      items: allItems,
      sources,
      totalFetched: allItems.length,
      parsedAt,
      internships: saved.internships,
      addedCount: saved.addedCount,
      updatedCount: saved.updatedCount,
      addedIds: saved.addedIds,
      recentNewIds: saved.recentNewIds,
    });
  });

  app.post('/api/parse-url', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || !isSafePublicUrl(rawUrl)) {
      res.status(400).json({
        error: 'Укажите корректную публичную ссылку, начинающуюся с https://',
      });
      return;
    }

    const now = new Date();

    try {
      // Special fast path for hh.ru/vacancy/<id> links using official public JSON API
      const hhMatch = rawUrl.match(/hh\.ru\/vacancy\/(\d+)/i);
      if (hhMatch) {
        const apiRes = await fetchWithTimeout(`https://api.hh.ru/vacancies/${hhMatch[1]}`, {
          headers: { 'HH-User-Agent': USER_AGENT },
        });
        if (apiRes.ok) {
          const rawVacancy = (await apiRes.json()) as HhRawVacancy & { description?: string };
          const normalized = normalizeHhVacancy(
            {
              ...rawVacancy,
              snippet: {
                requirement: rawVacancy.description?.slice(0, 600) || rawVacancy.snippet?.requirement,
                responsibility: rawVacancy.snippet?.responsibility,
              },
            },
            now
          );
          res.json({ item: normalized });
          return;
        }
      }

      const pageRes = await fetchWithTimeout(rawUrl);
      if (!pageRes.ok) {
        res.status(502).json({
          error: `Сайт вернул статус HTTP ${pageRes.status}. Вы можете вставить текст/HTML страницы во вкладке ниже или добавить стажировку вручную.`,
        });
        return;
      }

      const html = await pageRes.text();
      const item = parseHtmlInternshipPage(html, rawUrl, now);
      res.json({ item });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error && err.name === 'AbortError'
            ? 'Сайт не ответил за 7.5 секунд. Попробуйте другой URL или добавьте запись вручную.'
            : `Не удалось загрузить страницу: ${err instanceof Error ? err.message : 'ошибка сети'}`,
      });
    }
  });

  app.post('/api/parse-company', async (req, res) => {
    const companyName = typeof req.body?.companyName === 'string' ? req.body.companyName.trim() : '';
    const market = req.body?.market === 'global' ? 'global' : 'ru';
    const atsProvider =
      req.body?.atsProvider === 'greenhouse' ||
      req.body?.atsProvider === 'ashby' ||
      req.body?.atsProvider === 'lever' ||
      req.body?.atsProvider === 'amodo' ||
      req.body?.atsProvider === 'amazon' ||
      req.body?.atsProvider === 'netflix'
        ? (req.body.atsProvider as
            | 'greenhouse'
            | 'ashby'
            | 'lever'
            | 'amodo'
            | 'amazon'
            | 'netflix')
        : undefined;
    const atsSlug = typeof req.body?.atsSlug === 'string' ? req.body.atsSlug.trim() : '';

    if (!companyName) {
      res.status(400).json({ error: 'Укажите название компании для поиска.' });
      return;
    }

    const now = new Date();
    const respondAndPersist = (items: Internship[], sourceLabel: string) => {
      const saved =
        items.length > 0
          ? db.upsertInternships(items, {
              markAsNew: true,
              respectExclusions: false,
              nowIso: now.toISOString(),
            })
          : null;

      res.json({
        items,
        count: items.length,
        totalFetched: items.length,
        companyName,
        sourceLabel,
        ...(saved
          ? {
              internships: saved.internships,
              addedCount: saved.addedCount,
              updatedCount: saved.updatedCount,
              addedIds: saved.addedIds,
              recentNewIds: saved.recentNewIds,
            }
          : {}),
      });
    };

    try {
      // Direct official global ATS API / career page lookup
      if (
        atsProvider &&
        (atsSlug || atsProvider === 'amodo' || atsProvider === 'amazon' || atsProvider === 'netflix')
      ) {
        let items: Internship[] = [];
        if (atsProvider === 'greenhouse') {
          items = await fetchGreenhouseBoardJobs(atsSlug, companyName, now, '', 25);
        } else if (atsProvider === 'ashby') {
          items = await fetchAshbyBoardJobs(atsSlug, companyName, now, '', 25);
        } else if (atsProvider === 'lever') {
          items = await fetchLeverBoardJobs(atsSlug, companyName, now, '', 25);
        } else if (atsProvider === 'amodo') {
          items = await fetchAmodoCareersJobs(now, '');
        } else if (atsProvider === 'amazon') {
          items = await fetchAmazonJobs(now, '', 30);
        } else if (atsProvider === 'netflix') {
          items = await fetchNetflixJobs(now, '', 20);
        }
        const sourceLabel =
          atsProvider === 'greenhouse'
            ? 'Greenhouse API'
            : atsProvider === 'ashby'
              ? 'Ashby API'
              : atsProvider === 'lever'
                ? 'Lever API'
                : atsProvider === 'amodo'
                  ? 'Amodo Careers'
                  : atsProvider === 'amazon'
                    ? 'Amazon Jobs API'
                    : 'Netflix Careers API';
        respondAndPersist(items, sourceLabel);
        return;
      }

      // Global company without a public Greenhouse/Ashby/Lever board -> search Arbeitnow EU
      if (market === 'global') {
        const euRes = await fetchWithTimeout(
          'https://www.arbeitnow.com/api/job-board-api',
          { headers: { Accept: 'application/json' } },
          6500
        );
        let items: Internship[] = [];
        if (euRes.ok) {
          const payload = (await euRes.json()) as { data?: ArbeitnowRawJob[] };
          const rawList = Array.isArray(payload.data) ? payload.data : [];
          const lowerCompany = companyName.toLowerCase();
          items = rawList
            .filter(
              (j) =>
                (j.company_name || '').toLowerCase().includes(lowerCompany) &&
                isEntryLevelTitle(j.title || '')
            )
            .slice(0, 15)
            .map((j) => normalizeArbeitnowJob(j, now));
        }
        respondAndPersist(items, 'Arbeitnow EU');
        return;
      }

      const queries = [
        { qid: '1', grade: 'intern' as const },
        { qid: '3', grade: 'junior' as const },
      ];

      const settled = await Promise.allSettled(
        queries.map(async ({ qid, grade }) => {
          const params = new URLSearchParams({
            q: companyName,
            qid,
            type: 'all',
            per_page: '12',
          });
          const r = await fetchWithTimeout(
            `https://career.habr.com/api/frontend/vacancies?${params.toString()}`,
            { headers: { Accept: 'application/json' } }
          );
          if (!r.ok) return [];
          const payload = (await r.json()) as { list?: HabrRawVacancy[] };
          return (Array.isArray(payload.list) ? payload.list : []).map((v) =>
            normalizeHabrVacancy(v, now, grade)
          );
        })
      );

      const seen = new Set<string>();
      const items: Internship[] = [];
      for (const out of settled) {
        if (out.status === 'fulfilled') {
          for (const item of out.value) {
            if (!seen.has(item.externalId)) {
              seen.add(item.externalId);
              items.push(item);
            }
          }
        }
      }

      respondAndPersist(items, 'Хабр Карьера');
    } catch (err) {
      res.status(502).json({
        error: `Ошибка при поиске вакансий ${companyName}: ${
          err instanceof Error ? err.message : 'ошибка сети'
        }`,
      });
    }
  });

  app.post('/api/parse-html', (req, res) => {
    const html = typeof req.body?.html === 'string' ? req.body.html.trim() : '';
    const sourceUrl =
      typeof req.body?.url === 'string' && req.body.url.trim()
        ? req.body.url.trim()
        : 'https://career.ru/internship';

    if (!html || html.length < 15) {
      res.status(400).json({
        error: 'Вставьте HTML-код или текст объявления о стажировке (минимум 15 символов).',
      });
      return;
    }

    const wrapped = html.includes('<') ? html : `<html><body><p>${html}</p></body></html>`;
    const item = parseHtmlInternshipPage(wrapped, sourceUrl, new Date());
    res.json({ item });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const shutdown = () => {
    try {
      db.close();
    } catch {
      // Ignore close error on shutdown
    }
    httpServer.close(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  httpServer.listen(PORT, HOST, () => {
    console.log(`StazhTrek server listening on http://${HOST}:${PORT} (SQLite: ${DB_PATH})`);
  });
}

startServer();
