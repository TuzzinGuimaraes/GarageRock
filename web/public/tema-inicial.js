// Aplica o tema Violeta Palco antes do primeiro paint (evita flash claro/escuro), compatível com CSP script-src 'self'.
(function () {
  try {
    var pref = localStorage.getItem('gr_tema') || 'sistema';
    var escuro = pref === 'escuro' || (pref !== 'claro' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var root = document.documentElement;
    root.classList.toggle('escuro', escuro);
    root.classList.toggle('claro', !escuro);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', escuro ? '#0A0A0E' : '#FFFFFF');
  } catch (e) {}
})();
