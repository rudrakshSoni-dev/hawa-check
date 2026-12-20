'use client';

import { useState } from 'react';
import type { ApiResponse } from '@/amplify/functions/shared/response';
import type { Evidence, Freshness, Level, WindowOption } from '@/amplify/functions/shared/score';
import type { Action, Profile } from '@/amplify/functions/shared/naqi';
import { AQI_BANDS, advice, categoryColor, stayInAbove, verdict } from '@/amplify/functions/shared/naqi';
import { RAIN_LIKELY, chanceOver, hoursBetween, outlook, type RainHour, type SpotRain } from '@/app/lib/rain';

const IST = { timeZone: 'Asia/Kolkata' } as const;
export const hourLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { ...IST, hour: 'numeric', hour12: true }).replace(' ', '').toLowerCase();
export const stamp = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { ...IST, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const istDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', IST);
export const dayWord = (iso: string, nowIso: string) => (istDate(iso) === istDate(nowIso) ? 'Today' : 'Tomorrow');

/**
 * What each action means on the map: the CPCB band of the pessimistic estimate.
 * `ink` is a text-safe shade of `color`; `verdict` is the one-word answer.
 * Bluish green, amber and maroon differ in lightness as well as hue, so they
 * stay apart under red-green colour blindness.
 */
export const SAFETY: Record<Action, { label: string; verdict: string; color: string; ink: string; style: string }> = {
  Go: { label: 'Safe', verdict: 'Game on.', color: '#007f68', ink: 'var(--ink-go)', style: 'bg-[#007f68] text-white' },
  Caution: { label: 'Caution', verdict: 'Ease off.', color: '#e69f00', ink: 'var(--ink-caution)', style: 'bg-[#e69f00] text-black' },
  Indoors: { label: 'Unsafe', verdict: 'Stay in.', color: '#6e1230', ink: 'var(--ink-unsafe)', style: 'bg-[#6e1230] text-white' },
};

/** "How sure are we?" and similar: detail one tap below a plain verdict. */
function More({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group mt-3">
      <summary className="cursor-pointer list-none font-mono text-[11px] tracking-wider uppercase underline-offset-4 hover:underline">
        <span className="group-open:hidden">+ </span>
        <span className="hidden group-open:inline">− </span>
        {label}
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

function AdviceBlock({ action, profile }: { action: Action; profile: Profile }) {
  const a = advice(action, profile);
  return (
    <div className="mt-3 text-sm leading-relaxed">
      <p className="font-medium">{a.line}</p>
      {a.notes.length > 0 && (
        <ul className="text-muted mt-1 list-disc pl-4">
          {a.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

const LEVEL_STYLE: Record<Level, string> = {
  High: 'border-green-700 text-green-800 dark:text-green-300',
  Medium: 'border-amber-600 text-amber-800 dark:text-amber-300',
  Low: 'border-red-700 text-red-800 dark:text-red-300',
};

const FRESH_STYLE: Record<Freshness, string> = {
  Live: 'bg-green-700 text-white',
  Recent: 'bg-lime-600 text-white',
  Stale: 'bg-amber-500 text-black',
  Old: 'bg-zinc-400 text-black dark:bg-zinc-600 dark:text-white',
};

export const LEVEL_OPACITY: Record<Level, number> = { High: 1, Medium: 0.75, Low: 0.5 };

const km = (d: number) => (d < 10 ? `${d.toFixed(1)} km` : `${Math.round(d)} km`);

/** Small mono caption used as the kicker above each section. */
export function Kicker({ children }: { children: React.ReactNode }) {
  return <p className="text-muted font-mono text-[11px] tracking-[0.18em] uppercase">{children}</p>;
}

export function SafetyBadge({ action }: { action: Action }) {
  return (
    <span className={`rounded-sm px-2 py-0.5 font-mono text-xs font-semibold tracking-wider uppercase ${SAFETY[action].style}`}>
      {SAFETY[action].label}
    </span>
  );
}

export function ConfidenceBadge({ level }: { level: Level }) {
  return (
    <span className={`rounded-sm border px-1.5 py-0.5 font-mono text-[11px] tracking-wider uppercase ${LEVEL_STYLE[level]}`}>
      {level} confidence
    </span>
  );
}

/** How is the air at the chosen point right now? One word, set large. */
export function HereCard({ data, profile }: { data: ApiResponse; profile: Profile }) {
  const h = data.here;
  const s = h.now;
  const act = s && verdict(s.value, profile, data.suspended);
  return (
    <section className="relative">
      <Kicker>Hawa here · {stamp(data.snapshotAt)}</Kicker>
      {s && act ? (
        <>
          <p
            className="font-display mt-1 text-[clamp(4rem,10vw,6.75rem)] leading-[0.9] font-extrabold tracking-tight"
            style={{ color: SAFETY[act].ink }}
          >
            {SAFETY[act].verdict}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-5xl leading-none font-medium tabular-nums">{Math.round(s.est)}</span>
              <span className="text-muted font-mono text-[11px] tracking-wider uppercase">likely AQI</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SafetyBadge action={act} />
              {!data.suspended && <ConfidenceBadge level={h.confidence.level} />}
            </div>
          </div>
          {!data.suspended && <AdviceBlock action={act} profile={profile} />}
          <More label="How sure are we?">
            <RangeTape lo={s.p20} hi={s.p80} est={s.est} />
            <p className="text-sm leading-relaxed">
              Hourly NAQI-equivalent{h.source === 'modelled' ? ' from the corrected forecast' : ' from the station, fading into the corrected forecast'}, plausible{' '}
              {Math.round(s.p20)}–{Math.round(s.p80)}. Planning for <b>{s.category}</b>, the cautious end of that range.
            </p>
            <p className="text-muted mt-1 text-sm">{h.provenance}</p>
            <p className="text-muted text-xs">
              {h.confidence.level} confidence: {h.confidence.reason}
            </p>
          </More>
        </>
      ) : (
        <p className="font-display mt-1 text-5xl font-bold">No forecast here.</p>
      )}
      {data.suspended && (
        <>
          <div
            aria-hidden
            className="pointer-events-none absolute top-6 right-0 rotate-[-9deg] rounded-sm border-4 border-red-700 px-3 py-1 font-mono text-sm font-bold tracking-widest text-red-700 uppercase opacity-85 mix-blend-multiply dark:mix-blend-normal"
          >
            Restricted by order
          </div>
          <p className="mt-2 text-sm">{advice('Indoors', profile).line} A legal order outranks any estimate.</p>
        </>
      )}
    </section>
  );
}

/** The plausible range drawn on the CPCB scale, like a thermometer laid on its side. */
function RangeTape({ lo, hi, est }: { lo: number; hi: number; est: number }) {
  const max = Math.max(500, hi * 1.05);
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div className="flex-1 pb-5">
      <div className="relative h-3">
        <div className="absolute inset-0 flex overflow-hidden rounded-full">
          {AQI_BANDS.map((b) => (
            <div key={b.category} style={{ width: pct(b.hi - b.lo), background: b.color, opacity: 0.3 }} />
          ))}
        </div>
        <div
          className="border-foreground absolute -top-1 h-5 rounded-sm border-2"
          style={{ left: pct(lo), width: `max(6px, calc(${pct(hi)} - ${pct(lo)}))` }}
        />
        <div className="bg-foreground absolute -top-2 h-7 w-[3px]" style={{ left: pct(est) }} />
      </div>
      <div className="text-muted relative mt-1 font-mono text-[10px]">
        <span className="absolute" style={{ left: pct(lo), transform: 'translateX(-50%)' }}>
          {Math.round(lo)}
        </span>
        <span className="absolute" style={{ left: pct(hi), transform: 'translateX(-50%)' }}>
          {Math.round(hi)}
        </span>
      </div>
    </div>
  );
}

/** The verdict as a message for the team group, with a link back to this spot and profile. */
function shareText(data: ApiResponse, profile: Profile, rain?: SpotRain | null): string {
  const best = data.best;
  const g = data.grounds.find((x) => x.ground.id === best?.groundId);
  let msg: string;
  if (data.suspended) msg = 'Outdoor play is restricted by local order (e.g. GRAP): stay indoors.';
  else if (!best || !g) msg = 'No sports complex with a forecast near this spot.';
  else {
    const act = verdict(best.decisionValue, profile, false);
    const when = `${dayWord(best.start, data.snapshotAt)} ${hourLabel(best.start)}–${hourLabel(best.end)}`;
    msg =
      act === 'Indoors'
        ? `No safe outdoor window nearby. Least bad: ${when} at ${g.ground.name}. ${advice(act, profile).line}`
        : `${SAFETY[act].label}: ${when} at ${g.ground.name} (${g.confidence.level.toLowerCase()} confidence). ${advice(act, profile).line}`;
  }
  const o = rain && outlook(rain.here, data.snapshotAt);
  if (o?.thunder) msg += ' Thunderstorm risk: stop play at the first thunder.';
  else if (o?.first) msg += ` Rain alert: ${o.first.prob}% chance from ${dayWord(o.first.time, data.snapshotAt).toLowerCase()} ${hourLabel(o.first.time)}.`;
  const who = profile.group === 'sensitive' ? 'under-18s / asthma' : 'adults';
  return `Hawa Check (${who}, ${profile.effort} effort): ${msg}`;
}

/** Put the link on the clipboard, falling back to a hidden textarea where the Clipboard API is missing. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/**
 * Send the verdict to the team: straight to WhatsApp, as a plain link, or through the
 * phone's own share sheet. The link is read when tapped, since the hash keeps the spot and profile.
 */
function ShareBar({ data, profile, rain }: { data: ApiResponse; profile: Profile; rain?: SpotRain | null }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  const pill =
    'inline-flex items-center gap-2 rounded-full border-2 px-4 py-1.5 font-mono text-[11px] font-semibold tracking-widest uppercase transition-colors';

  const whatsapp = () => {
    const text = `${shareText(data, profile, rain)} ${window.location.href}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };
  const link = async () => {
    setCopied(await copy(window.location.href));
    setTimeout(() => setCopied(null), 2000);
  };
  const more = () => navigator.share({ text: shareText(data, profile, rain), url: window.location.href }).catch(() => {});

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Share this spot">
      <span className="text-muted mr-1 font-mono text-[11px] tracking-widest uppercase">Share with the team</span>
      <button onClick={whatsapp} className={`${pill} border-[#1da851] bg-[#25d366] text-[#0b2e17] hover:bg-[#1ebe5a]`}>
        <svg aria-hidden viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor">
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.3Z" />
        </svg>
        WhatsApp
      </button>
      <button onClick={link} className={`${pill} border-foreground hover:bg-foreground hover:text-background`} aria-live="polite">
        {copied ? '✓ Link copied' : copied === false ? 'Copy failed' : '🔗 Copy link'}
      </button>
      {canShare && (
        <button onClick={more} className={`${pill} border-foreground/40 hover:border-foreground`}>
          ↗ More…
        </button>
      )}
    </div>
  );
}

export function RecommendationCard({ data, profile, rain }: { data: ApiResponse; profile: Profile; rain?: SpotRain | null }) {
  const best = data.best;
  const g = data.grounds.find((x) => x.ground.id === best?.groundId);
  const act = best ? verdict(best.decisionValue, profile, data.suspended) : 'Indoors';
  const slotRain = best && g && rain?.grounds.get(g.ground.id);
  const slotChance = slotRain ? chanceOver(hoursBetween(slotRain, best.start, best.end)) : undefined;
  if (!data.grounds.length) {
    return (
      <section className="border-foreground mt-10 border-t-2 pt-3">
        <p className="font-display text-2xl font-semibold">No sports complex is mapped in OpenStreetMap within 75 km of this spot.</p>
        <ShareBar data={data} profile={profile} rain={rain} />
      </section>
    );
  }
  return (
    <section className="border-foreground mt-10 border-t-2 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <Kicker>Best bet nearby</Kicker>
        <span className="ml-auto flex flex-wrap gap-2">
          <SafetyBadge action={act} />
          {data.tooCloseToCall && !data.suspended && (
            <span className="rounded-sm border border-dashed px-1.5 py-0.5 font-mono text-[11px] tracking-wider uppercase">
              Too close to call
            </span>
          )}
          {g && !data.suspended && <ConfidenceBadge level={g.confidence.level} />}
          {slotChance !== undefined && <RainChip chance={slotChance} label="rain in this slot" />}
        </span>
      </div>
      <h2 className="font-display mt-2 text-[2.2rem] leading-[1.05] font-bold tracking-tight">
        {data.suspended || !best || !g ? (
          data.headline
        ) : act === 'Indoors' ? (
          <>No safe outdoor window nearby.</>
        ) : (
          <>
            <span className="text-brand">
              {dayWord(best.start, data.snapshotAt)}, {hourLabel(best.start)}–{hourLabel(best.end)}
            </span>
            <span className="text-muted"> at </span>
            {g.ground.name}
          </>
        )}
      </h2>
      {act === 'Indoors' && best && g && !data.suspended && (
        <p className="font-display mt-2 text-xl font-semibold">
          Least bad: {dayWord(best.start, data.snapshotAt).toLowerCase()} {hourLabel(best.start)}–{hourLabel(best.end)} at{' '}
          {g.ground.name}
        </p>
      )}
      {best && g && !data.suspended && (
        <>
          <AdviceBlock action={act} profile={profile} />
          <More label="How sure are we?">
            <div className="grid gap-x-6 gap-y-2 text-sm leading-relaxed sm:grid-cols-2">
              <p>
                Likely <b>{best.likely}</b> (hourly NAQI-equivalent ~{Math.round(best.est)}), plausible range{' '}
                {Math.round(best.p20)}–{Math.round(best.p80)}.{' '}
                {best.category !== best.likely && <>Planning for <b>{best.category}</b> to be safe.</>}
              </p>
              <p className="text-muted">
                {g.confidence.level} confidence: {g.confidence.reason}.
                {data.tooCloseToCall && (
                  <>
                    {' '}
                    {data.tiedWith.length} other{data.tiedWith.length > 1 ? 's are' : ' is'} within the margin of error, so
                    pick by convenience; {g.ground.name} has the better data.
                  </>
                )}
              </p>
            </div>
          </More>
        </>
      )}
      <ShareBar data={data} profile={profile} rain={rain} />
    </section>
  );
}

const RAIN_INK = '#3d6fb3';

/** A rain chance as a small tag, filled in once rain is likely. */
function RainChip({ chance, label }: { chance: number; label: string }) {
  const likely = chance >= RAIN_LIKELY;
  return (
    <span
      className={`rounded-sm border px-1.5 py-0.5 font-mono text-[11px] tracking-wider uppercase ${likely ? 'border-transparent text-white' : ''}`}
      style={likely ? { background: RAIN_INK } : { borderColor: RAIN_INK, color: RAIN_INK }}
      title={`${chance}% chance of ${label}`}
    >
      ☔ {chance}%
    </span>
  );
}

/**
 * Rain at the chosen spot: an alert when rain or a thunderstorm is likely in the next day,
 * otherwise a quiet all-clear, and the chance of rain in each 2-hour slot ahead.
 */
export function RainCard({ hours, nowIso, failed }: { hours: RainHour[] | null; nowIso: string; failed: boolean }) {
  if (failed) return <p className="text-muted mt-6 font-mono text-xs">Rain forecast unavailable right now.</p>;
  if (!hours) return <p className="text-muted mt-6 font-mono text-xs">Checking for rain…</p>;
  const o = outlook(hours, nowIso);
  const from = Math.floor(Date.parse(nowIso) / 3_600_000) * 3_600_000;
  const slots = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(from + i * 2 * 3_600_000).toISOString();
    const end = new Date(from + (i + 1) * 2 * 3_600_000).toISOString();
    return { start, chance: chanceOver(hoursBetween(hours, start, end)) };
  });
  const when = (iso: string) => `${dayWord(iso, nowIso).toLowerCase()} ${hourLabel(iso)}`;

  return (
    <section
      role={o.alert ? 'alert' : undefined}
      className={`mt-8 rounded-xl border-2 p-4 ${o.alert ? '' : 'border-foreground/15'}`}
      style={o.alert ? { borderColor: RAIN_INK, background: `color-mix(in oklab, ${RAIN_INK}, transparent 88%)` } : undefined}
    >
      <Kicker>{o.alert ? 'Weather alert' : 'Rain check'} · next 24 h</Kicker>
      {o.alert ? (
        <>
          <p className="font-display mt-1 text-[1.9rem] leading-tight font-bold" style={{ color: 'var(--foreground)' }}>
            {o.thunder ? '⛈ Thunderstorm risk' : o.rainingNow ? '☔ Rain right now' : '☔ Rain likely'}
            {o.first && !o.rainingNow && <span className="text-muted font-semibold"> from {when(o.first.time)}</span>}
          </p>
          <p className="mt-1 text-sm">
            {o.peak && (
              <>
                Up to <b>{o.peak.prob}%</b> chance around {when(o.peak.time)}
              </>
            )}
            {o.totalMm >= 0.5 && <>, about {o.totalMm.toFixed(1)} mm in all</>}.{' '}
            {o.thunder
              ? 'Stop play at the first rumble of thunder or flash of lightning, and wait 30 minutes after the last before going back out.'
              : 'Wet grounds get slippery: check the pitch before you start, carry a dry change of kit, and keep an indoor backup.'}{' '}
            <span className="text-muted">Rain often washes some smog out of the air afterwards.</span>
          </p>
        </>
      ) : (
        <p className="font-display mt-1 text-xl font-semibold">
          🌤 Rain unlikely <span className="text-muted font-normal">· {o.now}% chance now, at most {o.peak?.prob ?? 0}% in the next day</span>
        </p>
      )}
      <div className="mt-4 overflow-x-auto pb-1">
        <div className="flex min-w-fit gap-[3px]" role="list" aria-label="Chance of rain in each 2-hour slot">
          {slots.map((s) => (
            <div key={s.start} role="listitem" className="min-w-8 flex-1 text-center font-mono text-[10px] leading-tight">
              <div className="relative h-10 overflow-hidden rounded-t-[3px] bg-foreground/5">
                <div
                  className="absolute inset-x-0 bottom-0"
                  style={{ height: `${Math.max(4, s.chance)}%`, background: RAIN_INK, opacity: 0.25 + (s.chance / 100) * 0.75 }}
                />
              </div>
              <div className="mt-1 tabular-nums font-medium">{s.chance}%</div>
              <div className="text-muted">{hourLabel(s.start)}</div>
            </div>
          ))}
        </div>
      </div>
      <p className="text-muted mt-2 text-[11px]">Chance of rain in each 2-hour slot. Forecast: Open-Meteo (open-meteo.com), CC BY 4.0.</p>
    </section>
  );
}

/** The day as a skyline of smog: taller column, worse air. Two rules mark where play stops being fine. */
export function DayStrip({ data, profile }: { data: ApiResponse; profile: Profile }) {
  const [picked, setPicked] = useState<string | null>(null);
  if (!data.windows.length) return null;
  const top = Math.max(320, ...data.windows.map((w) => w.decisionValue)) * 1.08;
  const y = (v: number) => `${(v / top) * 100}%`;
  const sel = data.windows.find((w) => w.start === picked) ?? data.windows.find((w) => w.start === data.best?.start) ?? data.windows[0];
  const selName = data.grounds.find((g) => g.ground.id === sel.groundId)?.ground.name;
  const selAct = verdict(sel.decisionValue, profile, data.suspended);
  return (
    <section className="mt-10">
      <Kicker>
        The day ahead · {dayWord(data.windows[0].start, data.snapshotAt).toLowerCase()} · 2-hour windows
      </Kicker>
      <p className="text-muted mt-1 text-xs">Best nearby complex per slot, planning AQI. Lower is better. Tap a slot.</p>
      <div className="mt-6 overflow-x-auto pb-1">
        <div className="min-w-fit">
          <div className="relative flex h-36 items-end gap-[3px]">
            {[
              { v: 100, label: 'play below' },
              { v: stayInAbove(profile), label: 'stay in above' },
            ].map((t) => (
              <div
                key={t.v}
                className="border-foreground/60 pointer-events-none absolute inset-x-0 z-10 border-t border-dashed"
                style={{ bottom: y(t.v) }}
              >
                <span className="bg-background/80 text-foreground absolute left-0 -top-4 rounded-sm px-1 font-mono text-[10px]">
                  {t.v} · {t.label}
                </span>
              </div>
            ))}
            {data.windows.map((w: WindowOption) => {
              const isBest = data.best?.start === w.start;
              const isSel = sel.start === w.start;
              return (
                <button
                  key={w.start}
                  onClick={() => setPicked(w.start)}
                  aria-pressed={isSel}
                  aria-label={`${hourLabel(w.start)}–${hourLabel(w.end)}: ${w.category}, planning AQI ${Math.round(w.decisionValue)}`}
                  className="relative min-w-9 flex-1 cursor-pointer rounded-t-[3px]"
                  style={{
                    height: `max(4px, ${y(w.decisionValue)})`,
                    background: categoryColor(w.decisionValue),
                    outline: isSel ? '2px solid var(--foreground)' : isBest ? '1px dashed var(--foreground)' : undefined,
                    outlineOffset: isSel || isBest ? 2 : undefined,
                  }}
                >
                  {isBest && (
                    <span className="bg-foreground text-background absolute -top-6 left-1/2 -translate-x-1/2 rounded-sm px-1 font-mono text-[10px] whitespace-nowrap">
                      best
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="border-foreground flex gap-[3px] border-t-2 pt-1 font-mono text-[10px] leading-tight">
            {data.windows.map((w) => (
              <div key={w.start} className="min-w-9 flex-1 text-center">
                <div>{hourLabel(w.start)}</div>
                <div className="text-muted tabular-nums">{Math.round(w.decisionValue)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-2 font-mono text-xs" aria-live="polite">
        <SafetyBadge action={selAct} />
        <span>
          {hourLabel(sel.start)}–{hourLabel(sel.end)} · {sel.category} · planning AQI {Math.round(sel.decisionValue)}
          {selName && <> · {selName}</>}
        </span>
      </p>
      <Legend />
    </section>
  );
}

function Legend() {
  return (
    <div className="text-muted mt-3 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] tracking-wide uppercase">
      {AQI_BANDS.map((b) => (
        <span key={b.category} className="flex items-center gap-1">
          <span className="inline-block h-2 w-4" style={{ background: b.color }} />
          {b.category}
        </span>
      ))}
    </div>
  );
}

/** Nearby complexes as a pitch report on a split-flap board. */
export function Complexes({
  data,
  profile,
  rain,
  onSelect,
}: {
  data: ApiResponse;
  profile: Profile;
  rain?: SpotRain | null;
  onSelect?: (id: string) => void;
}) {
  if (!data.grounds.length) return null;
  const start = data.best?.start;
  const meta = new Map(data.complexes.map((c) => [c.id, c]));
  const rows = data.grounds.map((g) => ({ g, opt: g.options.find((o) => o.start === start) }));
  // the chance of rain at each ground in the slot on the board (or the next two hours without one)
  const groundRain = (id: string) => {
    const hours = rain?.grounds.get(id);
    if (!hours) return undefined;
    const from = start ?? data.snapshotAt;
    const to = data.best?.end ?? new Date(Date.parse(from) + 2 * 3_600_000).toISOString();
    return `☔ ${chanceOver(hoursBetween(hours, from, to))}% rain`;
  };
  const max = Math.max(300, ...rows.map((r) => (r.opt?.p80 ?? 0) * 1.1));
  return (
    <section className="board mt-10 -mx-4 rounded-sm px-4 py-5 shadow-2xl lg:-mx-2 lg:px-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 pb-3">
        <h3 className="text-lg font-semibold tracking-[0.2em] uppercase">Pitch report</h3>
        <span className="text-board-dim text-[11px] tracking-wider uppercase">
          Nearby complexes{start ? ` · slot ${hourLabel(start)}–${hourLabel(data.best!.end)}` : ''}
        </span>
      </div>
      <p className="text-board-dim mt-2 text-[11px] leading-snug">
        Bars: plausible AQI range (20th–80th percentile). Wider and fainter means less certain.
      </p>
      <ol className="mt-2 divide-y divide-white/10">
        {rows.map(({ g, opt }, i) => {
          const m = meta.get(g.ground.id);
          return (
            <ComplexRow
              key={g.ground.id}
              index={i}
              g={g}
              opt={opt}
              max={max}
              isBest={g.ground.id === data.best?.groundId}
              act={opt && verdict(opt.decisionValue, profile, data.suspended)}
              subtitle={
                m &&
                [km(m.distanceKm), m.sport?.replace(/_/g, ' '), m.kind === 'stadium' ? 'stadium' : 'sports centre', groundRain(g.ground.id)]
                  .filter(Boolean)
                  .join(' · ')
              }
              onSelect={onSelect && (() => onSelect(g.ground.id))}
            />
          );
        })}
      </ol>
    </section>
  );
}

function ComplexRow({
  index,
  g,
  opt,
  max,
  isBest,
  act,
  subtitle,
  onSelect,
}: {
  index: number;
  g: ApiResponse['grounds'][number];
  opt?: WindowOption;
  max: number;
  isBest: boolean;
  act?: Action;
  subtitle?: string;
  onSelect?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const top = g.evidence.find((e) => e.used) ?? g.evidence[0];
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <li className="flip-in py-3" style={{ animationDelay: `${index * 60}ms` }}>
      <div className="flex items-start gap-3">
        <span className="text-board-dim w-5 pt-0.5 text-xs tabular-nums">{String(index + 1).padStart(2, '0')}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onSelect}
              className="text-left text-sm font-semibold tracking-wider uppercase hover:underline disabled:hover:no-underline"
              disabled={!onSelect}
            >
              {g.ground.name}
            </button>
            {isBest && <span className="flap text-[10px] font-bold tracking-widest">★ Best</span>}
          </div>
          {subtitle && <p className="text-board-dim text-[11px] tracking-wide uppercase">{subtitle}</p>}
        </div>
        {act && (
          <span className={`shrink-0 rounded-sm px-1.5 py-0.5 text-[11px] font-bold tracking-widest uppercase ${SAFETY[act].style}`}>
            {SAFETY[act].label}
          </span>
        )}
      </div>

      {opt && (
        <div className="mt-2 pl-8">
          <div className="relative h-2.5 rounded-sm bg-white/5">
            {AQI_BANDS.filter((b) => b.lo < max).map((b) => (
              <div
                key={b.category}
                className="absolute top-0 h-full opacity-20"
                style={{ left: pct(b.lo), width: `calc(${pct(Math.min(b.hi, max))} - ${pct(b.lo)})`, background: b.color }}
              />
            ))}
            <div
              className="absolute top-0 h-full rounded-sm"
              style={{
                left: pct(opt.p20),
                width: `calc(${pct(opt.p80)} - ${pct(opt.p20)})`,
                background: categoryColor(opt.est),
                opacity: LEVEL_OPACITY[g.confidence.level],
              }}
            />
            <div className="absolute -top-0.5 h-3.5 w-0.5 bg-white" style={{ left: pct(opt.est) }} />
          </div>
          <div className="text-board-dim mt-1 flex flex-wrap justify-between gap-x-3 text-[11px] tracking-wide uppercase">
            <span>
              AQI {Math.round(opt.p20)}–{Math.round(opt.p80)} · likely {opt.likely}
            </span>
            <span>
              {top && <>{top.freshness} · </>}
              {g.confidence.level} conf
            </span>
          </div>
        </div>
      )}

      <div className="pl-8">
        <p className="mt-2 font-sans text-xs text-white/75">{g.provenance}</p>
        {g.confidence.level !== 'High' && (
          <p className="text-board-dim font-sans text-[11px]">Why {g.confidence.level.toLowerCase()} confidence: {g.confidence.reason}</p>
        )}
        {g.evidence.length > 0 && (
          <button
            onClick={() => setOpen(!open)}
            className="mt-2 text-[11px] tracking-wider uppercase underline-offset-4 hover:underline"
            aria-expanded={open}
          >
            {open ? '− Hide' : '+ Show'} the {g.evidence.length} station reports
          </button>
        )}
        {open && <EvidenceTable evidence={g.evidence} />}
      </div>
    </li>
  );
}

export function FreshBadge({ f }: { f: Freshness }) {
  return <span className={`rounded-sm px-1 py-px text-[10px] font-semibold uppercase ${FRESH_STYLE[f]}`}>{f}</span>;
}

function EvidenceTable({ evidence }: { evidence: Evidence[] }) {
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-left text-[11px]">
        <thead className="text-board-dim uppercase">
          <tr>
            <th className="py-1 pr-2 font-medium">Station</th>
            <th className="py-1 pr-2 font-medium">Dist</th>
            <th className="py-1 pr-2 font-medium">Reported</th>
            <th className="py-1 pr-2 font-medium">AQI</th>
            <th className="py-1 pr-2 font-medium">PM2.5/10</th>
            <th className="py-1 font-medium">Use</th>
          </tr>
        </thead>
        <tbody className="text-white/85">
          {evidence.slice(0, 8).map((e) => (
            <tr key={e.stationId} className={`border-t border-white/10 ${e.used ? '' : 'opacity-50'}`}>
              <td className="py-1 pr-2">
                {e.name}
                {e.kind === 'lowcost' && <span className="text-board-dim"> (low-cost)</span>}
              </td>
              <td className="py-1 pr-2 whitespace-nowrap">{e.distanceKm.toFixed(1)} km</td>
              <td className="py-1 pr-2 whitespace-nowrap">
                <FreshBadge f={e.freshness} /> {e.ageH < 1 ? `${Math.round(e.ageH * 60)} min` : `${e.ageH.toFixed(1)} h`} ago
              </td>
              <td className="py-1 pr-2">{Math.round(e.aqi)}</td>
              <td className="py-1 pr-2 whitespace-nowrap">
                {e.pm25 === undefined ? '–' : Math.round(e.pm25)} / {e.pm10 === undefined ? '–' : Math.round(e.pm10)}
              </td>
              <td className="py-1">{e.used ? 'current value' : e.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Method({ data }: { data: Pick<ApiResponse, 'params' | 'attribution'> }) {
  const p = data.params;
  return (
    <section className="text-muted mt-12 text-xs leading-relaxed">
      <div className="border-foreground border-t-2 pt-1">
        <div className="border-foreground border-t" />
      </div>
      <h3 className="font-display text-foreground mt-3 text-2xl font-bold">The fine print</h3>
      <div className="mt-2 gap-6 sm:columns-2">
        <p>
          Following HazeBusters: if the nearest station within {p.maxStationKm} km reported less than{' '}
          {p.maxStationAgeH} h ago, its reading is the air right now. Every other hour, at every complex, is the CAMS
          forecast with PM scaled ×{p.camsCorrection}, because CAMS ran about 0.8× ground stations in Delhi, Hyderabad
          and Patna. Unlike HazeBusters, a fresh station also carries how far off the forecast was into the hours ahead,
          fading over about {p.stationMemoryH} h, so a station next door makes a complex better known, never cleaner
          just for being there. Confidence is high when the nearest station is within{' '}
          {p.maxStationKm} km and agrees with the forecast&apos;s band, medium when only one of those holds, and low
          otherwise; reports older than {p.maxAgeH} h are shown but not used. Each value carries a plausible range,
          narrow for a fresh station next door and wide for the forecast. Safe / Caution / Unsafe is the CPCB band of
          the pessimistic end of that range (80th percentile, 90th when confidence is low). Complexes whose ranges
          largely overlap, with close pessimistic or central values, are reported as too close to call and picked on
          data quality. For under-18s, asthmatics or hard effort, Poor counts as
          Unsafe, following CPCB&apos;s health statement for Poor (&ldquo;breathing discomfort to most people on prolonged
          exposure&rdquo;). The session advice (short sessions, breaks, rotation, walking instead of running) is adapted
          from US EPA/CDC, NYC and Washington State school-sport guidance to the CPCB bands; India has no official
          AQI-to-activity protocol.
        </p>
        <p className="mt-2">
          The range widths are engineering priors, not published constants. The AQI is the larger of the CPCB PM2.5
          and PM10 sub-indices applied to hourly values (an hourly NAQI-equivalent, not the official 24-hour AQI). Not
          medical advice.
        </p>
        <ul className="mt-2 list-disc pl-4">
          {data.attribution.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
