import { dateKey, dateFromKey, addDays, todayKey, keysBetween, nightKey, clamp, mean, percentile } from './util.js';

const AUTH_KEY = 'tone.web.auth.v1';
const CONFIG_KEY = 'tone.web.oauth.v1';
const PENDING_KEY = 'tone.web.pkce.v1';
const API_BASE = 'https://health.googleapis.com/v4';

export const HEALTH_SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
  'https://www.googleapis.com/auth/googlehealth.profile.readonly'
];

export function currentRedirectUri() {
  const path = location.pathname.replace(/index\.html$/, '');
  return location.origin + path;
}

function base64url(bytes) {
  let str = '';
  for (const b of new Uint8Array(bytes)) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Challenge(verifier) {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64url(digest);
}

function randomVerifier() {
  const bytes = new Uint8Array(48);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

export class AuthError extends Error {}

export class Auth {
  constructor() {
    this.config = this.loadConfig();
    this.tokens = this.loadTokens();
  }

  loadConfig() {
    try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}'); } catch { return {}; }
  }
  saveConfig(cfg) {
    this.config = { ...this.config, ...cfg };
    localStorage.setItem(CONFIG_KEY, JSON.stringify(this.config));
  }
  loadTokens() {
    try { return JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch { return null; }
  }
  saveTokens(tokens) {
    this.tokens = tokens;
    if (tokens) localStorage.setItem(AUTH_KEY, JSON.stringify(tokens));
    else localStorage.removeItem(AUTH_KEY);
  }

  get clientId() { return (this.config.clientId || '').trim(); }
  get clientSecret() { return (this.config.clientSecret || '').trim(); }
  get isValid() { return this.clientId.endsWith('.apps.googleusercontent.com'); }
  get isConnected() { return !!(this.tokens && (this.tokens.accessToken || this.tokens.refreshToken)); }
  get redirectUri() { return currentRedirectUri(); }

  async beginLogin() {
    if (!this.isValid) throw new AuthError('Enter a valid Google OAuth Web client ID ending in .apps.googleusercontent.com.');
    const pkce = randomVerifier();
    const state = crypto.randomUUID ? crypto.randomUUID() : base64url(crypto.getRandomValues(new Uint8Array(16)));
    const challenge = await sha256Challenge(pkce);
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ pkce, state }));
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: HEALTH_SCOPES.join(' '),
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true'
    });
    location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async handleRedirectCallback() {
    const params = new URLSearchParams(location.search);
    if (!params.has('code') && !params.has('error')) return { handled: false };
    const error = params.get('error');
    const code = params.get('code');
    const state = params.get('state');
    let pending = null;
    try { pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null'); } catch {}
    sessionStorage.removeItem(PENDING_KEY);
    // Clean query string.
    history.replaceState(null, '', location.pathname + location.hash);
    if (error) return { handled: true, error: `Google returned: ${error}` };
    if (!code) return { handled: true, error: 'No authorization code received.' };
    if (!pending || pending.state !== state) return { handled: true, error: 'OAuth state mismatch. Please try connecting again.' };
    try {
      await this.exchangeCode(code, pending.pkce);
      return { handled: true };
    } catch (e) {
      return { handled: true, error: e.message || String(e) };
    }
  }

  async exchangeCode(code, pkce) {
    const body = new URLSearchParams({
      client_id: this.clientId,
      code,
      code_verifier: pkce,
      grant_type: 'authorization_code',
      redirect_uri: this.redirectUri
    });
    if (this.clientSecret) body.set('client_secret', this.clientSecret);
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.error_description || data.error || `HTTP ${res.status}`;
      if (/client_secret/i.test(msg)) {
        throw new AuthError('Google asked for the client secret. Add it in the Optional client secret field and try again. ' + msg);
      }
      throw new AuthError('Token exchange failed: ' + msg);
    }
    this.saveTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token || this.tokens?.refreshToken || null,
      expiry: Date.now() + (data.expires_in || 3600) * 1000,
      scope: data.scope || ''
    });
  }

  async refresh() {
    if (!this.tokens?.refreshToken) throw new AuthError('Google sign-in expired. Please reconnect.');
    const body = new URLSearchParams({
      client_id: this.clientId,
      refresh_token: this.tokens.refreshToken,
      grant_type: 'refresh_token'
    });
    if (this.clientSecret) body.set('client_secret', this.clientSecret);
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.error_description || data.error || `HTTP ${res.status}`;
      if (data.error === 'invalid_grant') {
        this.disconnect();
        throw new AuthError('Google sign-in expired (testing-mode refresh tokens last ~7 days). Please reconnect.');
      }
      throw new AuthError('Token refresh failed: ' + msg);
    }
    this.saveTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token || this.tokens.refreshToken,
      expiry: Date.now() + (data.expires_in || 3600) * 1000,
      scope: data.scope || this.tokens.scope || ''
    });
    return this.tokens.accessToken;
  }

  async validAccessToken() {
    if (!this.tokens) throw new AuthError('Not connected to Google.');
    if (!this.tokens.accessToken || Date.now() > (this.tokens.expiry || 0) - 120000) {
      return await this.refresh();
    }
    return this.tokens.accessToken;
  }

  disconnect() {
    this.saveTokens(null);
  }
}

