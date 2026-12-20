import {
  addDays, keysBetween, mean, standardDeviation, percentile, baseline, logistic, clamp,
  fmt0, fmt1, fmt2, hm, dayShort
} from './util.js';

// ---------- shared ----------
export function higherIsBetter(score) { return score >= 67 ? 'green' : (score >= 34 ? 'yellow' : 'red'); }
export function lowerIsBetter(score) { return score < 34 ? 'green' : (score < 67 ? 'yellow' : 'red'); }

function weightedScore(components, weights) {
  let sum = 0, weightSum = 0;
  for (const c of components) {
    const w = weights[c.key] || 0;
    if (!w) continue;
    sum += c.score * w;
    weightSum += w;
  }
  return weightSum > 0 ? sum / weightSum : null;
}

function zScore(value, base, minSD) {
  if (value == null || !base || !base.isReliable) return null;
  return (value - base.mean) / Math.max(base.sd, minSD);
}

function hrvZScore(value, base) {
  if (value == null || !base || !base.isReliable) return null;
  return (Math.log(Math.max(value, 1)) - base.mean) / Math.max(base.sd, 0.03);
}

function mainSleep(record) {
  if (!record || !record.sleepSessions || !record.sleepSessions.length) return null;
  const flagged = record.sleepSessions.find(s => s.isMainSleep);
  if (flagged) return flagged;
  return [...record.sleepSessions].sort((a, b) => b.minutesAsleep - a.minutesAsleep)[0];
}

function sessionEfficiency(session) {
  if (!session) return null;
  const inBed = Math.max(0, (session.end - session.start) / 60000);
  if (inBed <= 0) return null;
  return Math.min(100, session.minutesAsleep / inBed * 100);
}

// ---------- StrainEngine ----------
const ZONE_LOWER = [0.20, 0.30, 0.45, 0.60, 0.72, 0.85];
const STRAIN_ZONE_WEIGHTS = [0.5, 1.0, 2.5, 5.0, 8.0, 11.0];
const HRR_USAGE_WEIGHTS = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
export const ZONE_LABELS = ['Very light', 'Light', 'Moderate', 'Demanding', 'Hard', 'Max'];

function zoneIndexFor(fraction) {
  let idx = null;
  ZONE_LOWER.forEach((bound, i) => { if (fraction >= bound) idx = i; });
  return idx;
}

function accumulateStrain(samples, restingHR, maxHR) {
  const zones = Array(6).fill(0);
  if (!samples || !samples.length || maxHR <= restingHR + 20) return { raw: 0, zones, avgHR: null, peakHR: null, restMin: 0 };
  const sorted = [...samples].sort((a, b) => a.t - b.t);
  let raw = 0, restMin = 0, sum = 0, peak = 0, prev = null;
  for (const s of sorted) {
    let dt = 1.0;
    if (prev != null) dt = clamp((s.t - prev) / 60000, 0, 5);
    prev = s.t;
    sum += s.bpm;
    peak = Math.max(peak, s.bpm);
    const fraction = (s.bpm - restingHR) / (maxHR - restingHR);
    const z = zoneIndexFor(fraction);
    if (z == null) { restMin += dt; continue; }
    raw += STRAIN_ZONE_WEIGHTS[z] * dt;
    zones[z] += dt;
  }
  return { raw, zones, avgHR: sum / sorted.length, peakHR: peak, restMin };
}

export function computeStrain(record, restingHR, maxHR) {
  const rhr = restingHR ?? 62;
  if (record.hrSamples && record.hrSamples.length) {
    const acc = accumulateStrain(record.hrSamples, rhr, maxHR);
    return {
      strain: acc.raw > 0 ? 21 * (1 - Math.exp(-acc.raw / 450)) : 0,
      rawLoad: acc.raw, zoneMinutes: acc.zones, restMinutes: acc.restMin,
      avgHR: acc.avgHR, peakHR: acc.peakHR
    };
  }
  let raw = 0;
  const zones = Array(6).fill(0);
  for (const w of record.workouts || []) {
    if (w.averageHR == null) continue;
    const fraction = (w.averageHR - rhr) / (maxHR - rhr);
    const z = zoneIndexFor(fraction);
    if (z == null) continue;
    const dur = Math.max(0, (w.end - w.start) / 60000);
    raw += STRAIN_ZONE_WEIGHTS[z] * dur;
    zones[z] += dur;
  }
  if (record.steps > 0) raw += record.steps / 1000 * 2.0;
  return {
    strain: raw > 0 ? 21 * (1 - Math.exp(-raw / 450)) : 0,
    rawLoad: raw, zoneMinutes: zones, restMinutes: 0, avgHR: null, peakHR: null
  };
}

// ---------- SleepEngine ----------
function shiftedMinutes(ms) {
  const d = new Date(ms);
  return (d.getHours() * 60 + d.getMinutes() + 720) % 1440;
}
function circularDiff(a, b) {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1440 - diff);
}

