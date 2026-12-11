/**
 * Kjerne-sjekker for driftsstatus.
 *
 * Helt uavhengig av Node.js sitt filsystem (bruker kun standard Web API-er:
 * `fetch`, `AbortController`, `URL`), slik at filen kan flyttes rett over til
 * Cloudflare Workers uten omskriving.
 */

import { SOURCES } from './sources.js';

export const FETCH_TIMEOUT_MS = 10_000;
export const USER_AGENT = 'TK-Driftsstatus/1.0';
export const DEFAULT_RSS_MAX_AGE_HOURS = 24;

export const STATUS_TEXT = {
  ok: 'Normal drift',
  degraded: 'Redusert drift',
  outage: 'Driftsavbrudd',
  maintenance: 'Vedlikehold',
  unknown: 'Ukjent status',
};

const SEVERITY_ORDER = {
  ok: 0,
  maintenance: 1,
  unknown: 2,
  degraded: 3,
  outage: 4,
};

const INCIDENT_STATE_TEXT = {
  investigating: 'Undersøkes',
  identified: 'Årsak identifisert',
  monitoring: 'Overvåkes',
  in_progress: 'Pågår',
  verifying: 'Verifiseres',
  scheduled: 'Planlagt',
};

const COMPONENT_STATUS_MAP = {
  operational: { status: 'ok', statusText: 'Normal drift' },
  under_maintenance: { status: 'maintenance', statusText: 'Planlagt vedlikehold' },
  degraded_performance: { status: 'degraded', statusText: 'Redusert ytelse' },
  partial_outage: { status: 'degraded', statusText: 'Delvis driftsforstyrrelse' },
  major_outage: { status: 'outage', statusText: 'Alvorlig driftsavbrudd' },
};

const INDICATOR_STATUS_MAP = {
  none: 'ok',
  minor: 'degraded',
  major: 'outage',
  critical: 'outage',
  maintenance: 'maintenance',
};

const BETTERSTACK_STATE_MAP = {
  operational: 'ok',
  degraded: 'degraded',
  downtime: 'outage',
  maintenance: 'maintenance',
};

const BETTERSTACK_RESOURCE_STATUS_MAP = {
  operational: { status: 'ok', statusText: 'Normal drift' },
  degraded: { status: 'degraded', statusText: 'Redusert drift' },
  downtime: { status: 'outage', statusText: 'Driftsavbrudd' },
  maintenance: { status: 'maintenance', statusText: 'Planlagt vedlikehold' },
};

const INSTATUS_PAGE_STATUS_MAP = {
  UP: 'ok',
  HASISSUES: 'degraded',
  UNDERMAINTENANCE: 'maintenance',
};

const INSTATUS_IMPACT_MAP = {
  OPERATIONAL: { status: 'ok', statusText: 'Normal drift' },
  UNDERMAINTENANCE: { status: 'maintenance', statusText: 'Planlagt vedlikehold' },
  DEGRADEDPERFORMANCE: { status: 'degraded', statusText: 'Redusert ytelse' },
  PARTIALOUTAGE: { status: 'degraded', statusText: 'Delvis driftsforstyrrelse' },
  MINOROUTAGE: { status: 'degraded', statusText: 'Mindre driftsforstyrrelse' },
  MINOR: { status: 'degraded', statusText: 'Mindre driftsforstyrrelse' },
  MAJOROUTAGE: { status: 'outage', statusText: 'Alvorlig driftsavbrudd' },
  MAJOR: { status: 'outage', statusText: 'Alvorlig driftsavbrudd' },
  CRITICAL: { status: 'outage', statusText: 'Kritisk driftsavbrudd' },
};

const INSTATUS_STATE_TEXT = {
  INVESTIGATING: 'Undersøkes',
  IDENTIFIED: 'Årsak identifisert',
  MONITORING: 'Overvåkes',
  INPROGRESS: 'Pågår',
  IN_PROGRESS: 'Pågår',
  VERIFYING: 'Verifiseres',
};

const APPLE_STATUS_TYPE_MAP = {
  outage: 'outage',
  issue: 'degraded',
  performance: 'degraded',
  maintenance: 'maintenance',
};

const HEALTHY_FEED_STATUS_PATTERN = /^(available|healthy|normal|operational|resolved|ok|no\s+issues?)$/i;
const RESOLVED_FEED_PATTERN = /\b(resolved|mitigated|restored|completed|avsluttet|løst|normal drift|normalisert|gjenopprettet|tilbake til normal|fungerer som normalt|feilen er rettet|utbedret)\b/i;
const MAINTENANCE_FEED_PATTERN = /\b(maintenance|vedlikehold|planlagt arbeid|servicevindu)\b/i;
const OUTAGE_FEED_PATTERN = /\b(outage|nede|avbrudd|utilgjengelig|major|critical|stans)\b/i;

/**
 * Henter alle konfigurerte kilder parallelt med timeout og returnerer
 * normalisert driftsstatus i felles JSON-format.
 *
 * Kilder som deler nøyaktig samme API-URL gjenbruker svaret innenfor
 * samme kjøring for å unngå duplikat-kall.
 *
 * @param {Array} [sources=SOURCES]
 */
