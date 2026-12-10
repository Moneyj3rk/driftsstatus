/**
 * Konfigurasjonsliste over eksterne driftsstatuskilder for IT i Trondheim kommune.
 *
 * Støttede kildetyper (`type`):
 * - "statuspage":       Atlassian Statuspage API v2 (`.../api/v2/summary.json`)
 * - "betterstack":      Better Stack JSON:API (`.../index.json`)
 * - "rss":              RSS 2.0 eller Atom-feed med driftsmeldinger (siste 24 timer)
 * - "google-incidents": Google Workspace / Google Cloud `incidents.json`
 * - "http":             Enkel HTTP-tilgjengelighetssjekk mot `apiUrl` eller `url`
 *
 * Valgfrie felter:
 * - `category`:         Brukes til gruppering og kategorifilter når listen har flere kategorier.
 * - `includeKeywords`:  Case-insensitive nøkkelord for å filtrere komponenter og meldinger
 *                       (f.eks. relevante Visma-produkter eller Helseplattformen hos NHN).
 * - `fallbackRssUrl`:   Valgfri RSS/Atom-reserve dersom Statuspage-API-et er utilgjengelig.
 * - `maxAgeHours`:      Overstyrer aldersgrense (standard 24 timer) for RSS/Atom-feeder.
 */

export const SOURCES = [
  // =========================================================================
  // Kommune & Offentlig
  // =========================================================================
  {
    id: 'digdir',
    name: 'Digdir (Fellesløsninger)',
    category: 'Kommune & Offentlig',
    type: 'statuspage',
    apiUrl: 'https://status.digdir.no/api/v2/summary.json',
    url: 'https://status.digdir.no/',
  },
  {
    id: 'ks-fiks',
    name: 'KS Fiks-plattformen',
    category: 'Kommune & Offentlig',
    type: 'statuspage',
    apiUrl: 'https://status.fiks.ks.no/api/v2/summary.json',
    url: 'https://status.fiks.ks.no/',
  },
  {
    id: 'visma',
    name: 'Visma (Flyt, Enterprise & Cloud)',
    category: 'Kommune & Offentlig',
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
    name: 'ISY (Norconsult Digital)',
    category: 'Kommune & Offentlig',
    type: 'betterstack',
    apiUrl: 'https://status.isy.no/index.json',
    url: 'https://status.isy.no/',
  },

  // =========================================================================
  // Identitet & Helse
  // =========================================================================
  {
    id: 'bankid',
    name: 'BankID',
    category: 'Identitet & Helse',
    type: 'statuspage',
    apiUrl: 'https://status.bankid.com/api/v2/summary.json',
    url: 'https://status.bankid.no/',
  },
  {
    id: 'sikt-feide',
    name: 'Sikt / Feide',
    category: 'Identitet & Helse',
    type: 'rss',
    apiUrl: 'https://sikt.no/api/rss/driftsmeldinger',
    url: 'https://www.sikt.no/driftsmeldinger',
  },
  {
    id: 'nhn',
    name: 'Norsk helsenett (NHN)',
    category: 'Identitet & Helse',
    type: 'statuspage',
    apiUrl: 'https://status.nhn.no/api/v2/summary.json',
    url: 'https://status.nhn.no/',
  },
  {
    id: 'helseplattformen-nhn',
    name: 'Helseplattformen (via NHN)',
    category: 'Identitet & Helse',
    type: 'statuspage',
    apiUrl: 'https://status.nhn.no/api/v2/summary.json',
    url: 'https://status.nhn.no/',
    includeKeywords: ['Helseplattformen'],
  },

  // =========================================================================
  // Sky & Samhandling
  // =========================================================================
  {
    id: 'azure',
    name: 'Microsoft Azure',
    category: 'Sky & Samhandling',
    type: 'rss',
    apiUrl: 'https://azure.microsoft.com/en-us/status/feed/',
    url: 'https://azure.status.microsoft/en-us/status',
  },
  {
    id: 'm365-admin',
    name: 'Microsoft 365 (Admin)',
    category: 'Sky & Samhandling',
    type: 'rss',
    apiUrl: 'https://status.cloud.microsoft/api/feed/mac',
    url: 'https://status.cloud.microsoft/',
  },
  {
    id: 'google-workspace',
    name: 'Google Workspace',
    category: 'Sky & Samhandling',
    type: 'google-incidents',
    apiUrl: 'https://www.google.com/appsstatus/dashboard/incidents.json',
    url: 'https://www.google.com/appsstatus/dashboard/',
  },
  {
    id: 'google-cloud',
    name: 'Google Cloud',
    category: 'Sky & Samhandling',
    type: 'google-incidents',
    apiUrl: 'https://status.cloud.google.com/incidents.json',
    url: 'https://status.cloud.google.com/',
  },

  /* Eksempel på intern HTTP-sjekk senere:
  {
    id: 'eksempel-http',
    name: 'Intern portal',
    category: 'Kommune & Offentlig',
    type: 'http',
    apiUrl: 'https://portal.eksempel.no/health',
    url: 'https://portal.eksempel.no/',
  },
  */
];
