import type { MarketRegion } from '../types/internship.ts';

/**
 * Pure city normalization helpers so vacancies from heterogeneous sources
 * (Greenhouse, Ashby, Lever, Arbeitnow, HN Hiring, Amazon, Netflix, HH, Habr)
 * share uniform, deduplicated canonical city names.
 */

export const REMOTE_CITY_LABEL = 'Удалённо';
export const UNKNOWN_CITY_LABEL = 'Не указан';

const ISO_COUNTRY_CODES = new Set([
  'US', 'CA', 'UK', 'GB', 'DE', 'FR', 'NL', 'PL', 'CH', 'IE', 'ES', 'IT',
  'SE', 'DK', 'NO', 'FI', 'AT', 'BE', 'AU', 'NZ', 'SG', 'JP', 'KR', 'IN',
  'BR', 'IL', 'MX', 'CZ', 'PT', 'RO', 'RU', 'AE', 'ZA', 'HK', 'TW', 'CN',
  'EU', 'UA', 'BY', 'KZ', 'AM', 'GE', 'RS', 'HU', 'BG', 'HR', 'SK', 'SI',
  'GR', 'TR', 'AR', 'CL', 'CO', 'LU', 'EE', 'LV', 'LT',
]);

const STATE_AND_PROVINCE_CODES = new Set([
  // US states + DC
  'al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'de', 'dc', 'fl', 'ga', 'hi',
  'id', 'il', 'in', 'ia', 'ks', 'ky', 'la', 'me', 'md', 'ma', 'mi', 'mn',
  'ms', 'mo', 'mt', 'ne', 'nv', 'nh', 'nj', 'nm', 'ny', 'nc', 'nd', 'oh',
  'ok', 'or', 'pa', 'ri', 'sc', 'sd', 'tn', 'tx', 'ut', 'vt', 'va', 'wa',
  'wv', 'wi', 'wy',
  // Canadian provinces/territories
  'ab', 'bc', 'mb', 'nb', 'nl', 'ns', 'nt', 'nu', 'on', 'pe', 'qc', 'sk', 'yt',
  // Australian states
  'nsw', 'vic', 'qld', 'sa', 'tas', 'act',
  // Common 2/3-letter country codes (lowercase)
  'us', 'usa', 'uk', 'gb', 'gbr', 'can', 'deu', 'fra', 'nld', 'irl', 'ie',
  'ch', 'che', 'pol', 'pl', 'esp', 'es', 'ita', 'it', 'swe', 'se', 'dnk',
  'dk', 'nor', 'no', 'fin', 'fi', 'aut', 'at', 'bel', 'be', 'aus', 'au',
  'nz', 'nzl', 'jpn', 'jp', 'kor', 'kr', 'sgp', 'sg', 'chn', 'cn', 'ind',
  'isr', 'bra', 'br', 'mex', 'mx', 'zaf', 'za', 'uae', 'ae', 'rus', 'ru',
  'eu', 'emea', 'apac', 'latam', 'namer', 'amer',
]);