export async function checkAllSources(sources = SOURCES) {
  const fetchCache = new Map();
  const results = await Promise.all(
    sources.map((source) => checkSource(source, { fetchCache }))
  );

  return {
    updatedAt: new Date().toISOString(),
    sources: results,
  };
}

/**
 * Sjekker én kilde og fanger eventuelle nettverks- eller parserfeil slik at
 * resten av kildene fortsatt blir oppdatert.
 */
export async function checkSource(source, { fetchCache = null } = {}) {
  const base = {
    id: source.id || slugify(source.name),
    name: source.name,
    category: source.category || null,
    type: source.type || 'http',
    url: source.url || source.apiUrl || source.api || '',
  };

  try {
    switch (base.type) {
      case 'statuspage':
        return await checkStatuspage(source, base, { fetchCache });
      case 'betterstack':
        return await checkBetterstack(source, base, { fetchCache });
      case 'instatus':
        return await checkInstatus(source, base, { fetchCache });
      case 'apple-status':
        return await checkAppleStatus(source, base, { fetchCache });
      case 'google-incidents':
        return await checkGoogleIncidents(source, base, { fetchCache });
      case 'rss':
        return await checkRss(source, base, { fetchCache });
      case 'http':
        return await checkHttp(source, base, { fetchCache });
      default:
        return buildUnknownResult(base, `Ukjent kildetype: ${base.type}`);
    }
  } catch (err) {
    const message = err?.name === 'AbortError'
      ? `Tidsavbrudd etter ${FETCH_TIMEOUT_MS / 1000} sekunder`
      : (err?.message || 'Kunne ikke hente status');
    return buildUnknownResult(base, message);
  }
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: 'application/json, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
        'User-Agent': USER_AGENT,
        ...(options.headers || {}),
      },
    });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Henter en tekstressurs og mellomlagrer svaret (per URL) i `fetchCache`
 * slik at flere kilder mot samme endepunkt kun gjør ett HTTP-kall.
 */
function fetchCachedText(url, { accept, fetchCache } = {}) {
  if (fetchCache?.has(url)) {
    return fetchCache.get(url);
  }

  const promise = (async () => {
    const response = await fetchWithTimeout(url, {
      headers: accept ? { Accept: accept } : {},
    });
    const text = await response.text();
    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText || '',
      text,
    };
  })();

  if (fetchCache) {
    fetchCache.set(url, promise);
  }

  return promise;
}

async function checkStatuspage(source, base, { fetchCache }) {
  const targetUrl = source.apiUrl || source.api || source.url;
  const keywords = normalizeKeywords(source.includeKeywords);

  let data = null;
  let failureReason = null;

  try {
    const response = await fetchCachedText(targetUrl, {
      accept: 'application/json',
      fetchCache,
    });

    if (!response.ok) {
      failureReason = `HTTP ${response.status} fra statuskilde`;
    } else {
      const parsed = JSON.parse(response.text);
      if (!parsed || typeof parsed !== 'object') {
        failureReason = 'Ugyldig JSON-svar fra statuskilde';
      } else {
        data = parsed;
      }
    }
  } catch (err) {
    failureReason = err?.name === 'AbortError'
      ? `Tidsavbrudd etter ${FETCH_TIMEOUT_MS / 1000} sekunder`
      : (err?.message || 'Kunne ikke hente statuskilde');
  }

  if (!data) {
    if (source.fallbackRssUrl) {
      return await checkRss(
        { ...source, apiUrl: source.fallbackRssUrl },
        base,
        { fetchCache }
      );
    }
    return buildUnknownResult(base, failureReason || 'Kunne ikke hente statuskilde');
  }

  const rawComponents = Array.isArray(data.components) ? data.components : [];
  const groupNameById = new Map();
  for (const comp of rawComponents) {
    if (comp?.group && comp.id) {
      groupNameById.set(comp.id, cleanText(comp.name));
    }
  }

  const matchesKeywordFilter = (texts) => {
    if (keywords.length === 0) return true;
    return matchesKeywords(texts, keywords);
  };

  const components = rawComponents
    .filter((comp) => {
      if (!comp || comp.group || !comp.status || comp.status === 'operational') {
        return false;
      }
      if (keywords.length === 0) return true;
      const groupName = comp.group_id ? groupNameById.get(comp.group_id) : '';
      return matchesKeywordFilter([comp.name, groupName]);
    })
    .map((comp) => {
      const mapped = COMPONENT_STATUS_MAP[comp.status] || {
        status: 'degraded',
        statusText: 'Avvik',
      };
      return {
        name: cleanText(comp.name),
        status: mapped.status,
        statusText: mapped.statusText,
      };
    });

  const incidentMatchesKeywords = (inc) => {
    if (keywords.length === 0) return true;
    const affectedNames = Array.isArray(inc.components)
      ? inc.components.flatMap((c) => [
        c?.name,
        c?.group_id ? groupNameById.get(c.group_id) : '',
      ])
      : [];
    const latestUpdate = Array.isArray(inc.incident_updates) ? inc.incident_updates[0] : null;
    return matchesKeywordFilter([
      inc.name,
      inc.body,
      latestUpdate?.body,
      ...affectedNames,
    ]);
  };

  const rawIncidents = Array.isArray(data.incidents) ? data.incidents : [];
  const activeIncidents = rawIncidents
    .filter((inc) => {
      const state = String(inc?.status || '').toLowerCase();
      if (state === 'resolved' || state === 'postmortem' || state === 'completed') {
        return false;
      }
      return incidentMatchesKeywords(inc);
    })
    .map((inc) => formatStatuspageIncident(inc, base.url, false));

  const rawMaintenances = Array.isArray(data.scheduled_maintenances)
    ? data.scheduled_maintenances
    : [];
  const activeMaintenances = rawMaintenances
    .filter((m) => {
      const state = String(m?.status || '').toLowerCase();
      if (state !== 'in_progress' && state !== 'verifying') {
        return false;
      }
      return incidentMatchesKeywords(m);
    })
    .map((m) => formatStatuspageIncident(m, base.url, true));

  const incidents = [...activeIncidents, ...activeMaintenances];

  // Når includeKeywords er aktivt beregnes status utelukkende fra filtrerte komponenter/meldinger
  let status = keywords.length > 0
    ? 'ok'
    : (INDICATOR_STATUS_MAP[data.status?.indicator] || 'unknown');

  for (const inc of activeIncidents) {
    const impactStatus = INDICATOR_STATUS_MAP[inc.impact] || 'degraded';
    status = pickHigherSeverity(status, impactStatus);
  }
  if (activeMaintenances.length > 0 && status === 'ok') {
    status = 'maintenance';
  }
  for (const comp of components) {
    status = pickHigherSeverity(status, comp.status);
  }

  return {
    ...base,
    status,
    statusText: STATUS_TEXT[status] || STATUS_TEXT.unknown,
    incidents: incidents.map(({ impact, ...rest }) => rest),
    components,
  };
}

