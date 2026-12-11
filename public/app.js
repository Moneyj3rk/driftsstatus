/**
 * Klientkode for driftsstatus-dashboard.
 *
 * Endre `STATUS_ENDPOINT` til '/api/status' dersom backend senere flyttes til
 * Cloudflare Workers.
 */

const STATUS_ENDPOINT = './status.json';
const REFRESH_INTERVAL_MS = 2 * 60 * 1000; // 2 minutter
const FRESHNESS_TICK_MS = 15 * 1000;       // Oppdater relativ tid / 15-min-varsel
const STALE_WARN_MINUTES = 15;
const STALE_ERROR_MINUTES = 30;

const IS_TV_MODE = new URLSearchParams(window.location.search).get('tv') === '1';

const SEVERITY_RANK = {
  outage: 0,
  degraded: 1,
  unknown: 2,
  maintenance: 3,
  ok: 4,
};

const STATUS_LABELS = {
  ok: 'Normal drift',
  degraded: 'Redusert drift',
  outage: 'Driftsavbrudd',
  maintenance: 'Vedlikehold',
  unknown: 'Ukjent status',
};

const state = {
  data: null,
  lastFetchError: null,
  isFetching: false,
  filterMode: 'all',      // 'all' | 'issues'
  selectedCategory: 'all',
  searchQuery: '',
};

const dom = {
  overallStatus: document.getElementById('overall-status'),
  overallIcon: document.getElementById('overall-icon'),
  overallTitle: document.getElementById('overall-title'),
  summaryCounters: document.getElementById('summary-counters'),
  tvClock: document.getElementById('tv-clock'),
  freshness: document.getElementById('freshness'),
  freshnessIcon: document.getElementById('freshness-icon'),
  freshnessText: document.getElementById('freshness-text'),
  refreshBtn: document.getElementById('refresh-btn'),
  incidentsSection: document.getElementById('incidents-section'),
  incidentsCount: document.getElementById('incidents-count'),
  incidentsList: document.getElementById('incidents-list'),
  servicesCount: document.getElementById('services-count'),
  servicesGrid: document.getElementById('services-grid'),
  emptyState: document.getElementById('empty-state'),
  filterButtons: Array.from(document.querySelectorAll('.seg-btn[data-filter]')),
  filterIssuesBtn: document.getElementById('filter-issues-btn'),
  categoryFilters: document.getElementById('category-filters'),
  searchInput: document.getElementById('search-input'),
};

function init() {
  if (IS_TV_MODE) {
    document.documentElement.dataset.tv = '1';
    updateTvClock();
    setInterval(updateTvClock, 15_000);
    scheduleDailyReloadAt(4, 0);
  } else {
    bindControls();
  }

  fetchStatus();
  setInterval(fetchStatus, REFRESH_INTERVAL_MS);
  setInterval(renderFreshness, FRESHNESS_TICK_MS);
}

function bindControls() {
  if (dom.refreshBtn) {
    dom.refreshBtn.addEventListener('click', () => {
      fetchStatus({ manual: true });
    });
  }

  for (const btn of dom.filterButtons) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.filter || 'all';
      state.filterMode = mode;
      for (const b of dom.filterButtons) {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      }
      renderServices();
    });
  }

  if (dom.searchInput) {
    dom.searchInput.addEventListener('input', (event) => {
      state.searchQuery = event.target.value.trim().toLowerCase();
      renderServices();
    });
  }

  if (dom.categoryFilters) {
    dom.categoryFilters.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-category]');
      if (!btn) return;
      state.selectedCategory = btn.dataset.category || 'all';
      renderCategoryFilters();
      renderServices();
    });
  }
}