// ---------- tolerant JSON extraction ----------
function snakeCase(str) {
  let out = '';
  for (const ch of str) {
    if (ch >= 'A' && ch <= 'Z') out += '_' + ch.toLowerCase();
    else out += ch;
  }
  return out;
}
function asDate(v) {
  if (typeof v !== 'string') return null;
  const ms = Date.parse(v);
  if (!Number.isNaN(ms)) return ms;
  if (v.length === 10) return dateFromKey(v).getTime();
  return null;
}
function asDouble(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}
function civilDateString(v) {
  if (typeof v === 'string' && v.length >= 10) return v.slice(0, 10);
  if (v && typeof v === 'object' && v.year != null && v.month != null && v.day != null) {
    return `${String(v.year).padStart(4, '0')}-${String(v.month).padStart(2, '0')}-${String(v.day).padStart(2, '0')}`;
  }
  return null;
}
function searchKey(obj, key, depth = 4) {
  const queue = [[obj, 0]];
  while (queue.length) {
    const [cur, level] = queue.shift();
    if (level > depth) continue;
    if (cur && typeof cur === 'object' && !Array.isArray(cur)) {
      if (Object.prototype.hasOwnProperty.call(cur, key)) return cur[key];
      for (const v of Object.values(cur)) queue.push([v, level + 1]);
    } else if (Array.isArray(cur)) {
      for (const v of cur.slice(0, 20)) queue.push([v, level + 1]);
    }
  }
  return undefined;
}
function firstDouble(obj, keys) {
  for (const key of keys) {
    const d = asDouble(searchKey(obj, key));
    if (d != null) return d;
  }
  return null;
}
function firstString(obj, keys) {
  for (const key of keys) {
    const v = searchKey(obj, key);
    if (typeof v === 'string') return v;
    const c = civilDateString(v);
    if (c) return c;
  }
  return null;
}
function firstDate(obj, keys) {
  for (const key of keys) {
    const d = asDate(searchKey(obj, key));
    if (d != null) return d;
  }
  return null;
}

