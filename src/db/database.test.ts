import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createInternshipDatabase, sanitizeHttpUrl } from './database.ts';
import type { Internship } from '../types/internship.ts';

function makeSampleInternship(
  overrides: Partial<Internship> & Pick<Internship, 'id' | 'externalId' | 'company' | 'title'>
): Internship {
  return {
    direction: 'Backend',
    grade: 'intern',
    market: 'ru',
    city: 'Москва',
    workFormat: 'Гибрид',
    salaryText: '90 000 ₽',
    salaryFrom: 90000,
    salaryTo: 110000,
    deadline: '2026-12-15',
    deadlineIsExact: true,
    publishedAt: '2026-11-20',
    sourceUrl: 'https://career.habr.com/vacancies/1000177777',
    sourceName: 'Хабр Карьера',
    sourceType: 'habr_career',
    requirements: 'Python, SQL',
    applicationStatus: 'not_applied',
    notes: '',
    isStarred: false,
    parsedAt: '2026-11-24T10:00:00.000Z',
    addedAt: '2026-11-24T10:00:00.000Z',
    ...overrides,
  };
}

test('SQLite database initializes empty state and persists internships across re-open', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stazhtrek-db-'));
  const dbPath = path.join(tmpDir, 'test.db');

  try {
    const db1 = createInternshipDatabase(dbPath);
    const initial = db1.getState();
    assert.equal(initial.internships.length, 0);
    assert.equal(initial.preferences.hideExpired, false);
    assert.equal(initial.preferences.pinNewFirst, true);
    assert.deepEqual(initial.preferences.excludedCompanies, []);
    assert.deepEqual(initial.preferences.recentNewIds, []);
    assert.equal(initial.lastParsedAt, null);

    const item = makeSampleInternship({
      id: 'habr-1',
      externalId: 'habr-1',
      company: 'Яндекс',
      title: 'Стажёр Backend Go',
    });
    const res = db1.upsertInternships([item], { markAsNew: true });
    assert.equal(res.addedCount, 1);
    assert.equal(res.updatedCount, 0);
    assert.deepEqual(res.addedIds, ['habr-1']);
    assert.deepEqual(res.recentNewIds, ['habr-1']);

    db1.updateInternship('habr-1', {
      applicationStatus: 'interview',
      isStarred: true,
      notes: 'Подготовить алгоритмы',
      deadline: '2026-12-20',
      deadlineIsExact: true,
    });
    db1.updatePreferences({ hideExpired: true, pinNewFirst: false });
    db1.close();

    // Re-open from disk to prove durability
    const db2 = createInternshipDatabase(dbPath);
    const reloaded = db2.getState();
    assert.equal(reloaded.internships.length, 1);
    assert.equal(reloaded.internships[0].applicationStatus, 'interview');
    assert.equal(reloaded.internships[0].isStarred, true);
    assert.equal(reloaded.internships[0].notes, 'Подготовить алгоритмы');
    assert.equal(reloaded.internships[0].deadline, '2026-12-20');
    assert.equal(reloaded.preferences.hideExpired, true);
    assert.equal(reloaded.preferences.pinNewFirst, false);
    assert.deepEqual(reloaded.preferences.recentNewIds, ['habr-1']);
    db2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SQLite upsert deduplicates while preserving user status, notes, star, and exact deadline', () => {
  const db = createInternshipDatabase(':memory:');
  try {
    const first = makeSampleInternship({
      id: 'gh-stripe-1',
      externalId: 'gh-stripe-1',
      company: 'Stripe',
      title: 'SWE Intern',
      market: 'global',
      sourceType: 'greenhouse',
      deadline: '2026-12-10',
      deadlineIsExact: true,
      addedAt: '2026-11-20T08:00:00.000Z',
    });
    db.upsertInternships([first]);
    db.updateInternship('gh-stripe-1', {
      applicationStatus: 'test_task',
      isStarred: true,
      notes: 'HackerRank sent',
    });

    const refreshed = makeSampleInternship({
      id: 'gh-stripe-different-temp-id',
      externalId: 'gh-stripe-1',
      company: 'Stripe',
      title: 'SWE Intern',
      market: 'global',
      sourceType: 'greenhouse',
      salaryText: '$9,000 / mo',
      deadline: '2026-12-25',
      deadlineIsExact: false, // Estimated deadline should NOT overwrite exact deadline
      applicationStatus: 'not_applied',
      notes: '',
      isStarred: false,
    });
    const brandNew = makeSampleInternship({
      id: 'ashby-openai-2',
      externalId: 'ashby-openai-2',
      company: 'OpenAI',
      title: 'ML Research Intern',
      market: 'global',
      sourceType: 'ashby',
    });

    const out = db.upsertInternships([refreshed, brandNew], { markAsNew: true });
    assert.equal(out.addedCount, 1);
    assert.equal(out.updatedCount, 1);
    assert.deepEqual(out.addedIds, ['ashby-openai-2']);
    assert.equal(out.internships.length, 2);

    const stripe = db.getInternship('gh-stripe-1')!;
    assert.equal(stripe.applicationStatus, 'test_task');
    assert.equal(stripe.isStarred, true);
    assert.equal(stripe.notes, 'HackerRank sent');
    assert.equal(stripe.salaryText, '$9,000 / mo');
    assert.equal(stripe.deadline, '2026-12-10');
    assert.equal(stripe.addedAt, '2026-11-20T08:00:00.000Z');
  } finally {
    db.close();
  }
});