const ADMINISTRATIVE_REGIONS = new Set([
  // US states (full names)
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado',
  'connecticut', 'delaware', 'district of columbia', 'florida', 'georgia',
  'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky',
  'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota',
  'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire',
  'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota',
  'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode island',
  'south carolina', 'south dakota', 'tennessee', 'texas', 'utah', 'vermont',
  'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming',
  // Canadian provinces
  'alberta', 'british columbia', 'manitoba', 'new brunswick',
  'newfoundland and labrador', 'nova scotia', 'ontario', 'prince edward island',
  'quebec', 'québec', 'saskatchewan',
  // UK constituent countries / regions
  'england', 'scotland', 'wales', 'northern ireland', 'greater london',
  // Countries
  'united states', 'united states of america', 'united kingdom', 'great britain',
  'canada', 'germany', 'deutschland', 'france', 'netherlands', 'the netherlands',
  'nederland', 'ireland', 'switzerland', 'schweiz', 'suisse', 'poland', 'polska',
  'spain', 'españa', 'italy', 'italia', 'sweden', 'sverige', 'denmark', 'danmark',
  'norway', 'norge', 'finland', 'suomi', 'austria', 'österreich', 'belgium',
  'belgique', 'belgië', 'czech republic', 'czechia', 'portugal', 'serbia',
  'romania', 'hungary', 'bulgaria', 'croatia', 'slovakia', 'slovenia', 'greece',
  'turkey', 'türkiye', 'australia', 'new zealand', 'japan', 'south korea',
  'korea', 'china', 'india', 'israel', 'brazil', 'brasil', 'mexico', 'méxico',
  'argentina', 'chile', 'colombia', 'south africa', 'united arab emirates',
  'russia', 'russian federation', 'россия', 'рф', 'беларусь', 'казахстан',
  'армения', 'грузия', 'узбекистан', 'украина', 'кипр', 'cyprus', 'estonia',
  'latvia', 'lithuania', 'iceland',
  // European & global regions / states
  'north holland', 'south holland', 'noord-holland', 'zuid-holland',
  'central denmark region', 'capital region of denmark', 'region hovedstaden',
  'bavaria', 'bayern', 'hesse', 'hessen', 'baden-württemberg', 'baden-wuerttemberg',
  'nordrhein-westfalen', 'north rhine-westphalia', 'nrw', 'saxony', 'sachsen',
  'lower saxony', 'niedersachsen', 'brandenburg', 'hamburg state',
  'île-de-france', 'ile-de-france', 'auvergne-rhône-alpes', 'occitanie',
  'lombardy', 'lombardia', 'piedmont', 'piemonte', 'lazio', 'catalonia',
  'catalunya', 'community of madrid', 'comunidad de madrid', 'county dublin',
  'new south wales', 'victoria', 'queensland', 'western australia',
  'são paulo', 'sao paulo', 'guangdong', 'karnataka', 'maharashtra', 'telangana',
  'europe', 'european union', 'north america', 'south america', 'latin america',
  'global', 'worldwide', 'international', 'anywhere', 'almost anywhere',
]);

// Broad regions accepted ONLY when the entire location has no specific city
const STANDALONE_REGION_ALIASES: Record<string, string> = {
  global: 'Global',
  worldwide: 'Global',
  international: 'Global',
  europe: 'Europe',
  eu: 'Europe',
  'european union': 'Europe',
  emea: 'Europe',
  'north america': 'North America',
  namer: 'North America',
  us: 'United States',
  usa: 'United States',
  'united states': 'United States',
  'united states of america': 'United States',
  uk: 'United Kingdom',
  gb: 'United Kingdom',
  'united kingdom': 'United Kingdom',
  'great britain': 'United Kingdom',
  england: 'United Kingdom',
  germany: 'Germany',
  deutschland: 'Germany',
  france: 'France',
  canada: 'Canada',
  netherlands: 'Netherlands',
  'the netherlands': 'Netherlands',
  ireland: 'Ireland',
  switzerland: 'Switzerland',
  poland: 'Poland',
  spain: 'Spain',
  italy: 'Italy',
  sweden: 'Sweden',
  denmark: 'Denmark',
  australia: 'Australia',
  india: 'India',
  japan: 'Japan',
  china: 'China',
  brazil: 'Brazil',
  mexico: 'Mexico',
  israel: 'Israel',
  россия: 'Россия',
  рф: 'Россия',
  russia: 'Россия',
  'russian federation': 'Россия',
};

