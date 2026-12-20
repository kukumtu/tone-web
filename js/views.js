import {
  dateKey, addDays, todayKey, keysBetween, dayTitle, dayShort, hm, clock, relativeTime,
  clamp, mean, baseline, fmt0, fmt1, fmt2, signed, escapeHTML as esc, zoneForScore, zoneLabel, icon as svgIcon
} from './util.js';
import {
  COL, zoneHex, zoneHexScore, loadHexScore, ring, sparkline, lineChart, readinessTrendChart, barChart,
  radarChart, scatterChart, miniBar, deviationBars
} from './charts.js';
import {
  readinessTrend, averageReadiness, trendFor, analysisTrend, ZONE_LABELS, journalImpacts
} from './analytics.js';
import { GUIDE_SECTIONS, JOURNAL_FACTORS } from './guide.js';

// ---------- small components ----------
const alpha = (hex, a = '44') => hex + a;
const pill = (text, hex, filled = false) => `<span class="pill" style="color:${filled ? '#05101C' : hex};background:${filled ? hex : hex + '24'};border-color:${hex}${filled ? '' : '66'}">${esc(text)}</span>`;
const card = (title, subtitle, accent, body, extraClass = '') => `<section class="card ${extraClass}" style="border-color:${alpha(accent, '44')}">
  ${title ? `<div class="card-head"><div class="card-title-row"><span class="accent-bar" style="background:${accent}"></span><span class="card-title">${esc(title)}</span></div>${subtitle ? `<div class="card-sub">${esc(subtitle)}</div>` : ''}</div>` : ''}
  ${body}</section>`;
const hero = (accent, body) => `<section class="card hero" style="border-color:${alpha(accent, '55')};background:radial-gradient(circle at 50% 0%, ${alpha(accent, '38')}, ${COL.card} 66%)">${body}</section>`;
const tile = (label, value, sub, color = COL.text, small = false) => `<div class="tile" style="border-color:${alpha(color, '33')}">
  <div class="tile-label">${esc(label)}</div><div class="tile-val" style="color:${color};font-size:${small ? 19 : 23}px">${value}</div><div class="tile-sub">${esc(sub)}</div></div>`;
const infoRow = (label, value, color = COL.text, detail = '') => `<div class="info-row"><div><div class="info-label">${esc(label)}</div>${detail ? `<div class="info-detail">${esc(detail)}</div>` : ''}</div><div class="info-val" style="color:${color}">${esc(value)}</div></div>`;
const contribRow = (c, colorHex = null) => {
  const color = colorHex || zoneHex(c.zone);
  return `<div class="contrib">
    <div class="contrib-top"><span class="contrib-label">${esc(c.label)}</span><span class="contrib-value">${esc(c.valueText)}</span><span class="contrib-score" style="color:${color}">${Math.round(c.score)}</span></div>
    ${miniBar(c.score, color, 6)}
    <div class="contrib-detail">${esc(c.detail)}</div>
  </div>`;
};
const emptyHint = text => `<div class="empty-hint">${esc(text)}</div>`;
const statGrid = (items, cls = '') => `<div class="stat-grid ${cls}">${items.join('')}</div>`;
const zoneTitle = score => score == null ? 'No data' : (score >= 67 ? 'Primed' : (score >= 34 ? 'Moderate' : 'Strained'));

function dayLabel(key) { return dayTitle(key); }
function safe(v, digits = 0) { return v == null ? '–' : Number(v).toFixed(digits); }