test('SQLite exclusion removes matching internships atomically and cascades recent_new_ids, with restore support', () => {
  const db = createInternshipDatabase(':memory:');
  try {
    const palantir = makeSampleInternship({
      id: 'lev-1',
      externalId: 'lev-1',
      company: 'Palantir Technologies',
      title: 'Backend New Grad',
      market: 'global',
      sourceType: 'lever',
    });
    const databricks = makeSampleInternship({
      id: 'gh-2',
      externalId: 'gh-2',
      company: 'Databricks',
      title: 'ML Intern',
      market: 'global',
      sourceType: 'greenhouse',
    });

    db.upsertInternships([palantir, databricks], { markAsNew: true });
    assert.equal(db.getPreferences().recentNewIds.length, 2);

    const excl = db.addExcludedCompanies(['Palantir']);
    assert.deepEqual(excl.excludedCompanies, ['Palantir']);
    assert.equal(excl.removedItems.length, 1);
    assert.equal(excl.removedItems[0].id, 'lev-1');
    assert.equal(excl.internships.length, 1);
    // Foreign key ON DELETE CASCADE clears recent_new_ids for deleted internship
    assert.deepEqual(excl.recentNewIds, ['gh-2']);

    // Re-upserting an excluded company with respectExclusions=true skips it
    const skipped = db.upsertInternships([palantir], { respectExclusions: true });
    assert.equal(skipped.addedCount, 0);
    assert.equal(skipped.internships.length, 1);

    // Undo: remove exclusion and restore removed items
    db.removeExcludedCompany('palantir');
    const restored = db.restoreInternships(excl.removedItems);
    assert.equal(restored.length, 2);
    assert.deepEqual(db.getPreferences().excludedCompanies, []);
  } finally {
    db.close();
  }
});

test('SQLite sanitizes URLs and validates patch fields strictly', () => {
  assert.equal(sanitizeHttpUrl('https://stripe.com/jobs/123'), 'https://stripe.com/jobs/123');
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), '');

  const db = createInternshipDatabase(':memory:');
  try {
    db.upsertInternships([
      makeSampleInternship({
        id: 'sec-1',
        externalId: 'sec-1',
        company: 'Т-Банк',
        title: 'Стажёр Python',
      }),
    ]);

    const updated = db.updateInternship('sec-1', {
      sourceUrl: 'javascript:alert(1)',
      applicationStatus: 'not_a_real_status' as Internship['applicationStatus'],
      notes: 'Безопасная заметка',
    });
    assert.ok(updated);
    // Malicious URL and invalid enum must be ignored; valid notes applied
    assert.equal(updated.sourceUrl, 'https://career.habr.com/vacancies/1000177777');
    assert.equal(updated.applicationStatus, 'not_applied');
    assert.equal(updated.notes, 'Безопасная заметка');

    assert.equal(db.deleteInternship('sec-1'), true);
    assert.equal(db.deleteInternship('sec-1'), false);
    assert.equal(db.getInternship('sec-1'), null);
  } finally {
    db.close();
  }
});

