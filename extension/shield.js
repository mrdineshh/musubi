/**
 * Econz CRM - Event shield (runs at document_start on Gmail and Google Calendar).
 *
 * Google Calendar / Gmail register window/document capture listeners (wheel, mousedown, pointerdown ...) to close
 * popups on "outside" clicks and to redirect scrolling to the open event card. Listeners on the same node run in
 * registration order, so this script - injected before any page script - registers FIRST and stops events that
 * originate inside the Econz UI before the page ever sees them. Native behaviour (scrolling, dragging the scrollbar,
 * focusing inputs) is untouched because we never call preventDefault.
 *
 * Because stopping propagation at the window also stops delivery to our own element listeners, the Econz UI
 * subscribes to pointer events through EconzShield.on(type, fn) instead (used for dragging / resizing).
 */
(function () {
  'use strict';
  if (window.__econzShield) return;

  const UI_SELECTOR = [
    '#econz-crm-sidebar-container', '#econz-quick-add-modal', '#econz-crm-floating-btn', '#econz-crm-toast',
    '#econz-calendar-sidebar', '#econz-cal-floating-launcher',
    '.econz-modal-card', '.econz-company-opt'
  ].join(', ');

  const hooks = Object.create(null);

  function uiTarget(e) {
    const t = (e.composedPath && e.composedPath()[0]) || e.target;
    const el = t && (t.nodeType === 1 ? t : t.parentElement);
    return el && el.closest && el.closest(UI_SELECTOR) ? el : null;
  }

  const EVENTS = [
    'mousedown', 'mouseup', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel',
    'touchstart', 'touchmove', 'touchend', 'wheel', 'scroll', 'keydown', 'keyup', 'keypress'
  ];

  EVENTS.forEach((type) => {
    window.addEventListener(type, (e) => {
      const el = uiTarget(e);
      if (!el) return;
      const fns = hooks[type];
      if (fns) {
        for (const fn of fns) {
          try { fn(e, el); } catch (err) { /* a UI hook must never break the page */ }
        }
      }
      e.stopImmediatePropagation();
    }, { capture: true, passive: true });
  });

  // Click must still reach our own handlers, so it is only stopped after it bubbled up to the document.
  document.addEventListener('click', (e) => {
    if (uiTarget(e)) e.stopPropagation();
  }, false);

  window.__econzShield = {
    uiSelector: UI_SELECTOR,
    on(type, fn) { (hooks[type] || (hooks[type] = [])).push(fn); }
  };
})();