export function analyzeSleep(days, config, strainByDay) {
  const keys = Object.keys(days).sort();
  if (!keys.length) return {};
  const first = keys[0], last = keys[keys.length - 1];
  const result = {};
  let debt = 0;
  const recentBedWake = [];
  for (const key of keysBetween(first, last)) {
    const record = days[key];
    const sessions = record?.sleepSessions || [];
    const main = mainSleep(record);
    const slept = sessions.reduce((a, s) => a + s.minutesAsleep, 0);
    const napMinutes = slept - (main?.minutesAsleep || 0);
    const hasData = !!main && slept > 0;
    const previousStrain = strainByDay[addDays(key, -1)] || 0;
    const strainBoost = clamp((previousStrain - 8) / 13, 0, 1) * config.strainNeedBoostMaxMinutes;
    let need = config.baselineNeedMinutes + debt * config.debtRepayFraction + strainBoost;
    need = clamp(need, config.baselineNeedMinutes - 30, config.baselineNeedMinutes + 150);
    const performance = hasData ? Math.min(100, slept / need * 100) : 0;
    if (hasData) {
      const structuralNeed = config.baselineNeedMinutes + strainBoost;
      const delta = Math.min(structuralNeed - slept, config.maxDebtGainPerNightMinutes);
      debt = clamp(debt + delta, 0, config.maxDebtMinutes);
    }
    let consistency = null;
    if (main) {
      const bed = shiftedMinutes(main.start);
      const wake = shiftedMinutes(main.end);
      if (recentBedWake.length) {
        const deviations = recentBedWake.map(e => (circularDiff(e.bed, bed) + circularDiff(e.wake, wake)) / 2);
        const avgDev = mean(deviations);
        consistency = clamp(100 - avgDev / 90 * 100, 0, 100);
      }
      recentBedWake.push({ bed, wake });
      if (recentBedWake.length > 4) recentBedWake.shift();
    }
    let stageMinutes = {};
    if (main) {
      for (const sp of main.stages || []) {
        stageMinutes[sp.stage] = (stageMinutes[sp.stage] || 0) + Math.max(0, (sp.end - sp.start) / 60000);
      }
      if (!Object.keys(stageMinutes).length) stageMinutes = { light: main.minutesAsleep };
    }
    result[key] = {
      dateKey: key, sleptMinutes: slept, napMinutes: Math.max(0, napMinutes),
      needMinutes: need, performance, debtAfterMinutes: debt, consistency,
      efficiency: sessionEfficiency(main), stageMinutes,
      bedTime: main?.start ?? null, wakeTime: main?.end ?? null, hasData
    };
  }
  return result;
}

// ---------- AnalyticsEngine ----------
const READINESS_WEIGHTS = { hrv: 0.30, rhr: 0.22, sleep: 0.20, resp: 0.10, activity: 0.08, temp: 0.10 };
const PHYSIO_WEIGHTS = { hrv: 0.45, rhr: 0.30, resp: 0.15, temp: 0.10 };
const PARA_WEIGHTS = { hrv: 0.40, rhr: 0.25, resp: 0.10, deep: 0.25 };
const SYMP_WEIGHTS = { hrv: 0.30, rhr: 0.25, resp: 0.15, temp: 0.10, sympMin: 0.20 };

function computeNight(record) {
  const session = mainSleep(record);
  if (!session || !record.hrSamples || record.hrSamples.length < 10) return {};
  const samples = [...record.hrSamples].sort((a, b) => a.t - b.t);
  const sums = {};
  for (const s of samples) {
    if (s.t < session.start || s.t > session.end) continue;
    const span = (session.stages || []).find(sp => s.t >= sp.start && s.t < sp.end);
    if (!span || span.stage === 'unknown') continue;
    const bucket = sums[span.stage] || { sum: 0, count: 0 };
    bucket.sum += s.bpm; bucket.count += 1;
    sums[span.stage] = bucket;
  }
  const stageMean = st => sums[st] && sums[st].count ? sums[st].sum / sums[st].count : null;
  const stageHR = { deep: stageMean('deep'), rem: stageMean('rem'), light: stageMean('light'), awake: stageMean('awake') };
  const hasStage = Object.values(stageHR).some(v => v != null);

  const preSleep = samples.filter(s => s.t >= session.start - 30 * 60000 && s.t < session.start).map(s => s.bpm);
  const earlyBed = samples.filter(s => s.t >= session.start && s.t < session.start + 10 * 60000).map(s => s.bpm);
  const onset = preSleep.length >= 3 ? mean(preSleep) : (earlyBed.length >= 2 ? mean(earlyBed) : null);
  const earlySleep = samples.filter(s => s.t >= session.start + 30 * 60000 && s.t < session.start + 90 * 60000).map(s => s.bpm);
  const drop = onset != null && earlySleep.length >= 3 ? onset - mean(earlySleep) : null;
  const preWakeVals = samples.filter(s => s.t >= session.end - 60 * 60000 && s.t < session.end).map(s => s.bpm);
  const preWake = preWakeVals.length >= 3 ? mean(preWakeVals) : null;
  let slope = null;
  const firstSamples = samples.filter(s => s.t >= session.start && s.t <= session.start + 90 * 60000);
  if (firstSamples.length >= 5) {
    const xs = firstSamples.map(s => (s.t - session.start) / 3600000);
    const ys = firstSamples.map(s => s.bpm);
    const mx = mean(xs), my = mean(ys);
    let num = 0, den = 0;
    for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
    if (den > 1e-6) slope = num / den;
  }
  return { stageHR: hasStage ? stageHR : null, drop, slope, preWake };
}

