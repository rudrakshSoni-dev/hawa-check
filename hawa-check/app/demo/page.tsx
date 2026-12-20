import type { Metadata } from 'next';
import Link from 'next/link';
import { AQI_BANDS } from '@/amplify/functions/shared/naqi';
import { Wordmark } from '../components/Logo';
import { MascotStage, line } from '../components/Mascot';
import { Kicker } from '../components/Planner';

// Fill these in once they exist; until then the page shows placeholders.
/** Live app on Amplify Hosting. */
const LIVE_APP_URL: string = '';
/** Demo video as an embeddable URL, e.g. https://www.youtube.com/embed/<id>. */
const DEMO_VIDEO_URL: string = '';
const GITHUB_URL = 'https://github.com/rudrakshSoni-dev/winterhacks';

export const metadata: Metadata = {
  title: 'Hawa Check · about & demo',
  description:
    'What Hawa Check does, how it estimates the air at 2,532 sports complexes across India, how it is built on AWS, and a demo.',
};

const VERDICTS = [
  { label: 'Safe', color: '#007f68', ink: 'var(--ink-go)' },
  { label: 'Caution', color: '#e69f00', ink: 'var(--ink-caution)' },
  { label: 'Unsafe', color: '#6e1230', ink: 'var(--ink-unsafe)' },
];

const ext = 'text-brand underline decoration-1 underline-offset-2 hover:decoration-2';

function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={ext}>
      {children}
    </a>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return <code className="bg-foreground/[0.07] rounded px-1 py-px font-mono text-[0.86em]">{children}</code>;
}

function Section({ id, kicker, title, children }: { id: string; kicker: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="border-foreground/10 scroll-mt-6 border-t pt-10 pb-4">
      <Kicker>{kicker}</Kicker>
      <h2 className="font-display mt-1 text-[clamp(1.7rem,3.4vw,2.3rem)] leading-tight font-bold tracking-tight">{title}</h2>
      <div className="mt-5 space-y-4 leading-relaxed">{children}</div>
    </section>
  );
}

