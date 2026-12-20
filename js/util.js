// Shared utilities: dates, stats, formatting, icons.

export const DAY_MS = 86400000;

export function pad2(n) { return String(n).padStart(2, '0'); }

export function dateKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function dateFromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey() { return dateKey(new Date()); }

export function addDays(key, n) {
  const d = dateFromKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function keysBetween(fromKey, toKey) {
  const result = [];
  let cur = dateFromKey(fromKey);
  const end = dateFromKey(toKey);
  while (cur <= end) {
    result.push(dateKey(cur));
    cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
  }
  return result;
}

export function nightKey(timestamp) {
  return dateKey(new Date(timestamp + 6 * 3600 * 1000));
}

export function dayTitle(key) {
  if (key === todayKey()) return 'Today';
  if (key === addDays(todayKey(), -1)) return 'Yesterday';
  const d = dateFromKey(key);
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

export function dayShort(key) {
  const d = dateFromKey(key);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function hm(minutes) {
  const total = Math.round(minutes || 0);
  return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
}

export function clock(timestamp) {
  return new Date(timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function relativeTime(date) {
  if (!date) return '—';
  const d = date instanceof Date ? date : new Date(date);
  const diff = Math.round((Date.now() - d.getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

export function mean(values) {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function standardDeviation(values) {
  if (values.length <= 1) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((a, v) => a + (v - m) * (v - m), 0) / (values.length - 1));
}

export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = clamp(p, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  const f = pos - lo;
  return sorted[lo] * (1 - f) + sorted[hi] * f;
}

export function baseline(values) {
  if (!values || values.length < 3) return null;
  return { mean: mean(values), sd: standardDeviation(values), count: values.length, isReliable: values.length >= 5 };
}

export function logistic(x) { return 1 / (1 + Math.exp(-x)); }

export function fmt0(v) { return Number(v).toFixed(0); }
export function fmt1(v) { return Number(v).toFixed(1); }
export function fmt2(v) { return Number(v).toFixed(2); }
export function signed(v, digits = 1) { return `${v >= 0 ? '+' : ''}${Number(v).toFixed(digits)}`; }

export function escapeHTML(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function zoneForScore(score) {
  if (score >= 67) return 'green';
  if (score >= 34) return 'yellow';
  return 'red';
}

export function zoneLabel(z) { return z === 'green' ? 'Good' : (z === 'yellow' ? 'Caution' : 'Alert'); }

export function zoneColor(z) {
  return z === 'green' ? 'var(--green)' : (z === 'yellow' ? 'var(--yellow)' : 'var(--red)');
}

export function pill(text, colorClass = '', filled = false) {
  return `<span class="pill ${colorClass} ${filled ? 'filled' : ''}">${escapeHTML(text)}</span>`;
}

export function icon(name, size = 18, stroke = 'currentColor', sw = 1.9) {
  const p = d => `<path d="${d}"/>`;
  const shapes = {
    home: p('M3 10.5 12 3l9 7.5') + p('M5.5 9.5V21h13V9.5') + p('M9.5 21v-6h5v6'),
    insights: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
    trends: p('M3 17l5-5 4 3 8-9') + p('M15 6h5v5'),
    settings: '<circle cx="12" cy="12" r="3.2"/>' + p('M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1'),
    wave: p('M2 12h4l2-6 4 12 2-6h8'),
    flame: p('M12 22c4 0 6.5-2.7 6.5-6.2 0-3.1-2.1-4.8-3.2-7.4-1 2.1-2 3.1-3.1 2.1 0-3.2-1.1-6.2-4.2-8.2 0 4.2-2.1 6.2-2.1 9.3 0 2 1 3.1 1 4.2-1 0-2-1-2.1-2.1-1 1.5-1.1 3.1-1.1 4.2C3.7 19.8 6.5 22 12 22z'),
    bed: p('M3 19V6') + p('M3 13h18v6') + p('M21 19v-6.5A3.5 3.5 0 0 0 17.5 9H11v4') + '<circle cx="7" cy="11" r="1.8"/>',
    heart: p('M12 21s-7.2-4.4-9.4-8.2C1 9.9 2.6 6.5 6 6.5c2 0 3.3 1.1 4 2 .7-.9 2-2 4-2 3.4 0 5 3.4 3.4 6.3C19.2 16.6 12 21 12 21z'),
    battery: '<rect x="3" y="7" width="16" height="10" rx="2.5"/><path d="M22 10.5v3"/>',
    chevR: p('m9 5 7 7-7 7'),
    chevL: p('m15 5-7 7 7 7'),
    arrowR: p('M5 12h14M13 6l6 6-6 6'),
    check: p('m5 12.5 4.2 4.2L19 6.5'),
    warn: p('M12 3 2.5 20h19L12 3z') + p('M12 9v5M12 17v.4'),
    sync: p('M20 11a8 8 0 0 0-14-4L4 9') + p('M4 4v5h5') + p('M4 13a8 8 0 0 0 14 4l2-2') + p('M20 20v-5h-5'),
    wine: p('M7 3h10l-1.2 7a4 4 0 0 1-3.8 3.2A4 4 0 0 1 8.2 10L7 3z') + p('M12 13.2V21M8 21h8'),
    fork: p('M7 3v8a2 2 0 0 0 4 0V3M9 11v10M16 3c-1.5 2-2 4-2 6s.7 2 2 2v10'),
    cup: p('M5 8h11v5a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8z') + p('M16 9h1.5a2.5 2.5 0 0 1 0 5H16M8 3v2M12 3v2'),
    bolt: p('M13 2 5 13h6l-1 9 8-11h-6l1-9z'),
    thermo: p('M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0z') + p('M12 10v7'),
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/>' + p('M10 18.5h4'),
    run: '<circle cx="15" cy="5" r="2"/>' + p('M13 8l-3 5 4 3 2 5M10 13l-4 1M13 8l4 2 3-1'),
    plane: p('M21 16 3 9l5-2 5 3 5-5 2 1-3 6 4 1-2 2-3 1z'),
    sun: '<circle cx="12" cy="12" r="4"/>' + p('M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4'),
    snow: p('M12 2v20M3.5 7l17 10M20.5 7l-17 10M9 4l3 2 3-2M9 20l3-2 3 2'),
    mountain: p('M3 20 10 7l4 7 2-3 5 9H3z') + p('M8.5 10.5 10 12l1.5-1.5'),
    book: p('M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16z') + p('M4 19a2.5 2.5 0 0 1 2.5-2.5H20'),
    link: p('M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1') + p('M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1'),
    eye: p('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z') + '<circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    close: p('M6 6l12 12M18 6 6 18'),
    play: p('M8 5v14l11-7z'),
    refresh: p('M20 11a8 8 0 0 0-14-4L4 9') + p('M4 4v5h5') + p('M4 13a8 8 0 0 0 14 4l2-2') + p('M20 20v-5h-5'),
    download: p('M12 3v12M7 10l5 5 5-5M4 21h16'),
    trash: p('M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6')
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name] || '<circle cx="12" cy="12" r="8"/>'}</svg>`;
}

export function refreshIcon(size = 18) { return icon('refresh', size); }
