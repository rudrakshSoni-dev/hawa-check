# Hawa Check

**Khelna hai? Pehle hawa check karo.** Want to play outside? Check the air first.

Is the air safe for outdoor sport right now, at the sports complexes near you, and how much should you trust that answer?

Built for WeMakeDevs × AWS WinterHacks (Dec 17–20, 2026), idea card *Clear Air Window*.

- Live app: https://rudrakshsoni-dev.github.io/winterhacks/ (static preview: "Live" is an all-India snapshot refreshed hourly at build time, "Smog night" the 19 Dec replay; the AWS backend deploy is pending account verification)
- Demo video: _TBD_

## The problem

Every winter, coaches, school PE teachers, club captains and runners across India have to decide whether to take people outside. AQI apps show one number per city or per station, but not which station it came from, how far away it is, or how old the reading is. One stadium has a monitor next door that reported 20 minutes ago. Another's nearest monitor is 15 km away and last reported hours ago, and a third has none at all. Treating those numbers as equally trustworthy is how a team ends up running sprints in Very Poor air.

## What it does

A map of India showing **2,532 stadiums and sports centres** (from OpenStreetMap):

- **Safe / Caution / Unsafe right now** for every complex. The colour is the CPCB band of a pessimistic estimate, and the dot fades when confidence is low.
- **Use my location** or **tap anywhere in India**. The panel then shows:
  - the air at that spot right now, with its plausible range and a confidence reason;
  - the **best 2-hour window today** among the sports complexes within 25 km (or the nearest ones within 75 km);
  - every nearby complex with its range bar, freshness badge, and the station reports behind it.
