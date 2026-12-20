'use client';

import { useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import type { Mood } from './Mascot';

/**
 * Pawan in real-time 3D: a puffy cloud of soft balls with crisp creases between them, floating
 * over his shadow with a glow in the colour of the air. His face is drawn flat on the cloud
 * (brows, mouth, cheeks, a mask) around glossy bead eyes that blink and follow the pointer.
 * Each mood has its own palette, face, motion and weather: sparkles when the air is clean,
 * puzzled question marks at Caution, a BAD AIR mask with drifting smog and dust when it is
 * unsafe, and rain falling from him (and a tear) when rain is on the way. Tap him and he spin-hops. three.js loads only in the browser, after the page;
 * without WebGL a plain cloud emoji shows.
 */

/** Each mood's colours (head top, underside, creases, face ink, cheeks), glow and float speed. */
export const PALETTE: Record<
  Mood,
  { top: string; bottom: string; shade: string; ink: string; glow: string; cheek: string; float: number }
> = {
  happy: { top: '#ffffff', bottom: '#cfe9ff', shade: '#94c6ef', ink: '#26344f', glow: 'rgb(120 200 255 / 0.55)', cheek: '#ff9fb8', float: 3.2 },
  neutral: { top: '#ffffff', bottom: '#d7e2f5', shade: '#aebcd8', ink: '#26344f', glow: 'rgb(170 195 235 / 0.4)', cheek: '#ffb3c6', float: 3.6 },
  worried: { top: '#fcf9ff', bottom: '#dacdf6', shade: '#ab97e0', ink: '#30264b', glow: 'rgb(180 150 255 / 0.5)', cheek: '#ffb3d0', float: 4 },
  sad: { top: '#ece7df', bottom: '#b5ab9a', shade: '#857a69', ink: '#2e2a25', glow: 'rgb(150 130 100 / 0.45)', cheek: '#c9a9a0', float: 5.5 },
  rainy: { top: '#e4e9f0', bottom: '#9ba9be', shade: '#6d7d97', ink: '#262e3d', glow: 'rgb(110 130 160 / 0.45)', cheek: '#b7a4c8', float: 6 },
};

// ---- Motion: a looping pose per mood [y, scaleX, scaleY, rotX, rotY, rotZ], pivoting low in the cloud ----

type Pose = [number, number, number, number, number, number];
const DEG = Math.PI / 180;
const REST: Pose = [0, 1, 1, 0, 0, 0];
const SLUMP: Pose = [-0.1, 1, 1, 10 * DEG, 0, 0];
const MOTION: Record<Mood, { period: number; frames: [number, Pose][] }> = {
  // a squashy bounce
  happy: {
    period: 2.4,
    frames: [
      [0, REST],
      [0.3, [-0.1, 1.05, 0.94, 0, 0, 0]],
      [0.5, [0.1, 0.96, 1.05, 0, 0, 0]],
      [0.7, [0, 1.02, 0.98, 0, 0, 0]],
      [1, REST],
    ],
  },
  // a puzzled side-to-side wobble
  worried: {
    period: 3,
    frames: [
      [0, [0, 1, 1, 0, -12 * DEG, 6 * DEG]],
      [0.25, [0, 1, 1, 0, 10 * DEG, -5 * DEG]],
      [0.5, [0, 1, 1, 0, -5 * DEG, 3 * DEG]],
      [0.75, [0, 1, 1, 0, 14 * DEG, -7 * DEG]],
      [1, [0, 1, 1, 0, -12 * DEG, 6 * DEG]],
    ],
  },
  // slumped forward, with a cough now and then
  sad: {
    period: 4,
    frames: [
      [0, SLUMP],
      [0.78, SLUMP],
      [0.82, [-0.03, 1.04, 0.96, 4 * DEG, 0, 0]],
      [0.86, [-0.14, 0.98, 1.02, 12 * DEG, 0, 0]],
      [0.9, [-0.07, 1.03, 0.97, 6 * DEG, 0, 0]],
      [0.94, SLUMP],
      [1, SLUMP],
    ],
  },
  // drooping, swaying slowly under the weight of the rain
  rainy: {
    period: 5,
    frames: [
      [0, [-0.06, 1, 1, 8 * DEG, 0, 2 * DEG]],
      [0.5, [-0.16, 1, 1, 12 * DEG, 0, -2 * DEG]],
      [1, [-0.06, 1, 1, 8 * DEG, 0, 2 * DEG]],
    ],
  },
  neutral: { period: 1, frames: [[0, REST], [1, REST]] },
};

const smooth = (k: number) => k * k * (3 - 2 * k);

function pose(frames: [number, Pose][], k: number): Pose {
  for (let i = 1; i < frames.length; i++) {
    const [p1, b] = frames[i];
    if (k <= p1) {
      const [p0, a] = frames[i - 1];
      const e = smooth((k - p0) / (p1 - p0 || 1));
      return a.map((v, j) => v + (b[j] - v) * e) as Pose;
    }
  }
  return frames[frames.length - 1][1];
}

/** Where we are, 0 to 1, in a loop of `period` seconds started `delay` seconds late. */
const phase = (t: number, period: number, delay = 0) => ((((t - delay) / period) % 1) + 1) % 1;

// ---- The cloud: overlapping puffs [x, y, z, radius]. A big dome up and right, a smaller one up and
// left, the face ball in front, two puffs low in front for a flat bottom, and two either side ----

const PUFFS: [number, number, number, number][] = [
  [0.3, 0.42, -0.15, 0.72],
  [-0.6, 0.3, -0.1, 0.55],
  [0, -0.22, 0.06, 0.7],
  [-0.6, -0.5, 0.05, 0.5],
  [0.6, -0.5, 0.05, 0.5],
  [-1.08, -0.22, 0, 0.6],
  [1.1, -0.15, 0, 0.62],
  [-1.55, -0.45, -0.1, 0.45],
  [1.55, -0.4, -0.1, 0.47],
];

/** Negative inside the cloud. */
function field(x: number, y: number, z: number): number {
  return Math.min(...PUFFS.map(([cx, cy, cz, r]) => Math.hypot(x - cx, y - cy, z - cz) - r));
}

function gradient(x: number, y: number, z: number): [number, number, number] {
  const e = 1e-3;
  const gx = field(x + e, y, z) - field(x - e, y, z);
  const gy = field(x, y + e, z) - field(x, y - e, z);
  const gz = field(x, y, z + e) - field(x, y, z - e);
  const l = Math.hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
}

/** Where a ray from `o` along unit `d` leaves the cloud (o must be inside). */
function exit(o: [number, number, number], d: [number, number, number], far = 4): number {
  let lo = 0;
  let hi = far;
  for (let i = 0; i < 26; i++) {
    const m = (lo + hi) / 2;
    if (field(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) < 0) lo = m;
    else hi = m;
  }
  return lo;
}

/** How far forward the cloud's front reaches at (x, y); 0 off the cloud. */
const frontZ = (x: number, y: number) => (field(x, y, 0) < 0 ? exit([x, y, 0], [0, 0, 1]) : 0);

// The face is drawn in a 200 × 140 sketch space (y down) whose cloud spans x 12–188, y 17–122.
const SX = 0.0225;
const SY = 0.02;
const toX = (sx: number) => (sx - 100) * SX;
const toY = (sy: number) => 1.15 - (sy - 17) * SY;

// The frame, set like the sketch's: the cloud in the upper part, his shadow on the ground below.
const VIEW_W = 4.6;
const ASPECT = 20 / 19;
const VIEW_TOP = 1.76;
const VIEW_MID = VIEW_TOP - VIEW_W / ASPECT / 2;
/** He floats and tilts about the middle of his stage, and squashes about a point just under the cloud. */
const MID_Y = -0.12;
const BASE_Y = -1.25;
const GROUND_Y = -2.45;

// ---- The scene ----

interface Api {
  setMood: (m: Mood) => void;
  hop: () => void;
  dispose: () => void;
}

async function create(canvas: HTMLCanvasElement, initial: Mood, reduceMotion: boolean): Promise<Api> {
  const T = await import('three');
  const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');

  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = T.NeutralToneMapping; // keeps whites white
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = T.SRGBColorSpace;

  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;
  scene.environmentIntensity = 0.6;
  // soft studio light: a bright key from the front left, a cool sky fill, a blue rim from behind
  const key = new T.DirectionalLight('#ffffff', 1.5);
  key.position.set(-2, 4, 6);
  const fill = new T.DirectionalLight('#e6efff', 0.5);
  fill.position.set(4, 0.5, 4);
  const rim = new T.DirectionalLight('#bcd6ff', 1.1);
  rim.position.set(1, 4, -5);
  scene.add(key, fill, rim, new T.HemisphereLight('#ffffff', '#a9bde6', 1.0));

  const FOV = 26;
  const camera = new T.PerspectiveCamera(FOV, ASPECT, 0.1, 50);
  camera.position.set(0, 0, VIEW_W / ASPECT / 2 / Math.tan((FOV / 2) * DEG));
  camera.lookAt(0, VIEW_MID, 0);

  const disposables: { dispose: () => void }[] = [envTexture, pmrem];
  const track = <D extends { dispose: () => void }>(d: D) => (disposables.push(d), d);
  // what one face (one mood) owns, freed when the mood changes
  let faceDisposables: { dispose: () => void }[] = [];
  const own = <D extends { dispose: () => void }>(d: D) => (faceDisposables.push(d), d);

  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w);
    c.height = Math.ceil(h);
    draw(c.getContext('2d')!);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  // The rig: `tilt` follows the pointer and floats, `hopper` spins on a tap, `body` squashes and
  // sways, and `pawan` holds the model and its weather at their own origin.
  const tilt = new T.Group();
  const hopper = new T.Group();
  const body = new T.Group();
  const pawan = new T.Group();
  tilt.position.y = MID_Y;
  body.position.y = BASE_Y - MID_Y;
  pawan.position.y = -BASE_Y;
  tilt.add(hopper);
  hopper.add(body);
  body.add(pawan);
  scene.add(tilt);

  // A soft shadow on the ground, shrinking and fading as he floats up.
  const shadowMat = track(
    new T.MeshBasicMaterial({
      map: track(
        paint(128, 128, (g) => {
          const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
          r.addColorStop(0, 'rgb(20 30 60 / 0.3)');
          r.addColorStop(1, 'rgb(20 30 60 / 0)');
          g.fillStyle = r;
          g.fillRect(0, 0, 128, 128);
        }),
      ),
      transparent: true,
      depthWrite: false,
    }),
  );
  const shadow = new T.Mesh(track(new T.PlaneGeometry(1, 1)), shadowMat);
  shadow.position.set(0, GROUND_Y, 0);
  scene.add(shadow);

  // The cloud: one sphere per puff, so the creases where they meet stay crisp. Each vertex keeps how
  // far it is toward the underside and into a crease, and the mood's palette is painted from those.
  const bodyMat = track(
    new T.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.55,
      clearcoat: 0.15,
      clearcoatRoughness: 0.5,
      sheen: 0.4,
      sheenRoughness: 0.6,
      sheenColor: new T.Color('#ffffff'),
    }),
  );
  const puffs: { colors: THREE.BufferAttribute; under: Float32Array; crease: Float32Array }[] = [];
  PUFFS.forEach(([cx, cy, cz, r], k) => {
    const geo = track(new T.SphereGeometry(r, 96, 64));
    geo.translate(cx, cy, cz);
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    const under = new Float32Array(pos.count);
    const crease = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      let near = Infinity;
      PUFFS.forEach(([ox, oy, oz, or], j) => {
        if (j !== k) near = Math.min(near, Math.hypot(x - ox, y - oy, z - oz) - or);
      });
      under[i] = Math.min(1, Math.max(0, (0.35 - nor.getY(i)) / 1.2));
      crease[i] = Math.max(0, 1 - Math.max(0, near) / 0.22) ** 2 * 0.4;
    }
    const colors = new T.BufferAttribute(new Float32Array(pos.count * 3), 3);
    geo.setAttribute('color', colors);
    puffs.push({ colors, under, crease });
    pawan.add(new T.Mesh(geo, bodyMat));
  });
  const tone = { top: new T.Color(), bottom: new T.Color(), shade: new T.Color() };
  const toneTarget = { top: new T.Color(), bottom: new T.Color(), shade: new T.Color() };
  const paintHead = () => {
    const c = new T.Color();
    for (const { colors, under, crease } of puffs) {
      for (let i = 0; i < under.length; i++) {
        c.copy(tone.top).lerp(tone.bottom, under[i]).lerp(tone.shade, crease[i]);
        colors.setXYZ(i, c.r, c.g, c.b);
      }
      colors.needsUpdate = true;
    }
  };

  /** A point on the front of the cloud (lifted along the normal) and the normal there. */
  const surf = (x: number, y: number, lift = 0) => {
    const z = exit([x, y, 0], [0, 0, 1]);
    const n = new T.Vector3(...gradient(x, y, z));
    return { p: new T.Vector3(x, y, z).addScaledVector(n, lift), n };
  };
  const FORWARD = new T.Vector3(0, 0, 1);
  /** Sit `obj` on the cloud, facing out; `flat` turns it that far back toward the camera. */
  const onBody = <O extends THREE.Object3D>(obj: O, x: number, y: number, lift = 0, flat = 0) => {
    const { p, n } = surf(x, y, lift);
    obj.position.copy(p);
    obj.quaternion.setFromUnitVectors(FORWARD, n.lerp(FORWARD, flat).normalize());
    return obj;
  };

  // Materials: glossy bead eyes in the mood's ink, white glints, a glassy drop.
  const gloss = track(new T.MeshPhysicalMaterial({ roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06 }));
  const glint = track(new T.MeshBasicMaterial({ color: '#ffffff' }));
  const glintSoft = track(new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
  const dropMat = track(
    new T.MeshPhysicalMaterial({ color: '#a9d4ff', roughness: 0.05, transmission: 0.5, thickness: 0.3, clearcoat: 1 }),
  );

  const ball = track(new T.SphereGeometry(1, 40, 28));
  const disc = track(new T.CircleGeometry(1, 48));

  // Teardrop: a round bottom narrowing to the top, for sweat.
  const dropGeo = track(
    new T.LatheGeometry(
      Array.from({ length: 33 }, (_, i) => {
        const t = i / 32;
        const y = -Math.cos(Math.PI * t);
        return new T.Vector2(Math.max(1e-4, Math.sin(Math.PI * t) * (1 - 0.75 * ((y + 1) / 2))), y);
      }),
      48,
    ),
  );
  const starGeo = (() => {
    const s = new T.Shape();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 0.035 : 0.13;
      const a = (i * Math.PI) / 4 + Math.PI / 2;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    return track(new T.ShapeGeometry(s));
  })();
  const questionTex = track(
    paint(128, 128, (g) => {
      g.font = '800 104px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgb(255 255 255 / 0.7)';
      g.fillText('?', 64, 72);
      g.fillStyle = '#7b5cd6';
      g.fillText('?', 64, 66);
    }),
  );
  /** A see-through material that an effect fades in and out on its own. */
  const fading = <M extends THREE.Material>(m: M) => {
    m.transparent = true;
    m.depthWrite = false;
    return own(m);
  };

  let eyes: THREE.Object3D[] = [];
  let pupils: THREE.Object3D[] = [];
  let face = new T.Group();
  let weather = new T.Group();
  // per-frame animation for the current mood's effects
  let effects: ((t: number) => void)[] = [];

  /**
   * Paint part of the face sketch, the box [x0, y0, x1, y1] in sketch units, onto the front of the
   * cloud: a fine mesh pushed out to the surface, carrying the drawing as its texture. Ink is
   * unlit and flat like the sketch; `lit` takes the light, for things he wears.
   */
  function sketch([x0, y0, x1, y1]: [number, number, number, number], draw: (g: CanvasRenderingContext2D) => void, lit = false, lift = 0.012) {
    const PX = 8; // texture pixels per sketch unit
    const tex = own(
      paint((x1 - x0) * PX, (y1 - y0) * PX, (g) => {
        g.scale(PX, PX);
        g.translate(-x0, -y0);
        g.lineCap = 'round';
        g.lineJoin = 'round';
        draw(g);
      }),
    );
    const geo = own(new T.PlaneGeometry((x1 - x0) * SX, (y1 - y0) * SY, 40, 20));
    geo.translate(toX((x0 + x1) / 2), toY((y0 + y1) / 2), 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, frontZ(pos.getX(i), pos.getY(i)) + lift);
    geo.computeVertexNormals();
    const mat = own(
      lit
        ? new T.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.85, depthWrite: false })
        : new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    );
    const m = new T.Mesh(geo, mat);
    m.renderOrder = 1;
    face.add(m);
  }
  const stroke = (g: CanvasRenderingContext2D, ink: string, ...paths: string[]) => {
    g.strokeStyle = ink;
    g.lineWidth = 3.2;
    for (const d of paths) g.stroke(new Path2D(d));
  };
  const cheeks = (g: CanvasRenderingContext2D, color: string, alpha: number, [lx, rx, y, w, h]: number[]) => {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    for (const x of [lx, rx]) {
      g.beginPath();
      g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  };

  /** A glossy bead eye at sketch (cx, cy) with radii (rx, ry); `big` widens the glint, as on tired eyes. */
  function eye(cx: number, cy: number, rx: number, ry: number, big = false) {
    const r = rx * SX;
    const squash = (ry * SY) / r;
    const socket = onBody(new T.Group(), toX(cx), toY(cy), 0, 0.5);
    // `look` slides the bead about inside its socket
    const bead = new T.Group();
    const ballEye = new T.Mesh(ball, gloss);
    ballEye.scale.set(r, r * squash, r * 0.55);
    bead.add(ballEye);
    const dot = new T.Mesh(disc, glint);
    dot.scale.setScalar(r * (big ? 0.48 : 0.34));
    dot.position.set(-r * 0.35, r * squash * 0.38, r * 0.5);
    const spark = new T.Mesh(disc, glintSoft);
    spark.scale.setScalar(r * 0.16);
    spark.position.set(r * 0.35, -r * squash * 0.35, r * 0.5);
    bead.add(dot, spark);
    bead.userData.home = bead.position.clone();
    socket.add(bead);
    face.add(socket);
    eyes.push(socket);
    pupils.push(bead);
  }

  function buildFace(mood: Mood) {
    pawan.remove(face, weather);
    for (const d of faceDisposables) d.dispose();
    faceDisposables = [];
    face = new T.Group();
    weather = new T.Group();
    eyes = [];
    pupils = [];
    effects = [];
    const { ink, cheek } = PALETTE[mood];
    gloss.color.set(ink);

    if (mood === 'happy') {
      sketch([50, 86, 150, 112], (g) => {
        cheeks(g, cheek, 0.75, [64, 136, 95, 9, 5.5]);
        g.fillStyle = ink;
        g.fill(new Path2D('M88 92 Q100 108 112 92 Q100 98 88 92 Z'));
        g.fillStyle = '#ff7f9c';
        g.fill(new Path2D('M95 99.5 Q100 104 105 99.5 Q100 101 95 99.5 Z'));
      });
      eye(80, 80, 7, 8.5);
      eye(120, 80, 7, 8.5);
      // sparkles twinkling round him
      [
        [-1.8, 1.0, 1.6, 0],
        [1.84, 1.16, 1.27, 0.6],
        [2.05, -0.31, 1.04, 1.1],
        [-2.1, -0.45, 1.15, 0.3],
      ].forEach(([x, y, k, delay]) => {
        const mat = fading(new T.MeshBasicMaterial({ color: '#ffcf4a', side: T.DoubleSide, opacity: 0.8 }));
        const st = new T.Mesh(starGeo, mat);
        st.position.set(x, y, 0.4);
        st.scale.setScalar(k);
        weather.add(st);
        effects.push((t) => {
          const s = Math.sin(Math.PI * phase(t, 1.8, delay));
          st.scale.setScalar(k * (0.3 + 0.7 * s));
          st.rotation.z = (Math.PI / 2) * s;
          mat.opacity = s;
        });
      });
    } else if (mood === 'worried') {
      // puzzled: a flat brow and a raised one, one small eye and one big, a squiggly mouth
      sketch([64, 52, 138, 78], (g) => stroke(g, ink, 'M69 71 L89 74', 'M109 64 Q121 56 133 64'));
      sketch([50, 86, 150, 112], (g) => {
        cheeks(g, cheek, 0.6, [64, 137, 97, 8, 5]);
        stroke(g, ink, 'M88 102 q4 -5 8 0 t8 0 t8 0');
      });
      eye(80, 84, 5.5, 6.5);
      eye(121, 81, 8, 9.5);
      // a bead of sweat, sliding a little
      const sweat = new T.Mesh(dropGeo, dropMat);
      const [sx, sy] = [toX(146), toY(66)];
      sweat.scale.set(0.08, 0.1, 0.08);
      sweat.position.set(sx, sy, frontZ(sx, sy) + 0.06);
      face.add(sweat);
      effects.push((t) => {
        sweat.position.y = sy - Math.sin(Math.PI * Math.min(1, phase(t, 3) / 0.6)) * 0.1;
      });
      // question marks floating up and away
      [
        [1.55, 0.98, 0],
        [2.05, 0.53, 0.8],
        [1.1, 1.26, 1.6],
      ].forEach(([x, y, delay]) => {
        const mat = fading(new T.SpriteMaterial({ map: questionTex, opacity: 0.8 }));
        const q = new T.Sprite(mat);
        q.position.set(x, y, 0.6);
        q.scale.setScalar(0.68);
        weather.add(q);
        effects.push((t) => {
          const k = phase(t, 2.4, delay);
          const rise = k < 0.2 ? k / 0.2 : 1;
          const fall = k < 0.2 ? 0 : (k - 0.2) / 0.8;
          q.position.y = y + 0.07 * rise + 0.8 * fall;
          q.scale.setScalar(0.68 * (k < 0.2 ? 0.5 + 0.5 * rise : 1 - 0.1 * fall));
          mat.rotation = (k < 0.2 ? -10 + 18 * rise : 8 - 22 * fall) * DEG;
          mat.opacity = k < 0.2 ? rise : 1 - fall;
        });
      });
    } else if (mood === 'sad') {
      // bad air: tired eyes, brows raised in the middle, and a mask that says so
      sketch([64, 60, 136, 78], (g) => stroke(g, ink, 'M68 72 L87 66', 'M113 66 L132 72'));
      sketch(
        [40, 76, 160, 122],
        (g) => {
          g.strokeStyle = '#cfdbe6';
          g.lineWidth = 2.2;
          g.stroke(new Path2D('M73 92 Q58 88 44 81'));
          g.stroke(new Path2D('M127 92 Q142 88 156 81'));
          const mask = new Path2D('M72 90 Q100 84 128 90 L126 110 Q100 120 74 110 Z');
          g.fillStyle = '#f4f8fb';
          g.fill(mask);
          g.strokeStyle = '#a9c4d8';
          g.lineWidth = 1.2;
          g.stroke(mask);
          g.strokeStyle = '#bcd3e4';
          g.lineWidth = 1;
          g.stroke(new Path2D('M76 95.5 Q100 91 124 95.5'));
          g.stroke(new Path2D('M77 107 Q100 112 123 107'));
          g.font = '800 7.2px ui-rounded, system-ui, sans-serif';
          g.letterSpacing = '0.4px';
          g.textAlign = 'center';
          g.fillStyle = '#d0533f';
          g.fillText('BAD AIR', 100, 104);
        },
        true,
        0.03,
      );
      eye(80, 80, 6.5, 6, true);
      eye(120, 80, 6.5, 6, true);
      // smog drifting across, in soft clumps that swell and thin out
      [
        [-2.12, -0.5, 1.95, 6, 0.7, 0],
        [1.58, -0.83, 2.25, 7, -0.68, 1.5],
        [-1.98, 0.69, 1.5, 8, 0.63, 3],
        [1.85, 0.8, 1.65, 6.5, -0.59, 2.2],
      ].forEach(([x, y, size, period, dx, delay]) => {
        const mat = fading(new T.MeshStandardMaterial({ color: '#8c785f', roughness: 1, opacity: 0.3 }));
        const clump = new T.Group();
        for (const [ox, oy, r] of [
          [0, 0, 0.2],
          [0.17, 0.03, 0.14],
          [-0.15, -0.02, 0.13],
        ]) {
          const p = new T.Mesh(ball, mat);
          p.position.set(ox, oy, 0);
          p.scale.set(r, r * 0.75, r * 0.6);
          clump.add(p);
        }
        clump.position.set(x, y, 0.5);
        weather.add(clump);
        effects.push((t) => {
          const k = phase(t, period, delay);
          clump.position.x = x + dx * k;
          clump.scale.setScalar(size * (0.6 + 0.65 * k));
          mat.opacity = 0.34 * (k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8);
        });
      });
      // dust motes rising
      [15, 30, 62, 78, 88, 45].forEach((pct, i) => {
        const mat = fading(new T.MeshBasicMaterial({ color: '#8a7a62', opacity: 0.6 }));
        const mote = new T.Mesh(ball, mat);
        const x = toX(pct * 2);
        const y = toY(140 * (0.7 + (i % 3) * 0.08));
        mote.scale.setScalar(0.036);
        weather.add(mote);
        effects.push((t) => {
          const k = phase(t, 3.4, i * 0.55);
          mote.position.set(x + 0.05 * k, y + 0.25 * k, 0.7);
          mat.opacity = 0.7 * (k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7);
        });
      });
    } else if (mood === 'rainy') {
      // gloomy: brows raised in the middle, a frown, a tear rolling down, rain falling from him
      sketch([64, 62, 136, 78], (g) => stroke(g, ink, 'M68 73 L87 67', 'M113 67 L132 73'));
      sketch([50, 86, 150, 112], (g) => {
        cheeks(g, cheek, 0.55, [64, 136, 98, 8, 4.5]);
        stroke(g, ink, 'M89 106 Q100 96 111 106');
      });
      eye(80, 84, 6.5, 7.5, true);
      eye(120, 84, 6.5, 7.5, true);
      const tearMat = fading(new T.MeshPhysicalMaterial({ color: '#8ec2ff', roughness: 0.05, clearcoat: 1, opacity: 0.9 }));
      const tear = new T.Mesh(dropGeo, tearMat);
      const [tx, ty] = [toX(78), toY(96)];
      const tz = frontZ(tx, ty) + 0.04;
      face.add(tear);
      effects.push((t) => {
        const k = phase(t, 2.6);
        const grow = Math.min(1, k / 0.15);
        const fall = Math.max(0, (k - 0.15) / 0.85);
        tear.position.set(tx, ty - 0.76 * fall * fall, tz);
        tear.scale.setScalar(0.055 * (k < 0.15 ? 0.3 + 0.7 * grow : 1 - 0.15 * fall));
        tearMat.opacity = k < 0.15 ? grow : 1 - fall;
      });
      [22, 34, 46, 58, 70, 80, 40, 64].forEach((pct, i) => {
        const mat = fading(new T.MeshStandardMaterial({ color: '#7fb0ec', roughness: 0.3, opacity: 0.9 }));
        const d = new T.Mesh(dropGeo, mat);
        const [x, y] = [toX(pct * 2), toY(112)];
        d.scale.set(0.05, 0.11, 0.05);
        weather.add(d);
        effects.push((t) => {
          const k = phase(t, 1.15, (i * 0.37) % 1.15);
          d.position.set(x, y - 1.16 * k, 0.4);
          mat.opacity = 0.9 * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
        });
      });
    } else {
      // waiting: a soft smile
      sketch([50, 86, 150, 112], (g) => {
        cheeks(g, cheek, 0.45, [64, 136, 95, 8.5, 5]);
        stroke(g, ink, 'M89 100 Q100 108 111 100');
      });
      eye(80, 80, 7, 8.5);
      eye(120, 80, 7, 8.5);
    }
    pawan.add(face, weather);
    // effects start where the clock is, so a static (reduced-motion) frame still shows them
    for (const fx of effects) fx(0.9);
  }

  let mood = initial;
  for (const k of ['top', 'bottom', 'shade'] as const) {
    tone[k].set(PALETTE[mood][k]);
    toneTarget[k].set(PALETTE[mood][k]);
  }
  paintHead();
  buildFace(mood);

  // Pawan turns toward the pointer and his eyes follow it; he settles back when it leaves the page.
  const target = { x: 0, y: 0 };
  const look = { x: 0, y: 0 };
  const onPointer = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    target.x = Math.max(-1, Math.min(1, (e.clientX - (b.left + b.width / 2)) / (window.innerWidth / 2)));
    target.y = Math.max(-1, Math.min(1, (e.clientY - (b.top + b.height / 2)) / (window.innerHeight / 2)));
  };
  const onLeave = () => {
    target.x = 0;
    target.y = 0;
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let visible = true;
  const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
  io.observe(canvas);

  const timer = new T.Timer();
  let popAt = -Infinity;
  let hopAt = -Infinity;
  let nextBlink = 2.5;
  let frame = 0;

  const draw = () => {
    timer.update();
    const t = timer.getElapsed();

    // ease the cloud's colours toward the mood's palette
    let shifting = false;
    for (const k of ['top', 'bottom', 'shade'] as const) {
      const [a, b] = [tone[k], toneTarget[k]];
      if (Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 0.003) {
        a.lerp(b, reduceMotion ? 1 : 0.07);
        shifting = true;
      } else a.copy(b);
    }
    if (shifting) paintHead();

    let lift = 0;
    if (!reduceMotion) {
      look.x += (target.x - look.x) * 0.08;
      look.y += (target.y - look.y) * 0.08;
      tilt.rotation.set(look.y * 18 * DEG, look.x * 24 * DEG, 0);

      // the idle float
      lift = (1 - Math.cos((2 * Math.PI * t) / PALETTE[mood].float)) / 2;
      tilt.position.y = MID_Y + lift * 0.26;

      // the mood's own motion
      const m = MOTION[mood];
      const [y, sx, sy, rx, ry, rz] = pose(m.frames, phase(t, m.period));
      body.position.y = BASE_Y - MID_Y + y;
      body.scale.set(sx, sy, 1);
      body.rotation.set(rx, ry, rz);

      // a tap: a spin-hop
      const h = (t - hopAt) / 0.8;
      if (h >= 0 && h < 1) {
        const e = h < 0.5 ? 4 * h ** 3 : 1 - (-2 * h + 2) ** 3 / 2;
        hopper.position.y = Math.sin(Math.PI * h) * 0.8;
        hopper.rotation.y = 2 * Math.PI * e;
      } else {
        hopper.position.y = 0;
        hopper.rotation.y = 0;
      }

      // a new face pops in
      const p = Math.min(1, (t - popAt) / 0.5);
      const back = 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
      face.scale.setScalar(0.55 + 0.45 * back);

      // blink
      if (t > nextBlink) nextBlink = t + 2.5 + Math.random() * 3;
      const lid = nextBlink - t < 0.12 ? 0.08 : 1;
      for (const e of eyes) e.scale.y = lid;
      for (const b of pupils) b.position.set(b.userData.home.x + look.x * 0.06, b.userData.home.y - look.y * 0.05, b.userData.home.z);
      for (const fx of effects) fx(t);
    }
    // his shadow shrinks and fades as he rises
    shadow.scale.set(2.76 * (1 - 0.25 * lift), 0.36 * (1 - 0.25 * lift), 1);
    shadowMat.opacity = 1 - 0.45 * lift;
    renderer.render(scene, camera);
  };

  const loop = () => {
    frame = requestAnimationFrame(loop);
    if (visible && !document.hidden) draw();
  };
  if (reduceMotion) draw();
  else loop();

  return {
    setMood(m) {
      if (m === mood) return;
      mood = m;
      for (const k of ['top', 'bottom', 'shade'] as const) toneTarget[k].set(PALETTE[m][k]);
      buildFace(m);
      popAt = timer.getElapsed();
      if (reduceMotion) draw();
    },
    hop() {
      if (!reduceMotion) hopAt = timer.getElapsed();
    },
    dispose() {
      cancelAnimationFrame(frame);
      timer.dispose();
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      for (const d of [...faceDisposables, ...disposables]) d.dispose();
      renderer.dispose();
    },
  };
}

