export const GUIDE_SECTIONS = [
  {
    title: 'Readiness & Health Scores',
    summary: 'Shown on Home and across Tone as overall readiness and contributor scores (0–100, higher is better).',
    accent: 'green',
    entries: [
      {
        term: 'Readiness / health scores (0–100)',
        meaning: 'What it’s saying: “How ready is your body today, overall?” Tone combines your available signals — HRV, resting heart rate, sleep, respiration, activity and skin temperature — into a single daily score, and scores each contributor the same way.',
        reading: 'High (green, 67+): Your signals are collectively in a good place. You’re primed — normal training and life are fine.\n\nMiddle (yellow, 34–66): Mixed or average. Some signals are helping, some dragging. Proceed, but don’t push hard.\n\nLow (red, below 34): Multiple signals are off. Your body is strained — back off and prioritise rest.\n\nIf it says “low confidence” or “provisional,” the number is still real but built on too little HRV history — don’t over-trust it yet.'
      }
    ]
  },
  {
    title: 'Load, Debt & Strain Scores',
    summary: 'Higher = worse. These measure accumulated cost or burden rather than readiness.',
    accent: 'yellow',
    entries: [
      {
        term: 'Load / debt / strain scores (0–100, higher = worse)',
        meaning: 'What it’s saying: “How much accumulated cost is building up?”',
        reading: 'Low (green, below 34): Little burden — you’re recovering fine.\n\nMiddle (yellow, 34–66): Burden is building — watch it.\n\nHigh (red, 67+): Heavy burden — sleep debt, HRV suppression, elevated RHR, or a training spike are stacking up. Ease off.'
      },
      {
        term: 'ACWR (training load ratio)',
        meaning: 'What it’s saying: “Is my training ramping too fast, too slow, or just right?”',
        reading: '< 0.8: You’ve dropped well below your normal load — detraining or a recovery week.\n\n0.8–1.3: Sweet spot — progressing in a balanced range.\n\n1.3–1.5: Caution — ramping faster than your base.\n\n> 1.5: Danger — sharp spike, higher injury/strain risk.'
      },
      {
        term: 'Recovery Debt (0–100)',
        meaning: 'What it’s saying: “How much recovery cost have I accumulated?”',
        reading: '< 34: Low — fine.\n\n34–66: Building — prioritise sleep, ease intensity.\n\n67+: High — sleep restriction, HRV suppression, and/or elevated RHR are stacking up. Back off.'
      },
      {
        term: 'Sleep Regularity Index (0–100)',
        meaning: 'What it’s saying: “How consistent are my bed and wake times?”',
        reading: '80+: Very regular rhythm.\n\n60–79: Moderately regular.\n\nBelow 60: Irregular timing — your schedule is bouncing around.\n\nHigher is better; 100 = highly consistent, 0 = widely varying.'
      },
      {
        term: 'Sleep performance (%)',
        meaning: 'What it’s saying: “Did I sleep as much as my body needed?”',
        reading: '85%+: Good.\n\nBelow 70%: Counted as a “Poor sleep” flag.\n\nProjected need shifts with your base sleep need, sleep debt and previous-day strain.'
      },
      {
        term: 'Strain index (0–100, ANS screen)',
        meaning: 'What it’s saying: “Are my overnight stress signals drifting unfavourably?”',
        reading: '50: Exactly at your baseline.\n\nAbove 50: Combined resting HR, respiration and skin temperature are drifting unfavourably.\n\nCalm (below 34) / Elevated (34–66) / Strained (67+). A multi-signal strain index, not a clinical stress score.'
      }
    ]
  },
  {
    title: 'ANS Balance & Stress',
    summary: 'How your nervous system is leaning, how far today is from your normal, and early warning signals.',
    accent: 'teal',
    entries: [
      {
        term: 'HRV/RHR ratio & RSA proxy',
        meaning: 'What it’s saying: “Is my nervous system leaning toward recovery (parasympathetic) or stress (sympathetic)?”',
        reading: 'Higher than your baseline: More vagal tone — body is in recovery mode.\n\nLower than your baseline: Sympathetic dominance — body is stressed, under-recovered, or fighting something.\n\nThese are custom indicators, not clinical measurements — read them as trends against your own normal.'
      },
      {
        term: 'z-scores',
        meaning: 'What it’s saying: “How far is today from my own 30-day normal, in standard deviations?”',
        reading: 'Near 0: Typical day for you.\n\n±1: Noticeably off your norm.\n\n±2 or more: Unusual — worth paying attention to.\n\nSign matters: for RHR, respiration and skin temperature, + = above baseline; for HRV, − = below baseline (bad), + = above baseline (good).'
      },
      {
        term: 'Confidence (Low / Moderate / High)',
        meaning: 'What it’s saying: “How much HRV history backs up the composite score?”',
        reading: 'Low (0–6 HRV nights): Composite is provisional — raw values are fine, but the overall score has little HRV data.\n\nModerate (7–13): Usable.\n\nHigh (14+): Trust the composite.\n\nThis says nothing about whether raw values are correct — only how much history supports the combined score.'
      },
      {
        term: 'Illness early-warning flag',
        meaning: 'What it’s saying: “Are multiple nocturnal signals pointing to illness or overtraining?”',
        reading: '“2+ night illness pattern”: Resting HR up, respiration up and HRV down — all at once, for 2+ nights in a row. Early signal of infection, overtraining or significant stress. Rest and observe — not a diagnosis.\n\n“One night of warning signals”: A single odd night — not flagged, just noted.\n\n“No multi-night pattern”: Nothing concerning.'
      },
      {
        term: 'Unrefreshing sleep signal',
        meaning: 'What it’s saying: “Sleep looked good on paper, but your body didn’t relax.”',
        reading: 'Sleep score or efficiency is 85%+ but resting HR is elevated (z above +0.8). Duration was fine; overnight stress wasn’t. Check alcohol, late meals, stress, training load or early-warning flags.'
      },
      {
        term: '“Sleep great, body stressed”',
        meaning: 'What it’s saying: “Your sleep duration or score is strong, but your autonomic physiology is still stressed.”',
        reading: 'Sleep performance is 80%+ but physiological recovery is 60 or below. Common drivers: alcohol, late meals, stress, illness onset, heavy training.'
      },
      {
        term: 'REM HR elevated',
        meaning: 'What it’s saying: “Your heart rate during REM sleep is unusually high for you.”',
        reading: 'REM HR z above +1.5 versus your own 30-night REM norm, or REM-to-Deep HR gap above 8 bpm. Can reflect overnight sympathetic stress. Needs overnight HR samples.'
      },
      {
        term: 'Overnight HR recovery',
        meaning: 'What it’s saying: “How quickly did my heart rate settle after falling asleep?”',
        reading: 'Larger onset drop: Faster cardiovascular settling — good.\n\nSmaller drop, or flat/positive slope: Slower settling — body stayed activated.\n\nPre-wake HR: Lower is usually better (context depends on sleep stages).\n\nCompare against your 30-day average drop, and look for multi-night downward trends.'
      }
    ]
  }
];

export const JOURNAL_FACTORS = [
  { id: 'alcohol', label: 'Alcohol', icon: 'wine', group: 'Behavior' },
  { id: 'lateMeal', label: 'Late meal', icon: 'fork', group: 'Behavior' },
  { id: 'lateCaffeine', label: 'Late caffeine', icon: 'cup', group: 'Behavior' },
  { id: 'highStress', label: 'High stress', icon: 'bolt', group: 'Behavior' },
  { id: 'sick', label: 'Sick', icon: 'thermo', group: 'Behavior' },
  { id: 'screenBeforeBed', label: 'Screen before bed', icon: 'phone', group: 'Evening' },
  { id: 'exercised', label: 'Worked out', icon: 'run', group: 'Behavior' },
  { id: 'travel', label: 'Travel', icon: 'plane', group: 'Environment' },
  { id: 'warmRoom', label: 'Warm room', icon: 'sun', group: 'Environment' },
  { id: 'coldRoom', label: 'Cold room', icon: 'snow', group: 'Environment' },
  { id: 'altitude', label: 'High altitude', icon: 'mountain', group: 'Environment' }
];