function formatStatuspageIncident(inc, fallbackUrl, isMaintenance) {
  const updates = Array.isArray(inc.incident_updates) ? inc.incident_updates : [];
  const latestUpdate = updates[0] || null;
  const rawState = String(latestUpdate?.status || inc.status || '').toLowerCase();
  const stateLabel = INCIDENT_STATE_TEXT[rawState] || '';
  const body = cleanText(latestUpdate?.body || inc.body || '');

  const updateText = body
    ? (stateLabel ? `${stateLabel}: ${body}` : body)
    : (stateLabel || (isMaintenance ? 'Planlagt vedlikehold pågår.' : 'Driftsmelding registrert.'));

  return {
    title: cleanText(inc.name || (isMaintenance ? 'Planlagt vedlikehold' : 'Aktiv driftsmelding')),
    update: truncateText(updateText, 320),
    updatedAt: latestUpdate?.updated_at || inc.updated_at || inc.created_at || null,
    url: isSafeHttpUrl(inc.shortlink) ? inc.shortlink : fallbackUrl,
    type: isMaintenance ? 'maintenance' : 'incident',
    impact: String(inc.impact || (isMaintenance ? 'maintenance' : 'minor')).toLowerCase(),
  };
}

async function checkBetterstack(source, base, { fetchCache }) {
  const targetUrl = source.apiUrl || source.api || source.url;
  const keywords = normalizeKeywords(source.includeKeywords);

  const response = await fetchCachedText(targetUrl, {
    accept: 'application/json',
    fetchCache,
  });

  if (!response.ok) {
    return buildUnknownResult(base, `HTTP ${response.status} fra Better Stack-statusside`);
  }

  let payload;
  try {
    payload = JSON.parse(response.text);
  } catch {
    return buildUnknownResult(base, 'Ugyldig JSON-svar fra Better Stack-statusside');
  }

  if (!payload || typeof payload !== 'object' || !payload.data?.attributes) {
    return buildUnknownResult(base, 'Uventet format fra Better Stack-statusside');
  }

  const included = Array.isArray(payload.included) ? payload.included : [];
  const now = Date.now();

  const resourcesById = new Map();
  const updatesById = new Map();

  for (const item of included) {
    if (!item || !item.id) continue;
    if (item.type === 'status_page_resource') {
      resourcesById.set(String(item.id), item.attributes || {});
    } else if (item.type === 'status_update') {
      updatesById.set(String(item.id), item.attributes || {});
    }
  }

  const componentMap = new Map();
  for (const item of included) {
    if (item?.type !== 'status_page_resource') continue;
    const attrs = item.attributes || {};
    const resStatus = String(attrs.status || '').toLowerCase();
    if (!resStatus || resStatus === 'operational') continue;
    if (keywords.length > 0 && !matchesKeywords([attrs.public_name, attrs.name], keywords)) {
      continue;
    }

    const mapped = BETTERSTACK_RESOURCE_STATUS_MAP[resStatus] || {
      status: 'degraded',
      statusText: 'Avvik',
    };
    const name = cleanText(attrs.public_name || attrs.name || 'Delkomponent');
    const prev = componentMap.get(name);
    if (!prev || pickHigherSeverity(prev.status, mapped.status) !== prev.status) {
      componentMap.set(name, {
        name,
        status: mapped.status,
        statusText: mapped.statusText,
      });
    }
  }
  const components = Array.from(componentMap.values());

  const activeReports = included
    .filter((item) => {
      if (item?.type !== 'status_report') return false;
      const attrs = item.attributes || {};
      const reportState = String(attrs.aggregate_state || '').toLowerCase();
      if (reportState === 'resolved' || reportState === 'operational') {
        return false;
      }

      if (attrs.ends_at) {
        const endMs = Date.parse(attrs.ends_at);
        if (!Number.isNaN(endMs) && endMs <= now) {
          return false;
        }
      }

      // Skjul fremtidig planlagt vedlikehold som ikke har startet ennå
      if (attrs.report_type === 'maintenance' && attrs.starts_at) {
        const startMs = Date.parse(attrs.starts_at);
        if (!Number.isNaN(startMs) && startMs > now) {
          return false;
        }
      }

      if (keywords.length > 0) {
        const affectedNames = Array.isArray(attrs.affected_resources)
          ? attrs.affected_resources.map((r) => {
            const res = resourcesById.get(String(r?.status_page_resource_id || ''));
            return res?.public_name || res?.name || '';
          })
          : [];
        return matchesKeywords([attrs.title, ...affectedNames], keywords);
      }

      return true;
    })
    .map((report) => {
      const attrs = report.attributes || {};
      const reportState = String(attrs.aggregate_state || '').toLowerCase();
      const isMaintenance = attrs.report_type === 'maintenance' || reportState === 'maintenance';

      const relUpdates = Array.isArray(report.relationships?.status_updates?.data)
        ? report.relationships.status_updates.data
        : [];
      const linkedUpdates = relUpdates
        .map((ref) => updatesById.get(String(ref?.id || '')))
        .filter(Boolean)
        .sort((a, b) => (Date.parse(b.published_at || '') || 0) - (Date.parse(a.published_at || '') || 0));

      const latestUpdate = linkedUpdates[0] || null;
      const message = cleanText(latestUpdate?.message || '');

      return {
        title: cleanText(attrs.title || (isMaintenance ? 'Planlagt vedlikehold' : 'Aktiv driftsmelding')),
        update: truncateText(
          message || (isMaintenance ? 'Planlagt vedlikehold pågår.' : 'Driftsmelding registrert.'),
          320
        ),
        updatedAt: latestUpdate?.published_at || attrs.starts_at || null,
        url: base.url,
        type: isMaintenance ? 'maintenance' : 'incident',
        mappedStatus: BETTERSTACK_STATE_MAP[reportState] || (isMaintenance ? 'maintenance' : 'degraded'),
      };
    });

  const rawAggregate = String(payload.data.attributes.aggregate_state || '').toLowerCase();
  let status = keywords.length > 0
    ? 'ok'
    : (BETTERSTACK_STATE_MAP[rawAggregate] || 'unknown');

  for (const report of activeReports) {
    status = pickHigherSeverity(status, report.mappedStatus);
  }
  for (const comp of components) {
    status = pickHigherSeverity(status, comp.status);
  }

  return {
    ...base,
    status,
    statusText: STATUS_TEXT[status] || STATUS_TEXT.unknown,
    incidents: activeReports.map(({ mappedStatus, ...rest }) => rest),
    components,
  };
}

