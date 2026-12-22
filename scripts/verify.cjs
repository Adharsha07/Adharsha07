/* End-to-end verification against a running preview or the deployed site.
   Usage: node scripts/verify.cjs <base-url-with-subpath>   (needs playwright; see README "Verify a build")
   The parts run side by side, each in a browser context of its own, so the whole check takes well under a minute. */
const { chromium } = require('playwright');

const BASE = (process.argv[2] || 'http://localhost:4173/Adharsha07/').replace(/\/?$/, '/');
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };

const NEXT = 'button[aria-label="Next step"]';
const box = (id) => `g.node[data-id="${id}"]`;
const oneLine = (t) => t.replace(/\s+/g, ' ').trim();
const LAPTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };

let browser;
const errors = [];
const bad = [];
const assets = [];
async function open(opts = LAPTOP) {
  const page = await (await browser.newContext(opts)).newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
  page.on('response', (r) => { const u = r.url(); if (u.startsWith(new URL(BASE).origin)) { assets.push(u); if (r.status() >= 400) bad.push(`${r.status()} ${u}`); } });
  return page;
}
/** Boxes can lie outside the part of the map that is in view, so they get the click directly. */
const tap = (page, id) => page.locator(box(id)).dispatchEvent('click');
const tooWide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/* ---------- parts ---------- */

