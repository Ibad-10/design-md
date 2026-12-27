// Runs in the page (Playwright browser_evaluate). Returns raw design tokens as JSON.
() => {
  const count = (map, key, w = 1) => { if (key) map[key] = (map[key] || 0) + w; };
  const top = (map, n) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, n);
  const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  // oklch(), lab(), color(display-p3 ...) etc.: paint one opaque sRGB pixel and read it back. Alpha comes from the string.
  const toRgba = (c) => {
    if (!CSS.supports('color', c)) return null;
    const alpha = c.match(/\/\s*([^)\s]+)\s*\)$/);
    pixel.fillStyle = alpha ? c.slice(0, alpha.index) + ')' : c;
    pixel.fillRect(0, 0, 1, 1);
    return [...pixel.getImageData(0, 0, 1, 1).data.slice(0, 3), alpha ? parseFloat(alpha[1]) || 0 : 1];
  };
  const toHex = (c) => {
    const m = c.match(/^rgba?\(([^)]+)\)/);
    const rgba = m ? m[1].split(/[ ,/]+/).filter(Boolean).map(Number) : toRgba(c);
    if (!rgba) return null;
    const [r, g, b, a = 1] = rgba;
    if (a === 0) return null;
    const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
    return a < 1 ? `${hex} @${a}` : hex;
  };

  const visible = (r, s) => r.width && r.height && s.visibility !== 'hidden' && s.display !== 'none';

  const text = {}, bg = {}, border = {}, radius = {}, shadow = {}, spacing = {}, fonts = {};
  const els = [...document.querySelectorAll('body *')].slice(0, 4000);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    if (!visible(r, s)) continue;
    const area = Math.min(r.width * r.height, 200000) / 1000;
    if (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
      count(text, toHex(s.color));
    count(bg, toHex(s.backgroundColor), area);
    if (parseFloat(s.borderTopWidth) > 0) count(border, toHex(s.borderTopColor));
    if (s.borderRadius !== '0px') count(radius, s.borderRadius);
    if (s.boxShadow !== 'none') count(shadow, s.boxShadow);
    for (const p of ['paddingTop', 'paddingLeft', 'marginBottom', 'gap']) if (s[p] && s[p] !== '0px' && s[p] !== 'normal') count(spacing, s[p]);
    count(fonts, s.fontFamily.split(',')[0].replace(/["']/g, '').trim());
  }

  const typeOf = (sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => visible(e.getBoundingClientRect(), getComputedStyle(e)));
    if (!el) return null;
    const s = getComputedStyle(el);
    return { sample: el.textContent.trim().slice(0, 60), font: s.fontFamily, size: s.fontSize, weight: s.fontWeight,
      lineHeight: s.lineHeight, letterSpacing: s.letterSpacing, color: toHex(s.color), transform: s.textTransform };
  };
  const typography = Object.fromEntries(['h1', 'h2', 'h3', 'h4', 'p', 'a', 'li', 'small', 'code', 'nav a', 'footer']
    .map((t) => [t, typeOf(t)]).filter(([, v]) => v));

  const sampleComponents = (sel, n) => [...document.querySelectorAll(sel)].filter((e) => e.offsetWidth).slice(0, n).map((el) => {
    const s = getComputedStyle(el);
    return { text: el.textContent.trim().slice(0, 40), bg: toHex(s.backgroundColor), color: toHex(s.color),
      border: `${s.borderTopWidth} ${toHex(s.borderTopColor)}`, radius: s.borderRadius, padding: s.padding,
      font: `${s.fontWeight} ${s.fontSize}/${s.lineHeight}`, shadow: s.boxShadow, height: Math.round(el.offsetHeight) };
  });

  const varHosts = {}, breakpoints = new Set(); // varHosts: variable name -> html or body, whichever sets it closest to the content
  const walk = (rules) => { // recursive: Tailwind v4 nests @media inside rules and @layer
    for (const rule of rules) {
      if (rule.media) (rule.media.mediaText.match(/\d+(\.\d+)?(px|em|rem)/g) || []).forEach((b) => breakpoints.add(b));
      if (/(^|,\s*)(:root|html|body)\b/.test(rule.selectorText || '') && !rule.media)
        for (const host of [document.documentElement, document.body]) if (host.matches(rule.selectorText))
          for (const p of rule.style) if (p.startsWith('--') && !p.startsWith('--tw-') && varHosts[p] !== document.body) varHosts[p] = host;
      if (rule.cssRules) walk(rule.cssRules);
    }
  };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* cross-origin sheet */ } }
  // Read the values in effect now: a rule in the stylesheet may belong to an inactive theme or media query.
  const vars = Object.fromEntries(Object.entries(varHosts).map(([p, host]) => [p, getComputedStyle(host).getPropertyValue(p).trim()]).filter(([, v]) => v).slice(0, 150));

  const body = getComputedStyle(document.body);
  return {
    url: location.href, title: document.title,
    meta: { description: document.querySelector('meta[name=description]')?.content, themeColor: document.querySelector('meta[name=theme-color]')?.content },
    page: { bg: toHex(body.backgroundColor), color: toHex(body.color), font: body.fontFamily, size: body.fontSize, maxContainer: Math.max(...[...document.querySelectorAll('main *, body > * > *')].slice(0, 300).map((e) => e.offsetWidth).filter((w) => w < innerWidth)) },
    colors: { text: top(text, 12), background: top(bg, 12), border: top(border, 8) },
    fonts: top(fonts, 6), typography,
    radius: top(radius, 8), shadows: top(shadow, 6), spacing: top(spacing, 15),
    components: {
      buttons: sampleComponents('button, a[class*=btn], a[class*=button], [role=button]', 6),
      inputs: sampleComponents('input:not([type=hidden]), textarea, select', 3),
      cards: sampleComponents('[class*=card], article', 3),
      nav: sampleComponents('header, nav', 2),
    },
    cssVariables: vars, breakpoints: [...breakpoints].slice(0, 15),
  };
}
