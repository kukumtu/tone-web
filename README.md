# Tone for Web

A browser version of Tone — autonomic readiness, stress, training, sleep and cardio insights from Google Health / Fitbit data. Static site, no build step, no Tone server: analytics run in your browser and data is stored in your browser only.

## Live site

https://kukumtu.github.io/tone-web/

Open it from any PC. It starts in **Demo mode** (120 days of generated data) so you can explore all nine views immediately.

## Connect your Google Health data

Tone for Web uses OAuth 2.0 Authorization Code + PKCE directly from the browser.

1. In Google Cloud Console (same project you use for the iOS app), make sure **Google Health API** is enabled and your Google account is under **Google Auth Platform → Audience → Test users**.
2. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**.
3. Application type: **Web application**.
4. Under **Authorized redirect URIs**, add exactly:

   ```
   https://kukumtu.github.io/tone-web/
   ```

5. Create the client and copy the **Client ID** (ends in `.apps.googleusercontent.com`).
6. Open https://kukumtu.github.io/tone-web/#settings and paste the Client ID in **Google Health Connection**, then click **Sign in with Google**.

If Google asks for a client secret, paste the client secret into the optional field on the same screen. It is stored only in that browser's local storage. While the Google Cloud project is in Testing mode, refresh tokens expire after ~7 days — reconnect when needed.

## Features

- Nine views matching the iPhone app: Home, ANS Balance & Stress, Advanced Readiness, Sleep Architecture, Cardio & Fitness, Behavioral & Environmental, Training & Recovery, Key Visualizations, Recovery Analytics.
- Plain-language Metrics Guide under **More → Metrics Guide**.
- Sync daily metrics and intraday heart rate from Google Health API v4, with per-metric sync log.
- Personal 30-day baselines, readiness contributors, deviation bars, recovery debt, ACWR, sleep regularity and journal correlations.
- Interactive date selector, journal check-ins and heatmap day selection.
- Local-only storage (`localStorage`); no analytics, no backend.

## Caveats

Custom-derived indicators (HRV/RHR ratio, RSA proxy, ACWR, sleep regularity index, strain index, parasympathetic/sympathetic composites) are not clinically validated measurements. Tone is not a medical device. Fitbit's raw API typically exposes HR, HRV, sleep stages, SpO₂, breathing rate and activity, but not skin temperature or detailed stress on all devices.

## Local development

Serve the folder with any static server:

```bash
npx serve .
```

The OAuth redirect URI for local testing would be `http://localhost:3000/` (or whatever origin you use) and must be added to the Google OAuth client.

## Attribution

Design and analytics derived from Tone / Pulse (Apache-2.0). Portions of the sync/API approach are derived from Pulse, Copyright 2026 Luraxx. Not affiliated with Google, Fitbit or WHOOP.
