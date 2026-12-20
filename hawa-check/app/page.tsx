'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ApiResponse, MapResponse } from '@/amplify/functions/shared/response';
import { DEFAULT_PROFILE, strict, verdict, type Action, type Profile } from '@/amplify/functions/shared/naqi';
import { inIndia } from '@/amplify/functions/shared/india';
import { Complexes, DayStrip, HereCard, Kicker, Method, RainCard, RecommendationCard, SAFETY, stamp } from './components/Planner';
import { Wordmark } from './components/Logo';
import MapCard from './components/MapCard';
import SearchBox from './components/SearchBox';
import { MascotStage, line, moodFor } from './components/Mascot';
import { fetchMap, fetchNear, type Mode } from './lib/api';
import { fetchRain, wetSoon, type SpotRain } from './lib/rain';

// Leaflet needs `window`; the site is a static export, so load the map client-side only.
const SafetyMap = dynamic(() => import('./components/SafetyMap'), {
  ssr: false,
  loading: () => <div className="bg-border/40 h-full w-full animate-pulse" />,
});

const NEAR_RADIUS_KM = 25;

/** AQI at which the page haze is at its thickest. */
const HAZE_FULL_AQI = 400;

interface Point {
  lat: number;
  lon: number;
}

// The hash holds the spot and who is playing: `#28.6286,77.241&for=u18&effort=hard`.
// Old links with just `#lat,lon` still work.
function readHash(): { point: Point | null; profile: Profile } {
  const [head, ...rest] = window.location.hash.slice(1).split('&');
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(head);
  const q = new URLSearchParams(m ? rest.join('&') : window.location.hash.slice(1));
  return {
    point: m ? { lat: Number(m[1]), lon: Number(m[2]) } : null,
    profile: {
      group: q.get('for') === 'u18' ? 'sensitive' : 'adults',
      effort: q.get('effort') === 'hard' ? 'hard' : 'moderate',
    },
  };
}

function writeHash(point: Point | null, profile: Profile) {
  const parts = [
    point && `${point.lat},${point.lon}`,
    profile.group === 'sensitive' && 'for=u18',
    profile.effort === 'hard' && 'effort=hard',
  ].filter(Boolean);
  window.history.replaceState(null, '', parts.length ? `#${parts.join('&')}` : window.location.pathname + window.location.search);
}

const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