// Map of lowercase alias -> uniform canonical city name
const CITY_ALIASES: Record<string, string> = {
  // Russia & CIS (Russian canonical form)
  москва: 'Москва',
  мск: 'Москва',
  moscow: 'Москва',
  'санкт-петербург': 'Санкт-Петербург',
  'санкт петербург': 'Санкт-Петербург',
  спб: 'Санкт-Петербург',
  питер: 'Санкт-Петербург',
  'с.-петербург': 'Санкт-Петербург',
  'saint petersburg': 'Санкт-Петербург',
  'st. petersburg': 'Санкт-Петербург',
  'st petersburg': 'Санкт-Петербург',
  'sankt-peterburg': 'Санкт-Петербург',
  екатеринбург: 'Екатеринбург',
  екб: 'Екатеринбург',
  yekaterinburg: 'Екатеринбург',
  ekaterinburg: 'Екатеринбург',
  'нижний новгород': 'Нижний Новгород',
  'н. новгород': 'Нижний Новгород',
  'nizhny novgorod': 'Нижний Новгород',
  новосибирск: 'Новосибирск',
  novosibirsk: 'Новосибирск',
  казань: 'Казань',
  kazan: 'Казань',
  'ростов-на-дону': 'Ростов-на-Дону',
  'rostov-on-don': 'Ростов-на-Дону',
  самара: 'Самара',
  samara: 'Самара',
  краснодар: 'Краснодар',
  krasnodar: 'Краснодар',
  воронеж: 'Воронеж',
  voronezh: 'Воронеж',
  пермь: 'Пермь',
  perm: 'Пермь',
  уфа: 'Уфа',
  ufa: 'Уфа',
  омск: 'Омск',
  omsk: 'Омск',
  челябинск: 'Челябинск',
  chelyabinsk: 'Челябинск',
  томск: 'Томск',
  tomsk: 'Томск',
  калининград: 'Калининград',
  kaliningrad: 'Калининград',
  сочи: 'Сочи',
  sochi: 'Сочи',
  иннополис: 'Иннополис',
  innopolis: 'Иннополис',
  брянск: 'Брянск',
  ульяновск: 'Ульяновск',
  ярославль: 'Ярославль',
  красноярск: 'Красноярск',
  саратов: 'Саратов',
  тюмень: 'Тюмень',
  владивосток: 'Владивосток',
  иркутск: 'Иркутск',
  барнаул: 'Барнаул',
  ижевск: 'Ижевск',
  волгоград: 'Волгоград',
  ереван: 'Ереван',
  yerevan: 'Ереван',
  минск: 'Минск',
  minsk: 'Минск',
  алматы: 'Алматы',
  almaty: 'Алматы',
  астана: 'Астана',
  astana: 'Астана',
  тбилиси: 'Тбилиси',
  tbilisi: 'Тбилиси',
  ташкент: 'Ташкент',
  tashkent: 'Ташкент',

  // US & Canada
  'new york': 'New York',
  'new york city': 'New York',
  nyc: 'New York',
  'new york metro': 'New York',
  'new york metro area': 'New York',
  manhattan: 'New York',
  brooklyn: 'New York',
  'нью-йорк': 'New York',
  'san francisco': 'San Francisco',
  'san francisco bay area': 'San Francisco',
  'sf bay area': 'San Francisco',
  'bay area': 'San Francisco',
  sf: 'San Francisco',
  's.f.': 'San Francisco',
  'сан-франциско': 'San Francisco',
  seattle: 'Seattle',
  сиэтл: 'Seattle',
  bellevue: 'Bellevue',
  redmond: 'Redmond',
  'mountain view': 'Mountain View',
  'palo alto': 'Palo Alto',
  'menlo park': 'Menlo Park',
  'san mateo': 'San Mateo',
  'san jose': 'San Jose',
  'santa clara': 'Santa Clara',
  sunnyvale: 'Sunnyvale',
  cupertino: 'Cupertino',
  'redwood city': 'Redwood City',
  'foster city': 'Foster City',
  'los gatos': 'Los Gatos',
  'south san francisco': 'South San Francisco',
  'los angeles': 'Los Angeles',
  'los angeles metro': 'Los Angeles',
  la: 'Los Angeles',
  'лос-анджелес': 'Los Angeles',
  'san diego': 'San Diego',
  austin: 'Austin',
  остин: 'Austin',
  dallas: 'Dallas',
  houston: 'Houston',
  boston: 'Boston',
  бостон: 'Boston',
  cambridge: 'Cambridge',
  chicago: 'Chicago',
  чикаго: 'Chicago',
  washington: 'Washington',
  'washington dc': 'Washington',
  'washington d.c.': 'Washington',
  'washington, dc': 'Washington',
  'washington, d.c.': 'Washington',
  'washington dc metro': 'Washington',
  'washington dc metro area': 'Washington',
  'washington metro': 'Washington',
  'washington metro area': 'Washington',
  'northern virginia': 'Washington',
  nova: 'Washington',
  dc: 'Washington',
  'd.c.': 'Washington',
  вашингтон: 'Washington',
  denver: 'Denver',
  boulder: 'Boulder',
  atlanta: 'Atlanta',
  miami: 'Miami',
  detroit: 'Detroit',
  pittsburgh: 'Pittsburgh',
  philadelphia: 'Philadelphia',
  phoenix: 'Phoenix',
  tempe: 'Tempe',
  minneapolis: 'Minneapolis',
  portland: 'Portland',
  'salt lake city': 'Salt Lake City',
  raleigh: 'Raleigh',
  durham: 'Durham',
  charlotte: 'Charlotte',
  honolulu: 'Honolulu',
  'north reading': 'North Reading',
  toronto: 'Toronto',
  'greater toronto area': 'Toronto',
  торонто: 'Toronto',
  vancouver: 'Vancouver',
  ванкувер: 'Vancouver',
  montreal: 'Montreal',
  montréal: 'Montreal',
  монреаль: 'Montreal',
  ottawa: 'Ottawa',
  waterloo: 'Waterloo',
  calgary: 'Calgary',
  longueuil: 'Longueuil',
  'mexico city': 'Mexico City',
  'ciudad de méxico': 'Mexico City',
  'ciudad de mexico': 'Mexico City',
  cdmx: 'Mexico City',
  мехико: 'Mexico City',

  // UK & Ireland
  london: 'London',
  'city of london': 'London',
  'greater london': 'London',
  лондон: 'London',
  sheffield: 'Sheffield',
  manchester: 'Manchester',
  edinburgh: 'Edinburgh',
  bristol: 'Bristol',
  oxford: 'Oxford',
  birmingham: 'Birmingham',
  glasgow: 'Glasgow',
  leeds: 'Leeds',
  belfast: 'Belfast',
  peterborough: 'Peterborough',
  dublin: 'Dublin',
  дублин: 'Dublin',
  cork: 'Cork',

  // Western & Central Europe
  paris: 'Paris',
  'paris la défense': 'Paris',
  'paris la defense': 'Paris',
  'la défense': 'Paris',
  'la defense': 'Paris',
  париж: 'Paris',
  lyon: 'Lyon',
  toulouse: 'Toulouse',
  nantes: 'Nantes',
  bordeaux: 'Bordeaux',
  lille: 'Lille',
  marseille: 'Marseille',
  nice: 'Nice',
  berlin: 'Berlin',
  берлин: 'Berlin',
  munich: 'Munich',
  münchen: 'Munich',
  muenchen: 'Munich',
  мюнхен: 'Munich',
  hamburg: 'Hamburg',
  гамбург: 'Hamburg',
  frankfurt: 'Frankfurt',
  'frankfurt am main': 'Frankfurt',
  'frankfurt/main': 'Frankfurt',
  'frankfurt a.m.': 'Frankfurt',
  франкфурт: 'Frankfurt',
  cologne: 'Cologne',
  köln: 'Cologne',
  koeln: 'Cologne',
  кёльн: 'Cologne',
  düsseldorf: 'Düsseldorf',
  dusseldorf: 'Düsseldorf',
  duesseldorf: 'Düsseldorf',
  дюссельдорф: 'Düsseldorf',
  stuttgart: 'Stuttgart',
  штутгарт: 'Stuttgart',
  nuremberg: 'Nuremberg',
  nürnberg: 'Nuremberg',
  nuernberg: 'Nuremberg',
  нюрнберг: 'Nuremberg',
  hanover: 'Hanover',
  hannover: 'Hanover',
  ганновер: 'Hanover',
  leipzig: 'Leipzig',
  лейпциг: 'Leipzig',
  dresden: 'Dresden',
  дрезден: 'Dresden',
  dortmund: 'Dortmund',
  essen: 'Essen',
  bremen: 'Bremen',
  karlsruhe: 'Karlsruhe',
  aachen: 'Aachen',
  mannheim: 'Mannheim',
  freiburg: 'Freiburg',
  'freiburg im breisgau': 'Freiburg',
  bonn: 'Bonn',
  augsburg: 'Augsburg',
  potsdam: 'Potsdam',
  regensburg: 'Regensburg',
  rostock: 'Rostock',
  münster: 'Münster',
  muenster: 'Münster',
  würzburg: 'Würzburg',
  wurzburg: 'Würzburg',
  amsterdam: 'Amsterdam',
  амстердам: 'Amsterdam',
  rotterdam: 'Rotterdam',
  utrecht: 'Utrecht',
  eindhoven: 'Eindhoven',
  'the hague': 'The Hague',
  'den haag': 'The Hague',
  "'s-gravenhage": 'The Hague',
  гаага: 'The Hague',
  brussels: 'Brussels',
  bruxelles: 'Brussels',
  brussel: 'Brussels',
  брюссель: 'Brussels',
  antwerp: 'Antwerp',
  antwerpen: 'Antwerp',
  ghent: 'Ghent',
  gent: 'Ghent',
  luxembourg: 'Luxembourg',
  'luxembourg city': 'Luxembourg',
  люксембург: 'Luxembourg',
  zurich: 'Zurich',
  zürich: 'Zurich',
  zuerich: 'Zurich',
  цюрих: 'Zurich',
  geneva: 'Geneva',
  genève: 'Geneva',
  geneve: 'Geneva',
  genf: 'Geneva',
  женева: 'Geneva',
  basel: 'Basel',
  bâle: 'Basel',
  базель: 'Basel',
  lausanne: 'Lausanne',
  bern: 'Bern',
  zug: 'Zug',
  vienna: 'Vienna',
  wien: 'Vienna',
  вена: 'Vienna',
  graz: 'Graz',
  linz: 'Linz',
  warsaw: 'Warsaw',
  warszawa: 'Warsaw',
  варшава: 'Warsaw',
  krakow: 'Krakow',
  kraków: 'Krakow',
  cracow: 'Krakow',
  краков: 'Krakow',
  gdansk: 'Gdansk',
  gdańsk: 'Gdansk',
  гданьск: 'Gdansk',
  wroclaw: 'Wroclaw',
  wrocław: 'Wroclaw',
  вроцлав: 'Wroclaw',
  poznan: 'Poznan',
  poznań: 'Poznan',
  познань: 'Poznan',
  prague: 'Prague',
  praha: 'Prague',
  прага: 'Prague',
  brno: 'Brno',
  budapest: 'Budapest',
  будапешт: 'Budapest',
  bucharest: 'Bucharest',
  bucurești: 'Bucharest',
  belgrade: 'Belgrade',
  beograd: 'Belgrade',
  белград: 'Belgrade',
  limassol: 'Limassol',
  лимасол: 'Limassol',
  лимассол: 'Limassol',
  madrid: 'Madrid',
  мадрид: 'Madrid',
  barcelona: 'Barcelona',
  барселона: 'Barcelona',
  valencia: 'Valencia',
  malaga: 'Malaga',
  málaga: 'Malaga',
  lisbon: 'Lisbon',
  lisboa: 'Lisbon',
  лиссабон: 'Lisbon',
  porto: 'Porto',
  milan: 'Milan',
  milano: 'Milan',
  милан: 'Milan',
  turin: 'Turin',
  torino: 'Turin',
  турин: 'Turin',
  rome: 'Rome',
  roma: 'Rome',
  рим: 'Rome',
  stockholm: 'Stockholm',
  стокгольм: 'Stockholm',
  gothenburg: 'Gothenburg',
  göteborg: 'Gothenburg',
  гётеборг: 'Gothenburg',
  malmö: 'Malmö',
  malmo: 'Malmö',
  copenhagen: 'Copenhagen',
  københavn: 'Copenhagen',
  копенгаген: 'Copenhagen',
  aarhus: 'Aarhus',
  århus: 'Aarhus',
  oslo: 'Oslo',
  осло: 'Oslo',
  helsinki: 'Helsinki',
  хельсинки: 'Helsinki',
  tallinn: 'Tallinn',
  таллин: 'Tallinn',
  riga: 'Riga',
  рига: 'Riga',
  vilnius: 'Vilnius',
  вильнюс: 'Vilnius',

  // APAC, LATAM, MEA
  singapore: 'Singapore',
  сингапур: 'Singapore',
  tokyo: 'Tokyo',
  токио: 'Tokyo',
  osaka: 'Osaka',
  seoul: 'Seoul',
  сеул: 'Seoul',
  'hong kong': 'Hong Kong',
  гонконг: 'Hong Kong',
  taipei: 'Taipei',
  shanghai: 'Shanghai',
  шанхай: 'Shanghai',
  beijing: 'Beijing',
  пекин: 'Beijing',
  shenzhen: 'Shenzhen',
  шэньчжэнь: 'Shenzhen',
  hangzhou: 'Hangzhou',
  sydney: 'Sydney',
  сидней: 'Sydney',
  melbourne: 'Melbourne',
  мельбурн: 'Melbourne',
  brisbane: 'Brisbane',
  auckland: 'Auckland',
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  бенгалуру: 'Bengaluru',
  hyderabad: 'Hyderabad',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  pune: 'Pune',
  chennai: 'Chennai',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  gurgaon: 'Gurugram',
  gurugram: 'Gurugram',
  noida: 'Noida',
  'tel aviv': 'Tel Aviv',
  'tel aviv-yafo': 'Tel Aviv',
  'tel-aviv': 'Tel Aviv',
  'тель-авив': 'Tel Aviv',
  haifa: 'Haifa',
  jerusalem: 'Jerusalem',
  dubai: 'Dubai',
  дубай: 'Dubai',
  'abu dhabi': 'Abu Dhabi',
  'cape town': 'Cape Town',
  кейптаун: 'Cape Town',
  johannesburg: 'Johannesburg',
  'são paulo': 'São Paulo',
  'sao paulo': 'São Paulo',
  'сан-паулу': 'São Paulo',
  'buenos aires': 'Buenos Aires',
  santiago: 'Santiago',
  bogota: 'Bogotá',
  bogotá: 'Bogotá',
};