async function checkInstatus(source, base, { fetchCache }) {
  const targetUrl = source.apiUrl || source.api || source.url;
  const keywords = normalizeKeywords(source.includeKeywords);

  const response = await fetchCachedText(targetUrl, {
    accept: 'application/json',
    fetchCache,
  });

  if (!response.ok) {
    return buildUnknownResult(base, `HTTP ${response.status} fra Instatus-side`);
  }

  let data;
  try {
    data = JSON.parse(response.text);
  } catch {
    return buildUnknownResult(base, 'Ugyldig JSON-svar fra Instatus-side');
  }

  if (!data || typeof data !== 'object' || !data.page) {
    return buildUnknownResult(base, 'Uventet format fra Instatus-side');
  }

  const rawIncidents = Array.isArray(data.activeIncidents) ? data.activeIncidents : [];
  const activeIncidents = rawIncidents
    .filter((inc) => {
      if (!inc) return false;
      const state = String(inc.status || '').toUpperCase();
      if (state === 'RESOLVED') return false;
      if (keywords.length > 0) {
        return matchesKeywords([inc.name, inc.lastUpdate?.message, inc.message], keywords);
      }
      return true;
    })
    .map((inc) => {
      const rawState = String(inc.status || '').toUpperCase();
      const rawImpact = String(inc.impact || '').toUpperCase();
      const mapped = INSTATUS_IMPACT_MAP[rawImpact] || { status: 'degraded', statusText: 'Redusert drift' };
      const stateLabel = INSTATUS_STATE_TEXT[rawState] || '';
      const body = cleanText(inc.lastUpdate?.message || inc.message || '');
      const updateText = body
        ? (stateLabel ? `${stateLabel}: ${body}` : body)
        : (stateLabel || 'Driftsmelding registrert.');

      return {
        title: cleanText(inc.name || 'Aktiv driftsmelding'),
        update: truncateText(updateText, 320),
        updatedAt: inc.lastUpdate?.createdAt || inc.updatedAt || inc.started || null,
        url: isSafeHttpUrl(inc.url) ? inc.url : base.url,
        type: 'incident',
        mappedStatus: mapped.status,
      };
    });

  const rawMaintenances = Array.isArray(data.activeMaintenances) ? data.activeMaintenances : [];
  const activeMaintenances = rawMaintenances
    .filter((m) => {
      if (!m) return false;
      const state = String(m.status || '').toUpperCase();
      if (state !== 'INPROGRESS' && state !== 'IN_PROGRESS' && state !== 'VERIFYING') {
        return false;
      }
      if (keywords.length > 0) {
        return matchesKeywords([m.name, m.lastUpdate?.message, m.message], keywords);
      }
      return true;
    })
    .map((m) => {
      const rawState = String(m.status || '').toUpperCase();
      const stateLabel = INSTATUS_STATE_TEXT[rawState] || 'Pågår';
      const body = cleanText(m.lastUpdate?.message || m.message || '');
      const updateText = body ? `${stateLabel}: ${body}` : 'Planlagt vedlikehold pågår.';

      return {
        title: cleanText(m.name || 'Planlagt vedlikehold'),
        update: truncateText(updateText, 320),
        updatedAt: m.lastUpdate?.createdAt || m.updatedAt || m.start || null,
        url: isSafeHttpUrl(m.url) ? m.url : base.url,
        type: 'maintenance',
        mappedStatus: 'maintenance',
      };
    });

  // Hent påvirkede delkomponenter dersom componentsUrl er oppgitt
  const components = [];
  if (source.componentsUrl) {
    try {
      const compRes = await fetchCachedText(source.componentsUrl, {
        accept: 'application/json',
        fetchCache,
      });
      if (compRes.ok) {
        const compData = JSON.parse(compRes.text);
        const flatComponents = flattenInstatusComponents(compData?.components || []);
        for (const comp of flatComponents) {
          const compStatusRaw = String(comp.status || '').toUpperCase();
          if (!compStatusRaw || compStatusRaw === 'OPERATIONAL') continue;
          if (keywords.length > 0 && !matchesKeywords([comp.name, comp.parentName], keywords)) {
            continue;
          }
          const mapped = INSTATUS_IMPACT_MAP[compStatusRaw] || { status: 'degraded', statusText: 'Avvik' };
          components.push({
            name: cleanText(comp.name),
            status: mapped.status,
            statusText: mapped.statusText,
          });
        }
      }
    } catch {
      // Komponentlisten er valgfri tilleggsinfo; behold hovedstatus fra summary.json
    }
  }

  const pageStatusRaw = String(data.page.status || '').toUpperCase();
  let status = keywords.length > 0
    ? 'ok'
    : (INSTATUS_PAGE_STATUS_MAP[pageStatusRaw] || 'unknown');

  for (const inc of activeIncidents) {
    status = pickHigherSeverity(status, inc.mappedStatus);
  }
  if (activeMaintenances.length > 0 && status === 'ok') {
    status = 'maintenance';
  }
  for (const comp of components) {
    status = pickHigherSeverity(status, comp.status);
  }

  const incidents = [...activeIncidents, ...activeMaintenances].map(
    ({ mappedStatus, ...rest }) => rest
  );

  return {
    ...base,
    status,
    statusText: STATUS_TEXT[status] || STATUS_TEXT.unknown,
    incidents,
    components,
  };
}