async function fetchStatus({ manual = false } = {}) {
  if (state.isFetching) return;
  state.isFetching = true;
  if (manual && dom.refreshBtn) {
    dom.refreshBtn.disabled = true;
    dom.refreshBtn.textContent = 'Oppdaterer…';
  }

  try {
    const separator = STATUS_ENDPOINT.includes('?') ? '&' : '?';
    const requestUrl = `${STATUS_ENDPOINT}${separator}_t=${Date.now()}`;
    const response = await fetch(requestUrl, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const payload = await response.json();
    if (!payload || !Array.isArray(payload.sources)) {
      throw new Error('Ugyldig statusformat');
    }

    state.data = payload;
    state.lastFetchError = null;
    renderAll();
  } catch (err) {
    state.lastFetchError = err?.message || 'Tilkoblingsfeil';
    renderFreshness();
    if (!state.data) {
      renderInitialError();
    }
  } finally {
    state.isFetching = false;
    if (dom.refreshBtn) {
      dom.refreshBtn.disabled = false;
      dom.refreshBtn.textContent = 'Oppdater';
    }
  }
}

function renderAll() {
  renderTopbar();
  renderFreshness();
  renderIncidents();
  if (!IS_TV_MODE) {
    renderCategoryFilters();
  }
  renderServices();
}

function renderInitialError() {
  dom.overallStatus.dataset.status = 'unknown';
  dom.overallIcon.replaceChildren(createStatusSvg('unknown'));
  dom.overallTitle.textContent = 'Kunne ikke laste driftsstatus';
  dom.summaryCounters.textContent = 'Kontroller at status.json finnes og prøv igjen.';
}

function renderTopbar() {
  const sources = state.data?.sources || [];
  const counts = {
    ok: 0,
    degraded: 0,
    outage: 0,
    maintenance: 0,
    unknown: 0,
  };

  for (const source of sources) {
    const key = counts[source.status] !== undefined ? source.status : 'unknown';
    counts[key] += 1;
  }

  const issueCount = counts.outage + counts.degraded + counts.unknown;
  let overall = 'ok';
  let headline = 'Alle systemer normale';

  if (sources.length === 0) {
    overall = 'unknown';
    headline = 'Ingen kilder konfigurert';
  } else if (counts.outage > 0) {
    overall = 'outage';
    headline = issueCount === 1 ? '1 aktivt driftsavvik' : `${issueCount} aktive driftsavvik`;
  } else if (counts.degraded > 0) {
    overall = 'degraded';
    headline = issueCount === 1 ? '1 aktivt avvik' : `${issueCount} aktive avvik`;
  } else if (counts.unknown > 0) {
    overall = 'unknown';
    headline = counts.unknown === 1 ? '1 kilde utilgjengelig' : `${counts.unknown} kilder utilgjengelige`;
  } else if (counts.maintenance > 0) {
    overall = 'maintenance';
    headline = counts.maintenance === 1 ? 'Planlagt vedlikehold pågår' : `${counts.maintenance} tjenester har vedlikehold`;
  }

  dom.overallStatus.dataset.status = overall;
  dom.overallIcon.replaceChildren(createStatusSvg(overall));
  dom.overallTitle.textContent = headline;

  // Kompakt tellersammendrag (f.eks. 12 OK · 1 Redusert · 0 Nede)
  const parts = [
    { label: 'OK', value: counts.ok, emphasis: 'none' },
    { label: 'Redusert', value: counts.degraded, emphasis: counts.degraded > 0 ? 'degraded' : 'none' },
    { label: 'Nede', value: counts.outage, emphasis: counts.outage > 0 ? 'outage' : 'none' },
  ];

  if (counts.maintenance > 0) {
    parts.push({ label: 'Vedlikehold', value: counts.maintenance, emphasis: 'maintenance' });
  }
  if (counts.unknown > 0) {
    parts.push({ label: 'Ukjent', value: counts.unknown, emphasis: 'degraded' });
  }

  const frag = document.createDocumentFragment();
  parts.forEach((part, index) => {
    if (index > 0) {
      const sep = document.createElement('span');
      sep.className = 'counter-sep';
      sep.textContent = '·';
      sep.setAttribute('aria-hidden', 'true');
      frag.appendChild(sep);
    }

    const item = document.createElement('span');
    item.className = 'counter-item';
    if (part.emphasis !== 'none') {
      item.dataset.emphasis = part.emphasis;
    }

    const num = document.createElement('strong');
    num.textContent = String(part.value);

    const lbl = document.createElement('span');
    lbl.textContent = part.label;

    item.append(num, lbl);
    frag.appendChild(item);
  });

  dom.summaryCounters.replaceChildren(frag);

  if (dom.filterIssuesBtn) {
    const totalAttention = issueCount + counts.maintenance;
    dom.filterIssuesBtn.textContent = totalAttention > 0
      ? `Kun avvik (${totalAttention})`
      : 'Kun avvik';
  }
}

function renderFreshness() {
  const updatedAtRaw = state.data?.updatedAt;
  const updatedMs = updatedAtRaw ? Date.parse(updatedAtRaw) : Number.NaN;
  const hasValidTime = !Number.isNaN(updatedMs);

  if (state.lastFetchError) {
    dom.freshness.dataset.state = 'error';
    dom.freshnessIcon.replaceChildren(createStatusSvg('outage'));
    const fallbackTime = hasValidTime ? ` (sist ${formatClock(updatedMs)})` : '';
    dom.freshnessText.textContent = `Hentefeil${fallbackTime}`;
    return;
  }

  if (!hasValidTime) {
    dom.freshness.dataset.state = 'stale';
    dom.freshnessIcon.replaceChildren(createClockSvg());
    dom.freshnessText.textContent = 'Venter på data…';
    return;
  }

  const ageMinutes = Math.max(0, Math.floor((Date.now() - updatedMs) / 60_000));
  const clockStr = formatClock(updatedMs);
  const relStr = ageMinutes < 1 ? 'nå' : `${ageMinutes} min siden`;

  if (ageMinutes >= STALE_ERROR_MINUTES) {
    dom.freshness.dataset.state = 'error';
    dom.freshnessIcon.replaceChildren(createStatusSvg('outage'));
    dom.freshnessText.textContent = `Utdatert · ${clockStr} (${relStr})`;
  } else if (ageMinutes >= STALE_WARN_MINUTES) {
    dom.freshness.dataset.state = 'stale';
    dom.freshnessIcon.replaceChildren(createStatusSvg('degraded'));
    dom.freshnessText.textContent = `Sist oppdatert ${clockStr} (${relStr})`;
  } else {
    dom.freshness.dataset.state = 'ok';
    dom.freshnessIcon.replaceChildren(createClockSvg());
    dom.freshnessText.textContent = `Sist oppdatert ${clockStr} (${relStr})`;
  }
}

function renderIncidents() {
  const sources = sortSources(state.data?.sources || []);
  const alerts = [];

  for (const source of sources) {
    const incidents = Array.isArray(source.incidents) ? source.incidents : [];
    const components = Array.isArray(source.components) ? source.components : [];

    if (incidents.length > 0) {
      incidents.forEach((incident, idx) => {
        alerts.push({
          source,
          status: incident.type === 'maintenance' ? 'maintenance' : source.status,
          statusText: incident.type === 'maintenance'
            ? STATUS_LABELS.maintenance
            : (source.statusText || STATUS_LABELS[source.status] || STATUS_LABELS.degraded),
          title: incident.title || 'Aktiv driftsmelding',
          update: incident.update || '',
          updatedAt: incident.updatedAt || null,
          url: safeUrl(incident.url) || safeUrl(source.url),
          // Vis påvirkede delkomponenter samlet på første melding for kilden
          components: idx === 0 ? components : [],
        });
      });
    } else if (components.length > 0 || source.status !== 'ok') {
      const title = source.status === 'unknown'
        ? 'Kunne ikke verifisere status fra kilden'
        : `${source.statusText || STATUS_LABELS[source.status] || 'Avvik'} registrert`;
      const update = source.error
        || (components.length > 0
          ? `${components.length} ${components.length === 1 ? 'delkomponent har' : 'delkomponenter har'} avvik.`
          : 'Se leverandørens statusside for oppdatert informasjon.');

      alerts.push({
        source,
        status: source.status,
        statusText: source.statusText || STATUS_LABELS[source.status] || STATUS_LABELS.unknown,
        title,
        update,
        updatedAt: state.data?.updatedAt || null,
        url: safeUrl(source.url),
        components,
      });
    }
  }

  if (alerts.length === 0) {
    dom.incidentsSection.hidden = true;
    dom.incidentsList.replaceChildren();
    dom.incidentsCount.textContent = '0';
    return;
  }

  // På infoskjerm begrenses antall synlige varselrader slik at siden aldri scroller
  const visibleAlerts = IS_TV_MODE ? alerts.slice(0, 4) : alerts;
  dom.incidentsSection.hidden = false;
  dom.incidentsCount.textContent = String(alerts.length);

  const frag = document.createDocumentFragment();
  for (const alert of visibleAlerts) {
    const row = document.createElement('article');
    row.className = 'incident-row';
    row.setAttribute('role', 'listitem');
    row.dataset.status = alert.status;

    const body = document.createElement('div');
    body.className = 'incident-body';

    const head = document.createElement('div');
    head.className = 'incident-head';

    const srcName = document.createElement('span');
    srcName.className = 'incident-source';
    srcName.textContent = alert.source.name;
    head.appendChild(srcName);

    if (alert.source.category) {
      const cat = document.createElement('span');
      cat.className = 'incident-category';
      cat.textContent = alert.source.category;
      head.appendChild(cat);
    }

    const titleEl = document.createElement('h3');
    titleEl.className = 'incident-title';
    if (alert.url) {
      const link = document.createElement('a');
      link.className = 'incident-link';
      link.href = alert.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = alert.title;
      link.appendChild(createExternalLinkSvg());
      titleEl.appendChild(link);
    } else {
      titleEl.textContent = alert.title;
    }

    body.append(head, titleEl);

    if (alert.update) {
      const p = document.createElement('p');
      p.className = 'incident-update';
      p.textContent = alert.update;
      body.appendChild(p);
    }

    if (alert.components.length > 0) {
      const compWrap = document.createElement('div');
      compWrap.className = 'affected-components';
      const maxTags = IS_TV_MODE ? 6 : 16;

      for (const comp of alert.components.slice(0, maxTags)) {
        const tag = document.createElement('span');
        tag.className = 'component-tag';
        tag.dataset.status = comp.status || 'degraded';

        const compName = document.createElement('span');
        compName.textContent = comp.name;

        const compState = document.createElement('span');
        compState.className = 'component-tag-status';
        compState.textContent = `· ${comp.statusText || STATUS_LABELS[comp.status] || 'Avvik'}`;

        tag.append(compName, compState);
        compWrap.appendChild(tag);
      }

      if (alert.components.length > maxTags) {
        const more = document.createElement('span');
        more.className = 'component-tag';
        more.textContent = `+${alert.components.length - maxTags} flere`;
        compWrap.appendChild(more);
      }

      body.appendChild(compWrap);
    }

    const aside = document.createElement('div');
    aside.className = 'incident-aside';
    aside.appendChild(createStatusBadge(alert.status, alert.statusText));

    if (alert.updatedAt) {
      const timeEl = document.createElement('time');
      timeEl.className = 'incident-time';
      timeEl.dateTime = alert.updatedAt;
      timeEl.textContent = formatDateTime(alert.updatedAt);
      aside.appendChild(timeEl);
    }

    row.append(body, aside);
    frag.appendChild(row);
  }

  dom.incidentsList.replaceChildren(frag);
}

function renderCategoryFilters() {
  const sources = state.data?.sources || [];
  const categories = [...new Set(sources.map((s) => s.category).filter(Boolean))];

  if (categories.length <= 1) {
    dom.categoryFilters.hidden = true;
    dom.categoryFilters.replaceChildren();
    state.selectedCategory = 'all';
    return;
  }

  if (state.selectedCategory !== 'all' && !categories.includes(state.selectedCategory)) {
    state.selectedCategory = 'all';
  }

  dom.categoryFilters.hidden = false;
  const frag = document.createDocumentFragment();
  const options = [{ key: 'all', label: 'Alle kategorier' }, ...categories.map((c) => ({ key: c, label: c }))];

  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-btn';
    btn.dataset.category = opt.key;
    const isActive = state.selectedCategory === opt.key;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
    btn.textContent = opt.label;
    frag.appendChild(btn);
  }

  dom.categoryFilters.replaceChildren(frag);
}