const REMOTE_RE =
  /^(?:remote|remotely|remote[\s-]*(?:first|only|job|work|position|role)?|virtual[\s-]*first|work\s+from\s+home|wfh|home[\s-]*office|distributed|anywhere|almost\s+anywhere|удаленн(?:о|ая(?:\s+работа)?)|удалённ(?:о|ая(?:\s+работа)?)|удаленка|удалёнка)$/i;

const GENERIC_NON_CITY_RE =
  /^(?:in[\s-]*office|on[\s-]*site|onsite|hybrid|office|multiple(?:\s+locations?)?|various(?:\s+locations?)?|flexible|tbd|n\/a|none|не\s+указан(?:о)?|любой|—|-|\.+)$/i;

const STREET_ADDRESS_RE =
  /(?:straße|strasse|\bstr\.?\b|allee|platz|\bweg\b|\bring\b|\bgasse\b|\bchaussee\b|\bdamm\b|\bufer\b|\bstreet\b|\bst\.?\s+\d|\bavenue\b|\bave\.?\b|\bboulevard\b|\bblvd\.?\b|\broad\b|\brd\.?\b|\bdrive\b|\bdr\.?\b|\blane\b|\bsuite\b|\bste\.?\b|\bfloor\b|\bbuilding\b|\bbldg\.?\b|\bул\.?\b|\bулица\b|\bпр-т\b|\bпроспект\b|\bпер\.?\b|\bпереулок\b|\bшоссе\b|\bдом\b|\bд\.\s*\d)/i;