function flattenInstatusComponents(list, parentName = '') {
  const result = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item) continue;
    const hasChildren = Array.isArray(item.children) && item.children.length > 0;
    if (item.isParent && hasChildren) {
      result.push(...flattenInstatusComponents(item.children, item.name || parentName));
    } else {
      result.push({ name: item.name, status: item.status, parentName });
      if (hasChildren) {
        result.push(...flattenInstatusComponents(item.children, item.name || parentName));
      }
    }
  }
  return result;
}

async function checkAppleStatus(source, base, { fetchCache }) {
  const targetUrl = source.apiUrl || source.api || source.url;
  const keywords = normalizeKeywords(source.includeKeywords);

  const response = await fetchCachedText(targetUrl, {
    accept: 'application/json, text/javascript, */*',
    fetchCache,
  });

  if (!response.ok) {
    return buildUnknownResult(base, `HTTP ${response.status} fra Apple System Status`);
  }

  let data;
  try {
    const stripped = response.text
      .trim()
      .replace(/^[a-zA-Z_$][\w$]*\s*\(/, '')
      .replace(/\)\s*;?\s*$/, '');
    data = JSON.parse(stripped);
  } catch {
    return buildUnknownResult(base, 'Ugyldig JSON/JSONP-svar fra Apple System Status');
  }

  if (!data || !Array.isArray(data.services)) {
    return buildUnknownResult(base, 'Uventet format fra Apple System Status');
  }

  const matchedServices = keywords.length > 0
    ? data.services.filter((s) => matchesKeywords([s?.serviceName], keywords))
    : data.services;

  let status = 'ok';
  const componentMap = new Map();
  const incidentMap = new Map();

  for (const svc of matchedServices) {
    const serviceName = cleanText(svc?.serviceName || 'Apple-tjeneste');
    const events = Array.isArray(svc?.events) ? svc.events : [];

    for (const ev of events) {
      if (!ev) continue;
      const evState = String(ev.eventStatus || '').toLowerCase();
      if (evState === 'resolved' || evState === 'completed') {
        continue;
      }

      const rawType = String(ev.statusType || '').toLowerCase();
      const mappedStatus = APPLE_STATUS_TYPE_MAP[rawType] || 'degraded';
      const isMaintenance = mappedStatus === 'maintenance';

      status = pickHigherSeverity(status, mappedStatus);

      const prevComp = componentMap.get(serviceName);
      if (!prevComp || pickHigherSeverity(prevComp.status, mappedStatus) !== prevComp.status) {
        componentMap.set(serviceName, {
          name: serviceName,
          status: mappedStatus,
          statusText: STATUS_TEXT[mappedStatus] || STATUS_TEXT.degraded,
        });
      }

      const key = ev.messageId
        ? String(ev.messageId)
        : `${serviceName}:${ev.statusType || ''}:${ev.epochStartDate || ev.startDate || ''}`;

      if (!incidentMap.has(key)) {
        let updatedAt = null;
        if (typeof ev.epochStartDate === 'number' && !Number.isNaN(ev.epochStartDate)) {
          updatedAt = new Date(ev.epochStartDate).toISOString();
        } else if (ev.datePosted) {
          const parsed = Date.parse(ev.datePosted);
          if (!Number.isNaN(parsed)) {
            updatedAt = new Date(parsed).toISOString();
          }
        }

        const msg = cleanText(ev.message || ev.usersAffected || '');
        const statePrefix = evState === 'upcoming' ? 'Planlagt' : (isMaintenance ? 'Pågår' : '');
        const updateText = msg
          ? (statePrefix ? `${statePrefix}: ${msg}` : msg)
          : (isMaintenance ? 'Planlagt vedlikehold.' : 'Driftsavvik rapportert av Apple.');

        incidentMap.set(key, {
          services: new Set([serviceName]),
          statusType: cleanText(ev.statusType || (isMaintenance ? 'Vedlikehold' : 'Driftsavvik')),
          update: truncateText(updateText, 320),
          updatedAt,
          url: isSafeHttpUrl(svc.redirectUrl) ? svc.redirectUrl : base.url,
          type: isMaintenance ? 'maintenance' : 'incident',
        });
      } else {
        incidentMap.get(key).services.add(serviceName);
      }
    }
  }

  const incidents = Array.from(incidentMap.values()).map((entry) => {
    const svcList = Array.from(entry.services);
    const title = svcList.length === 1
      ? `${svcList[0]} – ${entry.statusType}`
      : `${svcList.slice(0, 2).join(', ')}${svcList.length > 2 ? ` (+${svcList.length - 2})` : ''} – ${entry.statusType}`;

    return {
      title,
      update: entry.update,
      updatedAt: entry.updatedAt,
      url: entry.url,
      type: entry.type,
    };
  });

  return {
    ...base,
    status,
    statusText: STATUS_TEXT[status] || STATUS_TEXT.unknown,
    incidents,
    components: Array.from(componentMap.values()),
  };
}

