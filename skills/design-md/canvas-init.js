// Init script (Playwright addInitScript): runs before the page's own scripts. Records the context type each canvas gets, for motion.js.
(() => {
  if (window.__designMdCanvas) return;
  const seen = new WeakMap(), proto = HTMLCanvasElement.prototype;
  Object.defineProperty(window, '__designMdCanvas', { value: seen });
  proto.getContext = new Proxy(proto.getContext, {
    apply(fn, canvas, args) {
      const ctx = Reflect.apply(fn, canvas, args);
      if (ctx && !seen.has(canvas)) seen.set(canvas, String(args[0]).replace('experimental-', ''));
      return ctx;
    },
  });
})();
