// Records the Hawa Check flow ("Use my location" -> best window) as a screencast.
// Writes raw JPEG frames + site.json (frame timestamps, cursor path, element boxes).
// The cursor is NOT drawn into the page; compose.html draws it so it stays crisp under zoom.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire('/home/rudraksh/.npm/_npx/dea9475797100b20/node_modules/');
const { chromium } = require('playwright-core');

const OUT = path.resolve(process.argv[2] ?? 'build/site');
const URL = process.env.SITE_URL ?? 'http://localhost:3123/';
// Agra on the 20 Dec 1:47 pm snapshot: Caution now, Safe window 2-4 pm at Eklavya Stadium
const SPOT = { latitude: Number(process.env.LAT ?? 27.1767), longitude: Number(process.env.LON ?? 78.0081) };
const DSF = Number(process.env.DSF ?? 2);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true });

const browser = await chromium.launch({
  executablePath: '/home/rudraksh/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome',
  args: ['--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--hide-scrollbars'],
});
const ctx = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: DSF,
  geolocation: SPOT,
  permissions: ['geolocation'],
});
const page = await ctx.newPage();
// Warm the tile cache around the spot so the map isn't grey right after "Use my location".
await page.goto(`${URL}#${SPOT.latitude},${SPOT.longitude}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(3000);
await page.evaluate(() => history.replaceState(null, '', location.pathname));
await page.reload({ waitUntil: 'networkidle' });
await page.addStyleTag({ content: 'nextjs-portal{display:none!important} ::-webkit-scrollbar{display:none}' });
// Local dev: "Live" = fixtures/live-snapshot.json (see hawa-check/app/lib/api.ts)
await page.getByRole('button', { name: /^.?\s*Live$/ }).click();
await page.getByText(/Data as of/).waitFor({ timeout: 30000 });
await page.waitForTimeout(2500); // tiles + mascot settle

const now = () => Date.now() / 1000;
const log = { dsf: DSF, frames: [], cursor: [], clicks: [], marks: {}, boxes: {} };
let cur = { x: 1100, y: 640 };
const sample = () => log.cursor.push({ t: now(), x: cur.x, y: cur.y });

const cdp = await ctx.newCDPSession(page);
let n = 0;
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const file = `f${String(n++).padStart(5, '0')}.jpg`;
  fs.writeFileSync(path.join(OUT, 'raw', file), Buffer.from(data, 'base64'));
  log.frames.push({ t: metadata.timestamp, file });
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
async function glide(x, y, ms) {
  const from = { ...cur };
  const t0 = Date.now();
  for (let k = 0; k < 1; ) {
    k = Math.min(1, (Date.now() - t0) / ms);
    const e = ease(k);
    cur = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e };
    await page.mouse.move(cur.x, cur.y);
    sample();
    await page.waitForTimeout(12);
  }
}
async function hold(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    sample();
    await page.waitForTimeout(50);
  }
}
const box = async (loc) => {
  const b = await loc.boundingBox();
  return b && { x: b.x, y: b.y, w: b.width, h: b.height };
};
const mark = (k) => (log.marks[k] = now());

mark('start');
sample();
await hold(1600);

const btn = page.getByRole('button', { name: 'Use my location' });
log.boxes.button = await box(btn);
const b = log.boxes.button;
await glide(b.x + b.w * 0.55, b.y + b.h / 2, 1100);
await hold(450);
mark('click');
log.clicks.push({ t: now(), x: cur.x, y: cur.y });
await page.mouse.down();
await page.waitForTimeout(90);
await page.mouse.up();

await page.getByText('Best bet nearby').waitFor({ timeout: 60000 });
mark('result');
await glide(1180, 560, 900); // drift off the button, over the map
await hold(2600);

const here = page.getByText(/Hawa here/i).locator('xpath=ancestor::section[1]');
log.boxes.here = await box(here);
log.boxes.statusBar = await box(page.locator('text=/HERE NOW/i').first());
mark('scroll');
const best = page.getByText('Best bet nearby').locator('xpath=ancestor::section[1]');
await page.evaluate(async () => {
  const aside = document.querySelector('aside');
  const sec = [...aside.querySelectorAll('section')].find((s) => /Best bet nearby/i.test(s.textContent));
  const from = aside.scrollTop;
  const to = from + sec.getBoundingClientRect().top - 150;
  const t0 = performance.now();
  const dur = 1300;
  await new Promise((done) => {
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      aside.scrollTop = from + (to - from) * e;
      k < 1 ? requestAnimationFrame(step) : done();
    };
    requestAnimationFrame(step);
  });
});
mark('scrolled');
log.boxes.best = await box(best);
log.boxes.bestTitle = await box(best.locator('text=/Tomorrow|Today/').first());
log.boxes.dayStrip = await box(page.getByText(/The day ahead/i).locator('xpath=ancestor::section[1]'));
const t = log.boxes.bestTitle;
await glide(t.x + t.w * 0.35, t.y + t.h + 40, 1200);
await hold(3200);
const wa = page.getByRole('button', { name: /whatsapp/i });
log.boxes.whatsapp = await box(wa);
const w = log.boxes.whatsapp;
await glide(w.x + w.w * 0.5, w.y + w.h / 2, 900);
mark('wa'); // compose.html fakes the click here; a real one would open wa.me
await hold(1500);
mark('end');

await cdp.send('Page.stopScreencast');
await page.waitForTimeout(300);
log.text = {
  status: await page.locator('text=/HERE NOW/i').first().innerText(),
  best: (await best.innerText()).split('\n').filter(Boolean).slice(0, 6),
  here: (await here.innerText()).split('\n').filter(Boolean).slice(0, 6),
  stamp: await page.getByText(/Data as of/).first().innerText(),
  strip: (await page.getByText(/The day ahead/i).locator('xpath=ancestor::section[1]').innerText()).replace(/\n+/g, ' ').slice(0, 400),
};
fs.writeFileSync(path.join(OUT, 'site.json'), JSON.stringify(log, null, 1));
console.log(`frames: ${log.frames.length} over ${(log.marks.end - log.marks.start).toFixed(1)}s`, log.text);
await browser.close();