async function checkGoogleIncidents(source, base, { fetchCache }) {
  const targetUrl = source.apiUrl || source.api || source.url;
  const keywords = normalizeKeywords(source.includeKeywords);

  const response = await fetchCachedText(targetUrl, {
    accept: 'application/json',
    fetchCache,
  });

  if (!response.ok) {
    return buildUnknownResult(base, `HTTP ${response.status} fra Google statusfeed`);
  }

  let data;
  try {
    data = JSON.parse(response.text);
  } catch {
    return buildUnknownResult(base, 'Ugyldig JSON-svar fra Google statusfeed');
  }

  if (!Array.isArray(data)) {
    return buildUnknownResult(base, 'Uventet format fra Google statusfeed');
  }

  const activeItems = data.filter((inc) => {
    if (!inc || typeof inc !== 'object') return false;
    if (inc.end) return false;

    const latestStatus = String(
      inc.most_recent_update?.status || inc.status_impact || ''
    ).toUpperCase();
    if (latestStatus === 'AVAILABLE') return false;

    if (keywords.length > 0) {
      const productTitles = Array.isArray(inc.affected_products)
        ? inc.affected_products.map((p) => p?.title)
        : [];
      return matchesKeywords(
        [inc.external_desc, inc.service_name, inc.most_recent_update?.text, ...productTitles],
        keywords
      );
    }

    return true;
  });

  if (activeItems.length === 0) {
    return {
      ...base,
      status: 'ok',
      statusText: STATUS_TEXT.ok,
      incidents: [],
      components: [],
    };
  }

  let status = 'degraded';
  const componentMap = new Map();

  const incidents = activeItems.map((inc) => {
    const severity = String(inc.severity || '').toLowerCase();
    const impact = String(inc.status_impact || '').toUpperCase();
    const mappedStatus = (severity === 'high' || impact === 'SERVICE_OUTAGE')
      ? 'outage'
      : 'degraded';

    status = pickHigherSeverity(status, mappedStatus);

    const products = Array.isArray(inc.affected_products) ? inc.affected_products : [];
    for (const prod of products) {
      const title = cleanText(prod?.title);
      if (!title) continue;
      const prev = componentMap.get(title);
      const nextStatus = prev ? pickHigherSeverity(prev.status, mappedStatus) : mappedStatus;
      componentMap.set(title, {
        name: title,
        status: nextStatus,
        statusText: STATUS_TEXT[nextStatus] || STATUS_TEXT.degraded,
      });
    }

    const updates = Array.isArray(inc.updates) ? inc.updates : [];
    const latestUpdate = inc.most_recent_update || updates[updates.length - 1] || null;
    const updateBody = cleanText(latestUpdate?.text || '');

    return {
      title: extractGoogleIncidentTitle(inc.external_desc, inc.service_name),
      update: truncateText(updateBody || 'Se leverandørens statusside for detaljer.', 320),
      updatedAt: latestUpdate?.when || latestUpdate?.modified || inc.modified || inc.begin || null,
      url: resolveSafeUrl(inc.uri, base.url) || base.url,
      type: 'incident',
    };
  });

  return {
    ...base,
    status,
    statusText: STATUS_TEXT[status] || STATUS_TEXT.degraded,
    incidents,
    components: Array.from(componentMap.values()),
  };
}

