import { addDays, todayKey, dateFromKey, dateKey, clamp, mean, DAY_MS } from './util.js';

class SeededRNG {
  constructor(seed = 42n) {
    this.state = (BigInt(seed) & 0xffffffffffffffffn) || 0x9E3779B97F4A7C15n;
  }
  nextU64() {
    let x = this.state;
    x ^= (x << 13n) & 0xffffffffffffffffn;
    x ^= x >> 7n;
    x ^= (x << 17n) & 0xffffffffffffffffn;
    this.state = x;
    return Number(x & 0xffffffffn);
  }
  next() { return this.nextU64() / 0x100000000; }
  range(min, max) { return min + this.next() * (max - min); }
}

function makeSleepSession(id, bedMs, wakeMs, rng) {
  const stages = [];
  let cursor = bedMs;
  let awakeMinutes = 0;
  const totalMinutes = (wakeMs - bedMs) / 60000;
  let elapsed = 0;
  while (cursor < wakeMs) {
    const progress = elapsed / totalMinutes;
    const roll = rng.next();
    let stage;
    if (roll < 0.05 && elapsed > 30) stage = 'awake';
    else if (progress < 0.45) stage = roll < 0.42 ? 'deep' : 'light';
    else if (progress > 0.55) stage = roll < 0.40 ? 'rem' : 'light';
    else stage = 'light';
    const length = stage === 'awake' ? rng.range(2, 7) : rng.range(14, 36);
    const end = Math.min(cursor + length * 60000, wakeMs);
    stages.push({ stage, start: cursor, end });
    if (stage === 'awake') awakeMinutes += (end - cursor) / 60000;
    elapsed += (end - cursor) / 60000;
    cursor = end;
  }
  const asleep = totalMinutes - awakeMinutes;
  return {
    id, start: bedMs, end: wakeMs, minutesAsleep: asleep, minutesAwake: awakeMinutes,
    stages, isMainSleep: true
  };
}

function makeHRSamples(dayStartMs, session, workout, rhr, rng) {
  const samples = [];
  const now = Date.now();
  let minute = 0;
  while (minute < 1440) {
    const t = dayStartMs + minute * 60000;
    if (t > now) break;
    let bpm;
    if (t >= session.start && t < session.end) {
      bpm = rhr + rng.range(-2, 6);
    } else if (workout && t >= workout.start && t < workout.end && workout.averageHR) {
      const progress = (t - workout.start) / Math.max(60000, workout.end - workout.start);
      const ramp = Math.min(1, progress * 4);
      bpm = rhr + (workout.averageHR - rhr) * ramp + rng.range(-8, 10);
    } else {
      bpm = rhr + 14 + rng.range(-6, 14);
      if (rng.next() < 0.03) bpm += rng.range(10, 30);
    }
    samples.push({ t, bpm: clamp(bpm, 40, 195) });
    minute += 2;
  }
  return samples;
}

function trainingIntensity(weekday, rng) {
  const base = { 2: 0.85, 3: 0.55, 4: 0.25, 5: 0.80, 6: 0.10, 7: 0.70 }[weekday] || 0;
  if (!base) return 0;
  return clamp(base + rng.range(-0.15, 0.15), 0, 1);
}

