import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractCityFilterTokens,
  normalizeCity,
  REMOTE_CITY_LABEL,
  UNKNOWN_CITY_LABEL,
} from './city.ts';

test('normalizeCity collapses all New York, Paris, San Francisco, London, and Washington variants uniformly', () => {
  const newYorkVariants = [
    'New York',
    'New York City',
    'NYC',
    'New York, New York',
    'New York, New York, United States',
    'New York, New York, USA',
    'New York, NY',
    'New York, United States',
    'Hybrid - New York, NY',
  ];
  for (const raw of newYorkVariants) {
    assert.equal(normalizeCity(raw), 'New York', `Expected "${raw}" -> "New York"`);
  }

  const parisVariants = [
    'Paris',
    'Paris HQ',
    'Paris La Défense',
    'Paris office',
    'Paris, France',
    'Париж',
  ];
  for (const raw of parisVariants) {
    assert.equal(normalizeCity(raw), 'Paris', `Expected "${raw}" -> "Paris"`);
  }

  const sfVariants = [
    'San Francisco',
    'San Francisco, CA',
    'San Francisco, CA, US',
    'San Francisco, CA, USA',
    'San Francisco, California',
    'San Francisco, California, USA',
    'San Francisco, California, United States',
    'San Francisco Bay Area',
    'Hybrid - San Francisco, CA',
  ];
  for (const raw of sfVariants) {
    assert.equal(normalizeCity(raw), 'San Francisco', `Expected "${raw}" -> "San Francisco"`);
  }

  const londonVariants = [
    'London',
    'London, England',
    'London, England, United Kingdom',
    'London, United Kingdom',
    'London, UK',
    'Greater London',
  ];
  for (const raw of londonVariants) {
    assert.equal(normalizeCity(raw), 'London', `Expected "${raw}" -> "London"`);
  }

  const dcVariants = [
    'Washington',
    'Washington, DC',
    'Washington, D.C.',
    'Northern Virginia / Washington DC Metro Area -',
  ];
  for (const raw of dcVariants) {
    assert.equal(normalizeCity(raw), 'Washington', `Expected "${raw}" -> "Washington"`);
  }
});

test('normalizeCity unwraps corporate ATS office codes and work-mode affixes', () => {
  assert.equal(normalizeCity('PL-Warsaw-Lixa C'), 'Warsaw');
  assert.equal(normalizeCity('DE-Berlin-Trion Building'), 'Berlin');
  assert.equal(normalizeCity('CH-Zurich-Observe'), 'Zurich');
  assert.equal(normalizeCity('CA-Ontario-Toronto'), 'Toronto');
  assert.equal(normalizeCity('US-CA-Menlo Park'), 'Menlo Park');
  assert.equal(normalizeCity('US-GA-Atlanta'), 'Atlanta');
  assert.equal(normalizeCity('US-WA-Bellevue'), 'Bellevue');
  assert.equal(normalizeCity('Fins Only-DE-Munich-MSO'), 'Munich');
  assert.equal(normalizeCity('Amsterdam (HQ)'), 'Amsterdam');
  assert.equal(normalizeCity('Amsterdam - Hybrid'), 'Amsterdam');
  assert.equal(normalizeCity('Amsterdam, North Holland, Netherlands'), 'Amsterdam');
  assert.equal(normalizeCity('Aarhus, Central Denmark Region, Denmark'), 'Aarhus');
  assert.equal(normalizeCity('Mountain View, California, United States'), 'Mountain View');
  assert.equal(normalizeCity('Vancouver, British Columbia, Canada'), 'Vancouver');
  assert.equal(normalizeCity('Toronto, ON, CA'), 'Toronto');
  assert.equal(normalizeCity('Bellevue, Washington'), 'Bellevue');
  assert.equal(normalizeCity('Palo Alto, CA'), 'Palo Alto');
  assert.equal(normalizeCity('Pittsburgh, PA'), 'Pittsburgh');
  assert.equal(normalizeCity('Sydney,  Australia'), 'Sydney');
  assert.equal(normalizeCity('Zurich, CH'), 'Zurich');
  assert.equal(normalizeCity('Dublin, IE'), 'Dublin');
  assert.equal(normalizeCity('Hong Kong, Hong Kong'), 'Hong Kong');
});