export default function Home() {
  const [mode, setMode] = useState<Mode>('live');
  const [suspended, setSuspended] = useState(false);
  const [map, setMap] = useState<MapResponse | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [point, setPoint] = useState<Point | null>(null);
  const [near, setNear] = useState<ApiResponse | null>(null);
  const [nearError, setNearError] = useState<string | null>(null);
  const [loadingNear, setLoadingNear] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);

  const pick = useCallback((lat: number, lon: number) => {
    if (!inIndia(lat, lon)) {
      setMessage('That spot is outside India. Pick a point inside the country.');
      return;
    }
    setMessage(null);
    const p = { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 };
    setPoint(p);
  }, []);

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setMessage('Location is not available in this browser. Tap anywhere on the map instead.');
      return;
    }
    setMessage('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => pick(pos.coords.latitude, pos.coords.longitude),
      (err) =>
        setMessage(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied. Tap anywhere on the map instead.'
            : 'Could not get your location. Tap anywhere on the map instead.',
        ),
      { timeout: 10_000, maximumAge: 300_000 },
    );
  };

  const [hashRead, setHashRead] = useState(false);
  useEffect(() => {
    const h = readHash();
    if (h.point) setPoint(h.point);
    setProfile(h.profile);
    setHashRead(true);
  }, []);
  useEffect(() => {
    if (hashRead) writeHash(point, profile);
  }, [hashRead, point, profile]);

  useEffect(() => {
    let live = true;
    setMapError(null);
    fetchMap({ mode, suspended })
      .then((m) => live && setMap(m))
      .catch((e) => live && setMapError((e as Error).message));
    return () => {
      live = false;
    };
  }, [mode, suspended]);

  useEffect(() => {
    if (!point) return;
    let live = true;
    setLoadingNear(true);
    setNearError(null);
    fetchNear(point.lat, point.lon, { mode, suspended })
      .then((r) => live && setNear(r))
      .catch((e) => live && setNearError((e as Error).message))
      .finally(() => live && setLoadingNear(false));
    return () => {
      live = false;
    };
  }, [point, mode, suspended]);

  // Rain at the spot and each ground around it, for the same hours as the air data.
  const [rain, setRain] = useState<SpotRain | null>(null);
  const [rainFailed, setRainFailed] = useState(false);
  useEffect(() => {
    if (!near) return;
    const ctl = new AbortController();
    setRain(null);
    setRainFailed(false);
    fetchRain([near.point, ...near.complexes], near.snapshotAt, 36, ctl.signal)
      .then(([here, ...grounds]) => setRain({ here, grounds: new Map(near.complexes.map((c, i) => [c.id, grounds[i] ?? []])) }))
      .catch((e) => (e as Error).name !== 'AbortError' && setRainFailed(true));
    return () => ctl.abort();
  }, [near]);

  const nearby = useMemo(() => new Set(near?.complexes.map((c) => c.id) ?? []), [near]);
  const counts = useMemo(() => {
    const n: Record<Action, number> = { Go: 0, Caution: 0, Indoors: 0 };
    for (const c of map?.complexes ?? []) if (c.now) n[verdict(c.now.value, profile, map!.suspended)]++;
    return n;
  }, [map, profile]);
  const hereAction = near?.here.now ? verdict(near.here.now.value, profile, near.suspended) : undefined;

  // The page hazes with the air: the chosen spot's AQI, else the national median.
  const nationalMedian = useMemo(() => median((map?.complexes ?? []).flatMap((c) => (c.now ? [c.now.value] : []))), [map]);
  // Pawan wears the chosen spot's verdict, else the national median's.
  const nationalAction = nationalMedian === undefined || !map ? undefined : verdict(nationalMedian, profile, map.suspended);
  const wet = !!(point && near && rain && wetSoon(rain.here, near.snapshotAt));
  const mood = moodFor(point ? hereAction : nationalAction, wet);
  const say = !point
    ? line('neutral')
    : near && !near.here.now
      ? 'Yahan ki hawa ka data nahi mila.'
      : line(mood, !!near?.suspended);

  const haze = useMemo(() => {
    const v = point && near?.here.now ? near.here.now.est : nationalMedian;
    return v === undefined ? 0 : Math.min(1, Math.max(0, v / HAZE_FULL_AQI));
  }, [point, near, nationalMedian]);

  return (
    <main
      className="atmosphere min-h-screen lg:grid lg:h-screen lg:grid-cols-[minmax(0,1fr)_540px]"
      style={{ '--haze': haze } as React.CSSProperties}
    >
      <div className="flex flex-col px-3 pt-4 lg:h-screen lg:px-10 lg:pt-8">
        <Masthead className="mb-3 lg:hidden" />
        <div className="h-[58vh] lg:h-auto lg:min-h-0 lg:flex-1">
          <MapCard
            tint={point ? hereAction : undefined}
            status={
              point && hereAction
                ? `${SAFETY[hereAction].label} here now${near?.here.now ? ` · likely AQI ${Math.round(near.here.now.est)}` : ''}`
                : `${map?.mode === 'replay' ? 'Replay · smog night' : 'Live hawa'} · ${(map?.complexes.length ?? 0).toLocaleString('en-IN')} grounds across India`
            }
          >
            <SafetyMap
              complexes={map?.complexes ?? []}
              stations={map?.stations ?? []}
              point={point}
              radiusKm={near?.radiusKm ?? NEAR_RADIUS_KM}
              nearby={nearby}
              profile={profile}
              suspended={map?.suspended ?? false}
              onPick={pick}
            />
          </MapCard>
        </div>
        <MapLegend />
      </div>

      <aside className="px-4 pt-5 pb-16 lg:overflow-y-auto lg:px-8 lg:pt-7">
        <Masthead className="hidden lg:block" />

        <MascotStage mood={mood} say={say} className="lg:mt-5" />

        <SearchBox
          complexes={map?.complexes ?? []}
          profile={profile}
          suspended={map?.suspended ?? false}
          point={point}
          onPick={pick}
          className="mt-4"
        />

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button
            onClick={locate}
            className="bg-foreground text-background group inline-flex items-center gap-2 rounded-full py-2.5 pr-5 pl-3 font-mono text-xs font-semibold tracking-widest uppercase transition-transform active:scale-95"
          >
            <span className="bg-background inline-block h-2.5 w-2.5 rounded-full group-hover:animate-ping" />
            Use my location
          </button>
          <span className="font-display text-muted text-base">or tap anywhere on the map</span>
        </div>
        {message && <p className="mt-2 font-mono text-xs">{message}</p>}

        <Settings
          profile={profile}
          setProfile={setProfile}
          mode={mode}
          setMode={setMode}
          suspended={suspended}
          setSuspended={setSuspended}
          stamp={map && (
            <span title={map.note}>
              {map.mode === 'replay' ? 'Recorded ' : 'Data as of '}
              <span className="text-foreground">{stamp(map.snapshotAt)}</span> IST
            </span>
          )}
        />

        {mapError && <p className="mt-4 rounded-sm border-2 border-red-700 p-3 font-mono text-xs">Could not load the map: {mapError}</p>}

        {!point && map && <Nationwide counts={counts} />}

        {point && (
          <div className={`mt-8 transition-opacity ${loadingNear ? 'opacity-50' : ''}`}>
            {nearError && <p className="rounded-sm border-2 border-red-700 p-3 font-mono text-xs">Could not check this spot: {nearError}</p>}
            {!near && loadingNear && <p className="font-display text-muted text-3xl">Checking the hawa…</p>}
            {near && (
              <>
                <HereCard data={near} profile={profile} />
                <RainCard hours={rain?.here ?? null} nowIso={near.snapshotAt} failed={rainFailed} />
                <RecommendationCard data={near} profile={profile} rain={rain} />
                <DayStrip data={near} profile={profile} />
                <Complexes
                  data={near}
                  profile={profile}
                  rain={rain}
                  onSelect={(id) => {
                    const c = near.complexes.find((x) => x.id === id);
                    if (c) pick(c.lat, c.lon);
                  }}
                />
                <Method data={near} />
              </>
            )}
          </div>
        )}
      </aside>
    </main>
  );
}

