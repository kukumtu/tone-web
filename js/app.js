import {
  todayKey, addDays, dateFromKey, dateKey, keysBetween, dayTitle, dayShort, escapeHTML as esc, icon, zoneForScore
} from './util.js';
import { COL } from './charts.js';
import { generateDemo } from './demo.js';
import { Auth, HealthAPIClient, SyncEngine, currentRedirectUri, HEALTH_SCOPES } from './api.js';
import { computeStrain, analyzeSleep, analyze, journalImpacts } from './analytics.js';
import { renderView } from './views.js';

const KEYS = {
  days: 'tone.web.days.v1',
  journal: 'tone.web.journal.v1',
  settings: 'tone.web.settings.v1',
  meta: 'tone.web.meta.v1'
};
const VIEW_META = {
  home: 'Home',
  ans: 'ANS Balance & Stress',
  advanced: 'Advanced Readiness',
  sleep: 'Sleep Architecture',
  cardio: 'Cardio & Fitness',
  behavioral: 'Behavioral & Environmental',
  training: 'Training & Recovery',
  viz: 'Key Visualizations',
  analytics: 'Recovery Analytics',
  settings: 'Settings',
  guide: 'Metrics Guide'
};

const auth = new Auth();

const state = {
  view: 'home',
  selectedKey: todayKey(),
  days: {},
  journal: {},
  analyses: {},
  sleepAnalyses: {},
  strains: {},
  journalImpacts: [],
  demoMode: false,
  profileName: null,
  lastSyncAt: null,
  syncLog: [],
  syncing: false,
  syncMessage: '',
  syncProgress: 0,
  lastError: null,
  settings: { daysBack: 90, hrDaysBack: 14, age: 30, baseSleepNeedMinutes: 456, maxHROverride: 0 }
};

const $ = sel => document.querySelector(sel);

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    state.lastError = 'Browser storage is full. Reduce Intraday HR days or reset older data.';
    return false;
  }
}
function saveDays() {
  // prune old HR samples to keep localStorage small
  const cutoff = addDays(todayKey(), -Math.max(settingsHrDays(), 14));
  for (const [k, rec] of Object.entries(state.days)) {
    if (k < cutoff && rec.hrSamples && rec.hrSamples.length) rec.hrSamples = [];
  }
  saveJSON(KEYS.days, state.days);
}
function settingsHrDays() { return state.settings.hrDaysBack || 14; }
function saveJournal() { saveJSON(KEYS.journal, state.journal); }
function saveSettings() { saveJSON(KEYS.settings, state.settings); }
function saveMeta() {
  saveJSON(KEYS.meta, {
    demoMode: state.demoMode,
    profileName: state.profileName,
    lastSyncAt: state.lastSyncAt,
    syncLog: state.syncLog
  });
}

function loadState() {
  state.days = loadJSON(KEYS.days, {});
  state.journal = loadJSON(KEYS.journal, {});
  state.settings = { ...state.settings, ...loadJSON(KEYS.settings, {}) };
  const meta = loadJSON(KEYS.meta, {});
  state.demoMode = !!meta.demoMode;
  state.profileName = meta.profileName || null;
  state.lastSyncAt = meta.lastSyncAt || null;
  state.syncLog = Array.isArray(meta.syncLog) ? meta.syncLog : [];
}

function mainSleepOf(record) {
  if (!record || !record.sleepSessions || !record.sleepSessions.length) return null;
  const flagged = record.sleepSessions.find(s => s.isMainSleep);
  if (flagged) return flagged;
  return [...record.sleepSessions].sort((a, b) => b.minutesAsleep - a.minutesAsleep)[0];
}

function maxHR() {
  return state.settings.maxHROverride > 0 ? state.settings.maxHROverride : 208 - 0.7 * state.settings.age;
}

