// Apply the saved theme before first paint (no light flash). The login page styles itself (it follows the saved choice
// or the device in its own component), so it is skipped here.
// This is a separate file, not an inline script, so the Content-Security-Policy can forbid inline scripts.
(function () {
  try {
    // The customer's signing page has its own light and dark design. Saying so stops phone browsers (Chrome's
    // "auto dark mode", Samsung Internet) from darkening it on their own, which greyed out the agreement.
    if (location.pathname.indexOf('/sign') === 0) { document.documentElement.style.colorScheme = 'light dark'; return; }
    // The login page has its own light and dark design and does not use the app-wide data-theme.
    if (location.pathname.indexOf('/login') === 0) return;
    var c = localStorage.getItem('econz-theme');
    var dark = c === 'dark' || (c !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
  } catch (e) {}
})();