test('SQLite migrates legacy localStorage state once and records parse runs', () => {
  const db = createInternshipDatabase(':memory:');
  try {
    const migration = db.migrateFromLocal({
      internships: [
        makeSampleInternship({
          id: 'seed-legacy-1',
          externalId: 'seed-legacy-1',
          company: 'Legacy',
          title: 'Seed row should be dropped',
        }),
        makeSampleInternship({
          id: 'manual-42',
          externalId: 'manual-42',
          company: 'Авито',
          title: 'Стажёр Go',
          applicationStatus: 'applied',
          notes: 'Откликнулся на сайте',
        }),
      ],
      preferences: {
        hideExpired: true,
        pinNewFirst: true,
        excludedCompanies: ['МТС'],
        recentNewIds: ['manual-42', 'non-existent-id'],
      },
    });

    assert.equal(migration.migrated, true);
    assert.equal(migration.importedCount, 1);
    assert.equal(migration.state.internships.length, 1);
    assert.equal(migration.state.internships[0].id, 'manual-42');
    assert.equal(migration.state.preferences.hideExpired, true);
    assert.deepEqual(migration.state.preferences.excludedCompanies, ['МТС']);
    assert.deepEqual(migration.state.preferences.recentNewIds, ['manual-42']);

    // Second migration attempt must be a no-op once DB already has data
    const secondAttempt = db.migrateFromLocal({
      internships: [
        makeSampleInternship({
          id: 'manual-99',
          externalId: 'manual-99',
          company: 'VK',
          title: 'Should not import again',
        }),
      ],
    });
    assert.equal(secondAttempt.migrated, false);
    assert.equal(secondAttempt.importedCount, 0);
    assert.equal(db.listInternships().length, 1);

    // Record parse run and verify it is surfaced in getState()
    db.recordParseRun({
      parsedAt: '2026-11-24T22:00:00.000Z',
      totalFetched: 12,
      addedCount: 3,
      updatedCount: 9,
      sources: [
        {
          sourceId: 'habr_career',
          sourceName: 'Хабр Карьера',
          status: 'ok',
          fetchedCount: 12,
          durationMs: 420,
          message: 'OK',
        },
      ],
    });
    const state = db.getState();
    assert.equal(state.lastParsedAt, '2026-11-24T22:00:00.000Z');
    assert.equal(state.lastRunResults.length, 1);
    assert.equal(state.lastRunResults[0].fetchedCount, 12);
  } finally {
    db.close();
  }
});

test('SQLite normalizes pre-existing raw city strings in place on startup', async () => {
  const { default: Database } = await import('better-sqlite3');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stazhtrek-city-mig-'));
  const dbPath = path.join(tmpDir, 'legacy.db');

  try {
    // Initialize schema first, then inject raw pre-normalization city values directly
    const db1 = createInternshipDatabase(dbPath);
    db1.upsertInternships([
      makeSampleInternship({
        id: 'legacy-ny',
        externalId: 'legacy-ny',
        company: 'Stripe',
        title: 'SWE Intern',
        market: 'global',
        city: 'New York',
      }),
      makeSampleInternship({
        id: 'legacy-warsaw',
        externalId: 'legacy-warsaw',
        company: 'Snowflake',
        title: 'Backend Intern',
        market: 'global',
        city: 'Warsaw',
      }),
    ]);
    db1.close();

    const rawDb = new Database(dbPath);
    rawDb.prepare('UPDATE internships SET city = ? WHERE id = ?').run('New York, New York, United States', 'legacy-ny');
    rawDb.prepare('UPDATE internships SET city = ? WHERE id = ?').run('PL-Warsaw-Lixa C', 'legacy-warsaw');
    rawDb.close();

    // Re-opening via createInternshipDatabase must rewrite the stored rows in place
    const db2 = createInternshipDatabase(dbPath);
    db2.close();

    const checkDb = new Database(dbPath, { readonly: true });
    const rows = checkDb
      .prepare<[], { id: string; city: string }>('SELECT id, city FROM internships ORDER BY id')
      .all();
    checkDb.close();

    assert.deepEqual(rows, [
      { id: 'legacy-ny', city: 'New York' },
      { id: 'legacy-warsaw', city: 'Warsaw' },
    ]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

