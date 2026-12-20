# Hawa Check — WinterHacks 2026

**Khelna hai? Pehle hawa check karo.** Want to play outside? Check the air first.

Is the air safe for outdoor sport right now, at the sports complexes near you, and how much should you trust that answer? Hawa Check rates **2,532 stadiums and sports centres across India** as Safe / Caution / Unsafe, finds the best 2-hour window today, and shows where every number came from: which station, how far away, how old.

Built for WeMakeDevs × AWS WinterHacks (Dec 17–20, 2026), idea card *Clear Air Window*.

- **Live preview:** https://rudrakshsoni-dev.github.io/winterhacks/ — "Live" is an all-India snapshot refreshed hourly at build time; "Smog night" replays the recorded night of 19 Dec 2026.
- **Demo video:** [`demo-video/hawa-check-demo.mp4`](demo-video/hawa-check-demo.mp4)

## Repository

| Path | What's there |
|---|---|
| [`hawa-check/`](hawa-check/) | The app: Next.js + Leaflet frontend, AWS Amplify Gen 2 backend (Lambda, DynamoDB, EventBridge). Full details in its [README](hawa-check/README.md). |
| [`demo-video/`](demo-video/) | The demo video and the scripts that recorded and rendered it. |
| [`reports/`](reports/), [`research_notes/`](research_notes/) | The build plan and the research behind it: data sources, AWS architecture, uncertainty methods, hackathon rules. |
| [`.github/workflows/pages.yml`](.github/workflows/pages.yml) | The GitHub Pages preview: tests, an hourly live snapshot, static build, deploy. |

## How the AQI is determined: the HazeBusters method

