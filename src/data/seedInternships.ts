import type { SourcePreset } from '../types/internship.ts';

export interface RfHhEmployer {
  id: string;
  name: string;
}

export interface RfDirectPortal {
  url: string;
  fallbackCompany: string;
}

export interface GlobalAtsBoard {
  slug: string;
  company: string;
}

export const RF_HH_EMPLOYERS: RfHhEmployer[] = [
  { id: '1740', name: 'Яндекс' },
  { id: '78638', name: 'Т-Банк' },
  { id: '15478', name: 'VK' },
  { id: '3529', name: 'Сбер' },
  { id: '2180', name: 'Ozon' },
  { id: '84585', name: 'Авито' },
  { id: '3776', name: 'МТС' },
  { id: '80', name: 'Альфа-Банк' },
  { id: '1057', name: 'Лаборатория Касперского' },
  { id: '41862', name: 'СКБ Контур' },
  { id: '633069', name: 'Selectel' },
  { id: '26624', name: 'Positive Technologies' },
  { id: '4181', name: 'ВТБ' },
  { id: '87021', name: 'Wildberries' },
  { id: '3388', name: 'Газпромбанк' },
  { id: '39305', name: 'Газпром нефть' },
  { id: '3809', name: 'СИБУР Диджитал' },
  { id: '2748', name: 'Ростелеком' },
  { id: '4233', name: 'X5 Tech' },
  { id: '780654', name: 'Lamoda Tech' },
  { id: '1429999', name: 'Циан' },
  { id: '4023', name: 'Райффайзенбанк' },
  { id: '2324020', name: 'Точка Банк' },
  { id: '1993194', name: 'YADRO' },
  { id: '4649269', name: 'Холдинг Т1' },
  { id: '2987', name: 'КРОК' },
  { id: '64174', name: '2ГИС' },
  { id: '3127', name: 'МегаФон' },
  { id: '4934', name: 'Билайн' },
  { id: '4219', name: 'T2' },
  { id: '197135', name: 'Лига Цифровой Экономики' },
];

export const RF_DIRECT_PORTALS: RfDirectPortal[] = [
  { url: 'https://yandex.ru/yaintern/', fallbackCompany: 'Яндекс' },
  { url: 'https://education.tbank.ru/start/', fallbackCompany: 'Т-Банк' },
  { url: 'https://internship.vk.company/internship', fallbackCompany: 'VK' },
  { url: 'https://sberstudent.sberclass.ru/', fallbackCompany: 'Сбер' },
  { url: 'https://job.ozon.ru/internship/', fallbackCompany: 'Ozon' },
  { url: 'https://start.avito.ru/', fallbackCompany: 'Авито' },
  { url: 'https://job.mts.ru/programs/internship', fallbackCompany: 'МТС' },
  { url: 'https://alfabank.ru/alfa-future/', fallbackCompany: 'Альфа-Банк' },
  { url: 'https://careers.kaspersky.ru/safeboard/', fallbackCompany: 'Лаборатория Касперского' },
  { url: 'https://kontur.ru/education/programs/intern', fallbackCompany: 'СКБ Контур' },
  { url: 'https://selectel.ru/careers/internships/', fallbackCompany: 'Selectel' },
  { url: 'https://ptsecurity.com/ru-ru/about/careers/', fallbackCompany: 'Positive Technologies' },
  { url: 'https://vtbcareer.com/programs/vtb-yunior/', fallbackCompany: 'ВТБ' },
  { url: 'https://career.rwb.ru/', fallbackCompany: 'Wildberries' },
  { url: 'https://www.gazprombank.ru/career/students/', fallbackCompany: 'Газпромбанк' },
  { url: 'https://career.sibur.ru/students/', fallbackCompany: 'СИБУР Диджитал' },
  { url: 'https://x5.tech/career', fallbackCompany: 'X5 Tech' },
  { url: 'https://tech.lamoda.ru/', fallbackCompany: 'Lamoda Tech' },
  { url: 'https://career.cian.ru/', fallbackCompany: 'Циан' },
  { url: 'https://career.raiffeisen.ru/students/', fallbackCompany: 'Райффайзенбанк' },
  { url: 'https://tochka.com/hr/', fallbackCompany: 'Точка Банк' },
  { url: 'https://careers.yadro.com/students/', fallbackCompany: 'YADRO' },
  { url: 'https://cloud.ru/career', fallbackCompany: 'Cloud.ru' },
  { url: 'https://t1.ru/career/', fallbackCompany: 'Холдинг Т1' },
];

