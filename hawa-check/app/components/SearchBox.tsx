'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { MapComplex } from '@/amplify/functions/shared/response';
import { verdict, type Profile } from '@/amplify/functions/shared/naqi';
import { INDIA_BBOX } from '@/amplify/functions/shared/india';
import { SAFETY } from './Planner';

/**
 * Find a spot by name: the sports grounds on the map match instantly, and cities, areas and
 * streets come from Photon, the OpenStreetMap geocoder (photon.komoot.io), kept to India.
 */

interface Hit {
  key: string;
  label: string;
  detail: string;
  lat: number;
  lon: number;
  /** A ground's colour on the map, so the list reads like the dots. */
  dot?: string;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_id: number;
    osm_type: string;
    name?: string;
    street?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    countrycode?: string;
    type?: string;
  };
}

const PHOTON = 'https://photon.komoot.io/api/';
const MAX_PLACES = 5;
const MAX_GROUNDS = 5;

function placeHit(f: PhotonFeature): Hit | null {
  const p = f.properties;
  const name = p.name ?? p.street;
  if (!name || p.countrycode !== 'IN') return null;
  const [lon, lat] = f.geometry.coordinates;
  const detail = [...new Set([p.district, p.city, p.county, p.state])].filter((x) => x && x !== name).join(', ');
  return { key: `p${p.osm_type}${p.osm_id}`, label: name, detail: detail || 'India', lat, lon };
}

