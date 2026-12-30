// Self-check for canvas-init.js, extract.js, motion.js and stack.js. Needs: `python -m http.server 8766` in the skill folder.
// Paste this file's function as the `code` of Playwright MCP browser_run_code_unsafe. Expect allPass: true.
async (page) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript({ content: await (await fetch('http://localhost:8766/canvas-init.js')).text() });
  await page.goto('http://localhost:8766/test/fixture.html');
  await page.evaluate(() => scrollTo(0, 1000));
  await page.waitForTimeout(500);
  const extractSrc = await (await fetch('http://localhost:8766/extract.js')).text();
  const ex = await page.evaluate(`(${extractSrc.replace(/^\/\/.*\n/, '')})()`);
  const src = await (await fetch('http://localhost:8766/motion.js')).text();
  const r = await page.evaluate(`(${src.replace(/^\/\/.*\n/, '')})()`);
  const idle2d = await page.evaluate(() => !!document.getElementById('idle').getContext('2d'));
  // The page loads stall.js once; stack.js's own request for it never gets an answer.
  let stallRequests = 0;
  await page.route('**/stall.js', (route) => stallRequests++ ? undefined : route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.addScriptTag({ url: 'http://localhost:8766/stall.js' });
  const stackSrc = await (await fetch('http://localhost:8766/stack.js')).text();
  const st = await Promise.race([
    page.evaluate(`(${stackSrc.replace(/^(\/\/.*\n)+/, '')})()`),
    page.waitForTimeout(20000).catch(() => {}),
  ]);
  const checks = {
    transition: r.transitions.some(([k]) => k.includes('0.2s')),
    bezier: r.transitions.some(([k]) => k === 'transform 0.3s cubic-bezier(0.25, 0.1, 0.25, 1)'),
    bezierPairing: r.transitions.some(([k]) => k === 'opacity 0.3s ease'),
    kfDedupe: r.keyframes.find((k) => k.name === 'dot-1')?.variants === 2,
    spin: r.animations[0]?.name === 'spin',
    keyframes: r.keyframes.some((k) => k.name === 'spin'),
    reduced: r.reducedMotion === true,
    smooth: r.scroll.behavior === 'smooth',
    sticky: r.scroll.sticky >= 1,
    gsap: !!st?.stack.animation?.GSAP,
    aos: !!st?.stack.scroll?.AOS,
    webgl: /webgl/.test(r.media3d.canvases[0]?.context),
    video: r.media3d.videos.length === 1,
    preserve3d: r.media3d.preserve3d >= 1,
    idleCanvas: r.media3d.canvases[1]?.context === 'unknown' && idle2d,
    fixedCanvas: r.media3d.canvases[2]?.top === 0 && r.media3d.canvases[2].hero,
    rootSnap: r.scroll.snap === 'html: y mandatory',
    stalledScript: stallRequests === 2 && st?.scripts.failed === 1,
    oklch: ex.page.bg === '#11161f' && ex.page.color === '#ebeff5',
    displayP3: ex.components.buttons[1]?.bg === '#ff0000 @0.5',
    activeVars: ex.cssVariables['--canvas'] === 'white' && ex.cssVariables['--surface'] === 'white',
    bodyThemeVars: ex.cssVariables['--panel'] === 'black',
    visibleH1: ex.typography.h1?.size === '72px',
  };
  return { allPass: Object.values(checks).every(Boolean), checks };
}