- **Rain alert**: for the chosen spot, the chance of rain in each 2-hour slot over the next day, an alert when rain is likely (50% or more) or a thunderstorm is possible, with what to do about it, and the rain chance for the best slot, for every nearby complex and in the shared message. The forecast comes from [Open-Meteo](https://open-meteo.com) (CC BY 4.0), fetched in the browser for the same hours as the air data, so the replay shows the rain that was forecast that night.
- **Search**: grounds by name, and cities, areas and streets in India through [Photon](https://photon.komoot.io), the OpenStreetMap geocoder.
- **Provenance on every answer**: "Station Kherwadi_Bandra East, Mumbai - MPCB, 1.7 km away, 1.8 h ago", or "Forecast only (CAMS ×1.25): no station within 25 km; the nearest, Gurdeo Nagar, Aurangabad - BSPCB, is 98 km away".
- **Too close to call**: when complexes' ranges overlap, the app says so and picks on data quality instead of noise.
- **Restriction override**: if a local order (e.g. GRAP in NCR) restricts outdoor activity, everything reads Unsafe whatever the estimate.
- **Replay mode**: a recorded all-India snapshot from the night of 19 Dec 2026, so the hard cases can always be demonstrated.
- **Who's playing**: adults or under-18s / asthma, moderate or hard effort. Children and hard running get a stricter verdict and advice for the session: short PE class vs longer practice, breaks, rotation, symptoms to watch, and an asthma note.
- **Pawan** (पवन, "wind"), the cloud mascot, wears the verdict: white-blue, rosy-cheeked, grinning and bouncing among twinkling sparkles when it's Safe; lavender and puzzled at Caution, wobbling with one eye bigger than the other, a squiggly mouth, a sweat drop and question marks floating up; and smog-beige when it's Unsafe or play is restricted by order, slumped and coughing behind a "BAD AIR" mask while smog and dust drift past; and slate-grey, drooping and teary under falling rain when rain is on the way (bad air wins over rain). He is an original real-time 3D model built with [three.js](https://threejs.org) (MIT): a puffy cloud of soft balls with crisp creases where they meet, with glossy bead eyes and a face (brows, mouth, cheeks, the mask) drawn flat on the cloud's surface. He floats over a soft shadow with a glow in the colour of the air, turns toward your pointer while his eyes follow it, and spin-hops when you tap him. Without WebGL he falls back to a ☁️. He says it in Hinglish too ("Hawa ekdum fresh! Chalo, khelte hain.").
- **Plain answer first**: the verdict, likely AQI and confidence sit up top; the range, provenance and confidence reason are one tap away under "How sure are we?".
- **Colour-blind-safe colours**: the band scale darkens from Good to Severe so it reads in greyscale, and Safe / Caution / Unsafe differ in lightness as well as hue.
- **Shareable**: the spot and profile are kept in the URL (`#28.6286,77.241&for=u18&effort=hard`), and "Share with the team" sends the verdict and link through the phone's share sheet or WhatsApp.

## How it handles the hard part

The estimate follows the geolocation method of [HazeBusters](https://github.com/ASR222/hazebusters) ([`backend/src/air/combine.py`](https://github.com/ASR222/hazebusters/blob/main/backend/src/air/combine.py)), with a plausible range added on top so places can be compared honestly.

1. **Measured** if the nearest station within **25 km** reported less than **3 h** ago. Its reading is the air right now. For the hours ahead it carries how far off the corrected forecast (below) was when it reported, fading with an 8 h e-folding time and capped at 3× either way, and its range widens from the station's toward the forecast's as it fades. HazeBusters uses the raw CAMS forecast after a measured hour; we don't, because that made a complex with a station next door look about 25% cleaner than an identical one without, just for having the station.
2. **Modelled** otherwise, and the baseline for every hour a station doesn't set, at every complex: the CAMS forecast with PM2.5 and PM10 **scaled ×1.25**, because HazeBusters found CAMS daily PM2.5 ran at a median 0.78× (Delhi), 0.79× (Hyderabad) and 0.81× (Patna) of ground stations in 2023–24. Applying the same factor to PM10 is their assumption, and ours.
3. **AQI**: CPCB-style, the larger of the PM2.5 and PM10 sub-indices, applied to hourly values (an hourly NAQI-equivalent).
4. **Confidence**: the nearest station that reported in the last 6 h, at any distance up to 100 km, is checked against the forecast in three coarse bands (Good/Satisfactory, Moderate/Poor, Very Poor/Severe). **High** when that station is within 25 km and in the same band; **Medium** when only one of those holds; **Low** when neither does, or no station has reported. Central Delhi can be Medium with a station next door: on the recorded night, ITO read Poor while CAMS said Very Poor.
5. **Range**: log-space σ from the station's distance and report age (plus 0.2 for a low-cost sensor), or σ ≈ 0.5 for the forecast, growing with lead time. P20/P80 = estimate · e^(∓0.84σ), applied to PM2.5 and PM10 before the AQI.
6. **Decision**: judge every place and 2-hour window on P80, or P90 when confidence is Low. A shaky number can't make a place look safe.
7. **Advice**: CPCB bands on the decision value. Good/Satisfactory → Safe; Moderate → Caution; Poor → Caution for adults at moderate effort, Unsafe for under-18s, asthmatics or hard effort (CPCB's health statement for Poor: "breathing discomfort to most people on prolonged exposure"); Very Poor/Severe → Unsafe. The session advice (under 1 h fine at Caution; longer practice with breaks, rotation, ~1 h of hard running, walking instead of running) is adapted from US EPA/CDC, NYC DOHMH and Washington DOH school-sport guidance, which use the US AQI. India has no official AQI-to-activity protocol.

**The range widths are engineering priors, not published constants.** HazeBusters' ×1.25 comes from its own CAMS-vs-station comparison (`ml/validate_cams.py` there); the 25 km and 3 h cut-offs are its product rules.

### Coverage on the recorded night (19 Dec 2026, 11:31 PM IST)

| | |
|---|---|
| Live PM2.5 stations in India (reported in last 2 days) | 569 |
| Sports complexes with a station within 1.5 km / 5 km / 25 km | 13% / 45% / 67% |
| Complexes rated Safe / Caution / Unsafe at the time | 330 / 1,634 / 568 |
| Complexes rated High / Medium / Low confidence | 764 / 1,325 / 443 |

The recording predates PM10 ingestion, so these AQIs come from PM2.5 alone. Re-record it with `scripts/snapshot.mts` to include PM10.

## Architecture

```mermaid
flowchart LR
  EB[Amazon EventBridge<br/>every 30 min] --> ING[Lambda: ingest]
  ING -->|all Indian PM2.5/PM10 stations + latest readings| OAQ[(OpenAQ v3)]
  ING -->|hourly forecast per 0.5° cell,<br/>refreshed every 3 h| OM[(Open-Meteo / CAMS)]
  ING -->|gzipped snapshot| DDB[(Amazon DynamoDB<br/>ClearAir table)]
  UI[Next.js + Leaflet on AWS Amplify Hosting] -->|?view=map / ?lat=&lon=| URL[Lambda Function URL]
  URL --> REC[Lambda: recommend]
  REC --> DDB
```

| AWS service | Role |
|---|---|
| Amazon EventBridge | 30-minute schedule that triggers ingestion (defined with Amplify Gen 2 `schedule`) |
| AWS Lambda | `ingest` pulls OpenAQ + Open-Meteo and writes snapshots; `recommend` scores all complexes (map) or a chosen point (near-me) behind a Function URL |
| Amazon DynamoDB | One table: `SNAPSHOT/LATEST` and timestamped snapshots (gzip, ~70 KB, 3-day TTL, for replay and as-of queries), per-station readings keyed on the station's own timestamp (7-day TTL) |
| AWS Amplify (Gen 2 + Hosting) | Infrastructure as code for all of the above, plus CI/CD and hosting for the frontend |

Design notes:

- **Few API calls for the whole country.** One OpenAQ `/locations?iso=IN` call lists the stations. OpenAQ's per-parameter `latest` endpoint ignores country filters, so ingest pages through it (~22 calls for PM2.5, ~14 for PM10, one after the other to stay under OpenAQ's 60/min) and keeps India's sensors. A station's PM2.5 and PM10 form one reading only when measured within an hour of each other. That's far fewer than one call per station.
- **Forecasts only where the complexes are.** Forecasts are fetched only for the 437 grid cells that hold a sports complex, and only every 3 hours (CAMS itself updates twice a day). This keeps Open-Meteo well under its free daily limit. A point the user picks outside those cells gets its cell fetched on demand.
- **Freshness comes from the station.** It always uses the station's own `observedAt`, never the time we fetched it. A station that stops reporting writes no new readings, so its gap is visible.
- **The map stays cheap.** The map response (~2,500 complexes) is memoised per snapshot and gzipped in transit. A bucketed station index keeps scoring every complex under a couple of seconds.

## Data sources

- **OpenAQ v3** (openaq.org): station locations and latest PM2.5 and PM10, aggregating CPCB/SPCB monitors and other providers.
- **Open-Meteo Air Quality API**: hourly PM2.5 and PM10 forecast from the Copernicus Atmosphere Monitoring Service (CAMS), CC BY 4.0. Non-commercial use.
- **OpenStreetMap** via Overpass: named `leisure=stadium` and `leisure=sports_centre` features in India, built once by `scripts/build-complexes.mts` into `data/complexes.json`. © OpenStreetMap contributors, ODbL. Map tiles © OpenStreetMap.
- **Boundaries of India** as per the Survey of India (all of Jammu & Kashmir and Ladakh, including PoK, Gilgit-Baltistan and Aksai Chin, and Arunachal Pradesh), drawn onto the OpenStreetMap tiles by [india_boundary_corrector](https://github.com/ramSeraph/india_boundary_corrector) (Unlicense). Its PMTiles data is copied into `public/` by `npm run boundary-data`, which runs before `dev` and `build`.

## Built vs not built

| Built | Not built (yet) |
|---|---|
| Scheduled all-India ingestion into DynamoDB | Alerts when a nearby complex turns Safe (SNS) |
| HazeBusters-style estimate (nearest fresh station, else CAMS ×1.25) with ranges, at any point in India | Leave-one-station-out tuning of the range widths |
| Safety map of 2,532 sports complexes | Individual pitches/grounds (OSM `leisure=pitch`, hundreds of thousands) |
| Use-my-location and tap-anywhere checks | Per-station history sparkline |
| Best window today, P80/P90 ranking, tie detection, restriction override | Official 24-hour NAQI (we show an hourly equivalent) |
| Provenance, freshness, and evidence table per complex | Automatic GRAP stage feed |
| Replay of a recorded all-India smog night | |
| Profile-aware verdicts and session advice (under-18s / asthma, hard effort) | Hindi and regional languages |
| "How sure are we?" layer, colour-blind-safe palettes, tap-friendly details, share button | |
| Unit tests for scoring, geo index, responses, and profile rules | |

## Known limits

- CAMS runs at ~45 km, so nearby places share one forecast; only stations differentiate them. Seven of India’s million-plus cities (e.g. Ranchi, Madurai, Jamshedpur) had no live station within 25 km of the centre on the recorded night, so they run on the corrected forecast (Ranchi at Low confidence, with no station reporting within 100 km).
- A station's influence on later hours (8 h e-folding, 3× cap) is an engineering prior, not fitted. Complexes in one grid cell with similar evidence share a forecast, so they often tie on the best window; the app reports these as too close to call (overlapping ranges with close pessimistic or central values) and picks on data quality.
- The ×1.25 CAMS correction was validated on daily PM2.5 in three cities. Using it for hourly values, for PM10, and across all of India is an extrapolation.
- OSM coverage of sports facilities is uneven, and names and locations are only as good as the map.
- "Safe" is the CPCB band of a pessimistic hourly estimate (hourly NAQI-equivalent), not the official AQI and not medical advice.
- OpenAQ "latest" is the last value in a sensor's series, not necessarily the most recently ingested.

## Run it

```bash
npm install
npm test                                   # scoring, geo and response tests
npm run dev                                # without an API it runs on the recorded fixture in the browser
npx ampx sandbox secret set OPENAQ_API_KEY # once
npx ampx sandbox                           # deploys backend, writes amplify_outputs.json
```

- `OPENAQ_API_KEY=... npx tsx scripts/snapshot.mts [out.json]` takes a live all-India snapshot, prints how the complexes come out, and can save it as the replay fixture.
- `npx tsx scripts/build-complexes.mts` rebuilds `data/complexes.json` from Overpass.

## Cost

Runs within the AWS Free Tier: ~1,450 scheduled ingest runs/month, small gzipped items in DynamoDB, on-request scoring, static hosting.

## Credits

- **[HazeBusters](https://github.com/ASR222/hazebusters)** (AGPL-3.0): the estimation method (nearest station within 25 km and under 3 h old, else CAMS ×1.25), the band-agreement confidence rule, the CPCB-style PM2.5/PM10 AQI, and the CAMS-vs-station validation behind the ×1.25.

## AI tools used

- **Claude Code** (Anthropic): research on data sources and methods, planning, and writing code, tests and this README with the developer reviewing.
