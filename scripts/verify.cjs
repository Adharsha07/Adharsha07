/* End-to-end verification against a running preview or the deployed site.
   Usage: node scripts/verify.cjs <base-url-with-subpath>   (needs playwright; see README "Verify a build") */
const { chromium } = require('playwright');

const BASE = (process.argv[2] || 'http://localhost:4173/Adharsha07/').replace(/\/?$/, '/');
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  const errors = [];
  const bad = [];
  const assets = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
  page.on('response', (r) => { const u = r.url(); if (u.startsWith(new URL(BASE).origin)) { assets.push(u); if (r.status() >= 400) bad.push(`${r.status()} ${u}`); } });

  await page.goto(BASE);
  await page.waitForSelector('svg.diagram');
  ok('home screen opens directly on the architecture diagram', (await page.locator('g.node').count()) > 10);
  const base = new URL(BASE).pathname;
  const scripts = await page.$$eval('script[src], link[href]', (els) => els.map((e) => e.getAttribute('src') || e.getAttribute('href')));
  ok('built asset URLs use the repository subpath', scripts.filter((s) => /\.(js|css|svg)/.test(s)).every((s) => new URL(s, BASE).pathname.startsWith(base)), scripts.join(' '));

  const archs = await page.$$eval('nav.arch-tabs button.tab:not(.about)', (b) => b.map((x) => x.textContent));
  ok('four architectures are listed', archs.length === 4, archs.join(' | '));

  const ids = ['rag', 'prediction', 'agent', 'healthcare'];
  for (const id of ids) {
    await page.goto(`${BASE}#/${id}`);
    await page.waitForSelector(`main[data-arch="${id}"] svg.diagram g.node`);
    await page.waitForTimeout(150);
    const nodeCount = await page.locator('g.node').count();
    const chips = await page.$$eval('.scn', (b) => b.map((x) => x.textContent));
    ok(`[${id}] overview renders ${nodeCount} components and ${chips.length} scenarios`, nodeCount > 8 && chips.length >= 3, chips.join(' | '));

    // play every scenario to the end
    for (let s = 0; s < chips.length; s++) {
      await page.locator('.scn').nth(s).click();
      await page.waitForTimeout(80);
      const label = await page.locator('.scn.on').innerText();
      let steps = 0;
      const seen = new Set();
      while (await page.locator('button[aria-label="Next step"]').isEnabled()) {
        await page.click('button[aria-label="Next step"]');
        steps++;
        seen.add(await page.locator('.caption h3').innerText());
        if (steps > 40) break;
      }
      const total = (await page.locator('.count').innerText()).match(/\/ (\d+)/)?.[1];
      const errBox = await page.locator('.caption.is-error, .caption.is-notice').count();
      const kind = (await page.locator('.scn.on').getAttribute('class')).match(/kind-(\w+)/)[1];
      const expectErr = kind === 'failure' || kind === 'ambiguous';
      ok(`[${id}] "${label.replace(/\s+/g, ' ')}" plays ${steps} steps to the end`, String(steps) === total && (expectErr ? errBox === 1 : errBox === 0), `${kind}${errBox ? ' · stops with explanation' : ''}`);
      if (expectErr) {
        await page.click('#tab-step');
        const hasBox = await page.locator('.error-box').count();
        const hasCaller = /what the caller receives/i.test(await page.locator('.error-box').innerText());
        const nextDisabled = !(await page.locator('button[aria-label="Next step"]').isEnabled());
        const stoppedNode = await page.locator('g.node.error, g.node.notice').count();
        ok(`[${id}] ${kind} run stops at the failing component and shows cause + caller response`, hasBox === 1 && hasCaller && nextDisabled && stoppedNode === 1);
      }
      await page.click('button[aria-label="Reset to the system overview"]');
    }

    // drill into every component
    let drilled = 0;
    const labels = await page.$$eval('g.node', (g) => g.map((x) => x.getAttribute('aria-label')));
    for (let i = 0; i < labels.length; i++) {
      await page.locator('g.node').nth(i).click();
      const h2 = await page.locator('.panel-body.component h2').innerText();
      const qs = await page.locator('.panel-body.component h3 .q').count();
      const visible = await page.locator('svg.diagram').isVisible();
      if (qs === 6 && visible && h2) drilled++;
    }
    ok(`[${id}] all ${labels.length} component drill-downs show the six questions while the full map stays visible`, drilled === labels.length, `${drilled}/${labels.length}`);
  }

  // playback controls on the RAG success walkthrough
  await page.goto(`${BASE}#/rag/ask`);
  await page.waitForSelector('main[data-arch="rag"] svg.diagram');
  await page.selectOption('select[aria-label="Playback speed"]', '2');
  await page.click('button[aria-label="Play walkthrough"]');
  await page.waitForTimeout(3300);
  await page.click('button[aria-label="Pause playback"]');
  const paused = await page.locator('.count').innerText();
  await page.waitForTimeout(3300);
  const still = await page.locator('.count').innerText();
  ok('Play advances and Pause preserves the current step', /Step [2-9]/.test(paused) && paused === still, `${paused} → after pause ${still}`);
  await page.click('button[aria-label="Back one step"]');
  const back = await page.locator('.count').innerText();
  await page.keyboard.press('ArrowRight');
  const kb = await page.locator('.count').innerText();
  ok('Back and keyboard ArrowRight step through the run', back !== paused && kb === paused, `${paused} → back ${back} → → ${kb}`);
  await page.click('button[aria-label="Reset to the system overview"]');
  ok('Reset returns to the overview', (await page.locator('.count').innerText()) === 'Overview');
  await page.focus('g.node >> nth=3');
  await page.keyboard.press('Enter');
  ok('components open from the keyboard', (await page.locator('.panel-body.component').count()) === 1);

  // interactive widgets
  await page.locator('g.node[aria-label^="Chunker"]').click();
  const before = await page.locator('.chunk-chips span').count();
  await page.fill('#co', '0');
  await page.fill('#cs', '30');
  const after = await page.locator('.chunk-chips span').count();
  const verdict = await page.locator('.verdict').first().innerText();
  ok('chunk explorer recomputes boundaries and reports split facts', before !== after, `${before}→${after} chips; ${verdict.slice(0, 60)}`);
  await page.locator('g.node[aria-label^="Hybrid retriever"]').click();
  await page.fill('#sq', 'renew my credentials');
  ok('search comparison: keyword finds nothing, semantic and hybrid still find the key chunk', (await page.locator('.widget >> text=No chunk contains a query term.').count()) === 1 && (await page.locator('.widget table.data tr.hit').count()) >= 1);
  await page.fill('#sq', 'ERR_KEY_EXPIRED');
  ok('search comparison: keyword finds the identifier, semantic has no signal', (await page.locator('.widget >> text=No signal').count()) === 1);

  await page.goto(`${BASE}#/prediction/predict`);
  await page.waitForSelector('main[data-arch="prediction"] svg.diagram');
  await page.locator('g.node[aria-label^="Decision rule"]').click();
  const d0 = await page.locator('.decision').first().innerText();
  await page.fill('#th', '0.9');
  const d1 = await page.locator('.decision').first().innerText();
  ok('threshold slider changes the application decision', d0 !== d1, `${d0.slice(-45)} → ${d1.slice(-45)}`);

  // healthcare assistant: map details and widgets
  await page.goto(`${BASE}#/healthcare`);
  await page.waitForSelector('main[data-arch="healthcare"] svg.diagram g.node');
  const tags = (await page.$$eval('text.edge-tag', (t) => t.map((x) => x.textContent))).sort().join(',');
  ok('[healthcare] the review decision shows its Yes and No branches on the map', tags === 'No,Yes', tags);
  const zoneLabelsAbove = await page.evaluate(() => {
    const svg = document.querySelector('svg.diagram');
    const kids = [...svg.children];
    const lastEdge = Math.max(...kids.map((k, i) => (k.classList.contains('edge') ? i : -1)));
    const firstLabel = Math.min(...kids.map((k, i) => (k.classList.contains('zone-label') ? i : 1e9)));
    return firstLabel > lastEdge;
  });
  ok('[healthcare] zone names are drawn above the connections so a line never runs through them', zoneLabelsAbove);

  await page.locator('g.node[aria-label^="Authentication"]').click();
  await page.locator('table.matrix button[aria-label^="Healthcare analyst, Clinical Document Intelligence"]').click();
  const denied = await page.locator('.widget .decision').first().innerText();
  await page.locator('table.matrix button[aria-label^="Doctor, Clinical Knowledge Assistant"]').click();
  const allowed = await page.locator('.widget .decision').first().innerText();
  ok('[healthcare] role matrix: an analyst is denied documents, a doctor is allowed policies', /DENY/.test(denied) && /ALLOW/.test(allowed), `${denied.split('\n')[0]} | ${allowed.split('\n')[0]}`);
  await page.fill('#hp-text', 'Summarise the letter for Aiden Marsh (MRN 4820193).');
  const marks = await page.locator('mark.phi-mark').count();
  const redacted = await page.locator('.widget .calc.wrap').innerText();
  ok('[healthcare] PHI widget finds the name and record number and shows placeholders', marks === 2 && /\[NAME_1\]/.test(redacted) && /\[MRN_1\]/.test(redacted), redacted.replace(/\s+/g, ' '));
  await page.selectOption('#hp-role', 'analyst');
  ok('[healthcare] PHI widget: an analyst is refused when identifiers are present, and nothing is passed on', (await page.locator('.verdict.bad').count()) === 1 && (await page.locator('.widget .calc.wrap').count()) === 0);
  await page.fill('#hp-text', 'Did Aiden eat lunch today?');
  ok('[healthcare] PHI widget points out a first name the rules did not recognise', /left alone: Aiden/.test(await page.locator('.note.warn').innerText()));

  await page.locator('g.node[aria-label^="Identify User Intent"]').click();
  await page.fill('#hi-text', 'Show me the report for ward 4.');
  const vague = await page.locator('.widget .decision').innerText();
  await page.fill('#hi-text', 'Forecast ED patient volume for the next 7 days');
  const fcast = await page.locator('.widget .decision').innerText();
  await page.selectOption('#hi-role', 'analyst');
  await page.fill('#hi-text', 'Summarise the latest discharge letter and list the medications.');
  const refused = await page.locator('.widget .decision').innerText();
  ok('[healthcare] router: asks when unclear, routes a clear question, and applies the role check after routing', /^Unclear/.test(vague) && /Route to Patient Volume Forecasting/.test(fcast) && /refused for this role/.test(refused), `${vague.split('\n')[0]} | ${fcast.split('\n')[0]} | ${refused.split('\n')[0]}`);

  await page.locator('g.node[aria-label^="Human Review Required"]').click();
  const noRev = await page.locator('.widget .decision').innerText();
  await page.locator('label.check', { hasText: 'recommends an action' }).click();
  const rev = await page.locator('.widget .decision').innerText();
  ok('[healthcare] review rules: nothing applies by default, and a proposed action sends it to a person', /No review needed/.test(noRev) && /person must review/i.test(rev), `${noRev.split('\n')[0]} → ${rev.split('\n')[0]}`);

  // healthcare: the six stages view
  await page.goto(`${BASE}#/healthcare`);
  await page.waitForSelector('main[data-arch="healthcare"] svg.diagram g.node');
  await page.locator('.view-switch button', { hasText: 'Stages' }).click();
  await page.waitForSelector('main[data-view="stages"]');
  const pills = await page.$$eval('.stg-pill', (b) => b.map((x) => x.textContent.trim()));
  ok('[healthcare] the stages view opens on the policy path with six stages', pills.length === 6, pills.join(' | '));
  const pathNames = await page.$$eval('.path-chips .scn', (b) => b.map((x) => x.textContent.trim()));
  ok('[healthcare] five paths cover the five capabilities', pathNames.length === 5, pathNames.join(' | '));
  const charts = [];
  for (let i = 0; i < pills.length; i++) {
    await page.locator('.stg-pill').nth(i).click();
    await page.waitForFunction((n) => document.querySelector('.stg-card .kicker')?.textContent.includes(`Stage ${n} of`), i + 1);
    charts.push([await page.locator('.fc .fc-box').count(), await page.locator('.fc .fc-box.kind-decision').count(), await page.locator('.fc .fc-branch').count()]);
  }
  ok('[healthcare] every stage has its own flowchart, and every decision shows its side branch', charts.every(([n, d, b]) => n >= 5 && d >= 1 && d === b), charts.map((c) => c.join('/')).join(' '));
  await page.locator('.stg-pill').nth(1).click();
  await page.locator('.fc-box', { hasText: 'Write out abbreviations' }).click();
  const det = await page.locator('.stg-detail').innerText();
  ok('[healthcare] a box opens what happens, why and a computed example', /what happens/i.test(det) && /why/i.test(det) && /meds → medicines \(1\)/.test(det) && /gained: hour, medicine/.test(det), det.split('\n').slice(0, 2).join(' | '));
  await page.goto(`${BASE}#/healthcare/stages/retrieve/search`);
  await page.waitForFunction(() => document.querySelector('.stg-detail h2')?.textContent === 'Search the vector database');
  await page.keyboard.press('ArrowRight');
  const nextBox = await page.locator('.stg-detail h2').innerText();
  ok('[healthcare] an older stage link still opens its box, and the arrow key moves to the next box', /Close enough/.test(nextBox) && /#\/healthcare\/stages\/knowledge\/retrieve\/floor$/.test(page.url()), `${nextBox} · ${page.url().split('#')[1]}`);
  const perPath = [];
  for (let k = 1; k < pathNames.length; k++) {
    await page.locator('.path-chips .scn').nth(k).click();
    const n = await page.locator('.stg-pill').count();
    let okAll = n >= 5;
    for (let i = 0; i < n; i++) {
      await page.locator('.stg-pill').nth(i).click();
      await page.waitForFunction((x) => document.querySelector('.stg-card .kicker')?.textContent.includes(`Stage ${x} of`), i + 1);
      const boxes = await page.locator('.fc .fc-box').count();
      const dec = await page.locator('.fc .fc-box.kind-decision').count();
      const br = await page.locator('.fc .fc-branch').count();
      if (boxes < 5 || dec !== br) okAll = false;
    }
    perPath.push(`${await page.$eval('main', (m) => m.dataset.path)}:${n}${okAll ? '' : '!'}`);
  }
  ok('[healthcare] every other path has its own stages and flowcharts, with every decision branch drawn', perPath.every((x) => !x.endsWith('!')), perPath.join(' '));
  await page.goto(`${BASE}#/healthcare/stages/workflow/verify/check1`);
  await page.waitForFunction(() => document.querySelector('.stg-detail h2')?.textContent === 'Every rule passes?');
  ok('[healthcare] a path link opens the right box with its computed check', /FAIL/.test(await page.locator('.stg-detail').innerText()));
  await page.locator('.view-switch button', { hasText: 'System map' }).click();
  await page.waitForSelector('main[data-arch="healthcare"] svg.diagram g.node');
  ok('[healthcare] the view switch returns to the system map', (await page.locator('main[data-view="stages"]').count()) === 0);

  // reduced motion
  const rm = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const rp = await rm.newPage();
  await rp.goto(`${BASE}#/rag/ask`);
  await rp.waitForSelector('svg.diagram');
  await rp.click('button[aria-label="Next step"]');
  await rp.click('button[aria-label="Next step"]');
  const packets = await rp.locator('.packet').count();
  const anim = await rp.$eval('.edge-run', (e) => getComputedStyle(e).animationName);
  ok('reduced-motion: no moving packet and no dash animation', packets === 0 && anim === 'none', `packets=${packets} animation=${anim}`);
  await rm.close();

  // mobile
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await mob.newPage();
  await mp.goto(`${BASE}#/prediction/uncertain`);
  await mp.waitForSelector('svg.diagram');
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (let i = 0; i < 4; i++) await mp.click('button[aria-label="Next step"]');
  await mp.evaluate(() => window.scrollTo(0, 500));
  const dockTop = await mp.$eval('.dock', (d) => Math.round(d.getBoundingClientRect().top));
  const dockH = await mp.$eval('.dock', (d) => Math.round(d.getBoundingClientRect().height));
  ok('mobile: no horizontal page overflow, dock stays pinned, leaves room for the inspector', overflow <= 0 && dockTop === 0 && dockH < 844 * 0.62, `overflow=${overflow} dockTop=${dockTop} dockH=${dockH}/844`);
  const btn = await mp.$eval('button[aria-label="Next step"]', (b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  ok('mobile: tap targets are at least 40px', btn[0] >= 40 && btn[1] >= 40, btn.join('x'));
  await mp.goto(`${BASE}#/healthcare/blocked`);
  await mp.waitForSelector('svg.diagram');
  for (let i = 0; i < 14; i++) await mp.click('button[aria-label="Next step"]');
  const hcOverflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok('mobile: the healthcare walkthrough has no horizontal page overflow and stops with its cause', hcOverflow <= 0 && (await mp.locator('.caption.is-error').count()) === 1, `overflow=${hcOverflow}`);
  await mp.goto(`${BASE}#/healthcare/stages/analytics/query/lint`);
  await mp.waitForSelector('main[data-view="stages"]');
  const stOverflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const stacked = await mp.$eval('.fc-row.has-branch', (r) => r.querySelector('.fc-branch').getBoundingClientRect().top >= r.querySelector('.fc-box').getBoundingClientRect().bottom - 1);
  ok('mobile: the stages view has no horizontal page overflow and a branch sits under its decision', stOverflow <= 0 && stacked, `overflow=${stOverflow} stacked=${stacked}`);
  await mob.close();

  ok('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  ok(`all ${assets.length} same-origin requests succeeded (no 4xx/5xx)`, bad.length === 0, bad.slice(0, 3).join(' | '));
  ok('every request stayed under the repository subpath', assets.every((u) => new URL(u).pathname.startsWith(base)), assets.filter((u) => !new URL(u).pathname.startsWith(base)).join(' '));

  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
})();