async function checkRss(source, base, { fetchCache }) {
  const targetUrl = source.apiUrl || source.api || source.url;
  const keywords = normalizeKeywords(source.includeKeywords);

  const response = await fetchCachedText(targetUrl, {
    accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
    fetchCache,
  });

  if (!response.ok) {
    return buildUnknownResult(base, `HTTP ${response.status} fra RSS/Atom-feed`);
  }

  const items = parseFeedItems(response.text);
  const maxAgeMs = (source.maxAgeHours ?? DEFAULT_RSS_MAX_AGE_HOURS) * 60 * 60 * 1000;
  const now = Date.now();

  const activeItems = items.filter((item) => {
    if (item.status && HEALTHY_FEED_STATUS_PATTERN.test(item.status)) {
      return false;
    }

    if (item.solvedAt) {
      const solvedMs = Date.parse(item.solvedAt);
      if (!Number.isNaN(solvedMs) && solvedMs <= now) {
        return false;
      }
    }

    if (item.updatedAt) {
      const ts = Date.parse(item.updatedAt);
      if (!Number.isNaN(ts) && now - ts > maxAgeMs) {
        return false;
      }
    }

    const combined = `${item.title} ${item.status || ''} ${item.category || ''} ${item.update}`;
    if (RESOLVED_FEED_PATTERN.test(combined)) {
      return false;
    }

    if (keywords.length > 0 && !matchesKeywords([item.title, item.status, item.category, item.update], keywords)) {
      return false;
    }

    return true;
  });

  if (activeItems.length === 0) {
    return {
      ...base,
      status: 'ok',
      statusText: STATUS_TEXT.ok,
      incidents: [],
      components: [],
    };
  }

  let status = 'degraded';
  const allMaintenance = activeItems.every((i) =>
    MAINTENANCE_FEED_PATTERN.test(`${i.title} ${i.update}`)
  );

  const incidents = activeItems.slice(0, 5).map((item) => {
    const combined = `${item.title} ${item.update}`;
    const isMaintenance = MAINTENANCE_FEED_PATTERN.test(combined);
    if (OUTAGE_FEED_PATTERN.test(combined)) {
      status = pickHigherSeverity(status, 'outage');
    } else if (isMaintenance && status !== 'outage') {
      status = allMaintenance ? 'maintenance' : pickHigherSeverity(status, 'degraded');
    }

    return {
      title: item.title || 'Driftsmelding',
      update: truncateText(item.update || 'Se originalmelding for detaljer.', 320),
      updatedAt: item.updatedAt || null,
      url: resolveSafeUrl(item.url, base.url) || base.url,
      type: isMaintenance ? 'maintenance' : 'incident',
    };
  });

  return {
    ...base,
    status,
    statusText: STATUS_TEXT[status] || STATUS_TEXT.degraded,
    incidents,
    components: [],
  };
}

