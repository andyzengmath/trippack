// Usage: node scripts/screenshots.ts [--base http://localhost:5173] [--only name,name]
// Needs the dev server running (npm run dev). Writes screenshots/*.png, screenshots/index.html (gallery)
// and screenshots/report.json; exits with 1 when any probe fails. Besides the screenshot sizes, every page
// is also probed (no picture) at small-phone, landscape and tablet sizes.
import { mkdir, writeFile } from 'node:fs/promises';
import { type BrowserContext, type BrowserContextOptions, type Page, chromium } from 'playwright-core';
import { probe } from './probe.ts';

interface SampleIds {
  ski: string;
  home: string;
  default: string;
  /** A stay on the ski trip with a photo, and its check-in day (YYYY-MM-DD). */
  stay: string;
  stayFrom: string;
  /** The seeded 常备 module. */
  coreModule: string;
  /** Token of an unused "add a device" link for the logged-in owner (viewing the page doesn't use it up). */
  deviceInvite: string;
}

interface PageSpec {
  name: string;
  /** What to look at in the gallery. */
  caption: string;
  path(ids: SampleIds): string;
  auth: boolean;
  /** Opens the page in its own browser context with this user agent (e.g. the Mac app's). */
  userAgent?: string;
  /** Runs before the page's own scripts, in its own browser context (e.g. a fake Mac app bridge). */
  initScript?: string;
  /** What the page thinks the time is (the server keeps real time). */
  now?(ids: SampleIds): string;
  /** Runs after [data-ready] appears, before the screenshot (open a sheet, scroll, …). */
  prepare?(page: Page): Promise<void>;
}

/** The Mac app's WKWebView user agent; same string as MAC_UA in test/web/fixtures.ts. */
const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) TripPackMac/1.0';

/** Stands in for the Mac app's `tripPackAgent` handler: both agents found, a key saved, one canned turn per message. */
const FAKE_AGENT_BRIDGE = `(() => {
  const emit = (detail) => window.dispatchEvent(new CustomEvent('tp:agent', { detail }));
  const agents = [{ kind: 'claude', label: 'Claude Code', found: true }, { kind: 'codex', label: 'Codex', found: true }];
  const turn = [
    { type: 'text', text: '好的，我先看看你的滑雪行程，再到邮箱里找机票和酒店的确认信。' },
    { type: 'tool', summary: '查看行程列表', writes: false },
    { type: 'tool', summary: 'gmail：search_threads', writes: false },
    { type: 'tool', summary: '添加或更新行程项「UA 1234」', writes: true },
    { type: 'tool', summary: '添加或更新行程项「Hotel Talisman」', writes: true },
    { type: 'text', text: '\\n\\n导好了：去程 UA 1234（2 月 13 日 SFO → DEN），酒店 Hotel Talisman 住 10 晚。回程航班的邮件没找到，要我先空着吗？' },
    { type: 'done' },
  ];
  const postMessage = (msg) => {
    if (msg.type === 'status') setTimeout(() => emit({ type: 'status', agents, current: 'claude', hasToken: true, running: false }));
    if (msg.type === 'send') setTimeout(() => turn.forEach(emit), 50);
  };
  window.webkit = { messageHandlers: { tripPackAgent: { postMessage } } };
})();`;