// ---------- factor grid ----------
export function renderFactorGrid(dayKeyStr, journalEntry) {
  const active = new Set(journalEntry?.factors || []);
  return `<div class="factor-grid">${JOURNAL_FACTORS.map(f => `<button class="factor ${active.has(f.id) ? 'on' : ''}" data-journal-factor="${f.id}" data-journal-date="${dayKeyStr}" title="${esc(f.label)}">${iconInline(f.icon, 12)}<span>${esc(f.label)}</span></button>`).join('')}</div>`;
}
function iconInline(name, size = 12) {
  // Local mini icons for journal buttons; app shell has full icon helper.
  const paths = {
    wine: 'M7 3h10l-1.2 7a4 4 0 0 1-3.8 3.2A4 4 0 0 1 8.2 10L7 3zM12 13.2V21M8 21h8',
    fork: 'M7 3v8a2 2 0 0 0 4 0V3M9 11v10M16 3c-1.5 2-2 4-2 6s.7 2 2 2v10',
    cup: 'M5 8h11v5a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V8zM16 9h1.5a2.5 2.5 0 0 1 0 5H16M8 3v2M12 3v2',
    bolt: 'M13 2 5 13h6l-1 9 8-11h-6l1-9z',
    thermo: 'M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0zM12 10v7',
    phone: 'M7 2.5h10v19H7zM10 18.5h4',
    run: 'M13 8l-3 5 4 3 2 5M10 13l-4 1M13 8l4 2 3-1',
    plane: 'M21 16 3 9l5-2 5 3 5-5 2 1-3 6 4 1-2 2-3 1z',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2',
    snow: 'M12 2v20M3.5 7l17 10M20.5 7l-17 10',
    mountain: 'M3 20 10 7l4 7 2-3 5 9H3z'
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${(paths[name] || '').split('M').filter(Boolean).map(d => `<path d="M${d}"/>`).join('')}</svg>`;
}

// ---------- HOME ----------
export function renderHome(ctx) {
  const key = ctx.selectedKey;
  const a = ctx.analyses[key];
  const rec = ctx.days[key];
  if (!a || !rec) return card('Home', '', COL.teal, emptyHint('No data for this day yet. Sync Google Health or load demo data in Settings.'));
  const score = a.readiness;
  const zone = a.readinessZone;
  const color = zoneHex(zone);
  const confColor = a.confidence === 'high' ? COL.green : (a.confidence === 'moderate' ? COL.yellow : COL.orange);
  const confLabel = a.confidence === 'high' ? 'High confidence' : (a.confidence === 'moderate' ? 'Moderate confidence' : 'Low confidence');
  const quick = [
    ['ANS Balance', a.hrvRhrRatio != null ? fmt2(a.hrvRhrRatio) : '–', 'HRV/RHR', a.rsaIndex != null ? `RSA ${a.rsaIndex} · ${zoneLabel(a.hrvRhrRatioZone)}` : zoneLabel(a.hrvRhrRatioZone), a.hrvRhrRatio != null ? zoneHex(a.hrvRhrRatioZone) : COL.sec, 'wave', '#ans'],
    ['Training Load', a.acwr != null ? fmt2(a.acwr) : '–', 'ACWR', a.acwr == null ? (a.acwrDays ? `Needs 7+ days (${a.acwrDays})` : 'Needs 7+ days') : (a.acwr < 0.8 ? 'Undertrained' : (a.acwr <= 1.3 ? 'Sweet spot' : (a.acwr <= 1.5 ? 'Caution' : 'High risk'))), a.acwr == null ? COL.sec : (a.acwr < 0.8 ? COL.yellow : (a.acwr <= 1.3 ? COL.green : (a.acwr <= 1.5 ? COL.yellow : COL.red))), 'flame', '#training'],
    ['Recovery Debt', a.recoveryDebt != null ? `${a.recoveryDebt}` : '–', '/100', a.recoveryDebt == null ? 'No data' : (a.recoveryDebt < 34 ? 'Low debt' : (a.recoveryDebt < 67 ? 'Building' : 'High debt')), loadHexScore(a.recoveryDebt), 'battery', '#training'],
    ['Sleep Regularity', a.sleepRegularity != null ? `${Math.round(a.sleepRegularity)}` : '–', '/100', a.sleepRegularity == null ? 'Needs 3+ nights' : (a.sleepRegularity >= 80 ? 'Very regular' : (a.sleepRegularity >= 60 ? 'Moderate' : 'Irregular')), a.sleepRegularity == null ? COL.sec : (a.sleepRegularity >= 80 ? COL.green : (a.sleepRegularity >= 60 ? COL.yellow : COL.red)), 'bed', '#sleep']
  ];
  return `
  ${a.anomalyFlags.length >= 2 ? card('Early warning signals', '', COL.orange, `<div class="row"><span class="row-icon">${svgIcon('warn', 15, COL.orange)}</span><span class="small-text">${esc(a.anomalyFlags.join(' · '))}</span></div>`) : ''}
  ${hero(color, `
    <div class="between"><span class="card-title">Overall Readiness</span>${pill(confLabel, confColor)}</div>
    <div class="hero-body">
      ${ring(score, color, 150, 13, 'READINESS')}
      <div class="hero-copy">
        <div class="hero-title">${zoneTitle(score)}</div>
        <div class="hero-desc">Composite of HRV, resting HR, respiration, sleep, activity and skin temp vs your 30-day baseline.</div>
        <div class="hero-nights" style="color:${confColor}">${svgIcon('wave', 13, confColor)} ${a.hrvNightsAvailable} HRV nights${a.lowConfidence ? ' · Low confidence until 7' : ''}</div>
      </div>
    </div>
    ${statGrid([
      tile('Resting HR', rec.restingHR != null ? fmt0(rec.restingHR) : '–', 'bpm'),
      tile('HRV', rec.hrvRmssd != null ? fmt0(rec.hrvRmssd) : '–', 'ms', COL.teal),
      tile('Sleep', a.sleepPerformance != null ? fmt0(a.sleepPerformance) : '–', '% perf', COL.purple),
      tile('Activity', rec.steps != null ? Number(rec.steps).toLocaleString() : '–', 'steps', COL.accent)
    ])}
  `)}
  <div class="quick-grid">
    ${quick.map(([title, val, unit, sub, color2, ic, href]) => `<a class="metric-tile link-tile" href="${href}" style="border-color:${alpha(color2, '33')}">
      <div class="metric-head">${svgIcon(ic, 13, color2)} ${esc(title)} <span class="chev">${svgIcon('chevR', 11, COL.tert)}</span></div>
      <div class="metric-val-row"><span class="metric-val">${esc(val)}</span><span class="metric-unit">${esc(unit)}</span></div>
      <div class="metric-sub" style="color:${color2}">${esc(sub)}</div></a>`).join('')}
  </div>
  ${card('Readiness Contributors', 'Each signal scored 0–100 against your personal baseline.', COL.teal, a.contributors.length ? a.contributors.map(c => contribRow(c)).join('') : emptyHint('No contributor data for this day.'))}
  ${card('Daily Check-in', 'Log behaviors and environment to unlock personal correlations.', COL.green, renderFactorGrid(key, ctx.journal[key]))}`;
}

// ---------- ANS ----------
export function renderANS(ctx) {
  const key = ctx.selectedKey;
  const a = ctx.analyses[key];
  const rec = ctx.days[key];
  if (!a) return card('ANS Balance & Stress', '', COL.teal, emptyHint('No data for this day.'));
  const ratioColor = zoneHex(a.hrvRhrRatioZone);
  const ratioDelta = a.hrvRhrRatio != null && a.hrvRhrRatioBaseline ? (a.hrvRhrRatio - a.hrvRhrRatioBaseline) / a.hrvRhrRatioBaseline * 100 : null;
  const dropSeries = analysisTrend(ctx.analyses, key, 30, x => x.hrRecoveryDrop);
  const strainColor = loadHexScore(a.strainIndex);
  const strainLabel = a.strainIndex == null ? 'No data' : (a.strainIndex < 34 ? 'Calm' : (a.strainIndex < 67 ? 'Elevated' : 'Strained'));
  const rsaColor = zoneHex(a.rsaZone);
  const illnessColor = a.illnessRisk ? COL.red : (a.illnessStreak === 1 ? COL.yellow : COL.green);
  const rhrDev = a.deviations.find(d => d.key === 'rhr');
  const couplingColor = a.unrefreshingSleep ? COL.yellow : COL.green;
  const devMetrics = a.deviations.filter(d => ['rhr', 'resp', 'temp'].includes(d.key));
  return `
  ${card('HRV-to-RHR Ratio', 'HRV ÷ resting HR. Shows whether a high heart rate is paired with high parasympathetic tone or sympathetic stress.', ratioColor, a.hrvRhrRatio != null ? `
    <div class="between baseline"><div><span class="big-val">${fmt2(a.hrvRhrRatio)}</span><span class="unit">ms / bpm</span></div>${pill(zoneLabel(a.hrvRhrRatioZone), ratioColor)}</div>
    ${a.hrvRhrRatioBaseline != null ? `<div class="stack-sm">${infoRow('Personal baseline', fmt2(a.hrvRhrRatioBaseline), COL.sec)}${infoRow('Deviation vs baseline', signed(ratioDelta, 1) + '%', ratioColor)}</div>` : `<div class="note">Baseline calibrating — a few more nights needed for a personal comparison.</div>`}
    <div class="note">Custom-derived indicator: more HRV per beat of resting HR.</div>` : emptyHint('Needs both HRV and resting HR for this day.'))}
  ${card('Respiratory Sinus Arrhythmia Proxy', 'Combines breathing rate and HRV to estimate vagal tone. Custom-derived, not a clinical RSA measurement.', rsaColor, a.rsaIndex != null ? `
    <div class="row gap-md">
      ${ring(a.rsaIndex, rsaColor, 96, 10, 'INDEX')}
      <div class="flex1">
        ${infoRow('HRV ÷ breathing rate', fmt2(a.rsaProxy), COL.text)}
        ${infoRow('HRV', rec.hrvRmssd != null ? `${fmt0(rec.hrvRmssd)} ms` : '–', COL.teal)}
        ${infoRow('Respiration', rec.respiratoryRate != null ? `${fmt1(rec.respiratoryRate)} /min` : '–', COL.accent)}
        <div class="mt-sm">${pill(zoneLabel(a.rsaZone) + ' vagal tone proxy', rsaColor)}</div>
      </div>
    </div>` : emptyHint('Needs HRV and respiratory rate for this day.'))}
  ${card('Overnight HR Recovery', 'How quickly heart rate drops after sleep onset and where it sits before waking.', COL.accent, a.hrRecoveryDrop != null ? `
    ${statGrid([
      tile('Onset drop', fmt1(a.hrRecoveryDrop), 'bpm', COL.teal, true),
      tile('Pre-wake HR', a.preWakeHR != null ? fmt0(a.preWakeHR) : '–', 'bpm', COL.accent, true),
      tile('Slope', a.overnightHRSlope != null ? signed(a.overnightHRSlope, 1) : '–', 'bpm/h 90m', (a.overnightHRSlope ?? 0) < 0 ? COL.green : COL.yellow, true)
    ])}
    ${a.hrRecoveryDropBaseline != null ? infoRow('30-day average drop', `${fmt1(a.hrRecoveryDropBaseline)} bpm`, COL.sec, a.hrRecoveryDrop >= a.hrRecoveryDropBaseline ? 'At or above your usual overnight recovery' : 'Below your usual overnight recovery') : ''}
    ${lineChart(dropSeries, { color: COL.teal, height: 130, unit: ' bpm' })}` : emptyHint('Needs overnight heart-rate samples from the main sleep window. Sync intraday HR for recent days.'))}
  ${card('Stress & Illness Early Warning', 'Multi-signal deviation score combining resting HR, respiration and skin temperature (when available) into a strain index.', strainColor, `
    ${a.strainIndex != null ? `<div class="between baseline"><div><span class="big-val">${a.strainIndex}</span><span class="unit">/ 100 strain index</span></div>${pill(strainLabel, strainColor)}</div>${miniBar(a.strainIndex, strainColor, 9)}` : emptyHint('Needs a personal baseline for RHR, respiration or temperature.')}
    <div class="mt-md">${deviationBars(devMetrics)}</div>`)}
  ${card('Illness Early Warning', 'Flagged when resting HR and respiration are elevated while HRV is suppressed for 2+ consecutive nights.', illnessColor, `
    <div class="row gap-sm"><span class="row-icon">${svgIcon(a.illnessRisk ? 'warn' : 'check', 15, illnessColor)}</span><span class="semibold">${a.illnessRisk ? '2+ night illness pattern detected' : (a.illnessStreak === 1 ? 'One night of warning signals' : 'No multi-night illness pattern')}</span>${pill(a.confidence === 'high' ? 'High confidence' : a.confidence === 'moderate' ? 'Moderate confidence' : 'Low confidence', a.lowConfidence ? COL.orange : COL.green)}</div>
    <div class="small-text mt-sm">Rule: resting HR above baseline, respiration above baseline and HRV suppressed on the same night, repeated for at least two nights. One unusual night never triggers the flag.</div>
    ${a.illnessStreak > 0 ? infoRow('Consecutive warning nights', `${a.illnessStreak}`, illnessColor) : ''}`)}
  ${card('Sleep Efficiency vs RHR Coupling', 'Good sleep duration paired with elevated resting HR is an “unrefreshing sleep” signal.', couplingColor, `
    <div class="row gap-sm"><span class="row-icon">${svgIcon(a.unrefreshingSleep ? 'warn' : 'check', 15, couplingColor)}</span><span class="semibold">${a.unrefreshingSleep ? 'Unrefreshing sleep signal' : 'Sleep and resting HR aligned'}</span></div>
    ${a.sleepPerformance != null ? infoRow('Sleep performance', `${fmt0(a.sleepPerformance)}%`, COL.purple) : ''}
    ${a.sleepEfficiency != null ? infoRow('Sleep efficiency', `${fmt0(a.sleepEfficiency)}%`, COL.purple) : ''}
    ${rhrDev ? infoRow('Resting HR vs baseline', `${signed(rhrDev.z, 1)}σ`, zoneHex(rhrDev.zone)) : ''}
    ${a.unrefreshingSleep ? `<div class="small-text mt-sm">You slept well by duration, but your body stayed stressed overnight. Consider an easier day and check the early-warning signals.</div>` : ''}`)}
  ${a.anomalyFlags.length ? card('Strain Alerts', '', COL.orange, `<div class="stack-sm">${a.anomalyFlags.map(f => `<div class="row gap-sm"><span class="dot" style="background:${COL.orange}"></span><span class="small-text">${esc(f)}</span></div>`).join('')}</div>`) : ''}`;
}

// ---------- ADVANCED READINESS ----------
export function renderAdvanced(ctx) {
  const a = ctx.analyses[ctx.selectedKey];
  if (!a) return card('Advanced Readiness', '', COL.teal, emptyHint('No data for this day.'));
  const para = a.parasympatheticScore;
  const paraColor = para != null ? zoneHexScore(para) : COL.sec;
  const load = a.sympatheticLoad;
  const loadColor = loadHexScore(load);
  const confColor = a.confidence === 'high' ? COL.green : (a.confidence === 'moderate' ? COL.yellow : COL.orange);
  return `
  ${card('Parasympathetic Recovery Score', 'Weighted HRV, resting HR, respiration and deep sleep — an alternative view of vagal recovery.', paraColor, para != null ? `
    <div class="row gap-md">
      ${ring(para, paraColor, 138, 11, 'PARASYMP')}
      <div class="flex1">
        <div class="semibold">${para >= 67 ? 'Strong parasympathetic recovery' : (para >= 34 ? 'Moderate parasympathetic recovery' : 'Low parasympathetic recovery')}</div>
        <div class="small-text mt-sm">Weighted: HRV 40% · resting HR 25% · deep sleep 25% · respiration 10%. Weights renormalize when a signal is missing.</div>
      </div>
    </div>
    <div class="mt-md">${a.parasympatheticComponents.map(c => contribRow(c)).join('')}</div>` : emptyHint('Needs HRV, resting HR, respiration or deep sleep stages.'))}
  ${card('Sympathetic Load Index', 'Inverts RHR and respiration deviations, adds HRV suppression, temperature and elevated-HR minutes outside sleep and workouts.', loadColor, load != null ? `
    <div class="row gap-md">
      ${ring(load, loadColor, 138, 11, 'LOAD')}
      <div class="flex1">
        <div class="semibold">${load < 34 ? 'Low sympathetic load' : (load < 67 ? 'Elevated sympathetic load' : 'High sympathetic load')}</div>
        <div class="small-text mt-sm">0 = calm baseline, 100 = strongly sympathetic. Derived from deviations vs your 30-day baseline; not a clinical stress measurement.</div>
      </div>
    </div>
    <div class="mt-md stack-md">${a.sympatheticComponents.map(c => `<div>
      <div class="between"><span class="semibold small-text">${esc(c.label)}</span><span class="small-text">${esc(c.valueText)} <span style="color:${loadHexScore(c.load)};font-weight:800">${Math.round(c.load)}%</span></span></div>
      ${miniBar(c.load, loadHexScore(c.load), 7)}
      <div class="contrib-detail">${esc(c.detail)}</div></div>`).join('')}</div>` : emptyHint('Needs at least one nocturnal signal or intraday HR sample.'))}
  ${card('Readiness Confidence', 'Composite ANS and readiness metrics are marked low confidence until about 7–14 HRV nights are available.', confColor, `
    <div class="between baseline">
      <div><div class="hero-title" style="font-size:26px">${a.confidence === 'high' ? 'High confidence' : (a.confidence === 'moderate' ? 'Moderate confidence' : 'Low confidence')}</div><div class="small-text">${a.hrvNightsAvailable} HRV nights in trailing 30 days</div></div>
      ${pill(a.lowConfidence ? 'Low confidence' : 'Usable', confColor)}
    </div>
    ${miniBar(Math.min(a.hrvNightsAvailable / 14, 1) * 100, confColor, 9)}
    <div class="between tiny muted"><span>0 nights</span><span>7 = moderate</span><span>14+ = high</span></div>
    ${statGrid([
      tile('Overall readiness', a.readiness != null ? `${a.readiness}` : '–', a.lowConfidence ? 'low confidence' : 'composite', a.readiness != null ? zoneHexScore(a.readiness) : COL.sec, true),
      tile('Physiological recovery', a.physiologicalRecovery != null ? `${a.physiologicalRecovery}` : '–', 'HRV/RHR/resp/temp', a.physiologicalRecovery != null ? zoneHexScore(a.physiologicalRecovery) : COL.sec, true),
      tile('Valid nights', `${a.validNightsAvailable}`, 'last 30 days', COL.teal, true)
    ])}
    <div class="small-text mt-sm" style="color:${a.lowConfidence ? COL.orange : COL.sec}">${a.lowConfidence ? 'Treat composite readiness and ANS metrics as provisional until you have at least 7 nights with HRV.' : 'Confidence rises with more HRV nights. Baselines use the trailing 30 days excluding the current night.'}</div>`)}`;
}

// ---------- SLEEP ----------
export function renderSleep(ctx) {
  const key = ctx.selectedKey;
  const a = ctx.analyses[key];
  const rec = ctx.days[key];
  const sa = ctx.sleep[key];
  if (!a) return card('Sleep Architecture', '', COL.purple, emptyHint('No sleep data for this day.'));
  const perf = a.sleepPerformance;
  const perfColor = perf != null ? zoneHexScore(perf) : COL.sec;
  const main = ctx.mainSleep(rec);
  const sri = a.sleepRegularity;
  const sriColor = sri == null ? COL.sec : (sri >= 80 ? COL.green : (sri >= 60 ? COL.yellow : COL.red));
  const gap = a.sleepRecoveryGap;
  const stressedSleep = (perf ?? 0) >= 80 && (a.physiologicalRecovery ?? 100) <= 60;
  const gapColor = stressedSleep ? COL.orange : (Math.abs(gap ?? 0) >= 10 ? COL.yellow : COL.green);
  const stage = a.stageHR;
  const stageColor = a.remHRElevated ? COL.orange : COL.teal;
  const recentKeys = keysBetween(addDays(key, -6), key).reverse();
  const recentNights = recentKeys.map(k => {
    const s = ctx.sleep[k];
    if (!s || s.bedTime == null || s.wakeTime == null) return '';
    return `<div class="between small-text"><span class="mono muted" style="width:44px">${dayShort(k).split(',')[0]}</span><span class="mono">${clock(s.bedTime)}</span><span class="muted">→</span><span class="mono">${clock(s.wakeTime)}</span><span class="mono muted" style="margin-left:auto">${hm(s.sleptMinutes)}</span></div>`;
  }).join('');
  const stageDist = main && main.stages && main.stages.length ? stageDistribution(main) : '';
  return `
  ${hero(COL.purple, `
    <div class="between"><span class="card-title">Sleep Performance</span>${a.sleepEfficiency != null ? pill(`${fmt0(a.sleepEfficiency)}% efficiency`, COL.purple) : ''}</div>
    <div class="hero-body">
      ${ring(perf, perfColor, 150, 13, 'SLEEP PERF')}
      <div class="hero-copy">
        ${infoRow('Time asleep', sa ? `${hm(sa.sleptMinutes)} h` : '–')}
        ${infoRow('Sleep need', sa ? `${hm(sa.needMinutes)} h` : '–', COL.sec)}
        ${infoRow('Consistency', sa?.consistency != null ? fmt0(sa.consistency) : '–', COL.purple)}
        ${infoRow('Restorative', sa ? `${Math.round(sa.stageMinutes.deep || 0) + Math.round(sa.stageMinutes.rem || 0)} min` : '–', COL.teal)}
      </div>
    </div>
    ${stageDist}
  `)}
  ${card('Sleep Regularity Index', 'Consistency of sleep and wake times across the last 14 nights, derived from sleep stages.', sriColor, sri != null ? `
    <div class="row gap-md">
      ${ring(sri, sriColor, 120, 10, 'SRI')}
      <div class="flex1"><div class="semibold">${sri >= 80 ? 'Very regular sleep-wake rhythm' : (sri >= 60 ? 'Moderately regular rhythm' : 'Irregular sleep-wake timing')}</div><div class="small-text mt-sm">Custom-derived index: 100 = highly consistent bed and wake times, 0 = widely varying.</div></div>
    </div>
    <div class="stack-sm mt-md">${recentNights}</div>` : emptyHint('Needs at least 3 nights with sleep timing data.'))}
  ${card('Sleep Performance vs Physiological Recovery', 'Compares how well you slept with how recovered your physiology looks — highlighting “sleep great, body stressed” days.', gapColor, `
    ${perf != null && a.physiologicalRecovery != null ? `
      ${statGrid([
        tile('Sleep perf', fmt0(perf), '%', COL.purple, true),
        tile('Physio recovery', `${a.physiologicalRecovery}`, '/100', zoneHexScore(a.physiologicalRecovery), true),
        tile('Gap', signed(perf - a.physiologicalRecovery, 0), 'sleep − physio', gapColor, true)
      ])}
      <div class="mt-md">
        <div class="tiny muted semibold">Sleep performance</div>${miniBar(perf, COL.purple, 8)}
        <div class="tiny muted semibold mt-sm">Physiological recovery (HRV, RHR, respiration, temp)</div>${miniBar(a.physiologicalRecovery, zoneHexScore(a.physiologicalRecovery), 8)}
      </div>
      <div class="small-text mt-sm">${stressedSleep ? 'Sleep great, body stressed: duration and sleep score look strong, but physiological recovery is suppressed. Consider stress load, alcohol, late meals or early illness.' : (perf - a.physiologicalRecovery >= 10 ? `Sleep is outperforming physiological recovery by ${Math.round(perf - a.physiologicalRecovery)} points.` : 'Sleep performance and physiological recovery are broadly aligned.')}</div>` : emptyHint('Needs both sleep performance and physiological recovery data.')}`)}
  ${card('Sleep-Stage-Specific Heart Rate', 'Mean overnight heart rate during each sleep stage. Elevated REM heart rate can indicate stress.', stageColor, stage ? `
    ${statGrid([
      tile('Deep', stage.deep != null ? fmt0(stage.deep) : '–', 'bpm', COL.purple, true),
      tile('REM', stage.rem != null ? fmt0(stage.rem) : '–', 'bpm', COL.orange, true),
      tile('Light', stage.light != null ? fmt0(stage.light) : '–', 'bpm', COL.accent, true),
      tile('Awake', stage.awake != null ? fmt0(stage.awake) : '–', 'bpm', COL.red, true)
    ])}
    <div class="mt-md">${a.remHRElevated ? `<div class="row gap-sm"><span class="row-icon">${svgIcon('warn', 15, COL.orange)}</span><span class="semibold small-text">REM heart rate elevated${a.remHRZ != null ? ` (${signed(a.remHRZ, 1)}σ vs baseline)` : ''}</span></div><div class="small-text mt-sm">Higher REM heart rate relative to your usual REM nights or a large REM-to-deep gap can reflect sympathetic load overnight.</div>` : `<div class="row gap-sm"><span class="row-icon">${svgIcon('check', 15, COL.green)}</span><span class="semibold small-text">REM heart rate within usual range</span></div>`}</div>` : emptyHint('Needs sleep stages and overnight heart-rate samples. Sync intraday HR for this day.'))}
  ${main && main.stages && main.stages.length ? card('Stage Distribution', '', COL.purple, stageDistribution(main, true)) : ''}`;
}

function stageDistribution(main, withRows = false) {
  const mins = {};
  for (const sp of main.stages || []) mins[sp.stage] = (mins[sp.stage] || 0) + Math.max(0, (sp.end - sp.start) / 60000);
  const order = [['deep', 'Deep', COL.purple], ['rem', 'REM', '#4CC9F0'], ['light', 'Light', COL.accent], ['awake', 'Awake', COL.red]];
  const total = Math.max(order.reduce((sum, [k]) => sum + (mins[k] || 0), 0), 1);
  const bar = `<div class="stagebar mt-md">${order.filter(([k]) => (mins[k] || 0) > 0.5).map(([k, label, color]) => `<div style="flex:${mins[k]};background:${color}" title="${label}: ${hm(mins[k])}"></div>`).join('')}</div>
    <div class="stage-legend">${order.filter(([k]) => (mins[k] || 0) > 0.5).map(([k, label, color]) => `<span style="color:${color}">${label.toUpperCase()} ${hm(mins[k])}</span>`).join('')}</div>`;
  if (!withRows) return bar;
  return `${bar}<div class="mt-md">${order.filter(([k]) => (mins[k] || 0) > 0.5).map(([k, label, color]) => infoRow(label, `${hm(mins[k])} h`, color, `${fmt0((mins[k] / Math.max(main.minutesAsleep, 1)) * 100)}% of sleep`)).join('')}</div>`;
}

// ---------- CARDIO ----------
export function renderCardio(ctx) {
  const key = ctx.selectedKey;
  const a = ctx.analyses[key];
  const rec = ctx.days[key];
  if (!a) return card('Cardio & Fitness', '', COL.accent, emptyHint('No cardio data for this day.'));
  const rhrPoints = trendFor(ctx.days, key, 30, r => r.restingHR);
  const rhrBase = baseline(rhrPoints.map(p => p.value));
  const driftColor = a.rhrDriftUp ? COL.orange : COL.teal;
  const vo2Points = trendFor(ctx.days, key, 60, r => r.vo2max);
  const trendColor = a.vo2maxTrend === 'rising' ? COL.green : (a.vo2maxTrend === 'falling' ? COL.red : COL.teal);
  const maxHR = ctx.settings.maxHROverride > 0 ? ctx.settings.maxHROverride : 208 - 0.7 * ctx.settings.age;
  const rhr = rec.restingHR ?? 60;
  const reserve = Math.max(0, maxHR - rhr);
  const capacity = a.hrrCapacityPoints ?? 0;
  const usagePct = capacity > 0 ? Math.min(a.hrrUsagePoints / capacity * 100, 100) : 0;
  const over = capacity > 0 && a.hrrUsagePoints > capacity;
  const usageColor = over ? COL.red : COL.green;
  const zoneColors = ['#587098', '#3E8EDB', '#2BC7B7', '#2EE6A6', '#F7C948', '#FF5C70'];
  const maxZone = Math.max(...(a.zoneMinutes || [0]));
  let combined;
  if (a.vo2max == null || a.readiness == null) combined = 'Needs VO₂max and readiness data.';
  else if (a.vo2max >= 45 && a.readiness >= 67) combined = 'Strong cardiorespiratory fitness with good readiness today.';
  else if (a.readiness >= 67) combined = `Recovered and ready to train; current VO₂max estimate is ${fmt0(a.vo2max)} ml/kg/min.`;
  else if (a.vo2maxTrend === 'rising') combined = 'Fitness trend is rising, but readiness is limited today — keep intensity moderate.';
  else combined = 'Fitness is stable while readiness is below optimal; prioritize recovery.';
  return `
  ${card('Resting HR Trend', '7-day rolling average versus 30-day baseline, with an upward-drift flag.', driftColor, `
    ${statGrid([
      tile('7-day avg', a.rhr7 != null ? fmt0(a.rhr7) : '–', 'bpm', COL.teal, true),
      tile('30-day avg', a.rhr30 != null ? fmt0(a.rhr30) : '–', 'bpm', COL.accent, true),
      tile('Drift', a.rhr7 != null && a.rhr30 != null ? signed(a.rhr7 - a.rhr30, 1) : '–', 'bpm 7d − 30d', driftColor, true)
    ])}
    ${a.rhrDriftUp ? `<div class="row gap-sm mt-md"><span class="row-icon">${svgIcon('warn', 15, COL.orange)}</span><span class="semibold small-text">Upward RHR drift flagged: 7-day average is more than 2 bpm above the 30-day average.</span></div>` : ''}
    ${rhrPoints.length >= 2 ? lineChart(rhrPoints, { color: COL.teal, height: 170, baseline: rhrBase, unit: ' bpm' }) : emptyHint('Needs at least two resting-HR days.')}`)}
  ${card('VO₂max Trend × Recovery', 'Cardio fitness estimate combined with today’s readiness context.', COL.accent, a.vo2max != null ? `
    <div class="between baseline"><div><span class="big-val">${fmt1(a.vo2max)}</span><span class="unit">ml/kg/min</span></div>${pill(a.vo2maxTrend, trendColor)}</div>
    ${statGrid([
      tile('30-day change', a.vo2maxDelta30 != null ? signed(a.vo2maxDelta30, 1) : '–', 'ml/kg/min', trendColor, true),
      tile('Readiness', a.readiness != null ? `${a.readiness}` : '–', zoneTitle(a.readiness), a.readiness != null ? zoneHexScore(a.readiness) : COL.sec, true)
    ])}
    <div class="small-text mt-sm">${esc(combined)}</div>
    ${vo2Points.length >= 2 ? lineChart(vo2Points, { color: COL.accent, height: 140, unit: ' ml/kg/min' }) : ''}` : emptyHint('No VO₂max estimate in Google Health for this period.'))}
  ${card('Heart Rate Reserve Usage', 'Daily HR-zone work compared with a recovery-derived capacity target.', usageColor, `
    ${statGrid([
      tile('Max HR', fmt0(maxHR), 'bpm', COL.red, true),
      tile('Resting HR', fmt0(rhr), 'bpm', COL.teal, true),
      tile('HR reserve', fmt0(reserve), 'bpm', COL.accent, true)
    ])}
    <div class="mt-md">
      <div class="between small-text semibold"><span>HRR usage vs recovery capacity</span><span style="color:${usageColor};font-weight:800">${fmt1(a.hrrUsagePoints)} / ${fmt1(capacity)} pts</span></div>
      ${miniBar(usagePct, usageColor, 9)}
      <div class="note">Intensity-weighted zone points. Capacity = 10 + 50 × today’s readiness / 100, so lower recovery lowers the recommended ceiling.</div>
    </div>
    <div class="stack-sm mt-md">${(a.zoneMinutes || []).map((m, i) => ({ m, i })).reverse().map(({ m, i }) => `<div class="zone-row"><span class="zone-label">${ZONE_LABELS[i].toUpperCase()}</span><div class="bar" style="height:7px;flex:1"><div class="bar-fill" style="width:${maxZone > 0 ? Math.max(m > 0.5 ? 4 : 0, m / maxZone * 100) : 0}%;background:${zoneColors[i]}"></div></div><span class="zone-min">${m >= 1 ? `${Math.round(m)}m` : '–'}</span></div>`).join('')}</div>
    ${infoRow('Active minutes', `${fmt0(a.activeMinutes)} min`, COL.text)}
    ${infoRow('Derived active calories', `${fmt0(a.activeCalories)} kcal`, COL.text)}`)}`;
}

// ---------- BEHAVIORAL ----------
export function renderBehavioral(ctx) {
  const key = ctx.selectedKey;
  const groups = [];
  for (const factor of JOURNAL_FACTORS) {
    const impacts = ctx.journalImpacts.filter(i => i.factor === factor.id);
    if (impacts.length) groups.push({ factor, impacts });
  }
  const impactColor = i => {
    if (i.confidence === 'insufficient') return COL.sec;
    const higherBetter = i.metricKey === 'hrv' || i.metricKey === 'sleepEff';
    if (Math.abs(i.delta) < 0.0001) return COL.sec;
    const good = higherBetter ? i.delta > 0 : i.delta < 0;
    return good ? COL.green : COL.orange;
  };
  const impactRow = i => {
    const color = impactColor(i);
    const unit = i.unit === '%' ? '%' : ` ${i.unit}`;
    const badgeColor = i.confidence === 'solid' ? COL.green : (i.confidence === 'emerging' ? COL.yellow : COL.sec);
    const label = i.confidence === 'solid' ? 'Solid signal' : (i.confidence === 'emerging' ? 'Emerging' : 'Need more data');
    const detail = i.confidence === 'insufficient'
      ? `Need 5+ nights with and 5+ without · currently ${i.daysWith} with / ${i.daysWithout} without`
      : `With factor ${fmt2(i.withMean)}${unit} · without ${fmt2(i.withoutMean)}${unit} · n = ${i.daysWith} / ${i.daysWithout}`;
    return `<div class="impact-row"><div class="between baseline"><span class="semibold small-text">${esc(i.metricLabel)}</span><span class="impact-delta" style="color:${color}">${signed(i.delta, 2)}${unit}</span>${pill(label, badgeColor)}</div><div class="contrib-detail">${esc(detail)}</div></div>`;
  };
  const factorCard = ({ factor, impacts }) => {
    const primary = impacts.find(i => i.metricKey === 'rhr') || impacts[0];
    const accent = impactColor(primary);
    const env = factor.group === 'Environment';
    return card(factor.label, factor.group + (env ? ' · manual environmental tag' : ''), accent, `<div class="small-text mb-sm">${env ? 'Compare overnight signals on nights after this tag versus other nights.' : 'Compare overnight signals on nights after this behavior versus other nights.'}</div>${impacts.map(impactRow).join('')}`);
  };
  return `
  ${card('Daily Check-in', `Tap what applied on ${dayTitle(key)}. Correlations compare the following night with and without each factor.`, COL.green, renderFactorGrid(key, ctx.journal[key]))}
  ${groups.length ? groups.map(factorCard).join('') : card('Personal Correlations', '', COL.teal, emptyHint('Log a few days of behaviors and environment to start building personal correlations. Each factor needs 5+ nights with and 5+ without for a confidence label.'))}
  ${card('Notes & Caveats', '', COL.yellow, `<div class="stack-sm">
    <div class="small-text">• Correlation is not causation. These are with/without group comparisons, not controlled experiments.</div>
    <div class="small-text">• Environmental tags (warm/cold room, altitude, travel) are manual logs — Google Health may not expose sleep location or room temperature.</div>
    <div class="small-text">• Fitbit’s raw API typically exposes heart rate, HRV, sleep stages, SpO₂, breathing rate and activity, but not skin temperature or detailed stress on all devices. Missing metrics are simply skipped.</div>
    <div class="small-text">• HRV is noisy. Multi-night rolling averages and trends matter more than one night’s value.</div>
  </div>`)}`;
}

// ---------- TRAINING & RECOVERY ----------
export function renderTraining(ctx) {
  const key = ctx.selectedKey;
  const a = ctx.analyses[key];
  if (!a) return card('Training & Recovery', '', COL.orange, emptyHint('No training data for this day.'));
  const acwrColor = a.acwr == null ? COL.sec : (a.acwr < 0.8 ? COL.yellow : (a.acwr <= 1.3 ? COL.green : (a.acwr <= 1.5 ? COL.yellow : COL.red)));
  const acwrLabel = a.acwr == null ? 'No data' : (a.acwr < 0.8 ? 'Undertrained' : (a.acwr <= 1.3 ? 'Sweet spot' : (a.acwr <= 1.5 ? 'Caution' : 'High risk')));
  const loads7 = analysisTrend(ctx.analyses, key, 7, x => x.dailyLoad).map(p => p.value);
  const loads28 = analysisTrend(ctx.analyses, key, 28, x => x.dailyLoad).map(p => p.value);
  const avg7 = mean(loads7), avg28 = mean(loads28);
  const maxLoad = Math.max(avg7, avg28, 0.1);
  const debtColor = loadHexScore(a.recoveryDebt);
  const trendKeys = keysBetween(addDays(key, -29), key);
  const readyPoints = trendKeys.map(k => ctx.analyses[k]?.readiness != null ? { key: k, value: ctx.analyses[k].readiness } : null).filter(Boolean);
  const avg7Series = readyPoints.map(p => ({ key: p.key, value: averageReadiness(ctx.analyses, p.key, 7) })).filter(p => p.value != null);
  const avg30Series = readyPoints.map(p => ({ key: p.key, value: averageReadiness(ctx.analyses, p.key, 30) })).filter(p => p.value != null);
  const selectedAvg7 = averageReadiness(ctx.analyses, key, 7);
  const selectedAvg30 = averageReadiness(ctx.analyses, key, 30);
  const loadPoints = analysisTrend(ctx.analyses, key, 28, x => x.dailyLoad);
  return `
  ${card('Acute:Chronic Workload Ratio', '7-day vs 28-day training load derived from active minutes, steps and calorie burn.', acwrColor, a.acwr != null ? `
    <div class="between baseline"><span class="big-val">${fmt2(a.acwr)}</span>${pill(acwrLabel, acwrColor)}</div>
    <div class="mt-md">
      <div class="between small-text semibold"><span>Acute (7d avg)</span><span style="color:${COL.orange};font-weight:800">${fmt1(avg7)} load</span></div>${miniBar(avg7 / maxLoad * 100, COL.orange, 8)}
      <div class="between small-text semibold mt-sm"><span>Chronic (28d avg)</span><span style="color:${COL.accent};font-weight:800">${fmt1(avg28)} load</span></div>${miniBar(avg28 / maxLoad * 100, COL.accent, 8)}
    </div>
    ${infoRow('Days of load data', `${a.acwrDays} / 28`, a.acwrDays >= 14 ? COL.green : COL.yellow)}
    ${a.acwrDays < 14 ? `<div class="small-text mt-sm">ACWR is still calibrating — 14+ days of activity data gives a more stable chronic baseline.</div>` : ''}
    <div class="note">Ramp zones: below 0.8 undertrained · 0.8–1.3 sweet spot · 1.3–1.5 caution · above 1.5 high risk. Active minutes use HR-zone minutes when intraday HR exists, otherwise workout duration.</div>` : emptyHint('Needs at least 7 days with activity data (steps, workouts or HR) in the last 28 days.'))}
  ${card('Recovery Debt', 'Cumulative sleep debt + HRV suppression + elevated resting HR.', debtColor, a.recoveryDebt != null ? `
    <div class="row gap-md">
      ${ring(a.recoveryDebt, debtColor, 120, 10, 'DEBT')}
      <div class="flex1"><div class="semibold">${a.recoveryDebt < 34 ? 'Low recovery debt' : (a.recoveryDebt < 67 ? 'Building recovery debt' : 'High recovery debt')}</div><div class="small-text mt-sm">0 = fully recovered, 100 = maximum modeled debt. Built from sleep debt, HRV suppression and RHR elevation relative to your baseline.</div></div>
    </div>
    <div class="stack-md mt-md">${a.debtComponents.map(c => `<div>
      <div class="between small-text semibold"><span>${esc(c.label)} <span class="muted">${esc(c.valueText)}</span></span><span style="color:${loadHexScore(c.severity)}">${Math.round(c.severity)}%</span></div>
      ${miniBar(c.severity, loadHexScore(c.severity), 7)}<div class="contrib-detail">${esc(c.detail)}</div></div>`).join('')}</div>` : emptyHint('Needs sleep or baseline recovery data to estimate recovery debt.'))}
  ${card('Readiness Trend', 'Today’s readiness plotted against 7-day and 30-day averages, not just a single snapshot.', COL.teal, `
    ${statGrid([
      tile('Selected day', a.readiness != null ? `${a.readiness}` : '–', 'readiness', a.readiness != null ? zoneHexScore(a.readiness) : COL.sec, true),
      tile('7-day avg', selectedAvg7 != null ? `${Math.round(selectedAvg7)}` : '–', 'readiness', COL.teal, true),
      tile('30-day avg', selectedAvg30 != null ? `${Math.round(selectedAvg30)}` : '–', 'readiness', COL.purple, true)
    ])}
    ${readinessTrendChart(readyPoints, avg7Series, avg30Series, 230)}`)}
  ${card('Daily Training Load', 'Weighted load: 40% active minutes, 30% steps, 30% calories.', COL.orange, `
    ${loadPoints.length >= 2 ? lineChart(loadPoints, { color: COL.orange, height: 140, unit: ' load' }) : emptyHint('No load history yet.')}
    ${infoRow('Selected day load', fmt2(a.dailyLoad), COL.orange)}
    ${infoRow('Active minutes', `${fmt0(a.activeMinutes)} min`, COL.text)}
    ${infoRow('Active calories', `${fmt0(a.activeCalories)} kcal`, COL.text)}`)}`;
}

// ---------- KEY VISUALIZATIONS ----------
export function renderViz(ctx) {
  const key = ctx.selectedKey;
  const a = ctx.analyses[key];
  if (!a) return card('Key Visualizations', '', COL.teal, emptyHint('No data for this day.'));
  const radarKeys = ['rhr', 'resp', 'sleep', 'hrv', 'activity'];
  const radarLabels = ['Resting HR', 'Respiration', 'Sleep', 'HRV', 'Activity'];
  const values = radarKeys.map(k => a.contributors.find(c => c.key === k)?.score ?? 0);
  const sparkRows = [
    ['HRV', 'ms', trendFor(ctx.days, key, 30, r => r.hrvRmssd), COL.teal],
    ['Resting HR', 'bpm', trendFor(ctx.days, key, 30, r => r.restingHR), COL.accent],
    ['Respiration', '/min', trendFor(ctx.days, key, 30, r => r.respiratoryRate), COL.accent],
    ['Sleep performance', '%', analysisTrend(ctx.analyses, key, 30, x => x.sleepPerformance), COL.purple],
    ['Activity', 'steps', trendFor(ctx.days, key, 30, r => r.steps), COL.green]
  ].map(([title, unit, points, color]) => {
    const cutoff = addDays(key, -6);
    const last7 = points.filter(p => p.key >= cutoff).map(p => p.value);
    const last30 = points.map(p => p.value);
    const a7 = last7.length ? mean(last7) : null;
    const a30 = last30.length ? mean(last30) : null;
    return `<div class="spark-row"><div class="between baseline"><span class="semibold small-text">${title}</span><span class="mono" style="color:${color}">${a7 != null ? `7d ${fmt1(a7)}` : '7d –'} <span class="muted">· 30d ${a30 != null ? fmt1(a30) : '–'} ${unit}</span></span></div>${sparkline(points, color, 600, 44)}</div>`;
  }).join('');
  const compRows = [
    ['Readiness', '', analysisTrend(ctx.analyses, key, 30, x => x.readiness), COL.teal],
    ['HRV', 'ms', trendFor(ctx.days, key, 30, r => r.hrvRmssd), COL.teal],
    ['Resting HR', 'bpm', trendFor(ctx.days, key, 30, r => r.restingHR), COL.accent],
    ['Respiration', '/min', trendFor(ctx.days, key, 30, r => r.respiratoryRate), COL.accent],
    ['Sleep performance', '%', analysisTrend(ctx.analyses, key, 30, x => x.sleepPerformance), COL.purple],
    ['Steps', '', trendFor(ctx.days, key, 30, r => r.steps), COL.green]
  ].map(([title, unit, points, color]) => {
    const cutoff = addDays(key, -6);
    const last7 = points.filter(p => p.key >= cutoff).map(p => p.value);
    const last30 = points.map(p => p.value);
    const a7 = last7.length ? mean(last7) : null;
    const a30 = last30.length ? mean(last30) : null;
    const maxV = Math.max(a7 ?? 0, a30 ?? 0, 0.001);
    const suffix = unit ? ` ${unit}` : '';
    return `<div class="compare-row"><div class="between baseline"><span class="semibold small-text">${title}</span><span class="mono" style="color:${color}">${a7 != null ? `7d ${fmt1(a7)}${suffix}` : '7d –'} <span class="muted">· 30d ${a30 != null ? fmt1(a30) : '–'}${suffix}</span></span></div><div class="dual-bars"><div class="bar"><div class="bar-fill" style="width:${(a7 ?? 0) / maxV * 100}%;background:${color}"></div></div><div class="bar"><div class="bar-fill" style="width:${(a30 ?? 0) / maxV * 100}%;background:${COL.sec}"></div></div></div></div>`;
  }).join('');
  return `
  ${card('Radar Chart', 'RHR, respiration, sleep, HRV and activity scored 0–100 against your personal baseline.', COL.teal, `
    <div class="radar-wrap">${radarChart(radarLabels, values, COL.teal, 330)}</div>
    <div class="stack-sm">${radarLabels.map((label, i) => {
      const c = a.contributors.find(x => x.key === radarKeys[i]);
      const color = c ? zoneHex(c.zone) : COL.tert;
      return `<div class="between small-text"><span><i class="legend-dot" style="background:${color}"></i> ${label}</span><span class="mono muted">${c ? c.valueText : 'No data'}</span><span class="mono" style="color:${color};width:30px;text-align:right">${c ? Math.round(c.score) : '–'}</span></div>`;
    }).join('')}</div>`)}
  ${card('Contributor Sparklines', 'Last 30 days for each contributor, with 7-day and 30-day averages.', COL.accent, `<div class="stack-md">${sparkRows}</div>`)}
  ${card('Deviation Bars vs Personal Baseline', 'Signed standard deviations from your 30-day baseline.', COL.yellow, deviationBars(a.deviations))}
  ${card('Multi-Day Comparison', '7-day versus 30-day averages for the main contributors.', COL.purple, `<div class="stack-md">${compRows}</div>`)}`;
}

// ---------- RECOVERY ANALYTICS ----------
export function renderAnalytics(ctx) {
  const key = ctx.selectedKey;
  const today = ctx.todayKey;
  const selected = ctx.analyses[key];
  if (!selected && !Object.keys(ctx.analyses).length) return card('Recovery Analytics', '', COL.purple, emptyHint('No data yet.'));
  // 12-week Monday-aligned grid
  const selDate = new Date(key + 'T00:00:00');
  const weekday = selDate.getDay(); // 0 Sun..6 Sat
  const daysSinceMonday = (weekday + 5) % 7;
  const monday = addDays(key, -daysSinceMonday);
  const start = addDays(monday, -77);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const colHeaders = '';
  let heatmap = '<div class="heatmap">';
  for (let week = 0; week < 12; week++) {
    heatmap += '<div class="heat-col">';
    for (let row = 0; row < 7; row++) {
      const dk = addDays(start, week * 7 + row);
      const futureOrNo = dk > today;
      const an = futureOrNo ? null : ctx.analyses[dk];
      let bg = '#13223F';
      let cls = 'heat-cell';
      if (an) {
        if (!an.anomalyFlags.length) bg = COL.green;
        else if (an.anomalyFlags.length === 1) bg = COL.yellow;
        else bg = COL.red;
      } else bg = '#13223F';
      const isSel = dk === key;
      const selectable = !!an;
      heatmap += `<button class="${cls} ${isSel ? 'selected' : ''}" style="background:${bg}" ${selectable ? `data-select-day="${dk}"` : 'disabled'} title="${dk}${an ? ` · ${an.anomalyFlags.length ? an.anomalyFlags.join(', ') : 'No flags'}` : ' · No data'}"></button>`;
    }
    heatmap += '</div>';
  }
  heatmap += '</div>';
  const days28 = keysBetween(addDays(key, -27), key);
  let green = 0, yellow = 0, red = 0;
  for (const dk of days28) {
    const an = ctx.analyses[dk];
    if (!an) continue;
    if (!an.anomalyFlags.length) green++;
    else if (an.anomalyFlags.length === 1) yellow++;
    else red++;
  }
  const flagged = Array.from({ length: 30 }, (_, i) => addDays(key, -i))
    .map(dk => ({ key: dk, flags: ctx.analyses[dk]?.anomalyFlags || [] }))
    .filter(x => x.flags.length > 0);
  const scatterPoints = keysBetween(addDays(key, -89), key).map(dk => {
    const a = ctx.analyses[dk];
    if (!a || a.sleepPerformance == null || a.physiologicalRecovery == null) return null;
    return { key: dk, x: a.sleepPerformance, y: a.physiologicalRecovery };
  }).filter(Boolean);
  const highlights = scatterPoints.filter(p => p.x >= 80 && p.y <= 55).length;
  return `
  ${card('Abnormal-Day Heatmap', '12 weeks of days colored by how many warning flags were active. Tap a cell to select that day.', COL.teal, `
    <div class="heatmap-wrap">${heatmap}</div>
    <div class="legend-row mt-md wrap"><span><i class="legend-dot" style="background:${COL.green}"></i> 0 flags</span><span><i class="legend-dot" style="background:${COL.yellow}"></i> 1 flag</span><span><i class="legend-dot" style="background:${COL.red}"></i> 2+ flags</span><span><i class="legend-dot" style="background:#13223F"></i> No data</span></div>
    ${statGrid([
      tile('Clear days', `${green}`, 'last 28', COL.green, true),
      tile('Caution days', `${yellow}`, 'last 28', COL.yellow, true),
      tile('Alert days', `${red}`, 'last 28', COL.red, true)
    ])}
    <div class="note">A day becomes yellow with one warning flag and red with two or more (for example RHR elevated + HRV suppressed, poor sleep, high recovery debt or training-load spike).</div>`)}
  ${card('Recent Flagged Days', 'Days in the last 30 with at least one warning flag.', COL.orange, flagged.length ? `<div class="stack-sm">${flagged.slice(0, 12).map(x => `<button class="flagged-row" data-select-day="${x.key}"><span class="mono muted" style="width:76px;flex-shrink:0">${dayShort(x.key)}</span><span class="small-text flex1" style="text-align:left">${esc(x.flags.join(' · '))}</span><i class="legend-dot" style="background:${x.flags.length >= 2 ? COL.red : COL.yellow}"></i></button>`).join('')}</div>` : emptyHint('No flagged days in the last 30 days.'))}
  ${card('Sleep vs Recovery Scatter', '90 days of sleep performance against physiological recovery. Lower-right = good sleep, poor recovery.', COL.purple, `
    ${scatterChart(scatterPoints, { xThreshold: 80, yThreshold: 55 })}
    <div class="legend-row mt-sm wrap"><span><i class="legend-dot" style="background:${COL.green}"></i> Good sleep + recovery</span><span><i class="legend-dot" style="background:${COL.red}"></i> Good sleep, poor recovery</span><span><i class="legend-dot" style="background:${COL.teal}"></i> Lower sleep + good recovery</span></div>
    ${statGrid([
      tile('Good sleep, poor recovery', `${highlights}`, 'highlighted days / 90', highlights > 0 ? COL.red : COL.green, true),
      tile('Days plotted', `${scatterPoints.length}`, 'with sleep + recovery', COL.purple, true)
    ])}
    <div class="note">Highlighted points are days with sleep performance ≥ 80% but physiological recovery ≤ 55 — the “sleep great, body stressed” pattern.</div>`)}`;
}

// ---------- SETTINGS ----------
export function renderSettings(ctx) {
  const auth = ctx.auth;
  const cfg = auth.config;
  const connected = auth.isConnected;
  const log = ctx.state.syncLog || [];
  const redirect = auth.redirectUri;
  return `
  ${card('Google Health Connection', 'Tone for Web reads Google Health directly in your browser. No Tone server receives your data.', connected ? COL.green : COL.teal, `
    <div class="between baseline"><div class="row gap-sm"><span class="dot" style="background:${connected ? COL.green : COL.tert}"></span><span class="semibold">${connected ? 'Connected' : 'Not connected'}</span>${ctx.state.demoMode ? pill('Demo mode', COL.yellow) : ''}</div>${connected ? pill('Live data', COL.green) : ''}</div>
    ${ctx.state.profileName ? infoRow('Account', ctx.state.profileName) : ''}
    <div class="form-grid mt-md">
      <label class="field-label" for="client-id">Google OAuth Web client ID</label>
      <div class="row gap-sm"><input id="client-id" class="input mono" type="text" spellcheck="false" autocomplete="off" placeholder="1234567890-abc.apps.googleusercontent.com" value="${esc(cfg.clientId || '')}"><button type="button" class="btn secondary small" data-action="copy-redirect">Copy redirect URI</button></div>
      <label class="field-label" for="client-secret">Client secret <span class="muted">(optional — only needed if Google asks)</span></label>
      <input id="client-secret" class="input mono" type="password" autocomplete="off" placeholder="Optional" value="${esc(cfg.clientSecret || '')}">
      <div class="field-label">Authorized redirect URI to add in Google Cloud</div>
      <div class="redirect-box mono" id="redirect-uri">${esc(redirect)}</div>
    </div>
    <div class="row gap-sm mt-md wrap">
      <button type="button" class="btn primary" data-action="connect" ${!auth.isValid && !cfg.clientId ? '' : ''}>${connected ? 'Reconnect Google' : 'Sign in with Google'}</button>
      ${connected ? `<button type="button" class="btn secondary" data-action="sync" ${ctx.state.syncing ? 'disabled' : ''}>${ctx.state.syncing ? esc(ctx.state.syncMessage || 'Syncing…') : 'Sync now'}</button><button type="button" class="btn danger-ghost" data-action="disconnect">Disconnect</button>` : ''}
    </div>
    ${ctx.state.lastError ? `<div class="banner warn mt-md">${svgIcon('warn', 14, COL.yellow)} <span>${esc(ctx.state.lastError)}</span></div>` : ''}
    ${ctx.state.syncing ? `<div class="mt-md"><div class="between small-text"><span id="settings-sync-message">${esc(ctx.state.syncMessage)}</span><span id="settings-sync-pct">${Math.round(ctx.state.syncProgress * 100)}%</span></div><div class="bar" style="height:7px"><div id="settings-sync-bar" class="bar-fill" style="width:${ctx.state.syncProgress * 100}%;background:${COL.teal}"></div></div></div>` : ''}
    <div class="note">Create an OAuth client of type <b>Web application</b> in the same Google Cloud project with the Google Health API enabled and your Google account listed as a test user. Add the redirect URI above exactly. Tokens and settings are stored only in this browser’s local storage; the client secret is optional and also stays local.</div>`)}
  ${card('Sync & Data', '', COL.accent, `
    <div class="form-grid two">
      <div><label class="field-label" for="days-back">Backfill range</label><select id="days-back" class="input">${[30,60,90,120,180].map(v => `<option value="${v}" ${ctx.settings.daysBack === v ? 'selected' : ''}>${v} days</option>`).join('')}</select></div>
      <div><label class="field-label" for="hr-days-back">Intraday HR days</label><select id="hr-days-back" class="input">${[7,14,28,42].map(v => `<option value="${v}" ${ctx.settings.hrDaysBack === v ? 'selected' : ''}>${v} days</option>`).join('')}</select></div>
      <div><label class="field-label" for="age-input">Age (max HR formula)</label><input id="age-input" class="input" type="number" min="14" max="90" value="${ctx.settings.age}"></div>
      <div><label class="field-label" for="sleep-need">Base sleep need (minutes)</label><input id="sleep-need" class="input" type="number" min="360" max="600" step="15" value="${ctx.settings.baseSleepNeedMinutes}"></div>
      <div><label class="field-label" for="max-hr">Max HR override (0 = automatic)</label><input id="max-hr" class="input" type="number" min="0" max="220" value="${ctx.settings.maxHROverride}"></div>
      <div class="align-end"><button type="button" class="btn secondary" data-action="save-settings">Save calculation settings</button></div>
    </div>
    ${ctx.state.lastSyncAt ? `<div class="mt-md">${infoRow('Last sync', relativeTime(ctx.state.lastSyncAt), COL.sec)}</div>` : ''}
    <div class="row gap-sm mt-md wrap">
      <button type="button" class="btn secondary" data-action="demo">${ctx.state.demoMode ? 'Reload demo data' : 'Load demo data'}</button>
      <button type="button" class="btn danger-ghost" data-action="reset">Reset all local data</button>
    </div>
    <div class="note">Intraday heart rate powers overnight HR recovery, stage-specific HR, HR reserve usage and elevated-HR minutes. 14–28 days is recommended. All data is saved in this browser only.</div>`)}
  ${card('Sync Log', 'Per-metric status from the latest sync in this browser.', COL.teal, log.length ? `<div class="stack-sm">${log.map(e => `<div class="log-row"><span class="log-icon" style="color:${e.isError ? COL.yellow : COL.green}">${svgIcon(e.isError ? 'warn' : 'check', 14, e.isError ? COL.yellow : COL.green)}</span><div><div class="semibold small-text">${esc(e.metric)}</div><div class="tiny muted">${esc(e.detail)}</div></div></div>`).join('')}</div>` : emptyHint('No sync in this session yet.'))}
  ${card('About Tone for Web', '', COL.purple, `
    <div class="small-text">Tone turns Google Health / Fitbit signals into personal-baseline autonomic, stress, training, sleep and cardio insights. HRV/RHR ratio, RSA proxy, ACWR and composite indices are custom-derived indicators, not clinically validated measurements. Not a medical device.</div>
    <div class="note">This web version shares the same analytics engine and design language as the iPhone app. For live data, Google Cloud projects in Testing status expire refresh tokens after ~7 days — reconnect when needed.</div>`)}`;
}

// ---------- GUIDE ----------
export function renderGuide(ctx) {
  const sectionsHTML = GUIDE_SECTIONS.map(sec => {
    const accent = sec.accent === 'green' ? COL.green : (sec.accent === 'yellow' ? COL.yellow : COL.teal);
    const entries = sec.entries.map(e => `<div class="guide-entry" data-search="${esc((e.term + ' ' + e.meaning + ' ' + e.reading).toLowerCase())}">
      <div class="guide-term">${esc(e.term)}</div>
      <div class="guide-meaning">${esc(e.meaning)}</div>
      ${e.reading ? `<div class="guide-reading">${e.reading.split('\n\n').map(p => `<div>${esc(p)}</div>`).join('')}</div>` : ''}
    </div>`).join('');
    return `<section class="card guide-section" data-guide-section style="border-color:${alpha(accent, '44')}">
      <div class="card-head"><div class="card-title-row"><span class="accent-bar" style="background:${accent}"></span><span class="card-title">${esc(sec.title)}</span></div><div class="card-sub">${esc(sec.summary)}</div></div>
      ${entries}
    </section>`;
  }).join('');
  return `
  <div class="guide-head">
    <div class="eyebrow">TONE GUIDE</div>
    <h1>What each value means</h1>
    <p class="small-text">Every score, badge, chart and threshold in Tone — in plain terms, no formulas.</p>
  </div>
  ${card('Read this first', '', COL.yellow, `<div class="small-text">Tone compares signals against your own 30-day baseline. Several indicators are custom-derived estimates, not clinically validated measurements, and Tone is not a medical device. Read trends across multiple nights; do not act on a single unusual value.</div>`)}
  <div class="search-wrap"><span class="search-icon">${svgIcon('search', 16, COL.tert)}</span><input id="guide-search" class="input search-input" type="text" placeholder="Search values (HRV, ACWR, confidence, sleep...)"></div>
  <div id="guide-empty" class="empty-hint" style="display:none">No metric matches your search.</div>
  ${sectionsHTML}`;
}

export function renderView(viewId, ctx) {
  switch (viewId) {
    case 'home': return renderHome(ctx);
    case 'ans': return renderANS(ctx);
    case 'advanced': return renderAdvanced(ctx);
    case 'sleep': return renderSleep(ctx);
    case 'cardio': return renderCardio(ctx);
    case 'behavioral': return renderBehavioral(ctx);
    case 'training': return renderTraining(ctx);
    case 'viz': return renderViz(ctx);
    case 'analytics': return renderAnalytics(ctx);
    case 'settings': return renderSettings(ctx);
    case 'guide': return renderGuide(ctx);
    default: return renderHome(ctx);
  }
}