function Masthead({ className = '' }: { className?: string }) {
  return (
    <header className={className}>
      <h1 className="font-display text-[clamp(2.2rem,4.5vw,3.1rem)] leading-none font-extrabold tracking-tight">
        <Wordmark />
      </h1>
      <p className="mt-1 leading-snug">
        <span className="font-display text-lg font-semibold">Khelna hai? Pehle hawa check karo.</span>{' '}
        <span className="text-muted text-sm whitespace-nowrap">Check the air before you play.</span>
      </p>
    </header>
  );
}

/** India-wide share of grounds fit to play, before a spot is picked. */
function Nationwide({ counts }: { counts: Record<Action, number> }) {
  const total = counts.Go + counts.Caution + counts.Indoors;
  if (!total) return null;
  const share = (a: Action) => (counts[a] / total) * 100;
  return (
    <section className="mt-8">
      <Kicker>Right now across India</Kicker>
      <p className="font-display mt-2 text-[2.4rem] leading-[1.05] font-bold tracking-tight">
        <span style={{ color: SAFETY.Go.ink }}>
          {Math.round(share('Go'))}%
        </span>{' '}
        of {total.toLocaleString('en-IN')} sports grounds are fit for a full session.{' '}
        <span className="text-muted">
          {Math.round(share('Indoors'))}% should{' '}
          <span style={{ color: SAFETY.Indoors.ink }}>
            stay in.
          </span>
        </span>
      </p>
      <div className="mt-5 flex h-4 overflow-hidden rounded-sm" role="img" aria-label="Share of grounds by rating">
        {(['Go', 'Caution', 'Indoors'] as const).map((a) => (
          <div key={a} style={{ width: `${share(a)}%`, background: SAFETY[a].color }} />
        ))}
      </div>
      <div className="mt-2 grid grid-cols-3 font-mono text-[11px] tracking-wide uppercase">
        {(['Go', 'Caution', 'Indoors'] as const).map((a) => (
          <div key={a}>
            <div className="text-lg font-medium tabular-nums">{counts[a].toLocaleString('en-IN')}</div>
            <div className="text-muted">{SAFETY[a].label}</div>
          </div>
        ))}
      </div>
      <p className="text-muted mt-6 max-w-prose text-sm leading-relaxed">
        Each dot on the map is a stadium or sports centre. Faded dots have no fresh station nearby, so their rating
        leans on the regional forecast and errs on the cautious side. The page turns hazier as the air gets worse. Pick
        a spot to see the complexes around it, the best time to play today, and the station reports behind each answer.
      </p>
    </section>
  );
}