function isRemoteLike(token: string): boolean {
  const cleaned = token
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return false;
  if (REMOTE_RE.test(cleaned)) return true;
  if (/^(?:remote|home[\s-]*office|удаленн\w*|удалённ\w*)\b/i.test(cleaned)) {
    const rest = cleaned
      .replace(/^(?:remote|home[\s-]*office|удаленн\w*|удалённ\w*)\b/i, '')
      .replace(/^[\s,:\-–—/|]+/, '')
      .trim();
    if (!rest) return true;
    const restLower = rest.toLowerCase();
    if (
      REMOTE_RE.test(rest) ||
      STATE_AND_PROVINCE_CODES.has(restLower) ||
      ADMINISTRATIVE_REGIONS.has(restLower) ||
      restLower in STANDALONE_REGION_ALIASES ||
      /^(?:job|only|work|friendly|eligible|possible|anywhere|almost anywhere|first|based)$/i.test(
        restLower
      )
    ) {
      return true;
    }
  }
  return false;
}

function isStreetAddress(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  if (/^\d{1,6}\s+\S/.test(trimmed)) return true;
  if (STREET_ADDRESS_RE.test(trimmed)) return true;
  if (/\d+\s*[-–]\s*\d+/.test(trimmed) && !/\b\d{4}\b/.test(trimmed)) return true;
  return false;
}