function recompute() {
  const mhr = maxHR();
  const strains = {};
  const strainScalar = {};
  for (const [key, rec] of Object.entries(state.days)) {
    const result = computeStrain(rec, rec.restingHR ?? null, mhr);
    strains[key] = result;
    strainScalar[key] = result.strain;
  }
  state.strains = strains;
  const sleepCfg = {
    baselineNeedMinutes: Number(state.settings.baseSleepNeedMinutes) || 456,
    debtRepayFraction: 0.30,
    maxDebtMinutes: 300,
    maxDebtGainPerNightMinutes: 180,
    strainNeedBoostMaxMinutes: 45
  };
  state.sleepAnalyses = analyzeSleep(state.days, sleepCfg, strainScalar);
  state.analyses = analyze(state.days, state.sleepAnalyses, strains, mhr);
  state.journalImpacts = journalImpacts(state.journal, state.days);

  const avail = Object.keys(state.days).sort();
  if (state.selectedKey > todayKey()) state.selectedKey = todayKey();
  if (!state.days[state.selectedKey] && state.selectedKey !== todayKey() && avail.length) {
    state.selectedKey = avail[avail.length - 1];
  }
}

function makeCtx() {
  return {
    state,
    days: state.days,
    journal: state.journal,
    analyses: state.analyses,
    sleep: state.sleepAnalyses,
    strains: state.strains,
    journalImpacts: state.journalImpacts,
    selectedKey: state.selectedKey,
    todayKey: todayKey(),
    settings: state.settings,
    auth,
    mainSleep: mainSleepOf
  };
}

// ---------- shell rendering ----------
const NAV = [
  { group: 'Overview', items: [['home', 'Home', 'home']] },
  { group: 'Insights', items: [['ans', 'ANS Balance & Stress', 'wave'], ['advanced', 'Advanced Readiness', 'heart'], ['sleep', 'Sleep Architecture', 'bed'], ['cardio', 'Cardio & Fitness', 'wave'], ['behavioral', 'Behavioral & Environmental', 'flower']] },
  { group: 'Trends', items: [['training', 'Training & Recovery', 'flame'], ['viz', 'Key Visualizations', 'trend'], ['analytics', 'Recovery Analytics', 'grid']] },
  { group: 'More', items: [['guide', 'Metrics Guide', 'book'], ['settings', 'Settings', 'settings']] }
];
const ALT_ICONS = { behavioral: 'wine', advanced: 'heart' };
const NAV_ICONS = { home: 'house', ans: 'wave', advanced: 'battery', sleep: 'bed', cardio: 'heart', behavioral: 'bolt', training: 'flame', viz: 'trend', analytics: 'grid', guide: 'book', settings: 'settings' };
function navIcon(id, size, color) {
  return icon(NAV_ICONS[id] || 'wave', size, color);
}