export default function Pawan3D({ mood, label, className = '' }: { mood: Mood; label: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<Api | null>(null);
  const moodRef = useRef(mood);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    create(canvas.current!, moodRef.current, reduce)
      .then((a) => {
        if (cancelled) a.dispose();
        else {
          api.current = a;
          a.setMood(moodRef.current);
        }
      })
      .catch((e) => {
        console.warn('Pawan could not start WebGL:', e);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      api.current?.dispose();
      api.current = null;
    };
  }, []);

  useEffect(() => {
    moodRef.current = mood;
    api.current?.setMood(mood);
  }, [mood]);

  if (failed) {
    return (
      <div role="img" aria-label={label} className={`relative flex aspect-[20/19] items-center justify-center text-6xl ${className}`}>
        <span aria-hidden>☁️</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-label={`${label}. Tap to make him hop.`}
      onClick={() => api.current?.hop()}
      className={`relative block aspect-[20/19] cursor-pointer rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-[#7aa7ff] focus-visible:ring-offset-4 focus-visible:ring-offset-transparent ${className}`}
    >
      <canvas
        ref={canvas}
        className="absolute inset-0 h-full w-full"
        style={{ filter: `drop-shadow(0 0 10px ${PALETTE[mood].glow})`, transition: 'filter 0.6s ease' }}
        aria-hidden
      />
    </button>
  );
}