/** Grounds whose name starts with the query come first, then those with a word starting with it. */
function matchGrounds(complexes: MapComplex[], q: string, profile: Profile, suspended: boolean): Hit[] {
  const needle = q.toLowerCase();
  const scored: [number, MapComplex][] = [];
  for (const c of complexes) {
    const name = c.name.toLowerCase();
    const at = name.indexOf(needle);
    if (at < 0) continue;
    scored.push([at === 0 ? 0 : /\s|\W/.test(name[at - 1]) ? 1 : 2, c]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length);
  return scored.slice(0, MAX_GROUNDS).map(([, c]) => {
    const what = c.sport ? c.sport.replaceAll(';', ', ') : c.kind === 'stadium' ? 'stadium' : 'sports centre';
    return {
      key: `g${c.id}`,
      label: c.name,
      detail: `${what[0].toUpperCase()}${what.slice(1)} · ${c.lat.toFixed(2)}°N ${c.lon.toFixed(2)}°E`,
      lat: c.lat,
      lon: c.lon,
      dot: c.now ? SAFETY[verdict(c.now.value, profile, suspended)].color : undefined,
    };
  });
}

export default function SearchBox({
  complexes,
  profile,
  suspended,
  point,
  onPick,
  className = '',
}: {
  complexes: MapComplex[];
  profile: Profile;
  suspended: boolean;
  point: { lat: number; lon: number } | null;
  onPick: (lat: number, lon: number) => void;
  className?: string;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [places, setPlaces] = useState<Hit[]>([]);
  // which query the place list answers, or failed on
  const [placesFor, setPlacesFor] = useState<{ q: string; failed: boolean } | null>(null);
  const chosen = useRef<{ label: string; lat: number; lon: number } | null>(null);
  const listId = useId();

  const q = query.trim();
  const searching = open && q.length >= 2 && q !== chosen.current?.label;

  // Places come from the network, a moment after typing stops.
  useEffect(() => {
    if (!searching) return;
    const ctl = new AbortController();
    const b = INDIA_BBOX;
    const t = setTimeout(() => {
      fetch(`${PHOTON}?${new URLSearchParams({ q, limit: '10', lang: 'en', bbox: `${b.west},${b.south},${b.east},${b.north}` })}`, {
        signal: ctl.signal,
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((j: { features: PhotonFeature[] }) => {
          const seen = new Set<string>();
          const hits: Hit[] = [];
          for (const f of j.features) {
            const h = placeHit(f);
            if (!h || seen.has(`${h.label}|${h.detail}`)) continue;
            seen.add(`${h.label}|${h.detail}`);
            hits.push(h);
          }
          setPlaces(hits.slice(0, MAX_PLACES));
          setActive(0);
          setPlacesFor({ q, failed: false });
        })
        .catch((e) => {
          if ((e as Error).name !== 'AbortError') {
            setPlaces([]);
            setPlacesFor({ q, failed: true });
          }
        });
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, searching]);

  const grounds = useMemo(
    () => (searching && q.length >= 3 ? matchGrounds(complexes, q, profile, suspended) : []),
    [complexes, q, searching, profile, suspended],
  );
  const hits = searching ? [...places, ...grounds] : [];

  // A spot picked some other way (map tap, location, a ground in the list) clears a stale name.
  useEffect(() => {
    const c = chosen.current;
    if (c && (!point || Math.abs(point.lat - c.lat) > 1e-3 || Math.abs(point.lon - c.lon) > 1e-3)) {
      chosen.current = null;
      setQuery('');
    }
  }, [point]);

  const choose = (h: Hit) => {
    chosen.current = { label: h.label, lat: Math.round(h.lat * 1e4) / 1e4, lon: Math.round(h.lon * 1e4) / 1e4 };
    setQuery(h.label);
    setOpen(false);
    setPlaces([]);
    onPick(h.lat, h.lon);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (hits.length) setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
    } else if (e.key === 'Enter' && hits.length) {
      e.preventDefault();
      choose(hits[Math.min(active, hits.length - 1)]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const section = (title: string, list: Hit[], offset: number) =>
    list.length > 0 && (
      <>
        <li role="presentation" className="text-muted px-4 pt-2.5 pb-1 font-mono text-[10px] tracking-widest uppercase">
          {title}
        </li>
        {list.map((h, i) => (
          <li
            key={h.key}
            id={`${listId}-${offset + i}`}
            role="option"
            aria-selected={active === offset + i}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(h)}
            onMouseEnter={() => setActive(offset + i)}
            className={`flex cursor-pointer items-center gap-2.5 px-4 py-2 ${active === offset + i ? 'bg-foreground/10' : ''}`}
          >
            <span
              aria-hidden
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={h.dot ? { background: h.dot } : { border: '2px solid currentColor', opacity: 0.5 }}
            />
            <span className="min-w-0">
              <span className="font-display block truncate text-base leading-tight font-semibold">{h.label}</span>
              <span className="text-muted block truncate text-xs">{h.detail}</span>
            </span>
          </li>
        ))}
      </>
    );

  return (
    <div className={`relative ${className}`}>
      <label className="sr-only" htmlFor={`${listId}-input`}>
        Search a city, area or ground
      </label>
      <div className="border-foreground/15 bg-surface focus-within:border-foreground/60 flex items-center gap-2 rounded-full border-2 px-4 transition-colors">
        <svg aria-hidden viewBox="0 0 20 20" className="text-muted h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4.5 4.5" strokeLinecap="round" />
        </svg>
        <input
          id={`${listId}-input`}
          type="search"
          role="combobox"
          aria-expanded={searching && hits.length > 0}
          aria-controls={listId}
          aria-activedescendant={searching && hits.length ? `${listId}-${Math.min(active, hits.length - 1)}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Search a city, area or ground"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKey}
          className="font-display placeholder:text-muted min-w-0 flex-1 bg-transparent py-2.5 text-base outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery('');
              setPlaces([]);
              setOpen(true);
            }}
            className="text-muted hover:text-foreground -mr-1 px-1 text-lg leading-none"
          >
            ×
          </button>
        )}
      </div>
      {searching && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Matching places and grounds"
          className="border-foreground/15 bg-surface absolute inset-x-0 top-full z-30 mt-2 max-h-[22rem] overflow-y-auto rounded-2xl border-2 pb-2 shadow-xl"
        >
          {section('Places', places, 0)}
          {section('Sports grounds', grounds, places.length)}
          {!hits.length && (
            <li role="presentation" className="text-muted px-4 pt-3 pb-1 text-sm">
              {placesFor?.q !== q
                ? 'Searching…'
                : placesFor.failed
                  ? 'Place search is unavailable right now. Ground names still work.'
                  : 'Nothing by that name in India.'}
            </li>
          )}
          {places.length > 0 && (
            <li role="presentation" className="text-muted px-4 pt-2 font-mono text-[10px]">
              Places: Photon · © OpenStreetMap contributors
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