function renderServices() {
  const allSources = sortSources(state.data?.sources || []);

  const filtered = IS_TV_MODE
    ? allSources
    : allSources.filter((source) => {
      if (state.filterMode === 'issues' && source.status === 'ok') {
        return false;
      }
      if (state.selectedCategory !== 'all' && source.category !== state.selectedCategory) {
        return false;
      }
      if (state.searchQuery) {
        const haystack = [
          source.name,
          source.category,
          source.statusText,
          ...(source.components || []).map((c) => c.name),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(state.searchQuery)) {
          return false;
        }
      }
      return true;
    });

  dom.servicesCount.textContent = filtered.length === allSources.length
    ? String(allSources.length)
    : `${filtered.length} / ${allSources.length}`;

  // Tilpass rutenett-tetthet etter antall tjenester (1 til 30+)
  let density = 'medium';
  if (filtered.length <= 2) {
    density = 'sparse';
  } else if (filtered.length >= 17) {
    density = 'compact';
  } else if (filtered.length >= 13) {
    density = 'dense';
  }
  dom.servicesGrid.dataset.density = density;

  if (filtered.length === 0) {
    dom.servicesGrid.replaceChildren();
    dom.emptyState.hidden = false;
    return;
  }

  dom.emptyState.hidden = true;
  const frag = document.createDocumentFragment();

  for (const source of filtered) {
    const href = safeUrl(source.url);
    const el = document.createElement(href ? 'a' : 'div');
    el.className = 'service-item';
    el.setAttribute('role', 'listitem');
    el.dataset.status = source.status || 'unknown';

    if (href) {
      el.href = href;
      el.target = '_blank';
      el.rel = 'noopener noreferrer';
    }

    const info = document.createElement('div');
    info.className = 'service-info';

    const name = document.createElement('span');
    name.className = 'service-name';
    name.textContent = source.name;
    info.appendChild(name);

    const metaParts = [];
    if (source.category) {
      metaParts.push(source.category);
    }

    const incidentCount = Array.isArray(source.incidents) ? source.incidents.length : 0;
    const compCount = Array.isArray(source.components) ? source.components.length : 0;
    let hasAlertMeta = false;

    if (incidentCount > 0) {
      metaParts.push(`${incidentCount} ${incidentCount === 1 ? 'aktiv melding' : 'aktive meldinger'}`);
      hasAlertMeta = true;
    }
    if (compCount > 0) {
      metaParts.push(`${compCount} ${compCount === 1 ? 'berørt komponent' : 'berørte komponenter'}`);
      hasAlertMeta = true;
    }
    if (source.status === 'unknown' && source.error) {
      metaParts.push(source.error);
      hasAlertMeta = true;
    }

    if (metaParts.length > 0) {
      const meta = document.createElement('span');
      meta.className = hasAlertMeta ? 'service-meta has-alert' : 'service-meta';
      meta.textContent = metaParts.join(' · ');
      info.appendChild(meta);
    }

    const badge = createStatusBadge(
      source.status || 'unknown',
      source.statusText || STATUS_LABELS[source.status] || STATUS_LABELS.unknown
    );

    el.append(info, badge);
    frag.appendChild(el);
  }

  dom.servicesGrid.replaceChildren(frag);
}