function isAdministrativeRegionOrCode(token: string): boolean {
  const lower = token.trim().toLowerCase();
  if (!lower) return true;
  if (STATE_AND_PROVINCE_CODES.has(lower)) return true;
  if (ADMINISTRATIVE_REGIONS.has(lower)) return true;
  if (/\b(?:county|region|oblast|province|district|territory|canton|prefecture|область|край|республика|округ)\b/i.test(lower)) {
    return true;
  }
  return false;
}

/**
 * Extracts the city part from corporate ATS office codes such as:
 *   "PL-Warsaw-Lixa C" -> "Warsaw"
 *   "DE-Berlin-Trion Building" -> "Berlin"
 *   "CH-Zurich-Observe" -> "Zurich"
 *   "CA-Ontario-Toronto" -> "Toronto"
 *   "US-CA-Menlo Park" -> "Menlo Park"
 *   "Fins Only-DE-Munich-MSO" -> "Munich"
 */
function unwrapCorporateOfficeCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.includes('-')) return trimmed;

  const parts = trimmed.split('-').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return trimmed;

  // Locate an exact uppercase 2-letter ISO country code segment (index 0 or 1, e.g. "DE" or "Fins Only-DE")
  let ccIdx = -1;
  for (let i = 0; i <= Math.min(1, parts.length - 2); i++) {
    if (/^[A-Z]{2}$/.test(parts[i]) && ISO_COUNTRY_CODES.has(parts[i])) {
      ccIdx = i;
      break;
    }
  }
  if (ccIdx === -1) return trimmed;

  const afterCc = parts.slice(ccIdx + 1);
  if (afterCc.length === 0) return trimmed;

  // Pattern: CC-State/Province-City(-Building)? -> e.g. US-CA-Menlo Park, CA-Ontario-Toronto
  if (afterCc.length >= 2 && isAdministrativeRegionOrCode(afterCc[0])) {
    return afterCc[1];
  }
  // Pattern: CC-City-Building -> e.g. PL-Warsaw-Lixa C, DE-Berlin-Trion Building
  return afterCc[0];
}