function sleepRegularityScore(key, sleep) {
  const keys = keysBetween(addDays(key, -13), key);
  const bedMinutes = [], wakeMinutes = [];
  for (const dayKey of keys) {
    const sa = sleep[dayKey];
    if (!sa || sa.bedTime == null || sa.wakeTime == null) continue;
    bedMinutes.push(shiftedMinutes(sa.bedTime));
    wakeMinutes.push(shiftedMinutes(sa.wakeTime));
  }
  if (bedMinutes.length < 3) return null;
  const meanSD = (standardDeviation(bedMinutes) + standardDeviation(wakeMinutes)) / 2;
  return clamp(100 - meanSD / 180 * 100, 0, 100);
}

function elevatedMinutesOutsideSleepAndWorkouts(record) {
  if (!record.hrSamples || record.hrSamples.length < 30) return null;
  const resting = record.restingHR ?? percentile(record.hrSamples.map(s => s.bpm), 0.05) ?? 60;
  const threshold = resting + 15;
  const sleep = mainSleep(record);
  const workouts = record.workouts || [];
  const samples = [...record.hrSamples].sort((a, b) => a.t - b.t);
  let total = 0, prev = null;
  for (const s of samples) {
    const inSleep = sleep && s.t >= sleep.start && s.t <= sleep.end;
    const inWorkout = workouts.some(w => s.t >= w.start && s.t <= w.end);
    const dt = prev == null ? 1 : clamp((s.t - prev) / 60000, 0, 5);
    prev = s.t;
    if (inSleep || inWorkout) continue;
    if (s.bpm >= threshold) total += dt;
  }
  return total;
}