function isoTimestamp(dateMs) {
  return new Date(dateMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
function civilDateTime(ms) {
  const d = new Date(ms);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export class APIError extends Error {}

export class HealthAPIClient {
  constructor(auth) {
    this.auth = auth;
    this.session = window.fetch.bind(window);
    this.variantCache = new Map();
    this.nextAllowed = 0;
  }

  async throttle() {
    const now = Date.now();
    const slot = Math.max(this.nextAllowed, now);
    this.nextAllowed = slot + 250;
    if (slot > now) await new Promise(r => setTimeout(r, slot - now));
  }
  imposeCooldown(ms) {
    const until = Date.now() + ms;
    if (until > this.nextAllowed) this.nextAllowed = until;
  }

  formatFilterTime(ms, fmt) {
    if (fmt === 'civilDate') return dateKey(new Date(ms));
    if (fmt === 'civilDateTime') return civilDateTime(ms);
    return isoTimestamp(ms);
  }

  async fetchRawDataPoints(type, payloadKey, filterField, start, end, timeFormat = 'physical') {
    const fieldPath = `${snakeCase(payloadKey)}.${filterField}`;
    const startVal = this.formatFilterTime(start, timeFormat);
    const endVal = this.formatFilterTime(end, timeFormat);
    const rangeFilter = `${fieldPath} >= "${startVal}" AND ${fieldPath} <= "${endVal}"`;
    const fromFilter = `${fieldPath} >= "${startVal}"`;
    const variants = ['reconcileRange', 'listRange', 'listFrom'];
    const known = this.variantCache.get(type);
    const tryVariants = known ? [known] : variants;
    let lastError = null;
    for (const variant of tryVariants) {
      const filter = variant === 'listFrom' ? fromFilter : rangeFilter;
      const reconcile = variant === 'reconcileRange';
      try {
        const points = await this.fetchPaginated(type, filter, reconcile);
        this.variantCache.set(type, variant);
        return points;
      } catch (e) {
        if (e instanceof APIError && (e.status === 400 || e.status === 404)) { lastError = e; continue; }
        throw e;
      }
    }
    throw lastError || new APIError('No read variant succeeded');
  }

  async fetchPaginated(type, filter, reconcile) {
    let results = [];
    let pageToken = null;
    let pages = 0;
    do {
      const params = new URLSearchParams({ filter, pageSize: '1000' });
      if (pageToken) params.set('pageToken', pageToken);
      const suffix = reconcile ? ':reconcile' : '';
      const json = await this.getJSON(`/users/me/dataTypes/${type}/dataPoints${suffix}`, params);
      const points = json.dataPoints || json.data_points || [];
      results = results.concat(points);
      pageToken = json.nextPageToken || null;
      pages++;
    } while (pageToken && pages < 60);
    return results;
  }

  async fetchSamplesDetailed(type, payloadKey, valueKeys, start, end, filterField = 'sample_time.physical_time', timeKeys = ['physicalTime', 'startTime', 'time', 'endTime', 'date']) {
    const points = await this.fetchRawDataPoints(type, payloadKey, filterField, start, end);
    const samples = [];
    for (const point of points) {
      const payload = point[payloadKey] || point;
      const value = firstDouble(payload, valueKeys);
      const t = firstDate(payload, timeKeys);
      if (value == null || t == null || t < start || t >= end) continue;
      samples.push({ time: t, value });
    }
    samples.sort((a, b) => a.time - b.time);
    return { samples, rawCount: points.length };
  }

  async fetchSamples(type, payloadKey, valueKeys, start, end, filterField = 'sample_time.physical_time', timeKeys) {
    return (await this.fetchSamplesDetailed(type, payloadKey, valueKeys, start, end, filterField, timeKeys)).samples;
  }

  async fetchDailyValues(type, payloadKey, valueKeys, start, end) {
    const points = await this.fetchRawDataPoints(type, payloadKey, 'date', start, end, 'civilDate');
    const result = {};
    for (const point of points) {
      const payload = point[payloadKey] || point;
      const value = firstDouble(payload, valueKeys);
      if (value == null) continue;
      let dk = firstString(payload, ['date']);
      if (!dk) {
        const t = firstDate(payload, ['physicalTime', 'startTime']);
        if (t != null) dk = dateKey(new Date(t));
      }
      if (dk) result[dk.slice(0, 10)] = value;
    }
    return result;
  }

  async fetchSleepSessions(start, end) {
    const points = await this.fetchRawDataPoints('sleep', 'sleep', 'interval.end_time', start, end);
    return points.map(p => this.parseSleep(p)).filter(Boolean);
  }

  parseSleep(point) {
    const payload = point.sleep || point;
    const interval = payload.interval || {};
    const start = asDate(interval.startTime) ?? firstDate(payload, ['startTime']);
    const end = asDate(interval.endTime) ?? firstDate(payload, ['endTime']);
    if (start == null || end == null || end <= start) return null;
    const stages = [];
    if (Array.isArray(payload.stages)) {
      for (const st of payload.stages) {
        const s = asDate(st.startTime), e = asDate(st.endTime);
        if (s == null || e == null || e <= s) continue;
        const type = String(st.type || 'UNKNOWN').toUpperCase();
        let stage;
        if (type === 'AWAKE' || type === 'WAKE') stage = 'awake';
        else if (type === 'LIGHT' || type === 'ASLEEP' || type === 'RESTLESS') stage = 'light';
        else if (type === 'DEEP') stage = 'deep';
        else if (type === 'REM') stage = 'rem';
        else stage = 'unknown';
        stages.push({ stage, start: s, end: e });
      }
      stages.sort((a, b) => a.start - b.start);
    }
    const summary = payload.summary || {};
    let minutesAsleep = firstDouble(summary, ['minutesAsleep', 'totalMinutesAsleep']);
    if (minutesAsleep == null) {
      const fromStages = stages.filter(s => ['light', 'deep', 'rem'].includes(s.stage)).reduce((a, s) => a + (s.end - s.start) / 60000, 0);
      minutesAsleep = fromStages > 0 ? fromStages : (end - start) / 60000 * 0.92;
    }
    let minutesAwake = firstDouble(summary, ['minutesAwake']);
    if (minutesAwake == null) minutesAwake = stages.filter(s => s.stage === 'awake').reduce((a, s) => a + (s.end - s.start) / 60000, 0);
    const id = point.name || `sleep-${Math.floor(start / 1000)}`;
    const metadata = payload.metadata || {};
    const isMain = metadata.mainSleep ?? payload.isMainSleep ?? false;
    return { id, start, end, minutesAsleep, minutesAwake, stages, isMainSleep: Boolean(isMain) };
  }

  async fetchExerciseSessions(start, end) {
    const points = await this.fetchRawDataPoints('exercise', 'exercise', 'interval.civil_start_time', start, end, 'civilDateTime');
    return points.map(p => this.parseExercise(p)).filter(Boolean);
  }

  parseExercise(point) {
    const payload = point.exercise || point;
    const interval = payload.interval || payload.sessionTimeInterval || {};
    const start = asDate(interval.startTime) ?? firstDate(payload, ['startTime']);
    const end = asDate(interval.endTime) ?? firstDate(payload, ['endTime']);
    if (start == null || end == null) return null;
    const name = payload.displayName || payload.activityName || payload.exerciseType || payload.activityType || payload.name || 'Workout';
    const avgHR = firstDouble(payload, ['averageHeartRateBeatsPerMinute', 'averageHeartRate', 'avgHeartRate', 'averageHeartRateBpm']);
    const calories = firstDouble(payload, ['caloriesKcal', 'calories', 'caloriesBurned', 'activeCalories']);
    const id = point.name || `${Math.floor(start / 1000)}-${name}`;
    return { id, name, start, end, averageHR: avgHR, calories };
  }

  async fetchProfile() {
    const json = await this.getJSON('/users/me/profile', new URLSearchParams());
    const payload = json.profile || json;
    const name = payload.displayName || payload.fullName || null;
    const birthday = firstString(payload, ['birthday', 'dateOfBirth']);
    const gender = firstString(payload, ['gender', 'sex', 'biologicalSex']);
    const sex = /^M/i.test(gender || '') && !/^F/i.test(gender || '') ? 'male' : (/^F/i.test(gender || '') ? 'female' : 'unspecified');
    return { displayName: name, birthday, sex };
  }

  async getJSON(path, params = new URLSearchParams()) {
    const url = new URL(API_BASE + path);
    for (const [k, v] of params.entries()) url.searchParams.set(k, v);
    url.pathname = url.pathname.replace(/%3A/g, ':');
    let attempt = 0, didRefresh = false;
    while (true) {
      await this.throttle();
      const token = await this.auth.validAccessToken();
      const res = await this.session(url.toString(), {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
      });
      if (res.ok) return await res.json();
      const text = await res.text().catch(() => '');
      const excerpt = text.slice(0, 300);
      if (res.status === 401 && !didRefresh) {
        didRefresh = true;
        await this.auth.refresh();
        continue;
      }
      if (res.status === 429 && attempt < 5) {
        const ra = Number(res.headers.get('Retry-After'));
        const delay = ra > 0 ? Math.min(ra, 60) * 1000 : Math.min(2 ** (attempt + 1), 60) * 1000;
        this.imposeCooldown(delay);
        attempt++;
        continue;
      }
      if ([500, 502, 503, 504].includes(res.status) && attempt < 3) {
        const ra = Number(res.headers.get('Retry-After'));
        const delay = Math.min(ra > 0 ? ra : 2 ** (attempt + 1), 30) * 1000;
        await new Promise(r => setTimeout(r, delay));
        attempt++;
        continue;
      }
      const err = new APIError(`HTTP ${res.status}: ${excerpt}`);
      err.status = res.status;
      throw err;
    }
  }
}

// ---------- Sync engine ----------
function emptyRecord(key) {
  return {
    date: key, hrvRmssd: null, restingHR: null, respiratoryRate: null, spo2Avg: null, spo2Min: null,
    bodyTemp: null, vo2max: null, steps: null, sleepSessions: [], workouts: [], hrSamples: [],
    syncedAt: null, hrSyncedAt: null
  };
}
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function describeError(e) {
  if (e instanceof APIError || e instanceof AuthError) return e.message;
  return e?.message || String(e);
}

function downsampleToMinutes(samples) {
  const buckets = new Map();
  for (const s of samples) {
    const b = Math.floor(s.time / 60000) * 60000;
    const ex = buckets.get(b) || { sum: 0, count: 0 };
    ex.sum += s.value; ex.count += 1;
    buckets.set(b, ex);
  }
  return [...buckets.entries()].map(([t, v]) => ({ t, bpm: v.sum / v.count })).sort((a, b) => a.t - b.t);
}
function removeSpikes(samples, maxJump = 40) {
  if (samples.length < 3) return samples;
  const result = samples.map(s => ({ ...s }));
  for (let i = 1; i < samples.length - 1; i++) {
    const prev = samples[i - 1].bpm, cur = samples[i].bpm, next = samples[i + 1].bpm;
    const dPrev = cur - prev, dNext = cur - next;
    if (Math.abs(dPrev) > maxJump && Math.abs(dNext) > maxJump && dPrev * dNext > 0) {
      result[i] = { t: samples[i].t, bpm: (prev + next) / 2 };
    }
  }
  return result;
}

export class SyncEngine {
  constructor(client) { this.client = client; }

  async syncDailyMetrics(existingDays, daysBack, progress) {
    const days = { ...existingDays };
    const cloned = new Set();
    const log = [];
    let profile = null;
    const today = todayKey();
    const startKey = addDays(today, -(Math.max(1, daysBack) - 1));
    const windowStart = dateFromKey(startKey).getTime();
    const windowEnd = Date.now();
    const syncStamp = new Date().toISOString();
    const note = (metric, detail, error = false) => log.push({ id: `${Date.now()}-${Math.random()}`, timestamp: new Date().toISOString(), metric, detail, isError: error });
    const ensure = key => {
      if (!days[key]) days[key] = emptyRecord(key);
      else if (!cloned.has(key)) { days[key] = clone(days[key]); cloned.add(key); }
      return days[key];
    };
    const update = (key, fn) => {
      if (key < startKey || key > today) return;
      const rec = ensure(key);
      fn(rec);
      rec.syncedAt = syncStamp;
    };
    let step = 0;
    const totalSteps = 10;
    const report = msg => { if (progress) progress({ message: msg, fraction: Math.min(1, step / totalSteps) }); step++; };

    report('Loading profile…');
    try {
      profile = await this.client.fetchProfile();
      note('Profile', 'loaded');
    } catch (e) { note('Profile', describeError(e), true); }

    report('Loading sleep…');
    try {
      const sessions = await this.client.fetchSleepSessions(windowStart - 12 * 3600000, windowEnd);
      const byDay = new Map();
      for (const s of sessions) {
        const k = dateKey(new Date(s.end));
        if (!byDay.has(k)) byDay.set(k, []);
        byDay.get(k).push(s);
      }
      for (const [k, list] of byDay) {
        const sorted = [...list].sort((a, b) => a.start - b.start);
        if (!sorted.some(s => s.isMainSleep)) {
          let longest = 0;
          sorted.forEach((s, i) => { if (s.minutesAsleep > sorted[longest].minutesAsleep) longest = i; });
          sorted[longest].isMainSleep = true;
        }
        update(k, rec => { rec.sleepSessions = sorted; });
      }
      note('Sleep', `${sessions.length} sessions`);
    } catch (e) { note('Sleep', describeError(e), true); }

    report('Loading HRV…');
    try {
      const res = await this.client.fetchSamplesDetailed(
        'heart-rate-variability', 'heartRateVariability',
        ['rootMeanSquareOfSuccessiveDifferencesMilliseconds', 'rmssd', 'rmssdMilliseconds', 'milliseconds', 'dailyRmssd', 'value'],
        windowStart - 12 * 3600000, windowEnd
      );
      const grouped = new Map();
      for (const s of res.samples) {
        const k = nightKey(s.time);
        if (!grouped.has(k)) grouped.set(k, []);
        grouped.get(k).push(s.value);
      }
      for (const [k, vals] of grouped) update(k, rec => { rec.hrvRmssd = mean(vals); });
      if (grouped.size === 0) {
        if (res.rawCount > 0) note('HRV', `${res.rawCount} data points received, but no readable value – check field name`, true);
        try {
          const daily = await this.client.fetchDailyValues(
            'daily-heart-rate-variability', 'dailyHeartRateVariability',
            ['averageHeartRateVariabilityMilliseconds', 'rootMeanSquareOfSuccessiveDifferencesMilliseconds', 'rmssdMilliseconds', 'rmssd', 'milliseconds', 'value'],
            windowStart, windowEnd
          );
          for (const [k, v] of Object.entries(daily)) update(k, rec => { rec.hrvRmssd = v; });
          if (Object.keys(daily).length === 0) note('HRV', `no data – neither samples (${res.rawCount} raw points) nor daily values`, res.rawCount > 0);
          else note('HRV', `${Object.keys(daily).length} days (daily aggregate)`);
        } catch (e) {
          note('HRV', `no samples (${res.rawCount} raw points); daily HRV: ${describeError(e)}`, true);
        }
      } else {
        note('HRV', `${res.samples.length} samples, ${grouped.size} nights`);
      }
    } catch (e) { note('HRV', describeError(e), true); }

    report('Loading respiratory rate…');
    try {
      const vals = await this.client.fetchDailyValues('daily-respiratory-rate', 'dailyRespiratoryRate', ['breathsPerMinute', 'rate', 'value'], windowStart, windowEnd);
      for (const [k, v] of Object.entries(vals)) update(k, rec => { rec.respiratoryRate = v; });
      note('Respiratory rate', `${Object.keys(vals).length} days`);
    } catch (e) { note('Respiratory rate', describeError(e), true); }

    report('Loading SpO₂…');
    try {
      const samples = await this.client.fetchSamples('oxygen-saturation', 'oxygenSaturation', ['percentage', 'averagePercentage', 'value'], windowStart - 12 * 3600000, windowEnd);
      const byNight = new Map();
      for (const s of samples) {
        const k = nightKey(s.time);
        if (!byNight.has(k)) byNight.set(k, []);
        byNight.get(k).push(s.value);
      }
      for (const [k, vals] of byNight) update(k, rec => { rec.spo2Avg = mean(vals); rec.spo2Min = Math.min(...vals); });
      note('SpO₂', `${byNight.size} nights`);
    } catch (e) { note('SpO₂', describeError(e), true); }

    report('Loading temperature…');
    try {
      const vals = await this.client.fetchDailyValues('daily-sleep-temperature-derivations', 'dailySleepTemperatureDerivations', ['nightlyTemperatureCelsius', 'baselineTemperatureCelsius', 'celsius', 'value'], windowStart, windowEnd);
      for (const [k, v] of Object.entries(vals)) update(k, rec => { rec.bodyTemp = v; });
      note('Temperature', `${Object.keys(vals).length} days`);
    } catch (e) { note('Temperature', describeError(e), true); }

    report('Loading resting HR…');
    try {
      const vals = await this.client.fetchDailyValues('daily-resting-heart-rate', 'dailyRestingHeartRate', ['beatsPerMinute', 'bpm', 'value'], windowStart, windowEnd);
      for (const [k, v] of Object.entries(vals)) update(k, rec => { rec.restingHR = v; });
      note('Resting HR', `${Object.keys(vals).length} days`);
    } catch (e) { note('Resting HR', `${describeError(e)} – overnight HR fallback active`, true); }

    report('Loading VO₂max…');
    try {
      const vals = await this.client.fetchDailyValues('daily-vo2-max', 'dailyVo2Max', ['vo2Max', 'vo2max', 'cardioFitnessScore', 'value'], windowStart, windowEnd);
      for (const [k, v] of Object.entries(vals)) update(k, rec => { rec.vo2max = v; });
      note('VO₂max', `${Object.keys(vals).length} days`);
    } catch (e) { note('VO₂max', `${describeError(e)} – HR-ratio fallback active`, true); }

    report('Loading steps…');
    try {
      const samples = await this.client.fetchSamples('steps', 'steps', ['count', 'steps', 'value'], windowStart, windowEnd, 'interval.start_time');
      const byDay = new Map();
      for (const s of samples) {
        const k = dateKey(new Date(s.time));
        byDay.set(k, (byDay.get(k) || 0) + s.value);
      }
      for (const [k, total] of byDay) update(k, rec => { rec.steps = Math.round(total); });
      note('Steps', `${byDay.size} days`);
    } catch (e) { note('Steps', describeError(e), true); }

    report('Loading workouts…');
    try {
      const workouts = await this.client.fetchExerciseSessions(windowStart, windowEnd);
      const byDay = new Map();
      for (const w of workouts) {
        const k = dateKey(new Date(w.start));
        if (!byDay.has(k)) byDay.set(k, []);
        byDay.get(k).push(w);
      }
      for (const [k, list] of byDay) update(k, rec => { rec.workouts = list.sort((a, b) => a.start - b.start); });
      note('Workouts', `${workouts.length} sessions`);
    } catch (e) { note('Workouts', describeError(e), true); }

    if (progress) progress({ message: 'Done', fraction: 1 });
    return { updatedDays: days, log, profile };
  }

  static isIntradayComplete(record, dayKeyStr) {
    if (dayKeyStr >= addDays(todayKey(), -1)) return false;
    if (!record || !record.hrSyncedAt) return false;
    const dayStart = dateFromKey(dayKeyStr).getTime();
    return Date.parse(record.hrSyncedAt) >= dayStart + 24 * 3600000;
  }

  async syncIntradayHeartRate(existingDays, hrDaysBack, maxConcurrent = 3, progress) {
    const days = { ...existingDays };
    const cloned = new Set();
    const log = [];
    const today = todayKey();
    const startKey = addDays(today, -(Math.max(1, hrDaysBack) - 1));
    const syncStamp = new Date().toISOString();
    const windowEnd = Date.now();
    const allKeys = keysBetween(startKey, today);
    const keysToLoad = allKeys.filter(k => !SyncEngine.isIntradayComplete(days[k], k));
    const skipped = allKeys.length - keysToLoad.length;
    const ensure = key => {
      if (!days[key]) days[key] = emptyRecord(key);
      else if (!cloned.has(key)) { days[key] = clone(days[key]); cloned.add(key); }
      return days[key];
    };
    if (!keysToLoad.length) {
      log.push({ id: `${Date.now()}-hr`, timestamp: new Date().toISOString(), metric: 'Heart rate', detail: `${skipped} days already complete`, isError: false });
      if (progress) progress({ message: 'Done', fraction: 1 });
      return { updatedDays: days, log };
    }
    if (progress) progress({ message: `Loading heart rate… (0/${keysToLoad.length} days)`, fraction: 0 });
    let loaded = 0, failed = 0, done = 0, firstError = null;
    let index = 0;
    const worker = async () => {
      while (index < keysToLoad.length) {
        const key = keysToLoad[index++];
        const dayStart = dateFromKey(key).getTime();
        const dayEnd = Math.min(dayStart + 24 * 3600000, windowEnd);
        let result;
        try {
          if (dayEnd <= dayStart) result = { ok: true, samples: [] };
          else {
            const samples = await this.client.fetchSamples('heart-rate', 'heartRate', ['beatsPerMinute', 'bpm', 'value'], dayStart, dayEnd);
            result = { ok: true, samples };
          }
        } catch (e) {
          result = { ok: false, error: describeError(e) };
        }
        if (result.ok) {
          const rec = ensure(key);
          if (result.samples.length) {
            rec.hrSamples = removeSpikes(downsampleToMinutes(result.samples));
            rec.syncedAt = syncStamp;
            loaded++;
          }
          rec.hrSyncedAt = syncStamp;
          days[key] = rec;
        } else {
          failed++;
          if (!firstError) firstError = result.error;
        }
        done++;
        if (progress) progress({ message: `Loading heart rate… (${done}/${keysToLoad.length} days)`, fraction: done / keysToLoad.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(maxConcurrent, keysToLoad.length) }, () => worker()));
    if (loaded > 0) {
      log.push({ id: `${Date.now()}-hr`, timestamp: new Date().toISOString(), metric: 'Heart rate', detail: `${loaded} days intraday${skipped > 0 ? `, ${skipped} skipped` : ''}`, isError: false });
    } else if (failed === 0) {
      log.push({ id: `${Date.now()}-hr`, timestamp: new Date().toISOString(), metric: 'Heart rate', detail: skipped > 0 ? `${skipped} days already complete` : 'no new data', isError: false });
    }
    if (failed > 0) {
      log.push({ id: `${Date.now()}-hr2`, timestamp: new Date().toISOString(), metric: 'Heart rate', detail: `${failed} day(s) failed: ${firstError}`, isError: true });
    }
    // Resting HR fallback
    for (const key of allKeys) {
      const rec = days[key];
      if (!rec || rec.restingHR != null || !rec.hrSamples?.length) continue;
      const dayStart = dateFromKey(key).getTime();
      const nightEnd = dayStart + 8 * 3600000;
      const nightSamples = rec.hrSamples.filter(s => s.t < nightEnd).map(s => s.bpm);
      const basis = nightSamples.length >= 30 ? nightSamples : rec.hrSamples.map(s => s.bpm);
      const p5 = percentile(basis, 0.05);
      if (p5 != null) {
        const rec2 = ensure(key);
        rec2.restingHR = p5;
        rec2.syncedAt = syncStamp;
        days[key] = rec2;
      }
    }
    if (progress) progress({ message: 'Done', fraction: 1 });
    return { updatedDays: days, log };
  }
}
