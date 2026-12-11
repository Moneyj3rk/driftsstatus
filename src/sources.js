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
    id: 'skatteetaten',
    name: 'Skatteetaten / Folkeregisteret',
    category: 'Kommune & Offentlig',
    type: 'statuspage',
    apiUrl: 'https://status.skatteetaten.no/api/v2/summary.json',
    url: 'https://status.skatteetaten.no/',
  },
  {
    id: 'kartverket',
    name: 'Kartverket',
    category: 'Kommune & Offentlig',
    type: 'instatus',
    apiUrl: 'https://status.kartverket.no/v3/summary.json',
    componentsUrl: 'https://status.kartverket.no/v3/components.json',
    url: 'https://status.kartverket.no/',
  },
  {
    id: 'digipost',
    name: 'Digipost',
    category: 'Kommune & Offentlig',
    type: 'statuspage',
    apiUrl: 'https://status.digipost.no/api/v2/summary.json',
    url: 'https://status.digipost.no/',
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
  // Merk: https://status.nav.no/ krever OAuth2-innlogging (HTTP 401 på / og /rest/*),
  // så NAV ligger foreløpig som hurtiglenke nederst i PC-visningen.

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
  // Skole & Oppvekst
  // =========================================================================
  {
    id: 'sikt-feide',
    name: 'Sikt / Feide',
    category: 'Skole & Oppvekst',
    type: 'rss',
    apiUrl: 'https://sikt.no/api/rss/driftsmeldinger',
    url: 'https://www.sikt.no/driftsmeldinger',
  },
  {
    id: 'itslearning',
    name: 'itslearning',
    category: 'Skole & Oppvekst',
    type: 'statuspage',
    apiUrl: 'https://status.itslearning.com/api/v2/summary.json',
    url: 'https://status.itslearning.com/',
  },
  {
    id: 'apple-mdm',
    name: 'Apple (School / Business Manager & MDM)',
    category: 'Skole & Oppvekst',
    type: 'apple-status',
    apiUrl: 'https://www.apple.com/support/systemstatus/data/system_status_en_US.js',
    url: 'https://www.apple.com/support/systemstatus/',
    includeKeywords: [
      'Apple School Manager',
      'Apple Business',
      'Device Enrollment',
      'Volume Purchase Program',
      'Apps and Books',
      'MDM',
      'Schoolwork',
      'Schooltime',
      'Managed Apple',
      'iOS Device Activation',
      'macOS Software Update',
    ],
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