function cleanSingleToken(raw: string): string {
  let s = unwrapCorporateOfficeCode(raw);

  // Normalize spaces and remove leading Russian city prefix "г."
  s = s.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^г\.\s*/i, '');

  // Strip leading work-mode prefixes like "Hybrid - New York" or "Onsite: Berlin"
  s = s.replace(
    /^(?:hybrid|onsite|on-site|in[\s-]*office|office|гибрид|офис)\s*[-–—:|]\s*/i,
    ''
  );

  // Strip parenthetical qualifiers like "(HQ)", "(Hybrid)", "(US)", "(Remote)", "(Office)"
  s = s.replace(
    /\s*\((?:hq|headquarters|hybrid|onsite|on-site|in[\s-]*office|office|remote|r&d|tech\s*hub|uk|us|usa|eu|рф|россия|global|emea|est|pst|cet|gmt[^)]*)\)/gi,
    ''
  );

  // Strip trailing work-mode / office / building / district qualifiers
  s = s.replace(
    /\s*(?:[-–—:|]\s*)?\b(?:hq|headquarters|office|campus|tech\s+hub|hub|hybrid|onsite|on-site|in[\s-]*office|metro\s+area|metropolitan\s+area|greater\s+area)\b$/gi,
    ''
  );

  // Strip trailing " - " or punctuation left behind
  s = s.replace(/^[\s,;:.\-–—/|•()]+|[\s,;:.\-–—/|•()]+$/g, '').trim();

  // Strip leading/trailing postal codes (e.g. "10115 Berlin" -> "Berlin", "Berlin 10115" -> "Berlin")
  s = s.replace(/^\d{4,6}\s+(?=[A-Za-zА-Яа-яЁё])/, '').trim();
  s = s.replace(/\s+\d{4,6}$/, '').trim();

  // Strip trailing " - Remote" / " - Hybrid" again after postal cleanup
  s = s.replace(/\s*[-–—]\s*(?:hybrid|onsite|on-site|remote|office|hq)$/i, '').trim();

  return s;
}

function lookupCityAlias(token: string): string | null {
  const lower = token.trim().toLowerCase();
  if (!lower) return null;
  return CITY_ALIASES[lower] ?? null;
}