test('normalizeCity unifies remote strings, local spellings, Russian cities, and rejects raw street addresses', () => {
  const remoteVariants = [
    'Remote',
    'Remote job',
    'REMOTE, ALMOST ANYWHERE',
    'Remote, US',
    'Remote (EU)',
    'Remote (Global)',
    'Homeoffice',
    'Удалённо (РФ)',
    'Удаленно',
  ];
  for (const raw of remoteVariants) {
    assert.equal(normalizeCity(raw), REMOTE_CITY_LABEL, `Expected "${raw}" -> "${REMOTE_CITY_LABEL}"`);
  }

  assert.equal(normalizeCity('In-Office'), UNKNOWN_CITY_LABEL);
  assert.equal(normalizeCity('Münsterstraße 5-15'), UNKNOWN_CITY_LABEL);
  assert.equal(normalizeCity('Münsterstraße 5, Dortmund'), 'Dortmund');
  assert.equal(normalizeCity('10115 Berlin'), 'Berlin');

  // Local spellings & diacritics unified
  assert.equal(normalizeCity('Den Haag'), 'The Hague');
  assert.equal(normalizeCity('München'), 'Munich');
  assert.equal(normalizeCity('Frankfurt am Main'), 'Frankfurt');
  assert.equal(normalizeCity('Sao Paulo'), 'São Paulo');
  assert.equal(normalizeCity('São Paulo, São Paulo, Brazil'), 'São Paulo');

  // Russian / CIS canonical names preserved
  assert.equal(normalizeCity('Москва'), 'Москва');
  assert.equal(normalizeCity('Москва / РФ'), 'Москва');
  assert.equal(normalizeCity('Moscow'), 'Москва');
  assert.equal(normalizeCity('Санкт-Петербург'), 'Санкт-Петербург');
  assert.equal(normalizeCity('СПб'), 'Санкт-Петербург');
  assert.equal(normalizeCity('Saint Petersburg'), 'Санкт-Петербург');
  assert.equal(normalizeCity('Нижний Новгород'), 'Нижний Новгород');
  assert.equal(normalizeCity('Ростов-на-Дону'), 'Ростов-на-Дону');
});

test('normalizeCity and extractCityFilterTokens handle multi-city hubs cleanly', () => {
  assert.equal(normalizeCity('San Francisco, CA • New York, NY'), 'San Francisco / New York');
  assert.deepEqual(extractCityFilterTokens('San Francisco, CA • New York, NY'), [
    'San Francisco',
    'New York',
  ]);

  assert.equal(
    normalizeCity('San Francisco, New York City, Seattle'),
    'San Francisco / New York / Seattle'
  );
  assert.deepEqual(extractCityFilterTokens('San Francisco, New York City, Seattle'), [
    'San Francisco',
    'New York',
    'Seattle',
  ]);

  assert.equal(normalizeCity('Seattle, San Francisco'), 'Seattle / San Francisco');
  assert.equal(normalizeCity('Sheffield / London'), 'Sheffield / London');
  assert.deepEqual(extractCityFilterTokens('Sheffield / London'), ['Sheffield', 'London']);

  assert.deepEqual(extractCityFilterTokens('In-Office'), []);
  assert.deepEqual(extractCityFilterTokens('Münsterstraße 12'), []);
});

test('filterAndSortInternships matches normalized and multi-city entries by atomic city', async () => {
  const { filterAndSortInternships } = await import('./internshipFilters.ts');
  const makeItem = (id: string, city: string) => ({
    id,
    externalId: id,
    company: `Co-${id}`,
    title: 'Software Engineer Intern',
    direction: 'Backend' as const,
    grade: 'intern' as const,
    market: 'global' as const,
    city,
    workFormat: 'Гибрид' as const,
    salaryText: 'По итогам',
    salaryFrom: null,
    salaryTo: null,
    deadline: '2026-12-20',
    deadlineIsExact: true,
    publishedAt: '2026-11-15',
    sourceUrl: 'https://example.com/job',
    sourceName: 'Greenhouse',
    sourceType: 'greenhouse' as const,
    requirements: '',
    applicationStatus: 'not_applied' as const,
    notes: '',
    isStarred: false,
    parsedAt: '2026-11-19T12:00:00Z',
  });

  const items = [
    makeItem('1', 'New York, New York, United States'),
    makeItem('2', 'San Francisco, CA • New York, NY'),
    makeItem('3', 'Paris HQ'),
    makeItem('4', 'PL-Warsaw-Lixa C'),
  ];

  const baseFilters = {
    search: '',
    company: 'all',
    city: 'New York',
    market: 'all' as const,
    direction: 'all' as const,
    workFormat: 'all' as const,
    grade: 'all' as const,
    backendMlOnly: false,
    quickFilter: 'all' as const,
    hideExpired: false,
    pinNewFirst: false,
  };

  const nyMatches = filterAndSortInternships(
    items,
    baseFilters,
    { field: 'city', order: 'asc' },
    new Date('2026-11-19T12:00:00Z')
  );
  assert.deepEqual(
    nyMatches.map((i) => i.id),
    ['1', '2']
  );

  const warsawMatches = filterAndSortInternships(
    items,
    { ...baseFilters, city: 'Warsaw' },
    { field: 'city', order: 'asc' },
    new Date('2026-11-19T12:00:00Z')
  );
  assert.deepEqual(
    warsawMatches.map((i) => i.id),
    ['4']
  );
});

