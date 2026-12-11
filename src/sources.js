/**
 * Konfigurasjonsliste over eksterne driftsstatuskilder for IT i Trondheim kommune.
 *
 * Støttede kildetyper (`type`):
 * - "statuspage":       Atlassian Statuspage API v2 (`.../api/v2/summary.json`)
 * - "betterstack":      Better Stack JSON:API (`.../index.json`)
 * - "instatus":         Instatus JSON (`.../v3/summary.json`, valgfritt `componentsUrl`)
 * - "apple-status":     Apple System Status JSON/JSONP (`system_status_en_US.js`)
 * - "rss":              RSS 2.0 eller Atom-feed med driftsmeldinger (siste 24 timer)
 * - "google-incidents": Google Workspace / Google Cloud `incidents.json`
 * - "http":             Enkel HTTP-tilgjengelighetssjekk mot `apiUrl` eller `url`
 *
 * Valgfrie felter:
 * - `category`:         Brukes til gruppering og kategorifilter når listen har flere kategorier.
 * - `includeKeywords`:  Case-insensitive nøkkelord for å filtrere komponenter og meldinger
 *                       (f.eks. relevante Visma-produkter, Helseplattformen eller Apple MDM/skole).
 * - `fallbackRssUrl`:   Valgfri RSS/Atom-reserve dersom Statuspage-API-et er utilgjengelig.
 * - `componentsUrl`:    Valgfri delkomponent-URL (brukes f.eks. av Instatus).
 * - `maxAgeHours`:      Overstyrer aldersgrense (standard 24 timer) for RSS/Atom-feeder.
 */

export const SOURCES = [
  // =========================================================================
  // Offentlig
  // =========================================================================
  {
    id: 'digdir',
    name: 'Digdir',
    category: 'Offentlig',
    type: 'statuspage',
    apiUrl: 'https://status.digdir.no/api/v2/summary.json',
    url: 'https://status.digdir.no/',
  },
  {
    id: 'ks-fiks',
    name: 'KS Fiks-plattformen',
    category: 'Offentlig',
    type: 'statuspage',
    apiUrl: 'https://status.fiks.ks.no/api/v2/summary.json',
    url: 'https://status.fiks.ks.no/',
  },
  {
    id: 'skatteetaten',
    name: 'Skatteetaten',
    category: 'Offentlig',
    type: 'statuspage',
    apiUrl: 'https://status.skatteetaten.no/api/v2/summary.json',
    url: 'https://status.skatteetaten.no/',
  },
  {
    id: 'kartverket',
    name: 'Kartverket',
    category: 'Offentlig',
    type: 'instatus',
    apiUrl: 'https://status.kartverket.no/v3/summary.json',
    componentsUrl: 'https://status.kartverket.no/v3/components.json',
    url: 'https://status.kartverket.no/',
  },
  {
    id: 'digipost',
    name: 'Digipost',
    category: 'Offentlig',
    type: 'statuspage',
    apiUrl: 'https://status.digipost.no/api/v2/summary.json',
    url: 'https://status.digipost.no/',
  },
  {
    id: 'visma',
    name: 'Visma',
    category: 'Offentlig',
    type: 'statuspage',
    apiUrl: 'https://status.visma.com/api/v2/summary.json',
    fallbackRssUrl: 'https://status.visma.com/history.atom',
    url: 'https://status.visma.com/',
    includeKeywords: [
      'Flyt',
      'Enterprise',
      'Visma Connect',
      'Payroll',
      'HRM',
      'InSchool',
      'Visma.net',
      'ELMA',
    ],
  },
  {
    id: 'isy',
    name: 'ISY',
    category: 'Offentlig',
    type: 'betterstack',
    apiUrl: 'https://status.isy.no/index.json',
    url: 'https://status.isy.no/',
  },
  // Merk: https://status.nav.no/ krever OAuth2-innlogging (HTTP 401 på / og /rest/*),
  // så NAV ligger som hurtiglenke nederst i PC-visningen.

  // =========================================================================
  // Helse & ID
  // =========================================================================
  {
    id: 'bankid',
    name: 'BankID',
    category: 'Helse & ID',
    type: 'statuspage',
    apiUrl: 'https://status.bankid.com/api/v2/summary.json',
    url: 'https://status.bankid.no/',
  },
  {
    id: 'nhn',
    name: 'Norsk helsenett',
    category: 'Helse & ID',
    type: 'statuspage',
    apiUrl: 'https://status.nhn.no/api/v2/summary.json',
    url: 'https://status.nhn.no/',
  },
  {
    id: 'helseplattformen-nhn',
    name: 'Helseplattformen',
    category: 'Helse & ID',
    type: 'statuspage',
    apiUrl: 'https://status.nhn.no/api/v2/summary.json',
    url: 'https://status.nhn.no/',
    includeKeywords: ['Helseplattformen'],
  },

  // =========================================================================
  // Skole
  // =========================================================================
  {
    id: 'sikt-feide',
    name: 'Sikt / Feide',
    category: 'Skole',
    type: 'rss',
    apiUrl: 'https://sikt.no/api/rss/driftsmeldinger',
    url: 'https://www.sikt.no/driftsmeldinger',
  },
  {
    id: 'itslearning',
    name: 'itslearning',
    category: 'Skole',
    type: 'statuspage',
    apiUrl: 'https://status.itslearning.com/api/v2/summary.json',
    url: 'https://status.itslearning.com/',
  },

  // =========================================================================
  // Sky
  // =========================================================================
  {
    id: 'azure',
    name: 'Microsoft Azure',
    category: 'Sky',
    type: 'rss',
    apiUrl: 'https://azure.microsoft.com/en-us/status/feed/',
    url: 'https://azure.status.microsoft/en-us/status',
  },
  {
    id: 'm365-admin',
    name: 'Microsoft 365',
    category: 'Sky',
    type: 'rss',
    apiUrl: 'https://status.cloud.microsoft/api/feed/mac',
    url: 'https://status.cloud.microsoft/',
  },
  {
    id: 'google-workspace',
    name: 'Google Workspace',
    category: 'Sky',
    type: 'google-incidents',
    apiUrl: 'https://www.google.com/appsstatus/dashboard/incidents.json',
    url: 'https://www.google.com/appsstatus/dashboard/',
  },
  {
    id: 'google-cloud',
    name: 'Google Cloud',
    category: 'Sky',
    type: 'google-incidents',
    apiUrl: 'https://status.cloud.google.com/incidents.json',
    url: 'https://status.cloud.google.com/',
  },

  /* Eksempel på intern HTTP-sjekk senere:
  {
    id: 'eksempel-http',
    name: 'Intern portal',
    category: 'Offentlig',
    type: 'http',
    apiUrl: 'https://portal.eksempel.no/health',
    url: 'https://portal.eksempel.no/',
  },
  */
];