async function checkHttp(source, base, { fetchCache }) {
  const targetUrl = source.apiUrl || source.api || source.url;
  const response = await fetchCachedText(targetUrl, { fetchCache });

  if (response.ok) {
    if (source.expectedText && !response.text.includes(source.expectedText)) {
      return {
        ...base,
        status: 'degraded',
        statusText: STATUS_TEXT.degraded,
        incidents: [
          {
            title: 'Uventet innhold i svar',
            update: 'Tjenesten svarte med HTTP 200, men forventet innhold ble ikke funnet.',
            updatedAt: new Date().toISOString(),
            url: base.url,
            type: 'incident',
          },
        ],
        components: [],
      };
    }

    return {
      ...base,
      status: 'ok',
      statusText: STATUS_TEXT.ok,
      incidents: [],
      components: [],
    };
  }

  const isServerError = response.status >= 500;
  const status = isServerError ? 'outage' : 'degraded';

  return {
    ...base,
    status,
    statusText: STATUS_TEXT[status],
    incidents: [
      {
        title: `HTTP ${response.status} fra tjenesten`,
        update: `Endepunktet returnerte statuskode ${response.status} ${response.statusText || ''}`.trim(),
        updatedAt: new Date().toISOString(),
        url: base.url,
        type: 'incident',
      },
    ],
    components: [],
  };
}

function buildUnknownResult(base, errorMessage) {
  return {
    ...base,
    status: 'unknown',
    statusText: STATUS_TEXT.unknown,
    error: errorMessage,
    incidents: [],
    components: [],
  };
}

function normalizeKeywords(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((kw) => String(kw || '').trim().toLowerCase())
    .filter(Boolean);
}

function matchesKeywords(texts, normalizedKeywords) {
  if (normalizedKeywords.length === 0) return true;
  const haystack = texts
    .filter(Boolean)
    .map((t) => cleanText(t).toLowerCase())
    .join(' ');
  if (!haystack) return false;
  return normalizedKeywords.some((kw) => haystack.includes(kw));
}

function pickHigherSeverity(current, candidate) {
  const currentRank = SEVERITY_ORDER[current] ?? 0;
  const candidateRank = SEVERITY_ORDER[candidate] ?? 0;
  return candidateRank > currentRank ? candidate : current;
}

function parseFeedItems(xml) {
  const items = [];
  const blockRegex = /<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi;
  let match;

  while ((match = blockRegex.exec(xml)) !== null) {
    const block = match[1];
    const title = cleanText(extractTag(block, 'title'));
    const description = cleanText(
      extractTag(block, 'description')
      || extractTag(block, 'summary')
      || extractTag(block, 'content')
    );
    const category = cleanText(extractTag(block, 'category'));
    const status = cleanText(extractTag(block, 'status'));
    const link = extractLink(block);
    const rawDate = extractTag(block, 'pubDate')
      || extractTag(block, 'updated')
      || extractTag(block, 'published')
      || extractTag(block, 'dc:date');

    const rawSolvedDate = extractTag(block, 'sikt:solvedDate');

    let updatedAt = null;
    if (rawDate) {
      const parsed = new Date(rawDate.trim());
      if (!Number.isNaN(parsed.getTime())) {
        updatedAt = parsed.toISOString();
      }
    }

    let solvedAt = null;
    if (rawSolvedDate) {
      const parsedSolved = new Date(rawSolvedDate.trim());
      if (!Number.isNaN(parsedSolved.getTime())) {
        solvedAt = parsedSolved.toISOString();
      }
    }

    if (title || description) {
      items.push({ title, update: description, category, status, url: link, updatedAt, solvedAt });
    }
  }

  return items;
}

function extractTag(block, tagName) {
  const regex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = regex.exec(block);
  if (!match) return '';
  return match[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').trim();
}

function extractLink(block) {
  const atomHref = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\/?>/i.exec(block);
  if (atomHref?.[1]) return atomHref[1].trim();
  return extractTag(block, 'link');
}

function extractGoogleIncidentTitle(externalDesc, serviceName) {
  const raw = String(externalDesc || '').trim();
  if (!raw) {
    return cleanText(serviceName || 'Aktiv driftsmelding');
  }

  // Google Workspace bruker ofte markdown-blokker som "**Title**\n<kort tittel>\n**Description**\n..."
  const titleBlockMatch = /\*\*Title\*\*\s*\r?\n+([^\r\n]+)/i.exec(raw);
  const candidate = titleBlockMatch?.[1] || raw.split(/\r?\n+/)[0] || raw;
  const cleaned = cleanText(candidate.replace(/^[#*\s-]+/, '').replace(/\*\*/g, ''));
  return truncateText(cleaned || cleanText(serviceName || 'Aktiv driftsmelding'), 160);
}

function cleanText(input) {
  if (!input) return '';
  return String(input)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text, maxLength) {
  if (!text || text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

function isSafeHttpUrl(value) {
  if (!value || typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function resolveSafeUrl(value, baseUrl) {
  if (!value || typeof value !== 'string') return '';
  try {
    const parsed = baseUrl ? new URL(value, baseUrl) : new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

function slugify(text) {
  return String(text || 'kilde')
    .toLowerCase()
    .replace(/[æ]/g, 'ae')
    .replace(/[ø]/g, 'o')
    .replace(/[å]/g, 'a')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