/**
 * Everything that changes the answer, in one compact panel: who is playing
 * (children, asthmatics and hard running get a stricter verdict), which data,
 * and whether a local order has stopped outdoor play.
 */
function Settings(props: {
  profile: Profile;
  setProfile: (p: Profile) => void;
  mode: Mode;
  setMode: (m: Mode) => void;
  suspended: boolean;
  setSuspended: (b: boolean) => void;
  stamp: React.ReactNode;
}) {
  const { profile, setProfile } = props;
  const seg = (on: boolean) => `px-2.5 py-1 ${on ? 'bg-foreground text-background' : 'hover:bg-foreground/10'}`;
  const group = 'border-foreground/70 inline-flex overflow-hidden rounded-md border';
  return (
    <div className="border-foreground/15 mt-4 space-y-2.5 rounded-xl border p-3 font-mono text-[10.5px] tracking-wider uppercase">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <span className="text-muted w-full sm:w-auto">Who&apos;s playing</span>
        <div className={group} role="group" aria-label="Who's playing">
          {(
            [
              ['adults', 'Adults'],
              ['sensitive', 'Under-18s / asthma'],
            ] as const
          ).map(([g, label]) => (
            <button key={g} onClick={() => setProfile({ ...profile, group: g })} className={seg(profile.group === g)} aria-pressed={profile.group === g}>
              {label}
            </button>
          ))}
        </div>
        <div className={group} role="group" aria-label="Effort">
          {(
            [
              ['moderate', 'Moderate', 'Cricket, volleyball, table tennis'],
              ['hard', 'Hard effort', 'Football, running, basketball, tennis'],
            ] as const
          ).map(([e, label, sports]) => (
            <button
              key={e}
              onClick={() => setProfile({ ...profile, effort: e })}
              className={seg(profile.effort === e)}
              aria-pressed={profile.effort === e}
              title={sports}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {strict(profile) && <p className="text-[11px] normal-case tracking-normal">Stricter for this group: Poor air counts as Unsafe.</p>}
      <div className="border-foreground/10 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-2.5">
        <div className={group} role="group" aria-label="Data">
          {(['live', 'replay'] as const).map((m) => (
            <button key={m} onClick={() => props.setMode(m)} className={seg(props.mode === m)} aria-pressed={props.mode === m}>
              {m === 'live' ? '● Live' : '↺ Smog night'}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-1.5" title="Outdoor play restricted by a local order, e.g. GRAP in Delhi-NCR">
          <input
            type="checkbox"
            checked={props.suspended}
            onChange={(e) => props.setSuspended(e.target.checked)}
            className="h-3.5 w-3.5 accent-red-700"
          />
          <span className={props.suspended ? 'text-red-700' : 'text-muted'}>GRAP / local order</span>
        </label>
        {props.stamp && <span className="text-muted ml-auto normal-case tracking-normal">{props.stamp}</span>}
      </div>
    </div>
  );
}

function MapLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 pt-3 pb-4 font-mono text-[10px] tracking-wider uppercase lg:pb-6 lg:text-[11px]">
      {(['Go', 'Caution', 'Indoors'] as const).map((a) => (
        <span key={a} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SAFETY[a].color }} />
          {SAFETY[a].label} now
        </span>
      ))}
      <span className="text-muted">Faded = less certain · ○ = station</span>
      <span className="ml-auto flex gap-4">
        <Link href="/demo" className="text-foreground underline-offset-4 hover:underline">
          About &amp; demo →
        </Link>
        <span className="text-muted hidden sm:inline">Not medical advice</span>
      </span>
    </div>
  );
}