function normalizeCityFragment(fragment: string): {
  cities: string[];
  hasRemote: boolean;
  fallbackRegion: string | null;
} {
  const cities: string[] = [];
  let hasRemote = false;
  let fallbackRegion: string | null = null;

  const trimmed = fragment.trim();
  if (!trimmed || GENERIC_NON_CITY_RE.test(trimmed)) {
    return { cities, hasRemote, fallbackRegion };
  }

  // Handle full-fragment remote check first (e.g. "Remote, US", "REMOTE, ALMOST ANYWHERE", "Remote job")
  if (isRemoteLike(trimmed)) {
    return { cities, hasRemote: true, fallbackRegion };
  }

  // Handle full-fragment alias before comma splitting (e.g. "Washington, DC", "New York, NY")
  const unwrapped = unwrapCorporateOfficeCode(trimmed);
  const directAlias = lookupCityAlias(unwrapped);
  if (directAlias) {
    return { cities: [directAlias], hasRemote, fallbackRegion };
  }

  const commaParts = unwrapped.split(',').map((p) => p.trim()).filter(Boolean);
  for (let i = 0; i < commaParts.length; i++) {
    const cleaned = cleanSingleToken(commaParts[i]);
    if (!cleaned || GENERIC_NON_CITY_RE.test(cleaned)) continue;

    if (isRemoteLike(cleaned)) {
      hasRemote = true;
      continue;
    }

    if (isStreetAddress(cleaned)) {
      continue;
    }

    const lower = cleaned.toLowerCase();

    // Check known city alias first:
    // - At index 0: always wins (e.g. "New York, New York", "Washington, DC", "São Paulo, Brazil")
    // - At index > 0: only treat as an additional city if it is NOT an administrative region/state
    //   (so "Bellevue, Washington" strips state Washington, whereas "Seattle, San Francisco" keeps both!)
    const alias = lookupCityAlias(cleaned);
    if (alias) {
      if (cities.length === 0 || !isAdministrativeRegionOrCode(cleaned)) {
        if (!cities.includes(alias)) cities.push(alias);
      }
      continue;
    }

    // Standalone country/region (remember as fallback if no actual city is found)
    if (lower in STANDALONE_REGION_ALIASES) {
      if (!fallbackRegion) fallbackRegion = STANDALONE_REGION_ALIASES[lower];
      continue;
    }

    if (isAdministrativeRegionOrCode(cleaned)) {
      continue;
    }

    // Unknown token: accept as the primary city only if we haven't found a city yet
    // (trailing unknown tokens after a city are usually districts/counties/sub-regions)
    if (cities.length === 0) {
      // Normalize ALL CAPS city names like "BERLIN" -> "Berlin"
      const formatted =
        cleaned.length > 3 && cleaned === cleaned.toUpperCase() && /[A-ZА-ЯЁ]/.test(cleaned)
          ? cleaned
              .toLowerCase()
              .replace(/(^|[\s-])([a-zа-яё])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase())
          : cleaned;
      cities.push(formatted);
    }
  }

  return { cities, hasRemote, fallbackRegion };
}

/**
 * Normalizes any raw location string into a clean, uniform canonical city name.
 * Multi-city hubs (e.g. "San Francisco, CA • New York, NY" or "Sheffield / London")
 * are deduplicated and joined with " / " (capped at 3 cities).
 */
export function normalizeCity(raw?: string | null, market?: MarketRegion): string {
  const input = (raw || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  if (!input) {
    return market === 'ru' ? 'Россия' : UNKNOWN_CITY_LABEL;
  }

  if (isRemoteLike(input)) {
    return REMOTE_CITY_LABEL;
  }
  if (GENERIC_NON_CITY_RE.test(input)) {
    return UNKNOWN_CITY_LABEL;
  }

  // Split explicit multi-location separators: "•", ";", "|", " / " (or "/" when not "N/A")
  const segments = input
    .split(/\s*(?:•|;|\||\/|\bor\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const collectedCities: string[] = [];
  let hasRemote = false;
  let fallbackRegion: string | null = null;

  for (const seg of segments) {
    const res = normalizeCityFragment(seg);
    for (const c of res.cities) {
      if (!collectedCities.includes(c)) {
        collectedCities.push(c);
      }
    }
    if (res.hasRemote) hasRemote = true;
    if (!fallbackRegion && res.fallbackRegion) fallbackRegion = res.fallbackRegion;
  }

  if (collectedCities.length > 0) {
    return collectedCities.slice(0, 3).join(' / ');
  }
  if (hasRemote) {
    return REMOTE_CITY_LABEL;
  }
  if (fallbackRegion) {
    return fallbackRegion;
  }
  return UNKNOWN_CITY_LABEL;
}

/**
 * Returns atomic canonical city names for filter dropdown population and matching.
 * Splits multi-city values ("Sheffield / London" -> ["Sheffield", "London"])
 * and omits the generic "Не указан" placeholder from the filter list.
 */
export function extractCityFilterTokens(raw?: string | null, market?: MarketRegion): string[] {
  const normalized = normalizeCity(raw, market);
  if (!normalized || normalized === UNKNOWN_CITY_LABEL) {
    return [];
  }
  return normalized
    .split(' / ')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== UNKNOWN_CITY_LABEL);
}
