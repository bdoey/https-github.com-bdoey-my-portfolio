/* Tab routing (#architecture, #demo, #console) and the theme button. */
(function () {
  const GW = window.GW;
  const VIEWS = { architecture: 'view-architecture', demo: 'view-demo', console: 'view-console' };
  const svg = document.getElementById('gw-svg');
  let current = null;

  function route() {
    let v = location.hash.replace('#', '');
    if (!VIEWS[v]) v = 'architecture';
    Object.entries(VIEWS).forEach(([k, id]) => { document.getElementById(id).hidden = k !== v; });
    document.querySelectorAll('.nav a').forEach(a => {
      if (a.dataset.view === v) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    // One diagram, shared: it lives in whichever view is showing
    const holder = document.getElementById(v === 'demo' ? 'demo-diagram' : 'arch-diagram');
    if (svg.parentElement !== holder) { GW.demo.reset(); holder.appendChild(svg); }

    if (current !== v) window.scrollTo(0, 0);
    current = v;
    if (v === 'console') GW.console.show();
    if (v === 'demo') GW.demo.show();
  }
  window.addEventListener('hashchange', route);
  route();

  // Theme: follows the OS until the visitor picks one
  const btn = document.getElementById('theme-btn');
  const isDark = () => {
    const t = document.documentElement.dataset.theme;
    return t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  };
  btn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('gw-theme', next); } catch (e) { /* ignore */ }
  });
})();