export const GLOBAL_GREENHOUSE_BOARDS: GlobalAtsBoard[] = [
  { slug: 'stripe', company: 'Stripe' },
  { slug: 'databricks', company: 'Databricks' },
  { slug: 'anthropic', company: 'Anthropic' },
  { slug: 'cloudflare', company: 'Cloudflare' },
  { slug: 'scaleai', company: 'Scale AI' },
  { slug: 'coinbase', company: 'Coinbase' },
  { slug: 'airbnb', company: 'Airbnb' },
  { slug: 'duolingo', company: 'Duolingo' },
  { slug: 'mongodb', company: 'MongoDB' },
  { slug: 'adyen', company: 'Adyen' },
  { slug: 'datadog', company: 'Datadog' },
  { slug: 'figma', company: 'Figma' },
  { slug: 'brex', company: 'Brex' },
  { slug: 'lyft', company: 'Lyft' },
  { slug: 'pinterest', company: 'Pinterest' },
  { slug: 'robinhood', company: 'Robinhood' },
  { slug: 'roblox', company: 'Roblox' },
  { slug: 'waymo', company: 'Waymo' },
  { slug: 'janestreet', company: 'Jane Street' },
  { slug: 'optiverus', company: 'Optiver' },
  { slug: 'imc', company: 'IMC Trading' },
  { slug: 'discord', company: 'Discord' },
];

export const GLOBAL_ASHBY_BOARDS: GlobalAtsBoard[] = [
  { slug: 'openai', company: 'OpenAI' },
  { slug: 'perplexity', company: 'Perplexity' },
  { slug: 'cohere', company: 'Cohere' },
  { slug: 'notion', company: 'Notion' },
  { slug: 'snowflake', company: 'Snowflake' },
  { slug: 'ramp', company: 'Ramp' },
  { slug: 'harvey', company: 'Harvey' },
  { slug: 'linear', company: 'Linear' },
  { slug: 'anysphere', company: 'Cursor (Anysphere)' },
  { slug: 'elevenlabs', company: 'ElevenLabs' },
];

export const GLOBAL_LEVER_BOARDS: GlobalAtsBoard[] = [
  { slug: 'palantir', company: 'Palantir' },
  { slug: 'zoox', company: 'Zoox' },
];

export const HNHIRING_TECH_SLUGS: string[] = [
  'python',
  'go',
  'rust',
  'machine-learning',
  'ai',
  'backend',
];