function sortSources(sources) {
  return [...sources].sort((a, b) => {
    const rankA = SEVERITY_RANK[a.status] ?? 99;
    const rankB = SEVERITY_RANK[b.status] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    return String(a.name || '').localeCompare(String(b.name || ''), 'nb');
  });
}

function createStatusBadge(status, label) {
  const badge = document.createElement('span');
  badge.className = 'status-badge';
  badge.dataset.status = status;

  const icon = createStatusSvg(status);
  const text = document.createElement('span');
  text.textContent = label;

  badge.append(icon, text);
  return badge;
}

function createStatusSvg(status) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  if (status === 'ok') {
    svg.appendChild(svgEl('circle', { cx: '8', cy: '8', r: '6.25', stroke: 'currentColor', 'stroke-width': '1.5' }));
    svg.appendChild(svgEl('path', { d: 'M5.25 8.15L7.1 10L10.85 6.1', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  } else if (status === 'degraded') {
    svg.appendChild(svgEl('path', { d: 'M8 2.2L14.2 13.1H1.8L8 2.2Z', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linejoin': 'round' }));
    svg.appendChild(svgEl('path', { d: 'M8 6.1V9.3', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round' }));
    svg.appendChild(svgEl('circle', { cx: '8', cy: '11.2', r: '0.8', fill: 'currentColor' }));
  } else if (status === 'outage') {
    svg.appendChild(svgEl('circle', { cx: '8', cy: '8', r: '6.25', stroke: 'currentColor', 'stroke-width': '1.5' }));
    svg.appendChild(svgEl('path', { d: 'M5.75 5.75L10.25 10.25M10.25 5.75L5.75 10.25', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round' }));
  } else if (status === 'maintenance') {
    svg.appendChild(svgEl('circle', { cx: '8', cy: '8', r: '6.25', stroke: 'currentColor', 'stroke-width': '1.5' }));
    svg.appendChild(svgEl('path', { d: 'M8 4.8V8.2L10.4 9.6', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  } else {
    svg.appendChild(svgEl('circle', { cx: '8', cy: '8', r: '6.25', stroke: 'currentColor', 'stroke-width': '1.5' }));
    svg.appendChild(svgEl('path', { d: 'M6.4 6.1C6.65 5.3 7.25 4.9 8.05 4.9C8.95 4.9 9.55 5.45 9.55 6.2C9.55 6.85 9.15 7.2 8.55 7.55C8.1 7.8 8 8.05 8 8.6', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round' }));
    svg.appendChild(svgEl('circle', { cx: '8', cy: '10.8', r: '0.8', fill: 'currentColor' }));
  }

  return svg;
}

function createClockSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.appendChild(svgEl('circle', { cx: '8', cy: '8', r: '6.25', stroke: 'currentColor', 'stroke-width': '1.4' }));
  svg.appendChild(svgEl('path', { d: 'M8 4.6V8.1L10.3 9.4', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return svg;
}

function createExternalLinkSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.appendChild(svgEl('path', { d: 'M6.5 3.5H3.75C3.06 3.5 2.5 4.06 2.5 4.75V12.25C2.5 12.94 3.06 13.5 3.75 13.5H11.25C11.94 13.5 12.5 12.94 12.5 12.25V9.5', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round' }));
  svg.appendChild(svgEl('path', { d: 'M9.5 2.5H13.5V6.5M13.3 2.7L7.5 8.5', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return svg;
}

function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  return el;
}

function safeUrl(value) {
  if (!value || typeof value !== 'string') return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

function formatClock(timestampMs) {
  return new Intl.DateTimeFormat('nb-NO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(timestampMs));
}

function formatDateTime(isoString) {
  const ms = Date.parse(isoString);
  if (Number.isNaN(ms)) return '';
  const date = new Date(ms);
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear()
    && date.getMonth() === now.getMonth()
    && date.getDate() === now.getDate();

  if (sameDay) {
    return `I dag kl. ${formatClock(ms)}`;
  }

  return new Intl.DateTimeFormat('nb-NO', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function updateTvClock() {
  if (!dom.tvClock) return;
  dom.tvClock.textContent = formatClock(Date.now());
}

/**
 * Planlegger en stille `location.reload()` én gang i døgnet kl. 04:00 (lokal tid)
 * for infoskjerm-modus slik at nettleserminne og sidekode alltid holdes friskt.
 */
function scheduleDailyReloadAt(hour, minute) {
  const now = new Date();
  const next = new Date(now);
  next.setHours(hour, minute, 0, 0);
  if (next.getTime() <= now.getTime() + 60_000) {
    next.setDate(next.getDate() + 1);
  }

  const delayMs = next.getTime() - now.getTime();
  setTimeout(() => {
    window.location.reload();
  }, delayMs);
}

init();