The estimate at each place follows the geolocation method of **[HazeBusters](https://github.com/ASR222/hazebusters)** (AGPL-3.0), an AWS-built project that gives an AQI with a source and a confidence for places with no monitor. Its rules live in [`backend/src/air/combine.py`](https://github.com/ASR222/hazebusters/blob/main/backend/src/air/combine.py), its CPCB AQI in [`shared/src/cpcb_aqi/aqi.py`](https://github.com/ASR222/hazebusters/blob/main/shared/src/cpcb_aqi/aqi.py), and the validation behind its CAMS correction in [`ml/validate_cams.py`](https://github.com/ASR222/hazebusters/blob/main/ml/validate_cams.py) and [`ml/RESULTS.md`](https://github.com/ASR222/hazebusters/blob/main/ml/RESULTS.md).

### 1. Two sources for every place

- **Measured**: the nearest ground station's PM2.5 and PM10. HazeBusters reads stations from WAQI; Hawa Check reads all of India's stations from [OpenAQ](https://openaq.org) (CPCB and state board monitors).
- **Modelled**: the hourly PM2.5 and PM10 forecast of the Copernicus Atmosphere Monitoring Service (**CAMS**, ~45 km grid), served by the [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api).

### 2. Pick the source

Use **measured** if the nearest station is **within 25 km** and reported **less than 3 hours ago**. Otherwise use **modelled**.

### 3. Correct CAMS by ×1.25

CAMS reads low over Indian cities. HazeBusters compared two years (2023–24) of daily PM2.5 from CAMS against ground stations:

| City | Stations | Median ratio CAMS / station | Very Poor/Severe days CAMS caught, raw → ×1.25 |
|---|---|---|---|
| Delhi | 43 | 0.78 | 67 / 201 → 125 / 201 |
| Hyderabad | 12 | 0.79 | 0 / 2 → 0 / 2 |
| Patna | 4 | 0.81 | 46 / 133 → 80 / 133 |

So whenever the answer is modelled, **PM2.5 and PM10 from CAMS are multiplied by 1.25** (≈ 1 / 0.8) before the AQI is computed. Without it, a place with no station would look cleaner than it is on exactly the bad days that matter. The factor was validated on daily PM2.5 in three cities; applying it hourly, to PM10, and across India is an extrapolation, by HazeBusters and by us.

### 4. Compute a CPCB-style AQI

Each pollutant gets a sub-index by linear interpolation between the CPCB breakpoints, and the **AQI is the larger of the PM2.5 and PM10 sub-indices**:

| AQI | Category | PM2.5 (µg/m³) | PM10 (µg/m³) |
|---|---|---|---|
| 0–50 | Good | 0–30 | 0–50 |
| 51–100 | Satisfactory | 31–60 | 51–100 |
| 101–200 | Moderate | 61–90 | 101–250 |
| 201–300 | Poor | 91–120 | 251–350 |
| 301–400 | Very Poor | 121–250 | 351–430 |
| 401–500 | Severe | > 250 | > 430 |

The official CPCB index uses 24-hour averages of at least three pollutants. Like HazeBusters, we apply it to hourly PM and call it an **hourly NAQI-equivalent**.

### 5. Say how sure we are

Compare the nearest station and CAMS in three coarse bands (Good/Satisfactory, Moderate/Poor, Very Poor/Severe):

- **High**: the station is within 25 km **and** both sources fall in the same band.
- **Medium**: only one of those holds.
- **Low**: neither holds, or there is no station reading at all.

### What Hawa Check adds on top

- **A plausible range, not just a number.** Every estimate carries a P20–P80 range from a log-space σ that grows with the station's distance and report age (or ≈ 0.5 for the forecast, widening with lead time).
- **Pessimistic decisions.** Places and 2-hour windows are judged on P80, or P90 at Low confidence, so a shaky number can't make a place look safe. Ties within overlapping ranges are reported as "too close to call".
- **Stations inform the hours ahead.** HazeBusters returns to the raw CAMS forecast after the measured hour. We carry the station's offset from the corrected forecast forward, fading with an 8-hour e-folding time and capped at 3×, so a ground with a station next door doesn't look ~25% cleaner than an identical one without.
- **Advice by who's playing.** HazeBusters' rule is ≤ 100 go, 101–200 limit, > 200 no. Hawa Check maps CPCB bands to Safe / Caution / Unsafe and is stricter for under-18s, asthmatics and hard effort in the Poor band.

The full method, with the coverage on the recorded night, is in the [app README](hawa-check/README.md#how-it-handles-the-hard-part).

## Built on AWS

The backend is infrastructure as code in [`hawa-check/amplify/`](hawa-check/amplify/), deployed with AWS Amplify Gen 2:

- **Amazon EventBridge** runs the **`ingest` Lambda** every 30 minutes. It pulls OpenAQ stations and readings plus CAMS forecasts for the 437 grid cells that hold a sports complex, reusing forecasts for 3 hours.
- **Amazon DynamoDB** stores gzipped all-India snapshots (latest plus 3 days of history for replay) and per-station readings, aged out by TTL.
- The **`recommend` Lambda**, behind a Lambda Function URL, scores the whole map or a chosen point.
- **AWS Amplify Hosting** builds and serves the Next.js frontend.

The AWS deploy is pending account verification. Until then the GitHub Pages preview runs the same scoring code in the browser on snapshots taken hourly in CI.

## Run it

```bash
cd hawa-check
npm install
npm test        # scoring, geo, AQI and response tests
npm run dev     # without a backend it runs on recorded snapshots in the browser
```

To take a fresh local "Live" snapshot: `OPENAQ_API_KEY=... npx tsx scripts/snapshot.mts fixtures/live-snapshot.json`. Backend deploy steps are in the [app README](hawa-check/README.md#run-it).

## Credits

- **[HazeBusters](https://github.com/ASR222/hazebusters)** (AGPL-3.0): the estimation method, the ×1.25 CAMS correction and its validation, the band-agreement confidence rule, and the CPCB-style PM2.5/PM10 AQI.
- **Data**: [OpenAQ](https://openaq.org); CAMS via [Open-Meteo](https://open-meteo.com) (CC BY 4.0); sports complexes and map tiles © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL); boundaries of India as per the Survey of India via [india_boundary_corrector](https://github.com/ramSeraph/india_boundary_corrector).