export function analyze(days, sleep, strains, maxHR) {
  const keys = Object.keys(days).sort();
  if (!keys.length) return {};
  const nights = {}, loads = {}, activeMinutes = {}, calories = {};
  for (const key of keys) {
    const rec = days[key];
    nights[key] = computeNight(rec);
    const zoneMin = (strains[key]?.zoneMinutes || []).reduce((a, b) => a + b, 0);
    const workoutMin = (rec.workouts || []).reduce((a, w) => a + Math.max(0, (w.end - w.start) / 60000), 0);
    const active = zoneMin > 0 ? zoneMin : workoutMin;
    const steps = rec.steps || 0;
    const workoutCal = (rec.workouts || []).reduce((a, w) => a + (Number.isFinite(w.calories) ? w.calories : 0), 0);
    const cal = workoutCal > 0 ? workoutCal : steps * 0.04 + active * 5.0;
    activeMinutes[key] = active;
    calories[key] = cal;
    loads[key] = 0.40 * (active / 60) + 0.30 * (steps / 10000) + 0.30 * (cal / 500);
  }
  const result = {};
  const illnessMet = {};
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    const record = days[key];
    const out = { dateKey: key };
    const historyKeys = keys.slice(0, index).filter(k => k >= addDays(key, -30));
    const history = historyKeys.map(k => days[k]);

    const hrvBase = baseline(history.filter(r => r.hrvRmssd != null).map(r => Math.log(Math.max(r.hrvRmssd, 1))));
    const rhrBase = baseline(history.filter(r => r.restingHR != null).map(r => r.restingHR));
    const respBase = baseline(history.filter(r => r.respiratoryRate != null).map(r => r.respiratoryRate));
    const tempBase = baseline(history.filter(r => r.bodyTemp != null).map(r => r.bodyTemp));
    const stepsBase = baseline(history.filter(r => r.steps != null).map(r => r.steps));
    const sleepPerfBase = baseline(historyKeys.map(k => sleep[k]?.hasData ? sleep[k].performance : null).filter(v => v != null));

    const recentKeys = keysBetween(addDays(key, -29), key);
    const hrvNights = recentKeys.filter(k => days[k]?.hrvRmssd != null).length;
    const validNights = recentKeys.filter(k => days[k] && (days[k].hrvRmssd != null || days[k].restingHR != null)).length;
    out.hrvNightsAvailable = hrvNights;
    out.validNightsAvailable = validNights;
    out.lowConfidence = hrvNights < 7;
    out.confidence = hrvNights >= 14 ? 'high' : (hrvNights >= 7 ? 'moderate' : 'low');

    const hrvZ = hrvZScore(record.hrvRmssd, hrvBase);
    const rhrZ = zScore(record.restingHR, rhrBase, 0.8);
    const respZ = zScore(record.respiratoryRate, respBase, 0.25);
    const tempZ = zScore(record.bodyTemp, tempBase, 0.15);
    const stepsZ = zScore(record.steps, stepsBase, 300);

    const hrvScore = record.hrvRmssd == null ? null : (hrvZ != null ? logistic(hrvZ * 1.1) * 100 : 50);
    const rhrScore = record.restingHR == null ? null : (rhrZ != null ? logistic(-rhrZ * 1.1) * 100 : 50);
    const respScore = record.respiratoryRate == null ? null : (respZ != null ? logistic(-respZ * 1.3) * 100 : 50);
    const tempScore = record.bodyTemp == null ? null : (tempZ != null ? logistic(-tempZ * 1.4) * 100 : 50);

    const sa = sleep[key];
    const sleepPerformance = sa?.hasData ? sa.performance : null;
    const sleepEfficiency = sa?.efficiency ?? sessionEfficiency(mainSleep(record));
    const sleepScore = sleepPerformance != null ? clamp(sleepPerformance, 0, 100) : null;
    const stepsGoalScore = record.steps != null ? clamp(record.steps / 9000 * 100, 0, 100) : null;
    const activityScore = record.steps == null ? null : (stepsZ != null ? logistic(stepsZ * 0.8) * 100 : stepsGoalScore);

    const contributors = [];
    if (record.hrvRmssd != null && hrvScore != null) {
      contributors.push({ key: 'hrv', label: 'HRV', valueText: `${fmt0(record.hrvRmssd)} ms`, score: hrvScore, weight: READINESS_WEIGHTS.hrv, zone: higherIsBetter(hrvScore), detail: hrvBase ? `30d avg ${fmt0(Math.exp(hrvBase.mean))} ms` : 'Calibrating baseline' });
    }
    if (record.restingHR != null && rhrScore != null) {
      contributors.push({ key: 'rhr', label: 'Resting HR', valueText: `${fmt0(record.restingHR)} bpm`, score: rhrScore, weight: READINESS_WEIGHTS.rhr, zone: higherIsBetter(rhrScore), detail: rhrBase ? `30d avg ${fmt0(rhrBase.mean)} bpm` : 'Calibrating baseline' });
    }
    if (record.respiratoryRate != null && respScore != null) {
      contributors.push({ key: 'resp', label: 'Respiration', valueText: `${fmt1(record.respiratoryRate)} /min`, score: respScore, weight: READINESS_WEIGHTS.resp, zone: higherIsBetter(respScore), detail: respBase ? `30d avg ${fmt1(respBase.mean)} /min` : 'Calibrating baseline' });
    }
    if (sleepScore != null) {
      contributors.push({ key: 'sleep', label: 'Sleep', valueText: `${fmt0(sleepPerformance)}%`, score: sleepScore, weight: READINESS_WEIGHTS.sleep, zone: higherIsBetter(sleepScore), detail: sa ? `${hm(sa.sleptMinutes)} slept` : 'Main sleep' });
    }
    if (record.steps != null && activityScore != null) {
      contributors.push({ key: 'activity', label: 'Activity', valueText: `${record.steps} steps`, score: activityScore, weight: READINESS_WEIGHTS.activity, zone: higherIsBetter(activityScore), detail: stepsBase ? `30d avg ${fmt0(stepsBase.mean)} steps` : 'Daily steps' });
    }
    if (record.bodyTemp != null && tempScore != null) {
      contributors.push({ key: 'temp', label: 'Skin temp', valueText: `${fmt2(record.bodyTemp)} °C`, score: tempScore, weight: READINESS_WEIGHTS.temp, zone: higherIsBetter(tempScore), detail: tempBase ? `30d avg ${fmt2(tempBase.mean)} °C` : 'Calibrating baseline' });
    }
    out.contributors = contributors;

    const readinessRaw = weightedScore(contributors, READINESS_WEIGHTS);
    out.readiness = readinessRaw != null ? Math.round(clamp(readinessRaw, 1, 99)) : null;
    out.readinessZone = out.readiness != null ? higherIsBetter(out.readiness) : 'yellow';

    const physioRaw = weightedScore(contributors, PHYSIO_WEIGHTS);
    out.physiologicalRecovery = physioRaw != null ? Math.round(clamp(physioRaw, 1, 99)) : null;

    const paraComponents = contributors.filter(c => PARA_WEIGHTS[c.key] != null).map(c => ({ ...c, weight: PARA_WEIGHTS[c.key] }));
    if (sa?.hasData && sa.sleptMinutes > 0) {
      const deepMinutes = sa.stageMinutes.deep || 0;
      if (deepMinutes > 0.5) {
        const share = deepMinutes / sa.sleptMinutes;
        const score = clamp(share / 0.18, 0, 1.25) / 1.25 * 100;
        paraComponents.push({ key: 'deep', label: 'Deep sleep', valueText: `${fmt0(deepMinutes)} min (${fmt0(share * 100)}%)`, score, weight: PARA_WEIGHTS.deep, zone: higherIsBetter(score), detail: 'Target ~18% of sleep' });
      }
    }
    out.parasympatheticComponents = paraComponents;
    const paraRaw = weightedScore(paraComponents, PARA_WEIGHTS);
    out.parasympatheticScore = paraRaw != null ? Math.round(clamp(paraRaw, 1, 99)) : null;

    const sympComponents = [];
    if (record.hrvRmssd != null) {
      const suppression = clamp(-(hrvZ || 0), 0, 3) / 3 * 100;
      sympComponents.push({ key: 'hrv', label: 'HRV suppression', valueText: `${fmt0(record.hrvRmssd)} ms`, detail: hrvZ != null ? `${signed(hrvZ)}σ vs baseline` : 'Calibrating baseline', load: suppression });
    }
    if (record.restingHR != null) {
      const load = clamp(rhrZ || 0, 0, 3) / 3 * 100;
      sympComponents.push({ key: 'rhr', label: 'RHR elevation', valueText: `${fmt0(record.restingHR)} bpm`, detail: rhrZ != null ? `${signed(rhrZ)}σ vs baseline` : 'Calibrating baseline', load });
    }
    if (record.respiratoryRate != null) {
      const load = clamp(respZ || 0, 0, 3) / 3 * 100;
      sympComponents.push({ key: 'resp', label: 'Respiration elevation', valueText: `${fmt1(record.respiratoryRate)} /min`, detail: respZ != null ? `${signed(respZ)}σ vs baseline` : 'Calibrating baseline', load });
    }
    if (record.bodyTemp != null) {
      const load = clamp(tempZ || 0, 0, 3) / 3 * 100;
      sympComponents.push({ key: 'temp', label: 'Skin temperature', valueText: `${fmt2(record.bodyTemp)} °C`, detail: tempZ != null ? `${signed(tempZ)}σ vs baseline` : 'Calibrating baseline', load });
    }
    const elevated = elevatedMinutesOutsideSleepAndWorkouts(record);
    if (elevated != null) {
      sympComponents.push({ key: 'sympMin', label: 'Elevated-HR minutes', valueText: `${fmt0(elevated)} min`, detail: 'Awake HR ≥ resting + 15 bpm, excluding workouts', load: clamp(elevated / 90, 0, 1) * 100 });
    }
    out.sympatheticComponents = sympComponents;
    if (sympComponents.length) {
      let sum = 0, ws = 0;
      for (const c of sympComponents) { const w = SYMP_WEIGHTS[c.key] || 0; sum += c.load * w; ws += w; }
      out.sympatheticLoad = ws > 0 ? Math.round(clamp(sum / ws, 0, 100)) : null;
    } else out.sympatheticLoad = null;

    let strainSum = 0, strainW = 0;
    if (rhrZ != null) { strainSum += clamp(rhrZ, -1.5, 3) * 0.45; strainW += 0.45; }
    if (respZ != null) { strainSum += clamp(respZ, -1.5, 3) * 0.35; strainW += 0.35; }
    if (tempZ != null) { strainSum += clamp(tempZ, -1.5, 3) * 0.20; strainW += 0.20; }
    out.strainIndex = strainW > 0 ? Math.round(clamp(50 + (strainSum / strainW) * 16, 0, 100)) : null;

    let met = false;
    if (rhrZ != null && respZ != null && hrvZ != null && rhrZ > 1.0 && respZ > 1.0 && hrvZ < -1.0) met = true;
    illnessMet[key] = met;
    let streak = 0, cursor = key;
    while (illnessMet[cursor] === true) { streak++; cursor = addDays(cursor, -1); }
    out.illnessStreak = streak;
    out.illnessRisk = streak >= 2;

    const goodSleep = (sleepPerformance != null && sleepPerformance >= 85) || (sleepEfficiency != null && sleepEfficiency >= 85);
    out.unrefreshingSleep = goodSleep && rhrZ != null && rhrZ > 0.8;

    const debtComponents = [];
    if (sa?.debtAfterMinutes != null) {
      const severity = clamp(sa.debtAfterMinutes / 300, 0, 1) * 100;
      debtComponents.push({ key: 'sleep', label: 'Sleep debt', valueText: `${hm(sa.debtAfterMinutes)} h`, detail: 'Cumulative sleep debt vs need', severity });
    }
    if (record.hrvRmssd != null && hrvZ != null) {
      const severity = clamp(-hrvZ, 0, 3) / 3 * 100;
      debtComponents.push({ key: 'hrv', label: 'HRV suppression', valueText: `${fmt0(record.hrvRmssd)} ms`, detail: `${signed(hrvZ)}σ vs 30d baseline`, severity });
    }
    if (record.restingHR != null && rhrZ != null) {
      const severity = clamp(rhrZ, 0, 3) / 3 * 100;
      debtComponents.push({ key: 'rhr', label: 'RHR elevation', valueText: `${fmt0(record.restingHR)} bpm`, detail: `${signed(rhrZ)}σ vs 30d baseline`, severity });
    }
    out.debtComponents = debtComponents;
    if (debtComponents.length) {
      let sum = 0, ws = 0;
      for (const c of debtComponents) {
        const w = c.key === 'sleep' ? 0.50 : 0.25;
        sum += c.severity * w; ws += w;
      }
      out.recoveryDebt = ws > 0 ? Math.round(clamp(sum / ws, 0, 100)) : null;
    } else out.recoveryDebt = null;

    const chronicKeys = keysBetween(addDays(key, -27), key);
    const acuteKeys = keysBetween(addDays(key, -6), key);
    const chronicMean = mean(chronicKeys.map(k => loads[k] || 0));
    const acuteMean = mean(acuteKeys.map(k => loads[k] || 0));
    const dataDays = chronicKeys.filter(k => {
      const r = days[k];
      return r && (r.steps != null || (r.hrSamples && r.hrSamples.length) || (r.workouts && r.workouts.length));
    }).length;
    if (dataDays >= 7 && chronicMean > 0.05) {
      out.acwr = acuteMean / chronicMean;
      out.acwrDays = dataDays;
    } else { out.acwr = null; out.acwrDays = dataDays; }
    out.dailyLoad = loads[key] || 0;
    out.activeMinutes = activeMinutes[key] || 0;
    out.activeCalories = calories[key] || 0;

    out.sleepPerformance = sleepPerformance;
    out.sleepEfficiency = sleepEfficiency;
    out.sleepRecoveryGap = sleepPerformance != null && out.physiologicalRecovery != null ? sleepPerformance - out.physiologicalRecovery : null;
    out.sleepRegularity = sleepRegularityScore(key, sleep);

    const night = nights[key];
    out.stageHR = night.stageHR || null;
    const priorRem = history.filter(r => nights[r.date]?.stageHR?.rem != null).map(r => nights[r.date].stageHR.rem);
    const remBase = baseline(priorRem);
    const remZ = zScore(night.stageHR?.rem, remBase, 1.0);
    out.remHRZ = remZ;
    out.remHRElevated = false;
    if (night.stageHR?.rem != null) {
      if (remZ != null && remZ > 1.5) out.remHRElevated = true;
      else if (night.stageHR?.deep != null && night.stageHR.rem - night.stageHR.deep > 8.0) out.remHRElevated = true;
    }

    if (record.hrvRmssd != null && record.restingHR != null && record.restingHR > 0) {
      const ratio = record.hrvRmssd / record.restingHR;
      const priorRatios = history.filter(r => r.hrvRmssd != null && r.restingHR > 0).map(r => r.hrvRmssd / r.restingHR);
      const ratioBase = baseline(priorRatios);
      out.hrvRhrRatio = ratio;
      out.hrvRhrRatioBaseline = ratioBase?.mean ?? null;
      const ratioZ = zScore(ratio, ratioBase, 0.05);
      const ratioScore = ratioZ != null ? logistic(ratioZ * 1.2) * 100 : 50;
      out.hrvRhrRatioZone = higherIsBetter(ratioScore);
    } else { out.hrvRhrRatio = null; out.hrvRhrRatioBaseline = null; out.hrvRhrRatioZone = 'yellow'; }

    if (record.hrvRmssd != null && record.respiratoryRate != null && record.respiratoryRate > 0) {
      const raw = record.hrvRmssd / record.respiratoryRate;
      const priorRaw = history.filter(r => r.hrvRmssd != null && r.respiratoryRate > 0).map(r => r.hrvRmssd / r.respiratoryRate);
      const rawBase = baseline(priorRaw);
      out.rsaProxy = raw;
      const rawZ = zScore(raw, rawBase, 0.2);
      const idx = rawZ != null ? logistic(rawZ * 1.2) * 100 : 50;
      out.rsaIndex = Math.round(clamp(idx, 1, 99));
      out.rsaZone = higherIsBetter(idx);
    } else { out.rsaProxy = null; out.rsaIndex = null; out.rsaZone = 'yellow'; }

    out.hrRecoveryDrop = night.drop ?? null;
    out.overnightHRSlope = night.slope ?? null;
    out.preWakeHR = night.preWake ?? null;
    const priorDrops = history.filter(r => nights[r.date]?.drop != null).map(r => nights[r.date].drop);
    out.hrRecoveryDropBaseline = baseline(priorDrops)?.mean ?? null;

    const r7Keys = keysBetween(addDays(key, -6), key);
    const r30Keys = keysBetween(addDays(key, -29), key);
    const rhr7Vals = r7Keys.map(k => days[k]?.restingHR).filter(v => v != null);
    const rhr30Vals = r30Keys.map(k => days[k]?.restingHR).filter(v => v != null);
    out.rhr7 = rhr7Vals.length >= 3 ? mean(rhr7Vals) : null;
    out.rhr30 = rhr30Vals.length >= 5 ? mean(rhr30Vals) : null;
    out.rhrDriftUp = out.rhr7 != null && out.rhr30 != null && out.rhr7 - out.rhr30 > 2.0;

    const vo2Vals7 = r7Keys.map(k => days[k]?.vo2max).filter(v => v != null);
    const vo2Vals30 = r30Keys.map(k => days[k]?.vo2max).filter(v => v != null);
    out.vo2max = record.vo2max ?? (vo2Vals7.length ? vo2Vals7[vo2Vals7.length - 1] : null);
    out.vo2maxDelta30 = null;
    out.vo2maxTrend = 'stable';
    if (out.vo2max != null && vo2Vals30.length >= 3) {
      const avg7 = vo2Vals7.length ? mean(vo2Vals7) : out.vo2max;
      const avg30 = mean(vo2Vals30);
      const delta = avg7 - avg30;
      out.vo2maxDelta30 = delta;
      out.vo2maxTrend = delta > 0.5 ? 'rising' : (delta < -0.5 ? 'falling' : 'stable');
    }

    const zones = strains[key]?.zoneMinutes || Array(6).fill(0);
    out.zoneMinutes = zones;
    out.hrrUsagePoints = zones.reduce((sum, m, i) => sum + m * (HRR_USAGE_WEIGHTS[i] || 0), 0);
    out.hrrCapacityPoints = out.readiness != null ? 10 + 50 * out.readiness / 100 : null;

    const deviations = [];
    if (record.hrvRmssd != null && hrvZ != null && hrvBase) {
      const score = hrvScore ?? 50;
      deviations.push({ key: 'hrv', label: 'HRV', valueText: `${fmt0(record.hrvRmssd)} ms`, baselineText: `avg ${fmt0(Math.exp(hrvBase.mean))} ms`, z: hrvZ, higherIsBetter: true, healthyScore: score, zone: higherIsBetter(score), detail: 'Log-scale deviation vs 30d baseline' });
    }
    if (record.restingHR != null && rhrZ != null && rhrBase) {
      const score = rhrScore ?? 50;
      deviations.push({ key: 'rhr', label: 'Resting HR', valueText: `${fmt0(record.restingHR)} bpm`, baselineText: `avg ${fmt0(rhrBase.mean)} bpm`, z: rhrZ, higherIsBetter: false, healthyScore: score, zone: higherIsBetter(score), detail: 'Positive = above baseline' });
    }
    if (record.respiratoryRate != null && respZ != null && respBase) {
      const score = respScore ?? 50;
      deviations.push({ key: 'resp', label: 'Respiration', valueText: `${fmt1(record.respiratoryRate)} /min`, baselineText: `avg ${fmt1(respBase.mean)} /min`, z: respZ, higherIsBetter: false, healthyScore: score, zone: higherIsBetter(score), detail: 'Positive = above baseline' });
    }
    if (record.bodyTemp != null && tempZ != null && tempBase) {
      const score = tempScore ?? 50;
      deviations.push({ key: 'temp', label: 'Skin temp', valueText: `${fmt2(record.bodyTemp)} °C`, baselineText: `avg ${fmt2(tempBase.mean)} °C`, z: tempZ, higherIsBetter: false, healthyScore: score, zone: higherIsBetter(score), detail: 'Positive = above baseline' });
    }
    if (sleepPerformance != null && sleepPerfBase) {
      const z = zScore(sleepPerformance, sleepPerfBase, 5.0);
      if (z != null) {
        const score = clamp(sleepPerformance, 0, 100);
        deviations.push({ key: 'sleep', label: 'Sleep performance', valueText: `${fmt0(sleepPerformance)}%`, baselineText: `avg ${fmt0(sleepPerfBase.mean)}%`, z, higherIsBetter: true, healthyScore: score, zone: higherIsBetter(score), detail: 'Positive = better than baseline' });
      }
    }
    if (record.steps != null && stepsZ != null && stepsBase) {
      const score = stepsGoalScore ?? 50;
      deviations.push({ key: 'activity', label: 'Steps', valueText: `${record.steps}`, baselineText: `avg ${fmt0(stepsBase.mean)}`, z: stepsZ, higherIsBetter: true, healthyScore: score, zone: higherIsBetter(score), detail: 'Positive = above baseline' });
    }
    out.deviations = deviations;

    const flags = [];
    if (rhrZ != null && rhrZ > 1.0) flags.push('Resting HR elevated');
    if (respZ != null && respZ > 1.0) flags.push('Respiration elevated');
    if (hrvZ != null && hrvZ < -1.0) flags.push('HRV suppressed');
    if (tempZ != null && tempZ > 1.5) flags.push('Skin temperature elevated');
    if (out.readiness != null && out.readiness < 34) flags.push('Low readiness');
    if (sleepPerformance != null && sleepPerformance < 70) flags.push('Poor sleep');
    if (out.unrefreshingSleep) flags.push('Unrefreshing sleep');
    if (out.illnessRisk) flags.push('Illness pattern');
    if (out.remHRElevated) flags.push('REM HR elevated');
    if (out.acwr != null && out.acwr > 1.5) flags.push('Training load spike');
    if (out.recoveryDebt != null && out.recoveryDebt >= 67) flags.push('High recovery debt');
    out.anomalyFlags = flags;

    result[key] = out;
  }
  return result;
}

