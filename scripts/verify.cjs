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
  ok('three architectures are listed', archs.length === 3, archs.join(' | '));

  const ids = ['rag', 'prediction', 'agent'];
  for (const id of ids) {
    await page.goto(`${BASE}#/${id}`);
    await page.waitForSelector('svg.diagram g.node');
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
  await page.waitForSelector('svg.diagram');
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
  await page.waitForSelector('svg.diagram');
  await page.locator('g.node[aria-label^="Decision rule"]').click();
  const d0 = await page.locator('.decision').first().innerText();
  await page.fill('#th', '0.9');
  const d1 = await page.locator('.decision').first().innerText();
  ok('threshold slider changes the application decision', d0 !== d1, `${d0.slice(-45)} → ${d1.slice(-45)}`);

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
  await mob.close();

  ok('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  ok(`all ${assets.length} same-origin requests succeeded (no 4xx/5xx)`, bad.length === 0, bad.slice(0, 3).join(' | '));
  ok('every request stayed under the repository subpath', assets.every((u) => new URL(u).pathname.startsWith(base)), assets.filter((u) => !new URL(u).pathname.startsWith(base)).join(' '));

  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
})();