export const DEFAULT_SOURCE_PRESETS: SourcePreset[] = [
  {
    id: 'hh_top_rf',
    name: `HeadHunter: ${RF_HH_EMPLOYERS.length} компания РФ`,
    type: 'hh_employers',
    description:
      'Публичный API hh.ru по крупнейшим IT-работодателям РФ (Яндекс, Т-Банк, VK, Сбер, Ozon, Авито и др.).',
    targetUrl: 'https://api.hh.ru/vacancies',
    enabled: true,
    companiesCount: RF_HH_EMPLOYERS.length,
  },
  {
    id: 'hh_general_it',
    name: 'HeadHunter: все IT-стажировки РФ',
    type: 'hh_search',
    description: 'Общий поиск по открытым IT-стажировкам в России через api.hh.ru.',
    targetUrl: 'https://hh.ru/search/vacancy?text=%D1%81%D1%82%D0%B0%D0%B6%D0%B5%D1%80',
    enabled: false,
    companiesCount: 100,
  },
  {
    id: 'habr_career',
    name: 'Хабр Карьера: стажировки (РФ)',
    type: 'habr_career',
    description: 'Официальный раздел стажировок (qid=1) на career.habr.com.',
    targetUrl: 'https://career.habr.com/vacancies?qid=1&type=all',
    enabled: true,
    companiesCount: 40,
  },
  {
    id: 'habr_junior_backend_ml',
    name: 'Хабр Карьера: Junior Backend и ML (РФ)',
    type: 'habr_junior',
    description: 'Актуальные Junior-позиции (qid=3) по Backend, Python и Machine Learning на career.habr.com.',
    targetUrl: 'https://career.habr.com/vacancies?qid=3&q=backend&type=all',
    enabled: true,
    companiesCount: 40,
  },
  {
    id: 'rf_portals',
    name: `Карьерные порталы РФ (${RF_DIRECT_PORTALS.length} компании)`,
    type: 'company_portals',
    description: 'Прямой разбор карьерных страниц российских IT-компаний (JSON-LD и HTML).',
    targetUrl: 'https://yandex.ru/yaintern/',
    enabled: false,
    companiesCount: RF_DIRECT_PORTALS.length,
  },
  {
    id: 'greenhouse_global',
    name: `Greenhouse ATS (${GLOBAL_GREENHOUSE_BOARDS.length} компании)`,
    type: 'greenhouse_global',
    description:
      'Публичные API-доски Stripe, Databricks, Anthropic, Cloudflare, Scale AI, Coinbase, Airbnb, Jane Street и др.',
    targetUrl: 'https://boards-api.greenhouse.io/v1/boards/stripe/jobs',
    enabled: true,
    companiesCount: GLOBAL_GREENHOUSE_BOARDS.length,
  },
  {
    id: 'ashby_global',
    name: `Ashby ATS (${GLOBAL_ASHBY_BOARDS.length} компаний)`,
    type: 'ashby_global',
    description:
      'Публичные API-доски OpenAI, Perplexity, Cohere, Notion, Snowflake, Ramp, Harvey, Linear, Cursor и ElevenLabs.',
    targetUrl: 'https://api.ashbyhq.com/posting-api/job-board/openai',
    enabled: true,
    companiesCount: GLOBAL_ASHBY_BOARDS.length,
  },
  {
    id: 'lever_global',
    name: 'Lever ATS (Palantir, Zoox)',
    type: 'lever_global',
    description: 'Публичные API-доски Intern / New Grad вакансий Palantir и Zoox.',
    targetUrl: 'https://api.lever.co/v0/postings/palantir?mode=json',
    enabled: true,
    companiesCount: GLOBAL_LEVER_BOARDS.length,
  },
  {
    id: 'arbeitnow_eu',
    name: 'Arbeitnow (Европа)',
    type: 'arbeitnow_eu',
    description: 'Европейские Intern, Working Student и Junior-позиции через публичный API Arbeitnow.',
    targetUrl: 'https://www.arbeitnow.com/api/job-board-api',
    enabled: true,
    companiesCount: 25,
  },
  {
    id: 'hnhiring_tech',
    name: 'HN Hiring (Hacker News)',
    type: 'hnhiring_tech',
    description: 'Стажировки и Junior-роли из тредов Hacker News Who is Hiring по Python, Go, Rust, ML и AI.',
    targetUrl: 'https://hnhiring.com/technologies/python',
    enabled: true,
    companiesCount: HNHIRING_TECH_SLUGS.length,
  },
  {
    id: 'amodo_careers',
    name: 'Amodo Design (UK)',
    type: 'amodo_careers',
    description: 'Прямой парсинг открытых Graduate / Junior ролей на amododesign.com/careers/.',
    targetUrl: 'https://amododesign.com/careers/',
    enabled: true,
    companiesCount: 1,
  },
  {
    id: 'bigtech_direct',
    name: 'Amazon и Netflix (прямые порталы)',
    type: 'bigtech_direct',
    description: 'Прямой сбор Intern / New Grad ролей через официальные порталы Amazon Jobs и Netflix Careers.',
    targetUrl: 'https://explore.jobs.netflix.net/careers',
    enabled: true,
    companiesCount: 2,
  },
];