function signed(v, digits = 1) { return `${v >= 0 ? '+' : ''}${Number(v).toFixed(digits)}`; }

export function journalImpacts(entries, days) {
  const specs = [
    { key: 'rhr', label: 'Resting HR', unit: 'bpm', extract: r => r.restingHR },
    { key: 'hrv', label: 'HRV', unit: 'ms', extract: r => r.hrvRmssd },
    { key: 'resp', label: 'Respiration', unit: '/min', extract: r => r.respiratoryRate },
    { key: 'sleepEff', label: 'Sleep efficiency', unit: '%', extract: r => sessionEfficiency(mainSleep(r)) }
  ];
  const factors = ['alcohol', 'lateMeal', 'lateCaffeine', 'highStress', 'sick', 'screenBeforeBed', 'exercised', 'travel', 'warmRoom', 'coldRoom', 'altitude'];
  const dayKeys = Object.keys(days).sort();
  const impacts = [];
  for (const factor of factors) {
    for (const spec of specs) {
      const withVals = [], withoutVals = [];
      for (const dayKey of dayKeys) {
        const nextKey = addDays(dayKey, 1);
        const nextRecord = days[nextKey];
        if (!nextRecord) continue;
        const value = spec.extract(nextRecord);
        if (value == null || !Number.isFinite(value)) continue;
        const hasFactor = (entries[dayKey]?.factors || []).includes(factor);
        (hasFactor ? withVals : withoutVals).push(value);
      }
      if (!withVals.length) continue;
      const withMean = mean(withVals);
      const withoutMean = withoutVals.length ? mean(withoutVals) : withMean;
      const delta = withMean - withoutMean;
      let se = 0;
      if (withVals.length >= 2 && withoutVals.length >= 2) {
        se = Math.sqrt((standardDeviation(withVals) ** 2) / withVals.length + (standardDeviation(withoutVals) ** 2) / withoutVals.length);
      }
      let confidence;
      if (withVals.length >= 5 && withoutVals.length >= 5) confidence = Math.abs(delta) > 2 * Math.max(se, 0.001) ? 'solid' : 'emerging';
      else confidence = 'insufficient';
      impacts.push({
        factor, metricKey: spec.key, metricLabel: spec.label, unit: spec.unit,
        withMean, withoutMean, delta, standardError: se, confidence,
        daysWith: withVals.length, daysWithout: withoutVals.length
      });
    }
  }
  return impacts;
}

export function readinessTrend(days, analyses, endKey, count) {
  const keys = keysBetween(addDays(endKey, -(count - 1)), endKey);
  return keys.map(k => ({ key: k, value: analyses[k]?.readiness })).filter(p => p.value != null);
}

export function averageReadiness(analyses, endKey, count) {
  const vals = keysBetween(addDays(endKey, -(count - 1)), endKey).map(k => analyses[k]?.readiness).filter(v => v != null);
  return vals.length ? mean(vals) : null;
}

export function trendFor(days, endKey, count, extract) {
  return keysBetween(addDays(endKey, -(count - 1)), endKey).map(k => {
    const r = days[k];
    if (!r) return null;
    const v = extract(r);
    return v != null && Number.isFinite(v) ? { key: k, value: v } : null;
  }).filter(Boolean);
}

export function analysisTrend(analyses, endKey, count, extract) {
  return keysBetween(addDays(endKey, -(count - 1)), endKey).map(k => {
    const a = analyses[k];
    if (!a) return null;
    const v = extract(a);
    return v != null && Number.isFinite(v) ? { key: k, value: v } : null;
  }).filter(Boolean);
}

export function fmtRangeValue(v, digits = 0) {
  return Number(v).toFixed(digits);
}