function renderShell() {
  const av = state.analyses[state.selectedKey];
  const today = todayKey();
  const app = $('#app');
  app.innerHTML = `
  <aside class="sidebar">
    <div class="brand">
      <div class="brand-mark">${icon('wave', 22, COL.teal)}</div>
      <div><div class="brand-name">TONE</div><div class="brand-sub">Autonomic Readiness</div></div>
    </div>
    <nav class="nav">
      ${NAV.map(group => `<div class="nav-group"><div class="nav-label">${group.group}</div>${group.items.map(([id, label, ic]) => `<a class="nav-item ${state.view === id ? 'active' : ''}" href="#${id}" data-nav="${id}">${navIcon(id, 17, state.view === id ? COL.teal : COL.sec)}<span>${label}</span></a>`).join('')}</div>`).join('')}
    </nav>
    <div class="sidebar-foot">
      <div class="conn-chip ${auth.isConnected ? 'live' : 'offline'}">
        <span class="dot" style="background:${auth.isConnected ? COL.green : COL.tert}"></span>
        <span>${auth.isConnected ? 'Google Health connected' : 'Demo / offline'}</span>
      </div>
      ${state.demoMode ? `<div class="demo-note">Mock data loaded. Connect Google Health in Settings.</div>` : ''}
    </div>
  </aside>
  <div class="main-wrap">
    <header class="topbar">
      <div class="topbar-left">
        <button class="icon-btn" data-action="prev-day" title="Previous day">${icon('chevL', 16)}</button>
        <div class="date-wrap">
          <input type="date" id="date-picker" class="date-input" value="${state.selectedKey}" max="${today}">
          <div class="date-sub">${dayTitle(state.selectedKey)} · ${state.selectedKey}</div>
        </div>
        <button class="icon-btn" data-action="next-day" title="Next day" ${state.selectedKey >= today ? 'disabled' : ''}>${icon('chevR', 16)}</button>
        ${state.selectedKey !== today ? `<button class="btn secondary small" data-action="today">Today</button>` : ''}
      </div>
      <div class="topbar-right">
        ${state.demoMode ? `<span class="pill" style="color:${COL.yellow};background:${COL.yellow}24;border-color:${COL.yellow}66">Demo data</span>` : ''}
        ${state.lastSyncAt ? `<span class="sync-meta">Synced ${relativeShort(state.lastSyncAt)}</span>` : ''}
        <span id="top-sync-status" class="sync-meta">${state.syncing ? `${esc(state.syncMessage || 'Syncing…')} · ${Math.round(state.syncProgress * 100)}%` : ''}</span>
        ${auth.isConnected ? `<button class="btn secondary small" data-action="sync" ${state.syncing ? 'disabled' : ''}>${state.syncing ? 'Syncing…' : `${icon('refresh', 14, COL.text)} Sync now`}</button>` : `<a class="btn primary small" href="#settings">${icon('link', 14, '#05101C')} Connect Google</a>`}
      </div>
    </header>
    <main id="view" class="view"></main>
  </div>
  <div id="toast" class="toast"></div>`;
  renderViewOnly();
}