/** Stands in for a hotel's photo, so no run depends on another site. A bright one: the hardest case for white text. */
const HOTEL_PHOTO_URL = 'https://hotel-photo.test/main.svg';
const HOTEL_PHOTO = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
<rect width="1200" height="800" fill="#F6E7D2"/><circle cx="930" cy="190" r="80" fill="#FFF7E8"/>
<path d="M0 520 260 300l170 150 210-230 260 260 300-160v480H0z" fill="#C9D8E3"/><rect y="600" width="1200" height="200" fill="#F1F5F4"/>
<path d="M330 250h540v400H330z" fill="#FFFDF8"/><path d="M300 215h600v45H300z" fill="#8A6B52"/>
<g fill="#E9B872">${[0, 1, 2].flatMap((r) => [0, 1, 2, 3, 4].map((c) => `<rect x="${372 + c * 98}" y="${290 + r * 95}" width="62" height="62" rx="4"/>`)).join('')}</g>
<path d="M560 575h80v75h-80z" fill="#8A6B52"/></svg>`;

/** Lazy photos are in view and drawn (or given up on) before the picture is taken. */
async function photosLoaded(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const photos = Array.from(document.querySelectorAll<HTMLImageElement>('.hotel-photo img'));
    return photos.length > 0 && photos.every((img) => img.complete && img.naturalWidth > 0);
  });
}

/** Names on no seed module or sample trip, so each trip-ski-add run shows a fresh 刚加的 row. */
const QUICK_ADD_SNACKS = ['车厘子', '牛肉干', '巧克力', '坚果', '橘子', '饼干', '口香糖', '薯片', '果冻', '话梅', '牛轧糖', '海苔'];
let quickAddRuns = 0;

const PAGES: PageSpec[] = [
  { name: 'login', caption: '登录页：居中的卡片和"用 passkey 登录"。', path: () => '/login', auth: false },
  { name: 'login-mac', caption: 'Mac 版登录页：粘贴设备链接，没有 passkey 按钮。', path: () => '/login', auth: false, userAgent: MAC_UA },
  {
    name: 'invite-device',
    caption: '浏览器打开设备链接：创建 passkey 为主，下面是"直接登录"。',
    path: (ids) => `/invite/${ids.deviceInvite}`,
    auth: false,
  },
  {
    name: 'invite-device-mac',
    caption: 'Mac 版打开设备链接："登录这台 Mac"。',
    path: (ids) => `/invite/${ids.deviceInvite}`,
    auth: false,
    userAgent: MAC_UA,
  },
  { name: 'trips', caption: '行程列表："接下来 / 过去的"两组，每张卡有主题图标和状态 chip；底部（宽屏在顶部）是 tab。', path: () => '/', auth: true },
  { name: 'trip-ski', caption: '滑雪主题：雪山头图、"我是"切换、行程 / 出发前 / 行李 / 回程四张卡，底部浮动栏。宽屏分左右两栏。', path: (ids) => `/trips/${ids.ski}`, auth: true },
  { name: 'trip-home', caption: '回国主题：登机牌头图 JFK → PVG（起降当地时间）和"回家"印章。', path: (ids) => `/trips/${ids.home}`, auth: true },
  { name: 'trip-default', caption: '默认主题：一趟过去的出差，大部分已经勾上。', path: (ids) => `/trips/${ids.default}`, auth: true },
  { name: 'trip-ski-return', caption: '退房检查：带回去的（按类别）和要带回的，勾记在回程段上。', path: (ids) => `/trips/${ids.ski}/return`, auth: true },
  {
    name: 'trip-ski-add',
    caption: '点"添加"后的快速添加：回车连着加、按模块建议、刚加的写出类别并可撤销。手机上贴底，宽屏居中 480px。',
    path: (ids) => `/trips/${ids.ski}`,
    auth: true,
    async prepare(page) {
      await page.getByRole('button', { name: '添加', exact: true }).click();
      const dialog = page.getByRole('dialog');
      const box = dialog.getByLabel('名称');
      // Sample data is reset once per run but this shot runs once per variant, so each run adds a different snack.
      const snack = QUICK_ADD_SNACKS[quickAddRuns++ % QUICK_ADD_SNACKS.length];
      await box.fill(snack);
      await box.press('Enter');
      await dialog.getByRole('button', { name: `撤销「${snack}」` }).waitFor();
      await box.fill('健');
      await dialog.getByRole('list', { name: '建议' }).waitFor();
    },
  },
  {
    name: 'trip-stay',
    caption: '住着的时候：行程页最上面是今晚的酒店，带照片、退房时间、确认号和地图 / 电话 / 网站。',
    path: (ids) => `/trips/${ids.ski}`,
    auth: true,
    now: (ids) => `${ids.stayFrom}T20:00:00-07:00`,
    prepare: photosLoaded,
  },
  { name: 'stay', caption: '住宿页：大照片、入住和退房、确认号可复制。宽屏左右两栏。', path: (ids) => `/trips/${ids.ski}/stays/${ids.stay}`, auth: true, prepare: photosLoaded },
  {
    name: 'stay-edit',
    caption: '编辑住宿：电话、网站、照片链接和预览。',
    path: (ids) => `/trips/${ids.ski}/itinerary/${ids.stay}`,
    auth: true,
    prepare: photosLoaded,
  },
  { name: 'trip-ski-edit', caption: '编辑行程：基本信息、同行的人、行程项、套用的模块、删除。', path: (ids) => `/trips/${ids.ski}/edit`, auth: true },
  { name: 'itinerary-new', caption: '添加航班：起飞 / 到达各自的当地时间和时区。', path: (ids) => `/trips/${ids.ski}/itinerary/new?type=flight`, auth: true },
  { name: 'new-trip-1', caption: '新建第 1 步：名称、日期、目的地、同行的人、标签。', path: () => '/trips/new', auth: true },
  {
    name: 'new-trip-2',
    caption: '新建第 2 步：按行程信息建议的模块开关（填了"滑雪"标签）。',
    path: () => '/trips/new',
    auth: true,
    async prepare(page) {
      await page.getByLabel('名称').fill('Colorado 滑雪');
      await page.getByLabel('出发').fill('2027-02-13');
      await page.getByLabel('结束').fill('2027-02-23');
      await page.getByRole('button', { name: '滑雪', exact: true }).click();
      await page.getByRole('button', { name: '下一步' }).click();
      await page.locator('[data-ready][data-step="2"]').waitFor();
    },
  },
  { name: 'modules', caption: '模块库：每个模块的规则、件数和默认份数 / 可见。', path: () => '/modules', auth: true },
  { name: 'module-edit', caption: '编辑「常备」模块：名称、规则、默认、自定义类别和东西。', path: (ids) => `/modules/${ids.coreModule}`, auth: true },
  { name: 'settings', caption: '设置：主人和 passkey、邀请、偏好、备份、退出。', path: () => '/settings', auth: true },
  {
    name: 'agent-panel',
    caption: 'Mac 版助手面板：流式回复、工具记录、停止 / 新对话。',
    path: () => '/',
    auth: true,
    userAgent: MAC_UA,
    initScript: FAKE_AGENT_BRIDGE,
    async prepare(page) {
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('tp:agent', { detail: { type: 'toggle' } })));
      const box = page.getByLabel('给助手的话');
      await box.fill('把我下周滑雪的机票和酒店导进来');
      await box.press('Enter');
      await page.getByText('添加或更新行程项「Hotel Talisman」').waitFor();
      await page.getByRole('button', { name: '发送' }).waitFor();
    },
  },
];

const SHOT_SIZES = [
  { label: 'mobile', options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { label: 'desktop', options: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } },
] as const;
/** Probed only (light mode): reflow at 320px, small phone, phone landscape, tablet both ways. */
const PROBE_SIZES = [
  { label: '320', options: { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { label: '375', options: { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { label: 'phone-landscape', options: { viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { label: 'tablet', options: { viewport: { width: 768, height: 1024 }, isMobile: false, hasTouch: true, deviceScaleFactor: 2 } },
  { label: 'tablet-landscape', options: { viewport: { width: 1024, height: 768 }, isMobile: false, hasTouch: true, deviceScaleFactor: 2 } },
] as const;
const SCHEMES = ['light', 'dark'] as const;
const OUT = 'screenshots';
const HEADERS = { 'x-trippack': '1' };

interface Result {
  page: string;
  size: string;
  scheme: string;
  file: string | null;
  url: string;
  failures: string[];
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);

async function login(context: BrowserContext, base: string) {
  const res = await context.request.post(`${base}/api/dev/login`, { headers: HEADERS });
  if (!res.ok()) throw new Error(`/api/dev/login 返回 ${res.status()}（开发服务器要带 DEV_MODE=1）`);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function gallery(pages: PageSpec[], results: Result[]): string {
  const sections = pages
    .map((spec) => {
      const shots = results.filter((r) => r.page === spec.name && r.file);
      const problems = results.filter((r) => r.page === spec.name).flatMap((r) => r.failures.map((f) => `${r.size}/${r.scheme}：${f}`));
      const figures = shots
        .map((r) => {
          const name = r.file!.slice(OUT.length + 1);
          return `<figure><a href="${esc(name)}"><img src="${esc(name)}" alt="${esc(`${spec.name} ${r.size} ${r.scheme}`)}" loading="lazy"></a><figcaption>${r.size === 'mobile' ? '手机' : '桌面'} · ${r.scheme === 'light' ? '浅色' : '深色'}</figcaption></figure>`;
        })
        .join('');
      const status = problems.length ? `<ul class="bad">${problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '<p class="ok">探针全部通过</p>';
      return `<section id="${spec.name}"><h2>${spec.name}</h2><p>${esc(spec.caption)}</p>${status}<div class="grid">${figures}</div></section>`;
    })
    .join('\n');
  const nav = pages.map((p) => `<a href="#${p.name}">${p.name}</a>`).join('');
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>TripPack 截图</title>
<style>
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:#E8EBEF;color:#0F172A}
header{position:sticky;top:0;background:#fffe;padding:12px 20px;border-bottom:1px solid #d5dbe3;z-index:1}
h1{margin:0 0 6px;font-size:20px} nav{display:flex;flex-wrap:wrap;gap:6px} nav a{font-size:13px;padding:4px 8px;border-radius:8px;background:#eef2f6;color:#0F172A;text-decoration:none}
section{max-width:1400px;margin:0 auto;padding:20px} h2{margin:0 0 4px;font-size:18px} p{margin:0 0 10px;color:#475569}
.ok{color:#0F766E}.bad{color:#C2410C}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,195px)) repeat(2,minmax(0,1fr));gap:12px;align-items:start}
figure{margin:0}img{width:100%;border-radius:10px;box-shadow:0 4px 14px -6px #0f172a55;background:#fff}figcaption{font-size:12px;color:#475569;margin-top:4px}
@media (max-width:900px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style></head><body>
<header><h1>TripPack 第 1 期截图（${new Date().toLocaleString('zh-CN')}）</h1><nav>${nav}</nav></header>
${sections}
</body></html>
`;
}

async function main(): Promise<void> {
  const base = arg('base') ?? 'http://localhost:5173';
  const only = arg('only')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const pages = only ? PAGES.filter((p) => only.includes(p.name)) : PAGES;
  if (only && pages.length !== only.length) {
    const known = new Set(PAGES.map((p) => p.name));
    throw new Error(`没有这些页面：${only.filter((n) => !known.has(n)).join('、')}`);
  }
  const needsAuth = pages.some((p) => p.auth);

  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const results: Result[] = [];
  let ids: SampleIds = { ski: '', home: '', default: '', stay: '', stayFrom: '', coreModule: '', deviceInvite: '' };

  async function run(spec: PageSpec, page: Page, file: string | null): Promise<string[]> {
    const failures: string[] = [];
    page.on('pageerror', (err) => failures.push(`页面报错：${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') failures.push(`控制台报错：${msg.text().slice(0, 200)}`);
    });
    await page.route(HOTEL_PHOTO_URL, (route) => route.fulfill({ contentType: 'image/svg+xml', body: HOTEL_PHOTO }));
    if (spec.now) await page.clock.setFixedTime(spec.now(ids));
    try {
      await page.goto(`${base}${spec.path(ids)}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-ready]', { timeout: 15_000 });
      await spec.prepare?.(page);
      if (file) await page.screenshot({ path: file, fullPage: true });
      failures.push(...(await page.evaluate(probe)));
    } catch (err) {
      failures.push(`没能打开或截图：${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
    }
    return failures;
  }

  async function pass(label: string, options: BrowserContextOptions, scheme: 'light' | 'dark', save: boolean) {
    const common = { ...options, colorScheme: scheme, reducedMotion: 'reduce', locale: 'zh-CN' } as const;
    // Logged-out pages get their own cookie-free context, or /login would redirect home.
    const anon = await browser.newContext(common);
    const authed = needsAuth ? await browser.newContext(common) : null;
    if (authed) await login(authed, base);
    for (const spec of pages) {
      const file = save ? `${OUT}/${spec.name}-${label}-${scheme}.png` : null;
      // A page with its own user agent (the Mac app) or init script gets a fresh context, closed right after.
      const own = spec.userAgent || spec.initScript ? await browser.newContext({ ...common, userAgent: spec.userAgent }) : null;
      if (own && spec.initScript) await own.addInitScript(spec.initScript);
      if (own && spec.auth) await login(own, base);
      const page = await (own ?? (spec.auth && authed ? authed : anon)).newPage();
      const failures = await run(spec, page, file);
      results.push({ page: spec.name, size: label, scheme, file, url: `${base}${spec.path(ids)}`, failures });
      console.log(`${failures.length ? '✗' : '✓'} ${file ?? `${spec.name} @ ${label}（只跑探针）`}${failures.map((f) => `\n    ${f}`).join('')}`);
      await page.close();
      await own?.close();
    }
    await anon.close();
    await authed?.close();
  }

  try {
    // An owner must exist so /login shows its normal state; sample trips only when a page needs them.
    const setup = await browser.newContext();
    await login(setup, base);
    if (needsAuth) {
      const res = await setup.request.post(`${base}/api/dev/sample-data`, { headers: HEADERS });
      if (!res.ok()) throw new Error(`/api/dev/sample-data 返回 ${res.status()}`);
      ids = { ...ids, ...((await res.json()) as Pick<SampleIds, 'ski' | 'home' | 'default'>) };
      const trip = (await (await setup.request.get(`${base}/api/trips/${ids.ski}`)).json()) as { trip: { startDate: string } };
      ids.stayFrom = trip.trip.startDate;
      const added = await setup.request.post(`${base}/api/trips/${ids.ski}/itinerary`, {
        headers: HEADERS,
        data: {
          type: 'lodging',
          title: 'Example Grand Hotel Denver Downtown',
          vendor: 'Citi Travel',
          address: '1 Example St, Denver, CO 80202',
          startAt: `${ids.stayFrom}T17:00:00-07:00`, // after the sample cabin, so this one is tonight's
          endAt: `${addDays(ids.stayFrom, 3)}T11:00:00-07:00`,
          startTz: 'America/Denver',
          endTz: 'America/Denver',
          confirmation: 'ABC123XYZ',
          imageUrl: HOTEL_PHOTO_URL,
          phone: '+1 303-555-0100',
          website: 'https://www.example.com/',
          note: '高层，安静的房间。停车在地下一层，退房前去前台盖章。',
          externalRef: 'screenshot-stay',
        },
      });
      if (!added.ok()) throw new Error(`添加示例住宿返回 ${added.status()}`);
      const { itinerary } = (await added.json()) as { itinerary: { id: string; externalRef: string | null }[] };
      ids.stay = itinerary.find((i) => i.externalRef === 'screenshot-stay')?.id ?? '';
      const modules = (await (await setup.request.get(`${base}/api/modules`)).json()) as { id: string; name: string }[];
      ids.coreModule = modules.find((m) => m.name === '常备')?.id ?? '';
    }
    const owners = (await (await setup.request.get(`${base}/api/owners`)).json()) as { id: string; isMe: boolean }[];
    const invite = await setup.request.post(`${base}/api/invites`, {
      headers: HEADERS,
      data: { forOwnerId: owners.find((o) => o.isMe)?.id },
    });
    if (!invite.ok()) throw new Error(`/api/invites 返回 ${invite.status()}`);
    ids.deviceInvite = ((await invite.json()) as { url: string }).url.split('/invite/')[1] ?? '';
    await setup.close();

    for (const size of SHOT_SIZES) for (const scheme of SCHEMES) await pass(size.label, size.options, scheme, true);
    for (const size of PROBE_SIZES) await pass(size.label, size.options, 'light', false);
  } finally {
    await browser.close();
  }

  await writeFile(`${OUT}/report.json`, `${JSON.stringify(results, null, 2)}\n`);
  await writeFile(`${OUT}/index.html`, gallery(pages, results));
  const shots = results.filter((r) => r.file).length;
  const failed = results.filter((r) => r.failures.length).length;
  console.log(`\n${shots} 张截图，另外 ${results.length - shots} 次只跑探针；${failed} 次有问题。画廊：${OUT}/index.html，报告：${OUT}/report.json`);
  if (failed) process.exitCode = 1;
}

await main();
