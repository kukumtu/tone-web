import { clamp, dateKey, dateFromKey, fmt0, fmt1, zoneForScore, mean, standardDeviation } from './util.js';

export const COL = {
  green: '#2EE6A6', yellow: '#F7C948', red: '#FF5C70', teal: '#2BE0D0',
  accent: '#4C9BFF', purple: '#8D8CFF', orange: '#FF9F4A',
  sec: '#8FA3C4', tert: '#5E7396', stroke: '#22375C', hairline: '#1A2A48', text: '#EEF5FF'
};
export function zoneHex(z) { return z === 'green' ? COL.green : (z === 'yellow' ? COL.yellow : COL.red); }
export function zoneHexScore(score) { return zoneHex(zoneForScore(score)); }
export function loadHexScore(score) {
  if (score == null) return COL.sec;
  if (score < 34) return COL.green;
  if (score < 67) return COL.yellow;
  return COL.red;
}

export function ring(score, color, size = 140, stroke = 12, caption = 'READINESS') {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const off = circ * (1 - Math.max(0.004, Math.min(1, (score ?? 0) / 100)));
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="${stroke}"/>
      ${score != null ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${off}" transform="rotate(-90 ${size / 2} ${size / 2})" style="filter:drop-shadow(0 0 5px ${color}77)"/>` : ''}
    </svg>
    <div class="ring-center"><div class="ring-val" style="font-size:${Math.round(size * 0.30)}px">${score != null ? Math.round(score) : '–'}</div><div class="ring-cap">${caption}</div></div>
  </div>`;
}

export function sparkline(points, color, w = 180, h = 42) {
  if (!points || points.length < 2) return `<div class="chart-empty">Not enough history</div>`;
  const vals = points.map(p => p.value);
  const min = Math.min(...vals), max = Math.max(...vals), span = Math.max(max - min, 0.001);
  const pts = vals.map((v, i) => [i / (vals.length - 1) * w, h - 3 - ((v - min) / span) * (h - 8)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const area = `${line} L${w} ${h} L0 ${h} Z`;
  return `<svg class="chart" width="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" height="${h}"><path d="${area}" fill="${color}" fill-opacity=".12"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${pts[pts.length - 1][0].toFixed(1)}" cy="${pts[pts.length - 1][1].toFixed(1)}" r="2.8" fill="${color}"/></svg>`;
}

export function lineChart(points, opts = {}) {
  const { color = COL.teal, height = 160, baseline = null, yMin = null, yMax = null, svgW = 600, showAxis = true, fill = true, unit = '' } = opts;
  if (!points || points.length < 1) return `<div class="chart-empty">Not enough data for a chart.</div>`;
  const vals = points.map(p => p.value);
  const all = baseline ? vals.concat([baseline.mean - baseline.sd * 1.65, baseline.mean + baseline.sd * 1.65]) : vals;
  let min = yMin ?? Math.min(...all);
  let max = yMax ?? Math.max(...all);
  if (max - min < 0.001) max = min + 1;
  const pad = (max - min) * 0.10;
  if (yMin == null) min -= pad;
  if (yMax == null) max += pad;
  const span = Math.max(max - min, 0.001);
  const padL = 4, padR = 4, padT = 6, padB = 8;
  const W = svgW, H = height;
  const X = i => padL + (points.length === 1 ? 0.5 : i / (points.length - 1)) * (W - padL - padR);
  const Y = v => padT + (1 - (v - min) / span) * (H - padT - padB);
  const pts = points.map((p, i) => [X(i), Y(p.value)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${H - padB} L${pts[0][0].toFixed(1)} ${H - padB} Z`;
  let band = '', grid = '';
  for (let i = 1; i <= 3; i++) {
    const y = padT + (H - padT - padB) * i / 4;
    grid += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="${COL.hairline}" stroke-width="1"/>`;
  }
  if (baseline) {
    const y1 = Y(baseline.mean + baseline.sd * 1.65), y2 = Y(baseline.mean - baseline.sd * 1.65), ym = Y(baseline.mean);
    band = `<rect x="${padL}" y="${Math.min(y1, y2)}" width="${W - padL - padR}" height="${Math.abs(y2 - y1)}" fill="${color}" fill-opacity=".10"/><line x1="${padL}" x2="${W - padR}" y1="${ym}" y2="${ym}" stroke="${color}" stroke-opacity=".45" stroke-width="1" stroke-dasharray="4 4"/>`;
  }
  const dots = points.length <= 35 ? pts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="${color}"><title>${points[i].key}: ${fmt1(points[i].value)}${unit}</title></circle>`).join('') : '';
  const axis = showAxis ? `<div class="chart-axis"><span>${points[0].key.slice(5)}</span><span>${points[points.length - 1].key.slice(5)}</span></div>` : '';
  return `<div class="chart-wrap"><svg class="chart" width="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" height="${H}">${grid}${band}${fill ? `<path d="${area}" fill="${color}" fill-opacity=".12"/>` : ''}<path d="${line}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>${dots}<circle cx="${pts[pts.length - 1][0].toFixed(1)}" cy="${pts[pts.length - 1][1].toFixed(1)}" r="3.4" fill="${color}"/></svg>${axis}</div>`;
}

export function readinessTrendChart(points, avg7, avg30, height = 220) {
  if (!points || points.length < 2) return `<div class="chart-empty">At least two days of readiness data are needed for a trend.</div>`;
  const W = 600, H = height, padL = 4, padR = 4, padT = 8, padB = 24;
  const slot = (W - padL - padR) / points.length;
  const barW = Math.max(2, slot * 0.62);
  const Y = v => padT + (1 - clamp(v, 0, 100) / 100) * (H - padT - padB);
  const Xc = i => padL + i * slot + slot / 2;
  let svg = '';
  const redTop = Y(34), yellowTop = Y(67);
  svg += `<rect x="${padL}" y="${padT}" width="${W - padL - padR}" height="${Math.max(0, yellowTop - padT)}" fill="${COL.green}" fill-opacity=".05"/>`;
  svg += `<rect x="${padL}" y="${yellowTop}" width="${W - padL - padR}" height="${Math.max(0, redTop - yellowTop)}" fill="${COL.yellow}" fill-opacity=".05"/>`;
  svg += `<rect x="${padL}" y="${redTop}" width="${W - padL - padR}" height="${Math.max(0, H - padB - redTop)}" fill="${COL.red}" fill-opacity=".05"/>`;
  points.forEach((p, i) => {
    const color = zoneHexScore(p.value);
    const y = Y(p.value);
    svg += `<rect x="${(padL + i * slot + (slot - barW) / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, H - padB - y).toFixed(1)}" rx="2" fill="${color}" fill-opacity=".75"><title>${p.key}: ${Math.round(p.value)}</title></rect>`;
  });
  const drawLine = (series, color, width) => {
    if (!series || series.length < 2) return '';
    const indexByKey = new Map(points.map((p, i) => [p.key, i]));
    const pts = series.filter(p => indexByKey.has(p.key)).map(p => [(padL + indexByKey.get(p.key) * slot + slot / 2).toFixed(1), Y(p.value).toFixed(1)]);
    if (pts.length < 2) return '';
    return `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]} ${p[1]}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  };
  // avg7 / avg30 are aligned to points array indices in caller.
  svg += drawLine(avg30, COL.purple, 1.7);
  svg += drawLine(avg7, COL.teal, 2.4);
  svg += `<line x1="${padL}" x2="${W - padR}" y1="${Y(34)}" y2="${Y(34)}" stroke="${COL.stroke}" stroke-dasharray="3 4" stroke-opacity=".4"/><line x1="${padL}" x2="${W - padR}" y1="${Y(67)}" y2="${Y(67)}" stroke="${COL.stroke}" stroke-dasharray="3 4" stroke-opacity=".4"/>`;
  return `<div class="chart-wrap"><svg class="chart" width="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" height="${H}">${svg}</svg>
    <div class="chart-axis three"><span>${points[0].key.slice(5)}</span><span>${points[Math.floor(points.length / 2)].key.slice(5)}</span><span>${points[points.length - 1].key.slice(5)}</span></div>
    <div class="legend-row"><span><i class="legend-line" style="background:${COL.teal}"></i> 7-day avg</span><span><i class="legend-line" style="background:${COL.purple}"></i> 30-day avg</span><span><i class="legend-dot" style="background:${COL.green}"></i> Readiness</span></div></div>`;
}

export function barChart(points, opts = {}) {
  const { color = COL.accent, height = 130, max = null, unit = '' } = opts;
  if (!points || !points.length) return `<div class="chart-empty">No data.</div>`;
  const W = 600, H = height, padL = 4, padR = 4, padT = 6, padB = 8;
  const maxVal = max ?? Math.max(...points.map(p => p.value), 0.001);
  const slot = (W - padL - padR) / points.length;
  const bw = Math.max(2, Math.min(26, slot * 0.65));
  let bars = '';
  points.forEach((p, i) => {
    const h = clamp(p.value / maxVal, 0, 1) * (H - padT - padB);
    const x = padL + i * slot + (slot - bw) / 2;
    bars += `<rect x="${x.toFixed(1)}" y="${(H - padB - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="3" fill="${color}" fill-opacity=".75"><title>${p.key}: ${fmt1(p.value)}${unit}</title></rect>`;
  });
  return `<div class="chart-wrap"><svg class="chart" width="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" height="${H}">${bars}</svg><div class="chart-axis"><span>${points[0].key.slice(5)}</span><span>${points[points.length - 1].key.slice(5)}</span></div></div>`;
}

export function radarChart(labels, values, color = COL.teal, size = 300) {
  const pad = 46;
  const W = size, H = size, cx = W / 2, cy = H / 2 + 4, R = W * 0.33;
  const pt = (i, scale) => {
    const a = -Math.PI / 2 + 2 * Math.PI * i / labels.length;
    return [cx + Math.cos(a) * R * scale, cy + Math.sin(a) * R * scale];
  };
  const poly = scale => labels.map((_, i) => pt(i, scale).map(n => n.toFixed(1)).join(',')).join(' ');
  const dataPts = values.map((v, i) => pt(i, clamp(v, 0, 100) / 100));
  const dataPoly = dataPts.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ');
  const rings = [0.25, 0.5, 0.75, 1].map(s => `<polygon points="${poly(s)}" fill="none" stroke="${COL.stroke}" stroke-opacity="${s === 1 ? '.95' : '.5'}" stroke-width="1"/>`).join('');
  const axes = labels.map((_, i) => { const p = pt(i, 1); return `<line x1="${cx}" y1="${cy}" x2="${p[0].toFixed(1)}" y2="${p[1].toFixed(1)}" stroke="${COL.stroke}" stroke-opacity=".55" stroke-width="1"/>`; }).join('');
  const dots = dataPts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.5" fill="${color}"><title>${labels[i]}: ${Math.round(values[i])}</title></circle>`).join('');
  const texts = labels.map((l, i) => {
    const p = pt(i, 1.17);
    return `<text x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}" fill="${COL.sec}" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="middle">${l}</text>`;
  }).join('');
  return `<svg class="chart radar" viewBox="0 0 ${W} ${H}" style="max-width:${W}px;width:100%;height:auto">${rings}${axes}<polygon points="${dataPoly}" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>${dots}${texts}</svg>`;
}

export function scatterChart(points, opts = {}) {
  if (!points || points.length < 3) return `<div class="chart-empty">Needs more days with both sleep performance and physiological recovery.</div>`;
  const { xThreshold = 80, yThreshold = 55 } = opts;
  const W = 640, H = 320, padL = 44, padR = 18, padT = 14, padB = 38;
  const px = v => padL + clamp(v, 0, 100) / 100 * (W - padL - padR);
  const py = v => H - padB - clamp(v, 0, 100) / 100 * (H - padT - padB);
  const xT = px(xThreshold), yT = py(yThreshold);
  let svg = '';
  svg += `<rect x="${xT}" y="${padT}" width="${W - padR - xT}" height="${yT - padT}" fill="${COL.green}" fill-opacity=".07"/>`;
  svg += `<rect x="${padL}" y="${padT}" width="${xT - padL}" height="${yT - padT}" fill="${COL.teal}" fill-opacity=".05"/>`;
  svg += `<rect x="${xT}" y="${yT}" width="${W - padR - xT}" height="${H - padB - yT}" fill="${COL.red}" fill-opacity=".08"/>`;
  svg += `<rect x="${padL}" y="${yT}" width="${xT - padL}" height="${H - padB - yT}" fill="${COL.yellow}" fill-opacity=".05"/>`;
  for (let i = 1; i <= 4; i++) {
    const x = padL + (W - padL - padR) * i / 4;
    svg += `<line x1="${x}" x2="${x}" y1="${padT}" y2="${H - padB}" stroke="${COL.hairline}" stroke-width="1"/>`;
    const y = padT + (H - padT - padB) * i / 4;
    svg += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="${COL.hairline}" stroke-width="1"/>`;
  }
  svg += `<line x1="${xT}" x2="${xT}" y1="${padT}" y2="${H - padB}" stroke="${COL.sec}" stroke-opacity=".55" stroke-dasharray="4 4"/><line x1="${padL}" x2="${W - padR}" y1="${yT}" y2="${yT}" stroke="${COL.sec}" stroke-opacity=".55" stroke-dasharray="4 4"/>`;
  for (const p of points) {
    const highlight = p.x >= 80 && p.y <= 55;
    const color = highlight ? COL.red : (p.x >= 80 && p.y > 55 ? COL.green : (p.x < 80 && p.y > 55 ? COL.teal : COL.yellow));
    svg += `<circle cx="${px(p.x).toFixed(1)}" cy="${py(p.y).toFixed(1)}" r="${highlight ? 6 : 4}" fill="${color}" fill-opacity="${highlight ? .95 : .72}" ${highlight ? `stroke="${COL.text}" stroke-width="1.4"` : ''}><title>${p.key}: sleep ${Math.round(p.x)}%, recovery ${Math.round(p.y)}</title></circle>`;
  }
  const ticks = [0, 25, 50, 75, 100];
  svg += ticks.map(t => `<text x="${px(t)}" y="${H - 14}" fill="${COL.tert}" font-size="10" text-anchor="middle">${t}%</text>`).join('');
  svg += ticks.map(t => `<text x="${padL - 8}" y="${py(t) + 3}" fill="${COL.tert}" font-size="10" text-anchor="end">${t}</text>`).join('');
  svg += `<text x="${(padL + W - padR) / 2}" y="${H - 1}" fill="${COL.sec}" font-size="10" font-weight="700" text-anchor="middle">Sleep performance</text>`;
  svg += `<text x="12" y="${(padT + H - padB) / 2}" fill="${COL.sec}" font-size="10" font-weight="700" text-anchor="middle" transform="rotate(-90 12 ${(padT + H - padB) / 2})">Physiological recovery</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${svg}</svg>`;
}

export function miniBar(pct, color, h = 7) {
  return `<div class="bar" style="height:${h}px"><div class="bar-fill" style="width:${clamp(pct, 0, 100)}%;background:${color}"></div></div>`;
}

export function deviationBars(metrics = []) {
  if (!metrics.length) return `<div class="empty-hint">No personal baseline yet. A few more nights of data will unlock deviation bars.</div>`;
  return metrics.map(m => {
    const pct = Math.min(Math.abs(m.z) / 3, 1) * 50;
    const left = m.z >= 0 ? 50 : 50 - pct;
    const color = zoneHex(m.zone);
    const note = m.z >= 0
      ? (m.higherIsBetter ? 'above baseline · favourable' : 'above baseline · watch')
      : (m.higherIsBetter ? 'below baseline · watch' : 'below baseline · favourable');
    return `<div class="dev-row">
      <div class="dev-top"><span class="dev-label">${m.label}</span><span class="dev-val">${m.valueText} <span style="color:${color}">${m.z >= 0 ? '+' : ''}${m.z.toFixed(1)}σ</span></span></div>
      <div class="dev-track"><div class="dev-center"></div><div class="dev-bar" style="left:${left}%;width:${pct}%;background:${color}"></div></div>
      <div class="dev-note"><span>${m.baselineText}</span><span>${note}</span></div>
    </div>`;
  }).join('');
}