function relativeShort(iso) {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '—';
  const diff = Math.round((Date.now() - ms) / 60000);
  if (diff < 1) return 'just now';
  if (diff < 60) return `${diff}m ago`;
  if (diff < 1440) return `${Math.round(diff / 60)}h ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function renderViewOnly() {
  const viewEl = $('#view');
  if (!viewEl) return;
  viewEl.innerHTML = renderView(state.view, makeCtx());
  viewEl.classList.toggle('guide-active', state.view === 'guide');
  // Active nav state
  document.querySelectorAll('.nav-item').forEach(a => {
    const active = a.dataset.nav === state.view;
    a.classList.toggle('active', active);
    const svg = a.querySelector('svg');
    if (svg) svg.setAttribute('stroke', active ? COL.teal : COL.sec);
  });
  document.title = `${VIEW_META[state.view] || 'Tone'} · Tone`;
}

function render() {
  renderShell();
}

function updateSyncBanner() {
  const status = $('#top-sync-status');
  if (status) status.textContent = state.syncing ? `${state.syncMessage || 'Syncing…'} · ${Math.round(state.syncProgress * 100)}%` : '';
  const msg = $('#settings-sync-message');
  if (msg) msg.textContent = state.syncMessage || '';
  const pct = $('#settings-sync-pct');
  if (pct) pct.textContent = `${Math.round(state.syncProgress * 100)}%`;
  const bar = $('#settings-sync-bar');
  if (bar) bar.style.width = `${state.syncProgress * 100}%`;
}

function toast(text) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

// ---------- actions ----------
function setViewFromHash() {
  const hash = (location.hash || '#home').slice(1);
  state.view = VIEW_META[hash] ? hash : 'home';
}

function startDemo(announce = true) {
  const dataset = generateDemo(120, 44);
  state.days = dataset.days;
  state.journal = dataset.journal;
  state.demoMode = true;
  state.selectedKey = todayKey();
  state.lastError = null;
  state.profileName = null;
  state.lastSyncAt = null;
  state.syncLog = [];
  saveDays();
  saveJournal();
  saveMeta();
  recompute();
  render();
  if (announce) toast('Demo data loaded (120 days)');
}

async function doSync(daysBackOverride, hrDaysBackOverride) {
  if (state.syncing) return;
  if (!auth.isConnected) {
    state.lastError = 'Not connected to Google. Connect Google Health in Settings first.';
    state.view = 'settings';
    location.hash = '#settings';
    render();
    return;
  }
  state.syncing = true;
  state.lastError = null;
  state.syncMessage = 'Starting…';
  state.syncProgress = 0;
  render();
  try {
    const client = new HealthAPIClient(auth);
    const engine = new SyncEngine(client);
    const daily = await engine.syncDailyMetrics(state.days, daysBackOverride ?? state.settings.daysBack, p => {
      state.syncMessage = p.message; state.syncProgress = p.fraction * 0.55; updateSyncBanner();
    });
    state.days = daily.updatedDays;
    state.syncLog = daily.log;
    if (daily.profile?.displayName) state.profileName = daily.profile.displayName;
    saveDays();
    recompute();

    const hr = await engine.syncIntradayHeartRate(state.days, hrDaysBackOverride ?? state.settings.hrDaysBack, 3, p => {
      state.syncMessage = p.message; state.syncProgress = 0.55 + p.fraction * 0.45; updateSyncBanner();
    });
    state.days = hr.updatedDays;
    state.syncLog = daily.log.concat(hr.log);
    state.lastSyncAt = new Date().toISOString();
    state.demoMode = false;
    saveDays();
    saveMeta();
    recompute();
    if (daily.log.some(e => e.isError) || hr.log.some(e => e.isError)) {
      state.lastError = 'Sync completed with warnings – see the Sync log in Settings.';
    }
  } catch (e) {
    state.lastError = e?.message || String(e);
  } finally {
    state.syncing = false;
    state.syncMessage = '';
    saveMeta();
    recompute();
    render();
  }
}

document.addEventListener('click', async e => {
  const dayBtn = e.target.closest('[data-select-day]');
  if (dayBtn) {
    const k = dayBtn.dataset.selectDay;
    if (state.days[k]) { state.selectedKey = k; render(); }
    return;
  }
  const factorBtn = e.target.closest('[data-journal-factor]');
  if (factorBtn) {
    const f = factorBtn.dataset.journalFactor;
    const dk = factorBtn.dataset.journalDate;
    const entry = state.journal[dk] || { date: dk, factors: [] };
    const set = new Set(entry.factors || []);
    if (set.has(f)) set.delete(f); else set.add(f);
    state.journal[dk] = { date: dk, factors: [...set] };
    saveJournal();
    state.journalImpacts = journalImpacts(state.journal, state.days);
    renderViewOnly();
    return;
  }
  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) return;
  const action = actionEl.dataset.action;
  if (action === 'prev-day') {
    state.selectedKey = addDays(state.selectedKey, -1);
    render();
  } else if (action === 'next-day') {
    const next = addDays(state.selectedKey, 1);
    if (next <= todayKey()) { state.selectedKey = next; render(); }
  } else if (action === 'today') {
    state.selectedKey = todayKey(); render();
  } else if (action === 'sync') {
    await doSync();
  } else if (action === 'connect') {
    const clientId = $('#client-id')?.value?.trim() || '';
    const clientSecret = $('#client-secret')?.value?.trim() || '';
    auth.saveConfig({ clientId, clientSecret });
    state.lastError = null;
    if (!auth.isValid) {
      state.lastError = 'Enter a valid Google OAuth Web client ID ending in .apps.googleusercontent.com.';
      render();
      return;
    }
    if (state.demoMode) {
      state.days = {}; state.journal = {}; state.demoMode = false;
      saveDays(); saveJournal(); saveMeta();
    }
    try {
      await auth.beginLogin();
    } catch (err) {
      state.lastError = err.message || String(err);
      render();
    }
  } else if (action === 'disconnect') {
    auth.disconnect();
    state.lastError = null;
    if (!state.demoMode && !Object.keys(state.days).length) startDemo(false);
    else { saveMeta(); render(); }
    toast('Disconnected Google');
  } else if (action === 'save-settings') {
    state.settings.daysBack = Number($('#days-back')?.value) || 90;
    state.settings.hrDaysBack = Number($('#hr-days-back')?.value) || 14;
    state.settings.age = Number($('#age-input')?.value) || 30;
    state.settings.baseSleepNeedMinutes = Number($('#sleep-need')?.value) || 456;
    state.settings.maxHROverride = Number($('#max-hr')?.value) || 0;
    saveSettings();
    recompute();
    render();
    toast('Settings saved');
  } else if (action === 'demo') {
    startDemo(true);
  } else if (action === 'reset') {
    if (!confirm('Reset all local Tone data in this browser? Google connection settings are kept.')) return;
    auth.disconnect();
    state.days = {}; state.journal = {}; state.journalImpacts = []; state.analyses = {};
    state.sleepAnalyses = {}; state.strains = {}; state.demoMode = false; state.profileName = null;
    state.lastSyncAt = null; state.syncLog = []; state.lastError = null;
    localStorage.removeItem(KEYS.days); localStorage.removeItem(KEYS.journal); localStorage.removeItem(KEYS.meta);
    saveMeta();
    recompute();
    render();
    toast('Local data reset');
  } else if (action === 'copy-redirect') {
    const text = auth.redirectUri;
    try {
      await navigator.clipboard.writeText(text);
      toast('Redirect URI copied');
    } catch {
      toast(text);
    }
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'date-picker') {
    const val = e.target.value;
    if (!val) return;
    state.selectedKey = val > todayKey() ? todayKey() : val;
    render();
  }
});

document.addEventListener('input', e => {
  if (e.target.id === 'guide-search') {
    const q = e.target.value.trim().toLowerCase();
    let anyVisible = false;
    document.querySelectorAll('.guide-section').forEach(sec => {
      let secVisible = false;
      sec.querySelectorAll('.guide-entry').forEach(entry => {
        const hit = !q || (entry.dataset.search || '').includes(q);
        entry.style.display = hit ? '' : 'none';
        if (hit) { secVisible = true; anyVisible = true; }
      });
      sec.style.display = secVisible ? '' : 'none';
    });
    const empty = $('#guide-empty');
    if (empty) empty.style.display = anyVisible ? 'none' : '';
  }
});

window.addEventListener('hashchange', () => {
  setViewFromHash();
  render();
  window.scrollTo({ top: 0 });
  const main = $('.main-wrap');
  if (main) main.scrollTo({ top: 0 });
});

// ---------- boot ----------
async function boot() {
  loadState();
  setViewFromHash();
  // Handle OAuth callback if present.
  let callback = { handled: false };
  try { callback = await auth.handleRedirectCallback(); } catch (e) { callback = { handled: true, error: e.message || String(e) }; }
  if (callback.handled) {
    if (callback.error) {
      state.lastError = callback.error;
      state.view = 'settings';
      if (location.hash !== '#settings') history.replaceState(null, '', '#settings');
    } else if (auth.isConnected) {
      state.demoMode = false;
      state.lastError = null;
      state.view = 'settings';
      if (location.hash !== '#settings') history.replaceState(null, '', '#settings');
      recompute();
      render();
      await doSync();
      return;
    }
  }
  // Regenerate demo if today is missing in demo mode.
  if (state.demoMode && !state.days[todayKey()]) {
    startDemo(false);
    return;
  }
  // First visit with no data: auto-load demo so the page is immediately usable.
  if (!Object.keys(state.days).length && !auth.isConnected) {
    startDemo(false);
    return;
  }
  recompute();
  render();
}

boot();