function Table({ head, rows }: { head?: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="border-foreground/15 bg-surface overflow-x-auto rounded-xl border">
      <table className="w-full text-left text-sm">
        {head && (
          <thead className="text-muted font-mono text-[10.5px] tracking-wider uppercase">
            <tr>
              {head.map((h) => (
                <th key={h} className="border-foreground/10 border-b px-4 py-2.5 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-foreground/10 align-top [&:not(:last-child)]:border-b">
              {r.map((c, j) => (
                <td key={j} className={`px-4 py-2.5 ${j === 0 && !head ? 'font-medium' : ''}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Feature({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="border-foreground/12 bg-surface rounded-xl border p-4">
      <h3 className="font-display text-lg leading-snug font-bold">{title}</h3>
      <div className="text-foreground/90 mt-1 space-y-2 text-[15px] leading-relaxed">{children}</div>
    </li>
  );
}

/** One box in the architecture diagram: AWS services get the amber edge, outside data a dashed one. */
function ArchNode(props: { tag: string; title: string; note: React.ReactNode; aws?: boolean; className?: string }) {
  const { tag, title, note, aws = true, className = '' } = props;
  return (
    <div className={`bg-surface rounded-lg border px-3 py-2.5 ${className} ${aws ? 'border-[#e69f00]/60' : 'border-foreground/25 border-dashed'}`}>
      <p className="font-mono text-[9.5px] font-semibold tracking-wider uppercase" style={{ color: aws ? 'var(--ink-caution)' : 'var(--muted)' }}>
        {tag}
      </p>
      <p className="mt-0.5 text-[15px] leading-tight font-semibold">{title}</p>
      <p className="text-muted mt-1 text-xs leading-snug">{note}</p>
    </div>
  );
}

const DOWN = (
  <svg viewBox="0 0 8 22" className="h-5 w-2" aria-hidden>
    <path d="M4 0v20M1 16.5 4 20.5l3-4" stroke="currentColor" strokeWidth="1.3" fill="none" />
  </svg>
);
const RIGHT = (
  <svg viewBox="0 0 30 8" className="h-2 w-7" aria-hidden>
    <path d="M0 4h28M24.5 1 28.5 4l-4 3" stroke="currentColor" strokeWidth="1.3" fill="none" />
  </svg>
);

/** A labelled arrow: points down when the diagram stacks, right once it lays out in a row (unless `down`). */
function Flow({ label, down = false, className = '' }: { label: string; down?: boolean; className?: string }) {
  return (
    <div
      className={`text-muted flex items-center justify-center gap-2 py-1.5 font-mono text-[10px] tracking-wide ${
        down ? '' : 'lg:flex-col-reverse lg:gap-1 lg:px-2 lg:py-0'
      } ${className}`}
    >
      <span className="text-foreground/50">
        {down ? DOWN : <><span className="lg:hidden">{DOWN}</span><span className="hidden lg:block">{RIGHT}</span></>}
      </span>
      <span>{label}</span>
    </div>
  );
}

const NAV = [
  ['demo', 'Demo'],
  ['problem', 'Problem'],
  ['features', 'What it does'],
  ['method', 'Method'],
  ['coverage', 'Coverage'],
  ['architecture', 'Architecture'],
  ['data', 'Data'],
  ['status', 'Built vs not'],
  ['limits', 'Limits'],
  ['run', 'Run it'],
];

export default function Demo() {
  return (
    <main className="atmosphere min-h-screen" style={{ '--haze': 0 } as React.CSSProperties}>
      <div className="mx-auto max-w-4xl px-4 pt-6 pb-24 sm:px-6 lg:pt-10">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-[clamp(2.4rem,6vw,3.6rem)] leading-none font-extrabold tracking-tight">
              <Wordmark />
            </h1>
            <p className="mt-2 leading-snug">
              <span className="font-display text-xl font-semibold">Khelna hai? Pehle hawa check karo.</span>{' '}
              <span className="text-muted">Want to play outside? Check the air first.</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/"
              className="bg-foreground text-background rounded-full px-5 py-2.5 font-mono text-xs font-semibold tracking-widest uppercase transition-transform active:scale-95"
            >
              Open the map →
            </Link>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="border-foreground/70 hover:bg-foreground/10 inline-flex items-center gap-2 rounded-full border px-5 py-2.5 font-mono text-xs font-semibold tracking-widest uppercase transition-transform active:scale-95"
            >
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
              </svg>
              GitHub
            </a>
          </div>
        </header>

        <p className="font-display mt-6 max-w-3xl text-[clamp(1.4rem,2.6vw,1.8rem)] leading-snug font-semibold">
          Is the air safe for outdoor sport right now, at the sports complexes near you, and how much should you trust
          that answer?
        </p>
        <p className="text-muted mt-3 max-w-prose">
          Built for WeMakeDevs × AWS WinterHacks (Dec 17–20, 2026), idea card <em>Clear Air Window</em>.
        </p>

        <MascotStage mood="happy" say={line('happy')} className="mt-6 max-w-xl" />

        <nav className="mt-8 flex flex-wrap gap-1.5 font-mono text-[10.5px] tracking-wider uppercase" aria-label="Sections">
          {NAV.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="border-foreground/20 hover:bg-foreground/10 rounded-full border px-3 py-1">
              {label}
            </a>
          ))}
        </nav>

        {/* Room for the demo: the video, the live link, and a walkthrough to follow along. */}
        <section id="demo" className="scroll-mt-6 pt-10 pb-6">
          <Kicker>Demo</Kicker>
          <div className="border-foreground/15 bg-board relative mt-3 aspect-video overflow-hidden rounded-2xl border shadow-[0_30px_60px_-30px_rgb(0_0_0/0.55)]">
            {DEMO_VIDEO_URL ? (
              <iframe
                src={DEMO_VIDEO_URL}
                title="Hawa Check demo"
                className="absolute inset-0 h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <div className="text-board-ink absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center font-mono">
                <span className="text-4xl" aria-hidden>
                  ▶
                </span>
                <span className="text-sm font-semibold tracking-[0.18em] uppercase">Demo video coming soon</span>
                <span className="text-board-dim text-xs">Until then, open the map and follow the walkthrough below.</span>
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 font-mono text-xs">
            <span>
              <span className="text-muted">Live app: </span>
              {LIVE_APP_URL ? <A href={LIVE_APP_URL}>{LIVE_APP_URL.replace(/^https?:\/\//, '')}</A> : <em>TBD (Amplify Hosting URL)</em>}
            </span>
            <span>
              <span className="text-muted">Demo video: </span>
              {DEMO_VIDEO_URL ? <A href={DEMO_VIDEO_URL}>watch</A> : <em>TBD</em>}
            </span>
          </div>
          <ol className="border-foreground/15 bg-surface mt-5 list-decimal space-y-1.5 rounded-xl border py-4 pr-4 pl-9 text-[15px] leading-relaxed">
            <li>Open the map: every dot is one of 2,532 stadiums and sports centres, coloured Safe / Caution / Unsafe.</li>
            <li>
              Switch to <strong>↺ Smog night</strong> to replay the recorded all-India snapshot from 19 Dec 2026.
            </li>
            <li>
              <strong>Use my location</strong>, tap anywhere in India, or search a ground, city or street.
            </li>
            <li>Read the verdict, then open “How sure are we?” for the range, provenance and confidence reason.</li>
            <li>Check the best 2-hour window today, the rain alert, and the nearby complexes with their station reports.</li>
            <li>
              Switch <strong>Who&apos;s playing</strong> to under-18s / asthma or hard effort and watch the verdicts get
              stricter.
            </li>
            <li>
              Tick <strong>GRAP / local order</strong>: everything reads Unsafe. Then share the verdict with the team.
            </li>
          </ol>
        </section>

        <Section id="problem" kicker="The problem" title="One number per city isn’t enough">
          <p>
            Every winter, coaches, school PE teachers, club captains and runners across India have to decide whether to
            take people outside. AQI apps show one number per city or per station, but not which station it came from,
            how far away it is, or how old the reading is. One stadium has a monitor next door that reported 20 minutes
            ago. Another&apos;s nearest monitor is 15 km away and last reported hours ago, and a third has none at all.
            Treating those numbers as equally trustworthy is how a team ends up running sprints in Very Poor air.
          </p>
        </Section>

        <Section id="features" kicker="What it does" title="A map of India showing 2,532 stadiums and sports centres">
          <p className="text-muted">From OpenStreetMap.</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            <Feature title="Safe / Caution / Unsafe right now">
              <p>
                For every complex. The colour is the CPCB band of a pessimistic estimate, and the dot fades when
                confidence is low.
              </p>
              <div className="flex gap-1.5 pt-1">
                {VERDICTS.map((v) => (
                  <span key={v.label} className="flex items-center gap-1.5 font-mono text-[11px] tracking-wider uppercase">
                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: v.color }} />
                    <span style={{ color: v.ink }}>{v.label}</span>
                  </span>
                ))}
              </div>
            </Feature>
            <Feature title="Use my location or tap anywhere in India">
              <p>The panel then shows:</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>the air at that spot right now, with its plausible range and a confidence reason;</li>
                <li>
                  the <strong>best 2-hour window today</strong> among the sports complexes within 25 km (or the nearest
                  ones within 75 km);
                </li>
                <li>every nearby complex with its range bar, freshness badge, and the station reports behind it.</li>
              </ul>
            </Feature>
            <Feature title="Rain alert">
              <p>
                For the chosen spot, the chance of rain in each 2-hour slot over the next day, an alert when rain is
                likely (50% or more) or a thunderstorm is possible, with what to do about it, and the rain chance for the
                best slot, for every nearby complex and in the shared message.
              </p>
              <p>
                The forecast comes from <A href="https://open-meteo.com">Open-Meteo</A> (CC BY 4.0), fetched in the
                browser for the same hours as the air data, so the replay shows the rain that was forecast that night.
              </p>
            </Feature>
            <Feature title="Search">
              <p>
                Grounds by name, and cities, areas and streets in India through{' '}
                <A href="https://photon.komoot.io">Photon</A>, the OpenStreetMap geocoder.
              </p>
            </Feature>
            <Feature title="Provenance on every answer">
              <p className="font-mono text-[13px]">
                “Station Kherwadi_Bandra East, Mumbai - MPCB, 1.7 km away, 1.8 h ago”
              </p>
              <p>or</p>
              <p className="font-mono text-[13px]">
                “Forecast only (CAMS ×1.25): no station within 25 km; the nearest, Gurdeo Nagar, Aurangabad - BSPCB, is
                98 km away”
              </p>
            </Feature>
            <Feature title="Too close to call">
              <p>When complexes&apos; ranges overlap, the app says so and picks on data quality instead of noise.</p>
            </Feature>
            <Feature title="Restriction override">
              <p>
                If a local order (e.g. GRAP in NCR) restricts outdoor activity, everything reads Unsafe whatever the
                estimate.
              </p>
            </Feature>
            <Feature title="Replay mode">
              <p>
                A recorded all-India snapshot from the night of 19 Dec 2026, so the hard cases can always be
                demonstrated.
              </p>
            </Feature>
            <Feature title="Who’s playing">
              <p>
                Adults or under-18s / asthma, moderate or hard effort. Children and hard running get a stricter verdict
                and advice for the session: short PE class vs longer practice, breaks, rotation, symptoms to watch, and
                an asthma note.
              </p>
            </Feature>
            <Feature title="Plain answer first">
              <p>
                The verdict, likely AQI and confidence sit up top; the range, provenance and confidence reason are one
                tap away under “How sure are we?”.
              </p>
            </Feature>
            <Feature title="Colour-blind-safe colours">
              <p>
                The band scale darkens from Good to Severe so it reads in greyscale, and Safe / Caution / Unsafe differ in
                lightness as well as hue.
              </p>
              <div className="flex overflow-hidden rounded-sm pt-1" role="img" aria-label="CPCB bands, Good to Severe">
                {AQI_BANDS.map((b) => (
                  <span key={b.category} className="h-3 flex-1" style={{ background: b.color }} title={b.category} />
                ))}
              </div>
            </Feature>
            <Feature title="Shareable">
              <p>
                The spot and profile are kept in the URL (<Code>#28.6286,77.241&amp;for=u18&amp;effort=hard</Code>), and
                “Share with the team” sends the verdict and link through the phone&apos;s share sheet or WhatsApp.
              </p>
            </Feature>
          </ul>

          <div className="border-foreground/12 bg-surface rounded-xl border p-5">
            <h3 className="font-display text-xl font-bold">
              Pawan <span className="text-muted font-semibold">(पवन, “wind”), the cloud mascot</span>
            </h3>
            <p className="mt-2 text-[15px]">Pawan wears the verdict:</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px]">
              <li>
                <strong>Safe</strong>: white-blue, rosy-cheeked, grinning and bouncing among twinkling sparkles.
              </li>
              <li>
                <strong>Caution</strong>: lavender and puzzled, wobbling with one eye bigger than the other, a squiggly
                mouth, a sweat drop and question marks floating up.
              </li>
              <li>
                <strong>Unsafe or play restricted by order</strong>: smog-beige, slumped and coughing behind a “BAD AIR”
                mask while smog and dust drift past.
              </li>
              <li>
                <strong>Rain on the way</strong>: slate-grey, drooping and teary under falling rain (bad air wins over
                rain).
              </li>
            </ul>
            <p className="mt-3 text-[15px]">
              He is an original real-time 3D model built with <A href="https://threejs.org">three.js</A> (MIT): a puffy
              cloud of soft balls with crisp creases where they meet, with glossy bead eyes and a face (brows, mouth,
              cheeks, the mask) drawn flat on the cloud&apos;s surface. He floats over a soft shadow with a glow in the
              colour of the air, turns toward your pointer while his eyes follow it, and spin-hops when you tap him.
              Without WebGL he falls back to a ☁️. He says it in Hinglish too (“Hawa ekdum fresh! Chalo, khelte hain.”).
            </p>
          </div>
        </Section>

        <Section id="method" kicker="How it handles the hard part" title="An honest estimate, with a range">
          <p>
            The estimate trusts the nearest fresh station first and the corrected forecast otherwise, with a plausible
            range added on top so places can be compared honestly.
          </p>
          <ol className="space-y-3">
            {[
              [
                'Measured',
                <>
                  if the nearest station within <strong>25 km</strong> reported less than <strong>3 h</strong> ago. Its
                  reading is the air right now. For the hours ahead it carries how far off the corrected forecast (below)
                  was when it reported, fading with an 8 h e-folding time and capped at 3× either way, and its range
                  widens from the station&apos;s toward the forecast&apos;s as it fades. It doesn&apos;t drop back to the
                  raw CAMS forecast after a measured hour, because that made a complex with a station next door look about
                  25% cleaner than an identical one without, just for having the station.
                </>,
              ],
              [
                'Modelled',
                <>
                  otherwise, and the baseline for every hour a station doesn&apos;t set, at every complex: the CAMS
                  forecast with PM2.5 and PM10 <strong>scaled ×1.25</strong>, because CAMS daily PM2.5 ran at a median
                  0.78× (Delhi), 0.79× (Hyderabad) and 0.81× (Patna) of ground stations in 2023–24. Applying the same
                  factor to PM10 is an assumption.
                </>,
              ],
              [
                'AQI',
                <>
                  CPCB-style, the larger of the PM2.5 and PM10 sub-indices, applied to hourly values (an hourly
                  NAQI-equivalent).
                </>,
              ],
              [
                'Confidence',
                <>
                  the nearest station that reported in the last 6 h, at any distance up to 100 km, is checked against the
                  forecast in three coarse bands (Good/Satisfactory, Moderate/Poor, Very Poor/Severe). <strong>High</strong>{' '}
                  when that station is within 25 km and in the same band; <strong>Medium</strong> when only one of those
                  holds; <strong>Low</strong> when neither does, or no station has reported. Central Delhi can be Medium
                  with a station next door: on the recorded night, ITO read Poor while CAMS said Very Poor.
                </>,
              ],
              [
                'Range',
                <>
                  log-space σ from the station&apos;s distance and report age (plus 0.2 for a low-cost sensor), or σ ≈ 0.5
                  for the forecast, growing with lead time. P20/P80 = estimate · e<sup>(∓0.84σ)</sup>, applied to PM2.5 and
                  PM10 before the AQI.
                </>,
              ],
              [
                'Decision',
                <>
                  judge every place and 2-hour window on P80, or P90 when confidence is Low. A shaky number can&apos;t make
                  a place look safe.
                </>,
              ],
              [
                'Advice',
                <>
                  CPCB bands on the decision value. Good/Satisfactory → Safe; Moderate → Caution; Poor → Caution for
                  adults at moderate effort, Unsafe for under-18s, asthmatics or hard effort (CPCB&apos;s health statement
                  for Poor: “breathing discomfort to most people on prolonged exposure”); Very Poor/Severe → Unsafe. The
                  session advice (under 1 h fine at Caution; longer practice with breaks, rotation, ~1 h of hard running,
                  walking instead of running) is adapted from US EPA/CDC, NYC DOHMH and Washington DOH school-sport
                  guidance, which use the US AQI. India has no official AQI-to-activity protocol.
                </>,
              ],
            ].map(([name, body], i) => (
              <li key={i} className="flex gap-4">
                <span className="font-display bg-foreground text-background flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base font-bold">
                  {i + 1}
                </span>
                <p className="pt-0.5">
                  <strong>{name}</strong>
                  {i < 2 ? ' ' : ': '}
                  {body}
                </p>
              </li>
            ))}
          </ol>
          <p className="border-[#e69f00] bg-[#e69f00]/10 rounded-r-lg border-l-4 px-4 py-3">
            <strong>The range widths are engineering priors, not published constants.</strong> The ×1.25 comes from a
            CAMS-vs-station comparison; the 25 km and 3 h cut-offs are product rules.
          </p>
        </Section>

        <Section id="coverage" kicker="Coverage" title="On the recorded night (19 Dec 2026, 11:31 PM IST)">
          <Table
            rows={[
              ['Live PM2.5 stations in India (reported in last 2 days)', '569'],
              ['Sports complexes with a station within 1.5 km / 5 km / 25 km', '13% / 45% / 67%'],
              ['Complexes rated Safe / Caution / Unsafe at the time', '330 / 1,634 / 568'],
              ['Complexes rated High / Medium / Low confidence', '764 / 1,325 / 443'],
            ].map(([k, v]) => [k, <span key={k} className="font-mono tabular-nums">{v}</span>])}
          />
          <p className="text-muted text-sm">
            The recording predates PM10 ingestion, so these AQIs come from PM2.5 alone. Re-record it with{' '}
            <Code>scripts/snapshot.mts</Code> to include PM10.
          </p>
        </Section>

        <Section id="architecture" kicker="Architecture" title="Serverless on AWS, inside the Free Tier">
          {/* Stacked on phones; from lg one row, left to right, with the AWS part boxed as a subgrid. */}
          <figure className="border-foreground/15 bg-surface rounded-xl border p-4 sm:p-5 lg:-mx-14">
            <div className="flex flex-col lg:grid lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr] lg:grid-rows-[auto_auto] lg:items-center">
              <div className="flex flex-col gap-2 lg:col-start-1 lg:row-[1/3] lg:self-end">
                <p className="text-muted font-mono text-[10px] font-semibold tracking-wider uppercase">Open data</p>
                <ArchNode aws={false} tag="API" title="OpenAQ v3" note="Indian PM2.5/PM10 stations and latest readings" />
                <ArchNode aws={false} tag="API" title="Open-Meteo · CAMS" note="Hourly forecast per 0.5° cell, every 3 h" />
              </div>
              <Flow label="pull" className="lg:col-start-2 lg:row-start-2 lg:mt-12 lg:self-start" />
              <div className="relative mt-2 flex flex-col rounded-xl border border-dashed border-[#e69f00]/60 bg-[#e69f00]/[0.04] p-3 pt-5 lg:col-[3/10] lg:row-[1/3] lg:mt-0 lg:grid lg:grid-cols-subgrid lg:grid-rows-subgrid lg:items-center">
                <span
                  className="bg-surface absolute -top-2 left-3 px-1.5 font-mono text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--ink-caution)' }}
                >
                  AWS · Amplify Gen 2
                </span>
                <div className="lg:col-start-1 lg:row-start-1">
                  <ArchNode tag="EventBridge" title="Schedule" note="Every 30 minutes" />
                  <Flow label="triggers" down />
                </div>
                <div className="lg:col-start-1 lg:row-start-2 lg:self-start">
                  <ArchNode tag="Lambda" title="ingest" className="lg:min-h-28" note="Pulls stations, readings and forecasts" />
                </div>
                <Flow label="write" className="lg:col-start-2 lg:row-start-2 lg:mt-12 lg:self-start" />
                <div className="lg:col-start-3 lg:row-start-2 lg:self-start">
                  <ArchNode tag="DynamoDB" title="ClearAir table" className="lg:min-h-28" note="Gzipped snapshots and station readings" />
                </div>
                <Flow label="read" className="lg:col-start-4 lg:row-start-2 lg:mt-12 lg:self-start" />
                <div className="lg:col-start-5 lg:row-start-2 lg:self-start">
                  <ArchNode tag="Lambda · URL" title="recommend" className="lg:min-h-28" note="Scores the map or a chosen point" />
                </div>
                <Flow label="JSON" className="lg:col-start-6 lg:row-start-2 lg:mt-12 lg:self-start" />
                <div className="lg:col-start-7 lg:row-start-2 lg:self-start">
                  <ArchNode tag="Amplify Hosting" title="Next.js + Leaflet" className="lg:min-h-28" note={<>Calls <span className="whitespace-nowrap font-mono text-[11px]">?view=map</span> or <span className="whitespace-nowrap font-mono text-[11px]">?lat=&amp;lon=</span></>} />
                </div>
              </div>
            </div>
            <figcaption className="text-muted mt-4 text-xs">
              Arrows follow the data, from open sources to the map on your screen.
            </figcaption>
          </figure>

          <Table
            head={['AWS service', 'Role']}
            rows={[
              ['Amazon EventBridge', <>30-minute schedule that triggers ingestion (defined with Amplify Gen 2 <Code>schedule</Code>)</>],
              [
                'AWS Lambda',
                <>
                  <Code>ingest</Code> pulls OpenAQ + Open-Meteo and writes snapshots; <Code>recommend</Code> scores all
                  complexes (map) or a chosen point (near-me) behind a Function URL
                </>,
              ],
              [
                'Amazon DynamoDB',
                <>
                  One table: <Code>SNAPSHOT/LATEST</Code> and timestamped snapshots (gzip, ~70 KB, 3-day TTL, for replay
                  and as-of queries), per-station readings keyed on the station&apos;s own timestamp (7-day TTL)
                </>,
              ],
              ['AWS Amplify (Gen 2 + Hosting)', 'Infrastructure as code for all of the above, plus CI/CD and hosting for the frontend'],
            ].map(([k, v]) => [<strong key="k">{k}</strong>, v])}
          />

          <h3 className="font-display pt-2 text-xl font-bold">Design notes</h3>
          <ul className="list-disc space-y-2.5 pl-5">
            <li>
              <strong>Few API calls for the whole country.</strong> One OpenAQ <Code>/locations?iso=IN</Code> call lists
              the stations. OpenAQ&apos;s per-parameter <Code>latest</Code> endpoint ignores country filters, so ingest
              pages through it (~22 calls for PM2.5, ~14 for PM10, one after the other to stay under OpenAQ&apos;s 60/min)
              and keeps India&apos;s sensors. A station&apos;s PM2.5 and PM10 form one reading only when measured within
              an hour of each other. That&apos;s far fewer than one call per station.
            </li>
            <li>
              <strong>Forecasts only where the complexes are.</strong> Forecasts are fetched only for the 437 grid cells
              that hold a sports complex, and only every 3 hours (CAMS itself updates twice a day). This keeps Open-Meteo
              well under its free daily limit. A point the user picks outside those cells gets its cell fetched on demand.
            </li>
            <li>
              <strong>Freshness comes from the station.</strong> It always uses the station&apos;s own{' '}
              <Code>observedAt</Code>, never the time we fetched it. A station that stops reporting writes no new
              readings, so its gap is visible.
            </li>
            <li>
              <strong>The map stays cheap.</strong> The map response (~2,500 complexes) is memoised per snapshot and
              gzipped in transit. A bucketed station index keeps scoring every complex under a couple of seconds.
            </li>
          </ul>
        </Section>

        <Section id="data" kicker="Data sources" title="Where the numbers come from">
          <ul className="list-disc space-y-2.5 pl-5">
            <li>
              <strong>OpenAQ v3</strong> (<A href="https://openaq.org">openaq.org</A>): station locations and latest PM2.5
              and PM10, aggregating CPCB/SPCB monitors and other providers.
            </li>
            <li>
              <strong>Open-Meteo Air Quality API</strong>: hourly PM2.5 and PM10 forecast from the Copernicus Atmosphere
              Monitoring Service (CAMS), CC BY 4.0. Non-commercial use.
            </li>
            <li>
              <strong>OpenStreetMap</strong> via Overpass: named <Code>leisure=stadium</Code> and{' '}
              <Code>leisure=sports_centre</Code> features in India, built once by <Code>scripts/build-complexes.mts</Code>{' '}
              into <Code>data/complexes.json</Code>. © OpenStreetMap contributors, ODbL. Map tiles © OpenStreetMap.
            </li>
            <li>
              <strong>Boundaries of India</strong> as per the Survey of India (all of Jammu &amp; Kashmir and Ladakh,
              including PoK, Gilgit-Baltistan and Aksai Chin, and Arunachal Pradesh), drawn onto the OpenStreetMap tiles by{' '}
              <A href="https://github.com/ramSeraph/india_boundary_corrector">india_boundary_corrector</A> (Unlicense). Its
              PMTiles data is copied into <Code>public/</Code> by <Code>npm run boundary-data</Code>, which runs before{' '}
              <Code>dev</Code> and <Code>build</Code>.
            </li>
          </ul>
        </Section>

        <Section id="status" kicker="Built vs not built" title="What’s done, and what’s next">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="border-foreground/12 bg-surface rounded-xl border p-4">
              <p className="font-mono text-[11px] font-semibold tracking-wider uppercase" style={{ color: 'var(--ink-go)' }}>
                ✓ Built
              </p>
              <ul className="mt-2 space-y-1.5 text-[15px]">
                {[
                  'Scheduled all-India ingestion into DynamoDB',
                  'Station-first estimate (nearest fresh station, else CAMS ×1.25) with ranges, at any point in India',
                  'Safety map of 2,532 sports complexes',
                  'Use-my-location and tap-anywhere checks',
                  'Best window today, P80/P90 ranking, tie detection, restriction override',
                  'Provenance, freshness, and evidence table per complex',
                  'Replay of a recorded all-India smog night',
                  'Profile-aware verdicts and session advice (under-18s / asthma, hard effort)',
                  '“How sure are we?” layer, colour-blind-safe palettes, tap-friendly details, share button',
                  'Unit tests for scoring, geo index, responses, and profile rules',
                ].map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
            <div className="border-foreground/12 bg-surface rounded-xl border p-4">
              <p className="text-muted font-mono text-[11px] font-semibold tracking-wider uppercase">○ Not built (yet)</p>
              <ul className="text-muted mt-2 space-y-1.5 text-[15px]">
                {[
                  'Alerts when a nearby complex turns Safe (SNS)',
                  'Leave-one-station-out tuning of the range widths',
                  'Individual pitches/grounds (OSM leisure=pitch, hundreds of thousands)',
                  'Per-station history sparkline',
                  'Official 24-hour NAQI (we show an hourly equivalent)',
                  'Automatic GRAP stage feed',
                  'Hindi and regional languages',
                ].map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          </div>
        </Section>

        <Section id="limits" kicker="Known limits" title="What to keep in mind">
          <ul className="list-disc space-y-2.5 pl-5">
            <li>
              CAMS runs at ~45 km, so nearby places share one forecast; only stations differentiate them. Seven of
              India’s million-plus cities (e.g. Ranchi, Madurai, Jamshedpur) had no live station within 25 km of the
              centre on the recorded night, so they run on the corrected forecast (Ranchi at Low confidence, with no
              station reporting within 100 km).
            </li>
            <li>
              A station&apos;s influence on later hours (8 h e-folding, 3× cap) is an engineering prior, not fitted.
              Complexes in one grid cell with similar evidence share a forecast, so they often tie on the best window; the
              app reports these as too close to call (overlapping ranges with close pessimistic or central values) and
              picks on data quality.
            </li>
            <li>
              The ×1.25 CAMS correction was validated on daily PM2.5 in three cities. Using it for hourly values, for
              PM10, and across all of India is an extrapolation.
            </li>
            <li>OSM coverage of sports facilities is uneven, and names and locations are only as good as the map.</li>
            <li>
              “Safe” is the CPCB band of a pessimistic hourly estimate (hourly NAQI-equivalent), not the official AQI and
              not medical advice.
            </li>
            <li>OpenAQ “latest” is the last value in a sensor&apos;s series, not necessarily the most recently ingested.</li>
          </ul>
        </Section>

        <Section id="run" kicker="Run it" title="Run it yourself">
          <pre className="bg-board text-board-ink overflow-x-auto rounded-xl p-4 font-mono text-[13px] leading-relaxed">
            {`npm install
npm test                                   # scoring, geo and response tests
npm run dev                                # without an API it runs on the recorded fixture in the browser
npx ampx sandbox secret set OPENAQ_API_KEY # once
npx ampx sandbox                           # deploys backend, writes amplify_outputs.json`}
          </pre>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <Code>OPENAQ_API_KEY=... npx tsx scripts/snapshot.mts [out.json]</Code> takes a live all-India snapshot,
              prints how the complexes come out, and can save it as the replay fixture.
            </li>
            <li>
              <Code>npx tsx scripts/build-complexes.mts</Code> rebuilds <Code>data/complexes.json</Code> from Overpass.
            </li>
          </ul>
          <h3 className="font-display pt-2 text-xl font-bold">Cost</h3>
          <p>
            Runs within the AWS Free Tier: ~1,450 scheduled ingest runs/month, small gzipped items in DynamoDB, on-request
            scoring, static hosting.
          </p>
        </Section>

        <footer className="border-foreground/10 text-muted mt-10 flex flex-wrap items-center justify-between gap-3 border-t pt-6 font-mono text-[11px] tracking-wider uppercase">
          <span>Not medical advice</span>
          <Link href="/" className="text-foreground hover:underline">
            ← Back to the map
          </Link>
        </footer>
      </div>
    </main>
  );
}
