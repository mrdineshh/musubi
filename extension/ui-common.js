/**
 * Musubi - shared UI behaviour for the Gmail and Calendar sidebars.
 *  - draggable launcher tab (vertical, remembered per site)
 *  - resizable panel (drag the left edge, remembered per site)
 *  - small helpers (refresh feedback, skeleton loader)
 * Pointer events arrive through window.__econzShield (see shield.js) because the shield stops them at the window.
 */
(function () {
  'use strict';
  if (window.EconzUi) return;

  const MIN_W = 320;
  const MAX_W_RATIO = 0.7;
  const DEFAULT_W = 410;

  function store(key, value) {
    try {
      if (!chrome?.runtime?.id) return;
      chrome.storage.local.set({ [key]: value });
    } catch (e) { /* extension reloaded */ }
  }

  function load(key) {
    return new Promise((resolve) => {
      try {
        if (!chrome?.runtime?.id) return resolve(undefined);
        chrome.storage.local.get([key], (r) => resolve(r ? r[key] : undefined));
      } catch (e) { resolve(undefined); }
    });
  }

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

  /** Launcher tab: drag up/down anywhere along the right edge; a plain click still toggles the panel. */
  async function initLauncher(el, site) {
    if (!el) return;
    const key = `econzUi.launcherTop.${site}`;
    const shield = window.__econzShield;

    const applyTop = (frac) => {
      const h = el.offsetHeight || 40;
      const top = clamp(frac * window.innerHeight, 8, window.innerHeight - h - 8);
      el.style.top = top + 'px';
      el.style.transform = 'none';
    };

    const saved = await load(key);
    let frac = typeof saved === 'number' ? saved : null;
    if (frac !== null) applyTop(frac);
    window.addEventListener('resize', () => { if (frac !== null) applyTop(frac); });

    if (!shield) return;
    let drag = null;
    let moved = false;

    shield.on('pointerdown', (e, target) => {
      if (e.button !== 0 || !el.contains(target)) return;
      const rect = el.getBoundingClientRect();
      drag = { startY: e.clientY, startTop: rect.top, id: e.pointerId };
      moved = false;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });

    shield.on('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = e.clientY - drag.startY;
      if (!moved && Math.abs(dy) < 4) return;
      if (!moved) { moved = true; el.classList.add('econz-dragging'); }
      const h = el.offsetHeight || 40;
      const top = clamp(drag.startTop + dy, 8, window.innerHeight - h - 8);
      el.style.top = top + 'px';
      el.style.transform = 'none';
      frac = top / window.innerHeight;
    });

    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      try { el.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      drag = null;
      el.classList.remove('econz-dragging');
      if (moved && frac !== null) store(key, frac);
    };
    shield.on('pointerup', end);
    shield.on('pointercancel', end);

    // A drag must not also toggle the panel.
    el.addEventListener('click', (e) => {
      if (moved) {
        e.stopImmediatePropagation();
        e.preventDefault();
        moved = false;
      }
    }, true);
  }

  /** Panel: width is controlled by --econz-w; the left edge is a drag handle. */
  async function initPanel(panel, site) {
    if (!panel) return;
    const key = `econzUi.panelWidth.${site}`;
    const maxW = () => Math.round(window.innerWidth * MAX_W_RATIO);

    const setW = (w) => panel.style.setProperty('--econz-w', clamp(Math.round(w), MIN_W, maxW()) + 'px');

    const saved = await load(key);
    if (typeof saved === 'number') setW(saved);

    const handle = document.createElement('div');
    handle.className = 'econz-resize-handle';
    handle.title = 'Drag to resize';
    panel.appendChild(handle);

    const shield = window.__econzShield;
    if (!shield) return;
    let drag = null;

    shield.on('pointerdown', (e, target) => {
      if (e.button !== 0 || target !== handle) return;
      drag = { id: e.pointerId };
      panel.classList.add('econz-resizing');
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    shield.on('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      setW(window.innerWidth - e.clientX);
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      try { handle.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      drag = null;
      panel.classList.remove('econz-resizing');
      const w = parseInt(panel.style.getPropertyValue('--econz-w'), 10);
      if (w) store(key, w);
    };
    shield.on('pointerup', end);
    shield.on('pointercancel', end);

    window.addEventListener('resize', () => {
      const w = parseInt(panel.style.getPropertyValue('--econz-w'), 10);
      if (w) setW(w);
    });

    handle.addEventListener('dblclick', () => {
      panel.style.removeProperty('--econz-w');
      store(key, DEFAULT_W);
    });
  }

  /** Brief tick animation on the refresh button once a refresh finished. */
  function flashDone(btn) {
    if (!btn) return;
    btn.classList.add('econz-done');
    setTimeout(() => btn.classList.remove('econz-done'), 900);
  }

  /** Placeholder cards shown while CRM data is loading. */
  function skeleton(title, sub) {
    return `
      <div class="econz-skel-wrap">
        <div class="econz-skel-status">
          <span class="econz-skel-dot"></span>
          <div>
            <div class="econz-skel-status-title">${title || 'Loading...'}</div>
            ${sub ? `<div class="econz-skel-status-sub">${sub}</div>` : ''}
          </div>
        </div>
        <div class="econz-skel-card">
          <div class="econz-skel econz-skel-line" style="width:38%"></div>
          <div class="econz-skel econz-skel-line econz-skel-lg" style="width:82%"></div>
          <div class="econz-skel econz-skel-line" style="width:56%"></div>
        </div>
        <div class="econz-skel-card">
          <div class="econz-skel-row"><div class="econz-skel econz-skel-avatar"></div><div class="econz-skel-col"><div class="econz-skel econz-skel-line" style="width:60%"></div><div class="econz-skel econz-skel-line" style="width:84%"></div></div></div>
          <div class="econz-skel-row"><div class="econz-skel econz-skel-avatar"></div><div class="econz-skel-col"><div class="econz-skel econz-skel-line" style="width:48%"></div><div class="econz-skel econz-skel-line" style="width:72%"></div></div></div>
        </div>
      </div>`;
  }

  let symbolSeq = 0;
  /**
   * The Musubi symbol (two ribbons woven into one knot) as inline SVG: full colour on a transparent background.
   * Gradient, clip and mask ids are unique per call so several symbols can live on the same page.
   */
  function symbol(size) {
    const u = 'musubi-sym-' + (symbolSeq++) + '-';
    return `<svg width="${size}" height="${size}" viewBox="0 0 120 120" aria-hidden="true" focusable="false" style="display:block;flex:none">
      <defs>
        <linearGradient id="${u}a" gradientUnits="userSpaceOnUse" x1="14" y1="60" x2="106" y2="60"><stop offset="0" stop-color="#2F6BFF"/><stop offset="1" stop-color="#1A9BE0"/></linearGradient>
        <linearGradient id="${u}b" gradientUnits="userSpaceOnUse" x1="60" y1="14" x2="60" y2="106"><stop offset="0" stop-color="#12B5C9"/><stop offset="1" stop-color="#3DDC84"/></linearGradient>
        <clipPath id="${u}c0"><circle cx="40" cy="40" r="14"/></clipPath>
        <clipPath id="${u}c1"><circle cx="80" cy="40" r="14"/></clipPath>
        <clipPath id="${u}c2"><circle cx="80" cy="80" r="14"/></clipPath>
        <clipPath id="${u}c3"><circle cx="40" cy="80" r="14"/></clipPath>
        <mask id="${u}ma" maskUnits="userSpaceOnUse" x="-20" y="-20" width="160" height="160">
          <rect x="-20" y="-20" width="160" height="160" fill="#fff"/>
          <g clip-path="url(#${u}c1)"><rect x="40" y="14" width="40" height="92" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
          <g clip-path="url(#${u}c3)"><rect x="40" y="14" width="40" height="92" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
        </mask>
        <mask id="${u}mb" maskUnits="userSpaceOnUse" x="-20" y="-20" width="160" height="160">
          <rect x="-20" y="-20" width="160" height="160" fill="#fff"/>
          <g clip-path="url(#${u}c0)"><rect x="14" y="40" width="92" height="40" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
          <g clip-path="url(#${u}c2)"><rect x="14" y="40" width="92" height="40" rx="20" fill="none" stroke="#000" stroke-width="22"/></g>
        </mask>
      </defs>
      <g transform="rotate(45 60 60)">
        <rect x="14" y="40" width="92" height="40" rx="20" fill="none" stroke="url(#${u}a)" stroke-width="14" mask="url(#${u}ma)"/>
        <rect x="40" y="14" width="40" height="92" rx="20" fill="none" stroke="url(#${u}b)" stroke-width="14" mask="url(#${u}mb)"/>
      </g>
    </svg>`;
  }

  /**
   * The extension is switched on per person by an administrator (Admin > Extension access in Musubi). Runs `start`
   * once, only when this person has been selected, and hides every Musubi element again if the access is taken away
   * (the sidebar stylesheet hides anything marked by the data-musubi-off attribute on the page).
   * Until the extension knows the person's access (not signed in to Musubi yet), nothing is shown.
   */
  function gate(start) {
    let started = false;
    const apply = (on) => {
      document.documentElement.toggleAttribute('data-musubi-off', !on);
      if (on && !started) {
        started = true;
        try { start(); } catch (e) { console.warn('[Musubi] start failed', e); }
      }
    };
    const ask = () => {
      try {
        if (!chrome?.runtime?.id) return;
        chrome.runtime.sendMessage({ type: 'GET_ACCESS' }, (res) => {
          if (chrome.runtime.lastError) return;
          apply(!!(res && res.success && res.data && res.data.enabled));
        });
      } catch (e) { /* extension reloaded */ }
    };
    try {
      if (!chrome?.runtime?.id) return;
      ask();
      // An open Gmail or Calendar tab notices a switch turned on or off without a reload (the answer is kept for a few
      // minutes by the background worker, so asking again is cheap).
      document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
      setInterval(() => { if (!document.hidden) ask(); }, 60000);
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.extensionAccess) apply(!!(changes.extensionAccess.newValue || {}).enabled);
      });
    } catch (e) { /* extension reloaded */ }
  }

  window.EconzUi = { initLauncher, initPanel, flashDone, skeleton, symbol, gate };
})();