export function generateDemo(daysBack = 120, seed = 42) {
  const rng = new SeededRNG(seed);
  const days = {};
  const journal = {};
  const today = todayKey();
  let previousIntensity = 0;
  let priorFactors = new Set();

  for (let offset = daysBack - 1; offset >= 0; offset--) {
    const key = addDays(today, -offset);
    const dayStart = dateFromKey(key);
    const dayStartMs = dayStart.getTime();
    const dayIndex = daysBack - offset;
    const weekday = dayStart.getDay();
    const isWeekend = weekday === 0 || weekday === 6;
    const intensity = trainingIntensity(weekday, rng);

    let hrvDelta = 0, rhrDelta = 0, respDelta = 0, tempDelta = 0, spo2Delta = 0, sleepPenalty = 0;
    if (priorFactors.has('alcohol')) { hrvDelta -= 12; rhrDelta += 5; respDelta += 0.9; tempDelta += 0.35; sleepPenalty += 35; }
    if (priorFactors.has('lateMeal')) { hrvDelta -= 4; rhrDelta += 2.5; tempDelta += 0.15; sleepPenalty += 8; }
    if (priorFactors.has('lateCaffeine')) { hrvDelta -= 3.5; rhrDelta += 1.5; sleepPenalty += 16; }
    if (priorFactors.has('highStress')) { hrvDelta -= 7; rhrDelta += 3.5; respDelta += 0.35; sleepPenalty += 10; }
    if (priorFactors.has('sick')) { hrvDelta -= 16; rhrDelta += 6.5; respDelta += 1.4; tempDelta += 0.35; sleepPenalty += 18; }
    if (priorFactors.has('screenBeforeBed')) { hrvDelta -= 2; sleepPenalty += 10; }
    if (priorFactors.has('exercised')) { hrvDelta -= 3; rhrDelta += 1.8; }
    if (priorFactors.has('travel')) { hrvDelta -= 4; rhrDelta += 2.0; sleepPenalty += 25; }
    if (priorFactors.has('warmRoom')) { rhrDelta += 2.0; tempDelta += 0.45; hrvDelta -= 1.5; }
    if (priorFactors.has('coldRoom')) { tempDelta -= 0.3; hrvDelta -= 0.5; }
    if (priorFactors.has('altitude')) { hrvDelta -= 5; respDelta += 1.4; spo2Delta -= 1.5; }

    const slowWave = Math.sin(dayIndex / 14 * Math.PI) * 3.5;
    const hrv = clamp(62 + slowWave + rng.range(-6, 6) - previousIntensity * 11 + hrvDelta, 22, 115);
    const rhr = clamp(52 - slowWave * 0.4 + rng.range(-2, 2) + previousIntensity * 4 + rhrDelta, 40, 85);
    const resp = 14.2 + rng.range(-0.35, 0.35) + respDelta;
    const spo2 = clamp(96.8 + rng.range(-0.8, 0.6) + spo2Delta, 89, 99);
    const temp = 33.9 + rng.range(-0.25, 0.25) + tempDelta;
    const vo2 = clamp(46.0 + slowWave * 0.3 + rng.range(-0.5, 0.5), 36, 52);

    const travelShift = priorFactors.has('travel') ? rng.range(0.5, 1.5) : 0;
    const wakeOffset = (6.8 + (isWeekend ? 0.9 : 0) + travelShift + rng.range(-0.4, 0.5)) * 3600 * 1000;
    const wake = dayStartMs + wakeOffset;
    const inBedMinutes = clamp(444 + rng.range(-55, 45) - sleepPenalty - previousIntensity * 10, 290, 580);
    const bed = wake - inBedMinutes * 60000;
    const session = makeSleepSession(`demo-${key}`, bed, wake, rng);
    const sleepSessions = [session];
    if (rng.next() < 0.06) {
      const napStart = dayStartMs + 14.2 * 3600 * 1000;
      const napMinutes = rng.range(18, 40);
      sleepSessions.push({
        id: `demo-nap-${key}`, start: napStart, end: napStart + napMinutes * 60000,
        minutesAsleep: napMinutes * 0.9, minutesAwake: napMinutes * 0.1, stages: [], isMainSleep: false
      });
    }

    let workout = null;
    if (intensity > 0.2) {
      const namesByDay = { 1: ['Intervals', 'Run'], 4: ['Intervals', 'Run'], 2: ['Strength', 'Bike'], 0: ['Long run', 'Bike ride'] };
      const names = namesByDay[weekday] || ['Run', 'Bike', 'Strength'];
      const name = names[Math.floor(rng.next() * names.length)];
      const duration = 35 + intensity * 60 + rng.range(0, 20);
      const startHour = weekday === 0 ? 10.0 : 17.5 + rng.range(-1.0, 1.5);
      const start = dayStartMs + startHour * 3600 * 1000;
      const maxHR = 187.0;
      const avgHR = rhr + (maxHR - rhr) * (0.48 + intensity * 0.32);
      workout = {
        id: `demo-workout-${key}`, name, start, end: start + duration * 60000,
        averageHR: avgHR, calories: duration * (6 + intensity * 6)
      };
    }

    const steps = Math.round(clamp(3500 + intensity * 9000 + rng.range(0, 2500), 1200, 22000));
    const record = {
      date: key,
      hrvRmssd: hrv,
      restingHR: rhr,
      respiratoryRate: resp,
      spo2Avg: spo2,
      spo2Min: spo2 - rng.range(1.2, 2.8),
      bodyTemp: temp,
      vo2max: vo2,
      steps,
      sleepSessions,
      workouts: workout ? [workout] : [],
      hrSamples: [],
      syncedAt: new Date().toISOString(),
      hrSyncedAt: null
    };
    if (offset < 14) {
      record.hrSamples = makeHRSamples(dayStartMs, session, workout, rhr, rng);
      record.hrSyncedAt = new Date().toISOString();
    }
    days[key] = record;

    const factors = new Set();
    if (rng.next() < (isWeekend ? 0.22 : 0.06)) factors.add('alcohol');
    if (rng.next() < 0.17) factors.add('lateMeal');
    if (rng.next() < 0.14) factors.add('lateCaffeine');
    if (rng.next() < 0.12) factors.add('highStress');
    if (rng.next() < 0.13) factors.add('screenBeforeBed');
    if (rng.next() < 0.08) factors.add('warmRoom');
    if (rng.next() < 0.04) factors.add('coldRoom');
    if (rng.next() < 0.035) factors.add('altitude');
    if (rng.next() < 0.035) factors.add('travel');
    if (workout) factors.add('exercised');
    if (dayIndex === daysBack - 38 || dayIndex === daysBack - 37) factors.add('sick');
    journal[key] = { date: key, factors: [...factors] };
    priorFactors = factors;
    previousIntensity = intensity;
  }
  return { days, journal };
}
