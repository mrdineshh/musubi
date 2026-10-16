/**
 * Econz CRM - shared UI behaviour for the Gmail and Calendar sidebars.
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

  window.EconzUi = { initLauncher, initPanel, flashDone, skeleton };
})();
