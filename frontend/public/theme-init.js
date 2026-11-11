// Apply the saved theme before first paint (no light flash). Login page always stays light.
// This is a separate file, not an inline script, so the Content-Security-Policy can forbid inline scripts.
(function () {
  try {
    // The login page and the customer's signing page (/sign...) always stay light.
    if (location.pathname.indexOf('/login') === 0 || location.pathname.indexOf('/sign') === 0) return;
    var c = localStorage.getItem('econz-theme');
    var dark = c === 'dark' || (c !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
  } catch (e) {}
})();