async function home() {
  const page = await open();
  await page.goto(BASE);
  await page.waitForSelector('main[data-view="start"] .pic');
  await page.locator('.seg-all summary').click();
  await page.waitForSelector('.seg-card');
  ok('home opens on the overview in numbered segments', (await page.locator('.seg-card').count()) === 7);
  const base = new URL(BASE).pathname;
  const files = await page.$$eval('script[src], link[href]', (els) => els.map((e) => e.getAttribute('src') || e.getAttribute('href')));
  ok('built asset URLs use the repository subpath', files.filter((s) => /\.(js|css|svg)/.test(s)).every((s) => new URL(s, BASE).pathname.startsWith(base)), files.join(' '));
  const picture = await page.getAttribute('meta[property="og:image"]', 'content');
  const got = await page.request.get(new URL(picture.split('/').pop(), BASE).href);
  ok('the share picture has a full address and exists', /^https:\/\//.test(picture) && got.status() === 200 && /image\/png/.test(got.headers()['content-type']), picture);
  const tabs = await page.$$eval('nav.arch-tabs button.tab:not(.about)', (b) => b.map((x) => x.textContent));
  ok('four architectures are listed, each with an everyday and a technical name', tabs.length === 4 && (await page.locator('nav.arch-tabs .tab:not(.about) b + span').count()) === 4, tabs.join(' | '));
  await page.click('.tab.about');
  ok('About opens at the top, with a part in plain words', (await page.$eval('.about-dlg', (d) => d.scrollTop)) === 0 && (await page.locator('.about-dlg .layer-plain').count()) === 1);
}

/** One walkthrough to its end: the words in both layers and a lit box on the screen at each step, without touching the scroll. */
async function run(page, arch, id) {
  await page.goto(`${BASE}?run=${id}#/${arch}/${id}`);
  await page.waitForSelector(`main[data-arch="${arch}"] svg.diagram g.node`);
  const total = await page.$eval('.cap-head', (c) => Number(/(\d+) steps/.exec(c.textContent)[1]));
  const r = { steps: 0, total, off: [], layers: true, wide: [] };
  while (await page.locator(NEXT).isEnabled()) {
    await page.click(NEXT);
    r.steps++;
    if (r.steps > 60) break;
    const s = await page.evaluate(() => {
      const w = document.querySelector('.diagram-wrap').getBoundingClientRect();
      const c = document.querySelector('.caption').getBoundingClientRect();
      const [top, bottom] = [Math.max(0, w.top) - 4, Math.min(window.innerHeight, w.bottom) + 4];
      const lit = [...document.querySelectorAll('g.node.focus .shape')].map((e) => e.getBoundingClientRect());
      return {
        words: c.top >= -1 && c.bottom <= window.innerHeight + 1,
        lit: lit.some((b) => b.top >= top && b.bottom <= bottom && b.left >= w.left - 4 && b.right <= w.right + 4),
        layers: ['.layer-plain p', '.layer-tech p'].every((x) => document.querySelector(`.caption ${x}`)?.textContent.length > 20),
        wide: [...document.querySelectorAll('.p-body')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.getAttribute('aria-label')),
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    if (!s.words || !s.lit) r.off.push(r.steps);
    if (!s.layers) r.layers = false;
    r.wide.push(...s.wide, ...(s.page > 0 ? [`page at step ${r.steps}`] : []));
  }
  r.stops = await page.locator('.caption.is-error, .caption.is-notice').count();
  r.end = await page.locator('.run-end').count();
  return r;
}

async function walkthroughs(arch) {
  const page = await open({ ...LAPTOP, reducedMotion: 'reduce' });
  await page.goto(`${BASE}#/${arch}/map`);
  await page.waitForSelector(`main[data-arch="${arch}"] svg.diagram g.node`);
  const ids = await page.$$eval('g.node', (g) => g.map((x) => x.dataset.id));
  const runs = [];
  for (let i = 0, n = await page.locator('.scn').count(); i < n; i++) {
    await page.locator('.scn').nth(i).click();
    const on = page.locator('.scn.on');
    runs.push({ id: page.url().split('/').pop(), name: oneLine(await on.innerText()), kind: /kind-(\w+)/.exec(await on.getAttribute('class'))[1] });
  }
  ok(`[${arch}] the map shows ${ids.length} components and ${runs.length} walkthroughs`, ids.length > 8 && new Set(runs.map((r) => r.id)).size === runs.length && runs.length >= 4);

  // drill into every component
  let whole = 0;
  for (const id of ids) {
    await tap(page, id);
    const at = await page.evaluate(() => ({ h2: document.querySelector('.panel-body.component h2')?.textContent, qs: document.querySelectorAll('.panel-body.component .qa').length, layers: document.querySelectorAll('.panel-body.component > .layers .layer').length, both: document.querySelectorAll('.panel-body.component .qa .plain-first').length }));
    if (at.h2 && at.qs === 6 && at.layers === 3 && at.both === (arch === 'healthcare' ? 6 : 0)) whole++;
  }
  ok(`[${arch}] all ${ids.length} components open with three layers and six questions`, whole === ids.length, `${whole}/${ids.length}`);

  const phonePage = await open({ ...PHONE, reducedMotion: 'reduce' });
  const play = async (p, where) => {
    for (const { id, name, kind } of runs) {
      const r = await run(p, arch, id);
      const stops = kind === 'failure' || kind === 'ambiguous';
      const good = r.steps === r.total && r.stops === (stops ? 1 : 0) && r.end === 1 && r.layers && !r.off.length && !r.wide.length;
      ok(`[${arch}] ${where}: “${name}” plays ${r.steps} steps to the end, always with its words and a lit box on the screen`, good,
        [stops && 'stops with an explanation', r.off.length && `not on screen: ${r.off}`, !r.layers && 'a layer is missing', r.wide.length && `too wide: ${[...new Set(r.wide)]}`, r.steps !== r.total && `${r.steps} of ${r.total}`].filter(Boolean).join(' · '));
      if (stops && where === 'laptop') {
        const why = await p.locator('.error-box').innerText();
        ok(`[${arch}] “${name}” shows the cause and what the person sees, on one marked box`, /why it stopped/i.test(why) && /what the person sees/i.test(why) && (await p.locator('g.node.error, g.node.notice').count()) === 1);
      }
    }
  };
  await Promise.all([play(page, 'laptop'), play(phonePage, 'phone')]);
}

async function playback() {
  const page = await open();
  await page.goto(`${BASE}#/rag/ask`);
  await page.waitForSelector('main[data-arch="rag"] svg.diagram');
  const count = () => page.locator('.count').innerText();
  await page.selectOption('select[aria-label="Playback speed"]', '2');
  await page.click('button[aria-label="Play walkthrough"]');
  await page.waitForFunction(() => /Step 1 /.test(document.querySelector('.count').textContent), null, { timeout: 20000 });
  const t0 = Date.now();
  await page.waitForFunction(() => /Step 2 /.test(document.querySelector('.count').textContent), null, { timeout: 20000 });
  const stay = (Date.now() - t0) / 1000;
  ok('Play stays on a step long enough to read it', stay > 2, `${stay.toFixed(1)} s for the first step at double speed`);
  await page.click('button[aria-label="Pause walkthrough"]');
  const paused = await count();
  await page.waitForTimeout(6000);
  ok('Pause keeps the current step', paused === (await count()), paused);
  await page.click('button[aria-label="Back one step"]');
  const back = await count();
  await page.keyboard.press('ArrowRight');
  ok('Back and the right arrow key step through the run', back !== paused && (await count()) === paused, `${paused} → ${back} → ${await count()}`);
  await page.reload();
  await page.waitForSelector('.cap-count');
  ok('a refresh keeps the place', /Step 2 of/.test(await page.locator('.cap-count').innerText()), page.url().split('#')[1]);
  await page.click('button[aria-label="Reset to the system overview"]');
  ok('Reset returns to the overview', (await count()) === 'Overview');
  await page.focus('g.node >> nth=3');
  await page.keyboard.press('Enter');
  ok('components open from the keyboard', (await page.locator('.panel-body.component').count()) === 1);
}

async function tools() {
  const page = await open();
  await page.goto(`${BASE}#/rag/box/chunk`);
  await page.waitForSelector('.chunk-chips');
  const before = await page.locator('.chunk-chips span').count();
  await page.fill('#co', '0');
  await page.fill('#cs', '30');
  const after = await page.locator('.chunk-chips span').count();
  ok('chunk explorer recomputes boundaries and reports split facts', before !== after, `${before}→${after} chips; ${(await page.locator('.verdict').first().innerText()).slice(0, 60)}`);
  await tap(page, 'retriever');
  await page.fill('#sq', 'renew my credentials');
  ok('search comparison: keyword finds nothing, semantic and hybrid still find the key chunk', (await page.locator('.widget >> text=No chunk contains a query term.').count()) === 1 && (await page.locator('.widget table.data tr.hit').count()) >= 1);
  await page.fill('#sq', 'ERR_KEY_EXPIRED');
  ok('search comparison: keyword finds the identifier, semantic has no signal', (await page.locator('.widget >> text=No signal').count()) === 1);

  await page.goto(`${BASE}#/prediction/box/decision`);
  await page.waitForSelector('main[data-arch="prediction"] #th');
  const d0 = await page.locator('.decision').first().innerText();
  await page.fill('#th', '0.9');
  const d1 = await page.locator('.decision').first().innerText();
  ok('threshold slider changes the application decision', d0 !== d1, `${d0.slice(-45)} → ${d1.slice(-45)}`);
}

async function hospitalTools() {
  const page = await open();
  await page.goto(`${BASE}#/healthcare/map`);
  await page.waitForSelector('main[data-arch="healthcare"] svg.diagram g.node');
  const tags = (await page.$$eval('text.edge-tag', (t) => t.map((x) => x.textContent))).sort().join(',');
  ok('[healthcare] the review decision shows its Yes and No branches on the map', tags === 'No,Yes', tags);
  await page.goto(`${BASE}#/healthcare/policy/19`);
  await page.waitForSelector('g.edge-active', { state: 'attached' });
  const above = await page.evaluate(() => {
    const kids = [...document.querySelector('svg.diagram').children];
    const labels = kids.flatMap((k, i) => (k.querySelector('.band-label') ? [i] : []));
    return labels.length > 0 && Math.min(...labels) > Math.max(...kids.map((k, i) => (k.matches('.edge, .edge-active') ? i : -1)));
  });
  ok('[healthcare] band names are drawn above the connections, the active one too, so a line never runs through them', above);

  await tap(page, 'sec');
  const cell = async (name) => { await page.locator(`table.matrix button[aria-label^="${name}"]`).click(); return oneLine(await page.locator('.widget .decision').first().innerText()); };
  const denied = await cell('Healthcare analyst, Clinical Document Intelligence');
  const allowed = await cell('Doctor, Clinical Knowledge Assistant');
  ok('[healthcare] role matrix: an analyst is denied documents, a doctor is allowed policies', /: (DENY|NO)\b/.test(denied) && /: (ALLOW|YES)/.test(allowed), `${denied.slice(0, 60)} | ${allowed.slice(0, 60)}`);
  await page.fill('#hp-text', 'Summarise the letter for Aiden Marsh (MRN 4820193).');
  const marks = await page.locator('mark.phi-mark').count();
  const redacted = await page.locator('.widget .calc.wrap').innerText();
  ok('[healthcare] PHI widget finds the name and record number and shows placeholders', marks === 2 && /\[NAME_1\]/.test(redacted) && /\[MRN_1\]/.test(redacted), oneLine(redacted));
  await page.selectOption('#hp-role', 'analyst');
  ok('[healthcare] PHI widget: an analyst is refused when identifiers are present, and nothing is passed on', (await page.locator('.verdict.bad').count()) === 1 && (await page.locator('.widget .calc.wrap').count()) === 0);
  await page.fill('#hp-text', 'Did Aiden eat lunch today?');
  ok('[healthcare] PHI widget points out a first name the rules did not recognise', /left alone: Aiden/.test(await page.locator('.note.warn').innerText()));

  await tap(page, 'route');
  const ask = async (text) => { await page.fill('#hi-text', text); return oneLine(await page.locator('.widget .decision').innerText()); };
  const vague = await ask('Show me the report for ward 4.');
  const forecast = await ask('Forecast ED patient volume for the next 7 days');
  await page.selectOption('#hi-role', 'analyst');
  const refused = await ask('Summarise the latest discharge letter and list the medications.');
  ok('[healthcare] router: asks when unclear, routes a clear question, and applies the role check after routing', /^Unclear/.test(vague) && /Patient Volume Forecasting/.test(forecast) && /refused for this role/.test(refused), [vague, forecast, refused].map((x) => x.slice(0, 60)).join(' | '));

  await tap(page, 'check');
  const decision = async () => oneLine(await page.locator('.widget .decision').innerText());
  const none = await decision();
  await page.locator('label.check', { hasText: 'recommends an action' }).click();
  const person = await decision();
  ok('[healthcare] review rules: nothing applies by default, and a proposed action sends it to a person', /No review needed/.test(none) && /person must review/i.test(person), `${none.slice(0, 50)} → ${person.slice(0, 50)}`);
}

async function stages() {
  const page = await open();
  await page.goto(`${BASE}#/healthcare/map`);
  await page.waitForSelector('main[data-arch="healthcare"] svg.diagram g.node');
  await page.locator('.view-switch button', { hasText: 'Stages' }).click();
  await page.waitForSelector('main[data-view="stages"]');
  const paths = (await page.$$eval('.path-chips .scn', (b) => b.map((x) => x.textContent))).map(oneLine);
  ok('[healthcare] the stages show five capabilities and the evaluation, each as its own path', paths.length === 6, paths.join(' | '));
  const drawn = [];
  for (let k = 0; k < paths.length; k++) {
    await page.locator('.path-chips .scn').nth(k).click();
    const n = await page.locator('.stg-pill').count();
    let good = n === Number(/(\d+) stages/.exec(paths[k])[1]);
    for (let i = 0; i < n; i++) {
      await page.locator('.stg-pill').nth(i).click();
      await page.waitForFunction((x) => document.querySelector('.stg-card .kicker')?.textContent.includes(`Stage ${x} of`), i + 1);
      const c = await page.evaluate(() => ['.fc .fc-box', '.fc .fc-box.kind-decision', '.fc .fc-branch', '.stg-card .layers .layer', '.fc .fc-box .fc-tech', '.fc .fc-side .fc-tech', '.stg-io .fc-tech'].map((s) => document.querySelectorAll(s).length));
      if (c[0] < 4 || c[1] !== c[2] || c[3] !== 3 || c[4] !== c[0] || c[5] !== c[2] || c[6] !== 1) good = false;
    }
    drawn.push(`${await page.$eval('main', (m) => m.dataset.path)}:${n}${good ? '' : '!'}`);
  }
  ok('[healthcare] every stage has three layers and a flowchart, every box and exit has both versions, and every decision shows its side branch', drawn.every((x) => !x.endsWith('!')), drawn.join(' '));

  await page.goto(`${BASE}#/healthcare/stages/knowledge/clean`);
  await page.locator('.fc-box', { hasText: 'Write out abbreviations' }).click();
  const det = await page.locator('.stg-detail').innerText();
  ok('[healthcare] a box opens what happens, why and a computed example', /what happens/i.test(det) && /why/i.test(det) && /meds → medicines \(1\)/.test(det) && /gained: hour, medicine/.test(det), oneLine(det).slice(0, 70));
  await page.goto(`${BASE}#/healthcare/stages/retrieve/search`);
  await page.waitForFunction(() => document.querySelector('.stg-detail h2')?.textContent === 'Find the closest passages');
  await page.keyboard.press('ArrowRight');
  const nextBox = await page.locator('.stg-detail h2').innerText();
  ok('[healthcare] an older stage link still opens its box, and the arrow key moves to the next box', /close enough/.test(nextBox) && /#\/healthcare\/stages\/knowledge\/retrieve\/floor$/.test(page.url()), `${nextBox} · ${page.url().split('#')[1]}`);
  await page.goto(`${BASE}#/healthcare/stages/workflow/verify/check1`);
  await page.waitForFunction(() => document.querySelector('.stg-detail h2')?.textContent === 'Does it follow every rule?');
  ok('[healthcare] a path link opens the right box with its computed check', /FAIL/.test(await page.locator('.stg-detail').innerText()));
  await page.locator('.view-switch button', { hasText: 'System map' }).click();
  await page.waitForSelector('main[data-arch="healthcare"] svg.diagram g.node');
  ok('[healthcare] the view switch returns to the system map', (await page.locator('main[data-view="stages"]').count()) === 0);
}

async function tourAndQuiz() {
  const page = await open({ ...LAPTOP, reducedMotion: 'reduce' });
  await page.goto(BASE);
  await page.locator('.start-act .btn.primary').click();
  const segments = [];
  for (let i = 0; i < 7; i++) {
    await page.waitForSelector('.tour svg.diagram');
    segments.push(page.url().split('/').pop());
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(80);
  }
  ok('[healthcare] the tour goes through seven segments', new Set(segments).size === 7, segments.join(' → '));

  // answer every quick check: the choice does not matter, the explanation and the score do
  let asked = 0;
  let explained = 0;
  for (const s of segments) {
    await page.goto(`${BASE}#/healthcare/quiz/${s}`);
    await page.waitForSelector('.quiz h3');
    while (await page.locator('.qtop', { hasText: 'Question' }).count()) {
      asked++;
      if (await page.locator('.opts').count()) await page.locator('.opt').first().click();
      else if (await page.locator('.find').count()) await page.locator('.find g.node:not([aria-hidden])').first().dispatchEvent('click');
      else {
        for (let i = 0, n = await page.locator('.pc:not(.t)').count(); i < n; i++) {
          await page.locator('.pc:not(.t)').nth(i).click();
          await page.locator('.pc.t').nth(i).click();
        }
        await page.locator('.quiz .btn.primary').click();
      }
      const fb = await page.evaluate(() => ['.say', '.fb .layer-plain p', '.fb .layer-tech p'].map((x) => document.querySelector(x)?.textContent));
      if (fb.every((t) => t && t.length > 10)) explained++;
      await page.locator('.fb .btn.primary').click();
    }
  }
  ok('[healthcare] the quiz asks 21 questions and explains every answer in both layers', asked === 21 && explained === 21, `${explained} of ${asked}`);
  await page.goto(`${BASE}#/healthcare/quiz/order`);
  for (const s of ['People ask', 'Front door', 'Router', 'The work', 'Data and AI models', 'Safety checks']) await page.locator('.pool button', { hasText: s }).click();
  await page.locator('.quiz .btn.primary').click();
  ok('[healthcare] the journey in the right order is accepted', (await page.locator('.say.yes').count()) === 1, oneLine(await page.locator('.say').innerText()));
  await page.goto(`${BASE}#/healthcare/quiz`);
  await page.reload();
  await page.waitForSelector('.big');
  const score = oneLine(await page.locator('.big').innerText());
  const left = await page.locator('.res li.todo').count();
  await page.locator('.quiz-note .link').click();
  ok('[healthcare] scores survive a refresh and can be cleared', /of 7 ?segments understood/.test(score) && left === 0 && (await page.locator('.res li.todo').count()) === 8, score);
}

/** The first page: the whole system in one picture, and a question that lights up its way through it. */
async function askPicture() {
  const page = await open();
  await page.goto(BASE);
  await page.waitForSelector('.pic .tile');
  const tiles = await page.$$eval('.pic .tile', (t) => t.map((x) => [!!x.querySelector('b + span')?.textContent, !!x.querySelector('small')?.textContent]));
  ok('[healthcare] one picture shows all seven segments, each in plain words and with its technical name', tiles.length === 7 && tiles.flat().every(Boolean));
  const ends = [];
  const chips = page.locator('.ask-form .presets button');
  for (let i = 0, n = await chips.count(); i < n; i++) {
    await chips.nth(i).click();
    await page.waitForSelector('.stops li', { state: 'detached' });
    await page.waitForSelector('.stops li');
    ends.push([await page.locator('.tile.lit').count(), await page.locator('.stops li').count(), await page.locator('.tile[class*="end-"]').count()].join('/'));
  }
  ok('[healthcare] each example question lights up its way, and shows where it stops', ends.join(' ') === '6/6/0 6/6/0 6/6/0 6/6/1 6/6/1 3/3/1 2/2/1', ends.join(' '));
  await page.fill('.ask-row input', 'hello there');
  await page.keyboard.press('Enter');
  await page.locator('.choices button').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.stops li').length === 6);
  ok('[healthcare] an unclear question is asked back, and goes on after a choice', true);
  await page.locator('.pic .tile').nth(2).click();
  await page.waitForSelector('.tour svg.diagram');
  const opened = page.url().split('/').pop();
  await page.goBack();
  await page.waitForSelector('.stops li');
  ok('[healthcare] a part of the picture opens its segment, and the question is still there on the way back', opened === 'router' && (await page.inputValue('.ask-row input')) === 'hello there', opened);
}

/** Every segment has something to try, and it opens in place. */
async function tryHere() {
  const page = await open();
  const said = {};
  for (const s of ['people', 'door', 'router', 'work', 'data', 'safety', 'quality']) {
    await page.goto(`${BASE}#/healthcare/tour/${s}`);
    await page.waitForFunction((x) => location.hash.endsWith(x) && document.querySelector('.tour .tool-list.here button'), s);
    await page.locator('.tool-list.here > li > button').first().click();
    await page.waitForSelector('.try-it .widget');
    if (s === 'work') { await page.locator('#hg-n').fill('171'); await page.getByRole('button', { name: 'Show the forecast' }).click(); }
    if (s === 'quality') await page.getByRole('button', { name: 'Careful fix' }).click();
    said[s] = oneLine(await page.locator('.try-it').innerText());
    if (!page.url().endsWith(`tour/${s}`)) said[s] = '';
  }
  ok('[healthcare] each of the seven segments has a tool that opens in place', Object.values(said).every(Boolean));
  ok('[healthcare] the four small tools give the right result', /You are turned away/.test(said.people) && /Exactly your number/.test(said.work) && /Closest page: Deterioration/.test(said.data) && /10 of 10 right: it may go live/.test(said.quality));
}

async function reducedMotion() {
  const page = await open({ ...LAPTOP, reducedMotion: 'reduce' });
  await page.goto(`${BASE}#/rag/ask/2`);
  await page.waitForSelector('.edge-run', { state: 'attached' });
  const packets = await page.locator('.packet').count();
  const anim = await page.$eval('.edge-run', (e) => getComputedStyle(e).animationName);
  ok('reduced motion: no moving packet and no dash animation', packets === 0 && anim === 'none', `packets=${packets} animation=${anim}`);
}

async function phone() {
  const page = await open(PHONE);
  const wide = [];
  for (const h of ['', '#/healthcare/tour/door', '#/healthcare/map', '#/healthcare/stages/analytics/query/lint', '#/healthcare/quiz', '#/healthcare/quiz/door', '#/rag', '#/prediction', '#/agent']) {
    await page.goto(`${BASE}?p=${encodeURIComponent(h)}${h}`);
    await page.waitForSelector('main:not(.loading)');
    if ((await tooWide(page)) > 0) wide.push(h || 'home');
  }
  ok('phone: no page scrolls sideways', !wide.length, wide.join(' '));
  const hidden = [];
  for (const s of ['people', 'door', 'router', 'work', 'data', 'safety', 'quality']) {
    await page.goto(`${BASE}?p=${s}#/healthcare/tour/${s}`);
    await page.waitForSelector('.tour-plain .layer-plain');
    const cut = await page.evaluate(() => document.querySelector('.tour-plain .layer-plain').getBoundingClientRect().bottom - document.querySelector('.seg-nav').getBoundingClientRect().top);
    if (cut > 0) hidden.push(`${s} by ${Math.round(cut)}px`);
  }
  ok('phone: the plain words of every segment are on the first screen', !hidden.length, hidden.join(', '));
  await page.goto(`${BASE}#/healthcare/stages/analytics/query/lint`);
  await page.waitForSelector('.fc-row.has-branch');
  ok('phone: a branch sits under its decision', await page.$eval('.fc-row.has-branch', (r) => r.querySelector('.fc-branch').getBoundingClientRect().top >= r.querySelector('.fc-box').getBoundingClientRect().bottom - 1));
  await page.goto(`${BASE}#/prediction/uncertain/4`);
  await page.waitForSelector('.cap-count');
  const btn = await page.$eval(NEXT, (b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  ok('phone: the step buttons are at least 40px', btn[0] >= 40 && btn[1] >= 40, btn.join('x'));
}

/* ---------- run ---------- */

(async () => {
  browser = await chromium.launch();
  const parts = { home, playback, tools, hospitalTools, stages, askPicture, tryHere, tourAndQuiz, reducedMotion, phone };
  ['rag', 'prediction', 'agent', 'healthcare'].forEach((id) => { parts[`walkthroughs of ${id}`] = () => walkthroughs(id); });
  await Promise.all(Object.entries(parts).map(([name, part]) => part().catch((e) => ok(`the part “${name}” runs to its end`, false, e.message.split('\n')[0]))));

  const base = new URL(BASE).pathname;
  ok('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  ok(`all ${assets.length} same-origin requests succeeded (no 4xx/5xx)`, bad.length === 0, bad.slice(0, 3).join(' | '));
  ok('every request stayed under the repository subpath', assets.every((u) => new URL(u).pathname.startsWith(base)), assets.filter((u) => !new URL(u).pathname.startsWith(base)).join(' '));

  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  failed.forEach((r) => console.log(`FAILED  ${r.name}  ${r.detail}`));
  process.exit(failed.length ? 1 : 0);
})();
