// ── Econz CRM Google Calendar Content Script (MV3) ──
// Automatically opens on event click/creation, detects context, categorizes attendees, and allows 1-click Contact creation.

(function () {
  'use strict';

  let currentContextEvent = null;
  let lastActiveCRMData = null;
  let currentContextRequestId = 0;
  let authToken = null;
  let currentUser = null;
  let backendUrl = 'https://econz-crm-backend-399149856825.asia-south1.run.app';
  let activeInputListenerEl = null;
  let pendingClearTimer = null;
  let observerTimer = null;
  let isRefreshing = false;
  let userHasInteracted = false;
  let lastClickedEventId = '';
  let authWarningMsg = null;

  const ECONZ_UI_SELECTOR = '#econz-calendar-sidebar, #econz-quick-add-modal, #econz-cal-floating-launcher, .econz-modal-card, .econz-company-opt';

  function isInsideEconzUi(node) {
    if (!node) return false;
    const el = node.nodeType === 1 ? node : node.parentElement;
    return !!(el && el.closest && el.closest(ECONZ_UI_SELECTOR));
  }

  function getCrmWebUrl(path = '') {
    let base = 'http://localhost:4200';
    if (backendUrl && !backendUrl.includes('localhost') && !backendUrl.includes('127.0.0.1')) {
      base = 'https://econz-crm-frontend-399149856825.asia-south1.run.app';
    }
    const cleanPath = path.startsWith('/') ? path : '/' + path;
    return `${base}${cleanPath}`;
  }

  // Google Calendar closes popups on outside pointer/mouse events registered on document (capture).
  // Listening on window in capture phase runs BEFORE any document listener, so interactions inside
  // the CRM UI never reach Calendar. Click is deliberately excluded here (our own handlers need it)
  // and is isolated in the bubble phase instead.
  function installEventIsolation() {
    const isolated = ['mousedown', 'pointerdown', 'mouseup', 'pointerup', 'touchstart', 'touchend', 'wheel', 'scroll', 'keydown', 'keyup', 'keypress'];
    for (const evt of isolated) {
      window.addEventListener(evt, (e) => {
        const t = e.composedPath && e.composedPath()[0] || e.target;
        if (isInsideEconzUi(t)) e.stopPropagation();
      }, { capture: true, passive: true });
    }
    document.addEventListener('click', (e) => {
      const t = e.composedPath && e.composedPath()[0] || e.target;
      if (isInsideEconzUi(t)) e.stopPropagation();
    }, false);
  }

  function isExtensionValid() {
    return typeof chrome !== 'undefined' && chrome.runtime && !!chrome.runtime.id;
  }

  // 1. Initialize Extension
  async function init() {
    try {
      if (!isExtensionValid()) return;
      await refreshStoredConfig();

      installEventIsolation();
      injectFloatingLauncher();
      injectSidebarDrawer();
      startCalendarEventObserver();

      // Listen for clicks on the calendar grid and events
      document.addEventListener('click', handleGlobalDocumentClick, true);

      // Re-check on navigation
      window.addEventListener('popstate', () => {
        if (window.location.pathname.includes('/eventedit')) {
          userHasInteracted = true;
        }
        setTimeout(detectOpenedCalendarEvent, 300);
      });

      // Initially the extension is closed. Only open if directly navigated to an event edit URL.
      if (window.location.pathname.includes('/eventedit')) {
        userHasInteracted = true;
        setTimeout(detectOpenedCalendarEvent, 600);
      }
      console.log('[Econz CRM] Google Calendar Assistant script initialized.');
    } catch (err) {
      console.warn('[Econz CRM] Calendar extension init warning:', err);
    }
  }

  async function refreshStoredConfig() {
    if (!isExtensionValid()) return;
    try {
      const stored = await chrome.storage.local.get(['authToken', 'jwtToken', 'apiBaseUrl', 'backendUrl', 'customBackendUrl', 'currentUser']);
      authToken = stored.authToken || stored.jwtToken || null;
      currentUser = stored.currentUser || null;
      if (stored.apiBaseUrl) {
        backendUrl = stored.apiBaseUrl;
      } else if (stored.customBackendUrl) {
        backendUrl = stored.customBackendUrl;
      } else if (stored.backendUrl) {
        backendUrl = stored.backendUrl;
      }
      if (authToken && (!currentUser || !currentUser.email)) {
        chrome.runtime.sendMessage({ type: 'GET_CURRENT_USER' }, (res) => {
          if (res && res.success && res.data) {
            currentUser = res.data;
          }
        });
      }
    } catch (e) {
      // Ignore if extension reloaded
    }
  }

  // 2. Inject Floating Launcher Button — matches Gmail button style
  function injectFloatingLauncher() {
    if (document.getElementById('econz-cal-floating-launcher')) return;

    const launcher = document.createElement('div');
    launcher.id = 'econz-cal-floating-launcher';
    launcher.title = 'Open Econz CRM Sidebar';
    launcher.innerHTML = `
      <svg class="cal-crm-icon" viewBox="0 0 24 24">
        <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
      </svg>
      <span>Econz CRM</span>
    `;

    launcher.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      userHasInteracted = true;
      toggleSidebar();
    });

    document.body.appendChild(launcher);
  }


  // 3. Inject Sidebar Drawer Container
  function injectSidebarDrawer() {
    if (document.getElementById('econz-calendar-sidebar')) return;

    const sidebar = document.createElement('div');
    sidebar.id = 'econz-calendar-sidebar';
    sidebar.innerHTML = `
      <div class="econz-cal-header">
        <div class="econz-cal-header-title">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          Econz CRM
        </div>
        <div class="econz-cal-header-actions">
          <button type="button" class="econz-cal-icon-btn" id="econz-cal-refresh-btn" title="Refresh CRM Context & Sync">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
            </svg>
          </button>
          <button type="button" class="econz-cal-close-btn" id="econz-cal-close-btn" title="Close">×</button>
        </div>
      </div>
      <div class="econz-cal-body" id="econz-cal-body">
        <div class="econz-cal-empty-state">
          <div style="font-size: 32px; margin-bottom: 12px;">📅</div>
          <p style="font-size: 14.5px; font-weight: 600; color: var(--crm-cal-text); margin-bottom: 6px;">Calendar Assistant Active</p>
          <p style="font-size: 12.5px; line-height: 1.5; color: var(--crm-cal-text-muted);">Click on any event or create a new meeting on your calendar to view CRM contacts, team members, and add new client leads.</p>
        </div>
      </div>
    `;

    // Event isolation is handled globally in installEventIsolation() (window capture),
    // so child handlers inside the sidebar keep working normally.

    document.body.appendChild(sidebar);

    document.getElementById('econz-cal-close-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      sidebar.classList.remove('open');
      userHasInteracted = false;
      clearEventContext();
    });

    document.getElementById('econz-cal-refresh-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      await handleRefresh();
    });
  }

  function toggleSidebar(forceOpen = false) {
    const sidebar = document.getElementById('econz-calendar-sidebar');
    if (!sidebar) return;
    if (forceOpen) {
      sidebar.classList.add('open');
    } else {
      sidebar.classList.toggle('open');
    }
  }

  function sendBg(message) {
    return new Promise((resolve) => {
      if (!isExtensionValid()) { resolve({ success: false, error: 'Extension reloaded. Refresh the page (F5).' }); return; }
      try {
        chrome.runtime.sendMessage(message, (res) => {
          if (chrome.runtime.lastError) resolve({ success: false, error: chrome.runtime.lastError.message });
          else resolve(res || { success: false, error: 'No response' });
        });
      } catch (e) {
        resolve({ success: false, error: e.message });
      }
    });
  }

  async function handleRefresh() {
    if (isRefreshing) return;
    isRefreshing = true;
    const refreshBtn = document.getElementById('econz-cal-refresh-btn');
    if (refreshBtn) { refreshBtn.classList.add('spinning'); refreshBtn.disabled = true; }

    try {
      await refreshStoredConfig();
      await sendBg({ type: 'SYNC_CALENDAR' });

      const bubble = findActiveCalendarDialog();
      if (bubble) {
        detectOpenedCalendarEvent();
      } else if (currentContextEvent) {
        await fetchCRMEventContext(currentContextEvent);
      } else {
        clearEventContext();
      }
    } finally {
      isRefreshing = false;
      if (refreshBtn) { refreshBtn.classList.remove('spinning'); refreshBtn.disabled = false; }
    }
  }

  // 4. Handle Clicks on Calendar Grid / Create Buttons to Auto-open
  function handleGlobalDocumentClick(e) {
    const target = e.target;
    if (!target) return;

    if (target.closest('#econz-calendar-sidebar') || target.closest('#econz-quick-add-modal') || target.closest('#econz-cal-floating-launcher')) {
      return;
    }

    // Check if clicked element is an event, create button, or calendar slot
    const chipWithId = target.closest('[data-eventid]');
    if (chipWithId) {
      lastClickedEventId = chipWithId.getAttribute('data-eventid') || '';
    }

    const isCreateOrEvent = target.closest(
      '[data-eventid], [data-eventchip], .N4iAWc, .jPtX2e, .ynRLse, .KF4T6b, .g35053, .j66bLc, .EiZ8Dd, [jsname="ah72vd"], [aria-label*="Create" i], [aria-label*="Event" i], div[role="button"]'
    );

    // Check if clicked element is Google Calendar's Save button
    const isSaveBtn = target.closest(
      '#xSaveBu, [jsname="x8hl1d"], div[role="button"][jsname="bC5kWb"], [aria-label*="Save" i], button[data-action="save"]'
    ) || (target.tagName === 'BUTTON' && (target.textContent || '').trim().toLowerCase() === 'save');

    if (isSaveBtn && currentContextEvent) {
      const payload = buildUpsertEventPayload(currentContextEvent);
      if (payload && (payload.title || (payload.attendees && payload.attendees.length > 0))) {
        sendBg({ type: 'UPSERT_CALENDAR_EVENT', payload }).then(res => {
          if (res && res.success && res.data) {
            lastActiveCRMData = res.data;
          }
        }).catch(() => {});
      }
    }

    if (isCreateOrEvent) {
      toggleSidebar(true);
      setTimeout(detectOpenedCalendarEvent, 120);
      setTimeout(detectOpenedCalendarEvent, 400);
      setTimeout(detectOpenedCalendarEvent, 900);
    } else {
      setTimeout(detectOpenedCalendarEvent, 250);
    }
  }

  // 5. Start DOM Observer to detect opened event modal/bubble
  function startCalendarEventObserver() {
    const observer = new MutationObserver((mutations) => {
      // Ignore mutations caused by our own UI re-rendering
      const relevant = mutations.some(m => !isInsideEconzUi(m.target));
      if (!relevant) return;
      if (observerTimer) clearTimeout(observerTimer);
      observerTimer = setTimeout(() => {
        observerTimer = null;
        detectOpenedCalendarEvent();
      }, 150);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  // Finds the active visible Google Calendar event dialog, popup, or edit form
  function findActiveCalendarDialog() {
    // 1. Check for quick-create or event-details dialog popovers
    const candidateSelectors = [
      'div[role="dialog"]',
      'div[aria-modal="true"]',
      '.RDQs5c',
      '.I7OXre',
      '.eb9yod',
      '.k36jZe',
      '.j3nyfd',
      'div[jsname="N60t9b"]',
      'div[jscontroller="e4Y4Q"]',
      'div[jscontroller="s370zc"]'
    ];

    const candidates = document.querySelectorAll(candidateSelectors.join(', '));
    for (const d of candidates) {
      if (d.id === 'econz-calendar-sidebar' || d.id === 'econz-quick-add-modal' ||
        d.closest('#econz-calendar-sidebar') || d.closest('#econz-quick-add-modal')) {
        continue;
      }

      const rect = d.getBoundingClientRect();
      if (rect.width > 80 && rect.height > 60 && window.getComputedStyle(d).display !== 'none' && window.getComputedStyle(d).visibility !== 'hidden') {
        const hasContent = d.querySelector(
          '[role="heading"], [jsname="rAEK2c"], #rAEK2c, span.Y00a9d, .JAPqpe, a[href*="meet.google.com"], [data-hovercard-id], [data-email], a[href^="mailto:"], input[aria-label*="title" i], input[placeholder*="title" i], input[aria-label*="guest" i], input[placeholder*="guest" i]'
        ) !== null;
        if (hasContent || d.textContent.includes('guest') || d.textContent.includes('Google Meet') || d.textContent.includes('Save') || d.textContent.includes('Going?')) {
          return d;
        }
      }
    }

    // 2. Check for full-page event edit view (/calendar/u/0/r/eventedit/...)
    if (window.location.pathname.includes('/eventedit')) {
      const mainEdit = document.querySelector('#eb9yod, .eb9yod, div[jscontroller="s370zc"], div[role="main"], form, body');
      if (mainEdit) return mainEdit;
    }

    return null;
  }

  function isGenericCalendarTitle(text) {
    if (!text) return true;
    const lower = text.trim().toLowerCase();
    return (
      lower === 'calendar' ||
      lower === 'google calendar' ||
      lower === 'econz crm' ||
      lower === 'add title' ||
      lower === 'title' ||
      lower === 'event details' ||
      lower === 'find a time' ||
      lower === 'guests' ||
      lower === 'rooms' ||
      lower.startsWith('google calendar -')
    );
  }

  function sanitizeTimeText(str) {
    if (!str) return '';
    const cleaned = str.replace(/\s+/g, ' ').trim();
    if (cleaned.length > 55) return '';
    if (/SundaySunday|MondayMonday|TuesdayTuesday|WednesdayWednesday|ThursdayThursday|FridayFriday|SaturdaySaturday/i.test(cleaned)) return '';
    if (/AM\d|PM\d|mins\)|hrs\)|cannot be shown|optional|schedule|visibility|lunch|calendar/i.test(cleaned)) return '';
    if (cleaned.includes('\n')) return '';
    if (!/\b\d{1,2}(?::\d{2})?\s*(?:am|pm|AM|PM)\b|\b\d{1,2}:\d{2}\b|all-day|all day/i.test(cleaned)) return '';
    return cleaned;
  }

  function cleanPersonDisplayName(str) {
    if (!str) return '';
    let cleaned = str
      .replace(/\s*\(.*?\)/g, '')
      .replace(/^calendar:\s*/gi, '')
      .replace(/,\s*(?:Attending|Awaiting|Yes|No|Maybe|organizer|optional|needs action).*/gi, '')
      .replace(/\b(?:Attending|Awaiting|needs action)\b.*/gi, '')
      .trim();

    // Strip email addresses from display name
    cleaned = cleaned.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, ' ');

    // Defensive strip for Google Calendar concatenated action phrases
    cleaned = cleaned
      .replace(/(?:Mark required|Mark optional|closeRemove|Remove guest|Show schedule|Hide schedule|view schedule for|view schedule of|schedule of)/gi, ' ');

    // Defensive strip for standalone status words
    cleaned = cleaned
      .replace(/\b(?:hide schedule of|show schedule of|view schedule for|remove|hide|show|view schedule of|optional|required|guest|organizer)\b/gi, ' ')
      .replace(/["'\[\]()<>{};:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const uiWords = ['visibility', 'close', 'edit', 'delete', 'check_box', 'meeting_room', 'person', 'star', 'help', 'remove', 'organizer', 'hide schedule', 'show schedule', 'mark required', 'mark optional', 'closeremove', 'optional', 'required'];
    if (uiWords.some(w => cleaned.toLowerCase() === w || cleaned.toLowerCase().startsWith(w + ' '))) {
      return '';
    }

    if (cleaned.length < 2 || cleaned.length > 50) {
      return '';
    }

    if (/^[0-9\W_]+$/.test(cleaned)) {
      return '';
    }

    return cleaned;
  }

  function isInternalTeamEmail(email) {
    if (!email) return false;
    const norm = email.toLowerCase().trim();
    if (norm.endsWith('@econz.net')) return true;
    if (currentUser?.email) {
      const parts = currentUser.email.split('@');
      if (parts[1] && !['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com'].includes(parts[1].toLowerCase())) {
        if (norm.endsWith('@' + parts[1].toLowerCase())) return true;
      }
    }
    return false;
  }

  function extractEventId(eventBubble) {
    let eventIdAttr = '';

    // 1. From eventBubble attribute or child
    if (eventBubble) {
      eventIdAttr = eventBubble.getAttribute('data-eventid') || '';
      if (!eventIdAttr) {
        const elWithId = eventBubble.querySelector('[data-eventid]');
        if (elWithId) eventIdAttr = elWithId.getAttribute('data-eventid') || '';
      }
    }

    // 2. From the most recently clicked event chip on the calendar grid
    if (!eventIdAttr && lastClickedEventId) {
      eventIdAttr = lastClickedEventId;
    }

    // 3. From URL pathname: /eventedit/<base64_id>
    if (!eventIdAttr) {
      const pathMatch = window.location.pathname.match(/\/eventedit\/([^/?#]+)/);
      if (pathMatch && pathMatch[1] && pathMatch[1] !== 'new') {
        eventIdAttr = decodeURIComponent(pathMatch[1]);
      }
    }

    // 4. From URL query params: ?eid=...
    if (!eventIdAttr) {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('eid')) eventIdAttr = urlParams.get('eid');
    }

    // 5. From URL hash: #eid=... or #eventedit/...
    if (!eventIdAttr) {
      const hashMatch = window.location.hash.match(/eid=([^&]+)/) || window.location.hash.match(/eventedit\/([^/?#]+)/);
      if (hashMatch) eventIdAttr = hashMatch[1];
    }

    // 6. Retain previous eventId if currently on /eventedit and previously tracking this meeting
    if (!eventIdAttr && window.location.pathname.includes('/eventedit') && currentContextEvent?.eventId) {
      eventIdAttr = currentContextEvent.eventId;
    }

    // 7. Base64 decode if needed (Google encodes "eventId calendarId" or "eventId")
    if (eventIdAttr && /^[a-zA-Z0-9_-]+={0,2}$/.test(eventIdAttr) && eventIdAttr.length > 15) {
      try {
        const decoded = atob(eventIdAttr.replace(/-/g, '+').replace(/_/g, '/'));
        const parts = decoded.split(' ');
        if (parts[0] && parts[0].length > 4) {
          eventIdAttr = parts[0];
        }
      } catch (err) {}
    }

    return eventIdAttr;
  }

  function extractEventTitle(eventBubble) {
    let summary = '';

    // 1. Dedicated Google Calendar title input selectors in edit view & dialogs
    const titleSelectors = [
      '#xTiTb input',
      '[jsname="xTiTb"] input',
      '#xTiTb textarea',
      'input[aria-label="Add title" i]',
      'input[aria-label="Title" i]',
      'input[placeholder="Add title" i]',
      'input[placeholder="Title" i]',
      'input[aria-label*="Add title" i]',
      'input[aria-label*="Title" i]:not([aria-label*="search" i]):not([aria-label*="google" i])',
      'input[placeholder*="title" i]:not([placeholder*="search" i])'
    ];

    for (const sel of titleSelectors) {
      const el = (eventBubble ? eventBubble.querySelector(sel) : null) || document.querySelector(sel);
      if (el && el.value && el.value.trim()) {
        const val = el.value.trim();
        if (!isGenericCalendarTitle(val)) {
          summary = val;
          break;
        }
      }
    }

    // 2. Check inputs near Close / Discard button in edit view header
    if (!summary) {
      const closeBtn = document.querySelector('div[aria-label*="Close" i], button[aria-label*="Close" i], div[aria-label*="Discard" i], button[aria-label*="Discard" i]');
      if (closeBtn) {
        const parentHeader = closeBtn.closest('header, [role="banner"], div');
        if (parentHeader) {
          const inputs = parentHeader.querySelectorAll('input[type="text"], input:not([type])');
          for (const inp of inputs) {
            if (inp.value && inp.value.trim() && !isGenericCalendarTitle(inp.value.trim())) {
              summary = inp.value.trim();
              break;
            }
          }
        }
      }
    }

    // 3. Check heading elements in dialog (popup bubble)
    if (!summary && eventBubble) {
      const headingSelectors = [
        '#rAEK2c',
        '[jsname="rAEK2c"]',
        'span.Y00a9d',
        '.JAPqpe',
        '.nBzR2c',
        '[role="heading"]',
        'h1, h2, h3'
      ];
      for (const sel of headingSelectors) {
        const el = eventBubble.querySelector(sel);
        if (el && el.textContent && el.textContent.trim()) {
          const text = el.textContent.trim();
          if (!isGenericCalendarTitle(text)) {
            summary = text;
            break;
          }
        }
      }
    }

    // 4. Fallback: if no title found on current dialog, return empty string
    return summary;
  }

  function extractEventTime(eventBubble) {
    // 1. From explicit date/time input fields in edit view
    const startDateInput = (eventBubble ? eventBubble.querySelector('input[aria-label*="start date" i], input[data-date]') : null) || document.querySelector('input[aria-label*="start date" i], input[data-date]');
    const startTimeInput = (eventBubble ? eventBubble.querySelector('input[aria-label*="start time" i]') : null) || document.querySelector('input[aria-label*="start time" i]');
    const endTimeInput = (eventBubble ? eventBubble.querySelector('input[aria-label*="end time" i]') : null) || document.querySelector('input[aria-label*="end time" i]');

    if (startDateInput && startDateInput.value && startTimeInput && startTimeInput.value) {
      const d = startDateInput.value.trim();
      const st = startTimeInput.value.trim();
      const et = endTimeInput && endTimeInput.value ? endTimeInput.value.trim() : '';
      const combined = et ? `${d}, ${st} – ${et}` : `${d}, ${st}`;
      const sanitized = sanitizeTimeText(combined);
      if (sanitized) return sanitized;
    }

    // 2. From dedicated time container in popup bubble (never from whole container text)
    if (eventBubble) {
      const timeEl = eventBubble.querySelector('div.AwaD4b, [data-date], div[aria-label*="⋅" i], div[aria-label*="–" i]');
      if (timeEl) {
        const text = (timeEl.getAttribute('aria-label') || timeEl.textContent || '').trim();
        const sanitized = sanitizeTimeText(text);
        if (sanitized) return sanitized;
      }
    }

    return '';
  }

  function detectOpenedCalendarEvent() {
    const eventBubble = findActiveCalendarDialog();
    if (!eventBubble) {
      // When the event popup in Google Calendar is closed, preserve the details
      // displayed in the extension window as requested.
      return;
    }

    // Attach real-time input listeners to detect newly typed guests / title changes
    if (activeInputListenerEl !== eventBubble) {
      activeInputListenerEl = eventBubble;
      eventBubble.addEventListener('input', () => {
        setTimeout(detectOpenedCalendarEvent, 300);
      });
      eventBubble.addEventListener('change', () => {
        setTimeout(detectOpenedCalendarEvent, 200);
      });
    }

    // 1. Extract Event ID
    const eventIdAttr = extractEventId(eventBubble);

    // 2. Extract Title / Summary
    let summary = extractEventTitle(eventBubble);

    // Determine whether this is a brand new draft meeting or an existing event
    const hasExistingId = !!eventIdAttr || !!(currentContextEvent && currentContextEvent.eventId && window.location.pathname.includes('/eventedit'));
    const isEditPage = window.location.pathname.includes('/eventedit') && hasExistingId;
    const isCreateMode = !hasExistingId && !isEditPage && (
      window.location.pathname.includes('action=TEMPLATE') ||
      window.location.pathname.endsWith('/eventedit') ||
      (eventBubble && eventBubble.querySelector('input[aria-label*="title" i], input[placeholder*="title" i]') !== null && !hasExistingId)
    );

    // If creating a brand new meeting and title is blank, default to Draft Meeting
    if (!summary && isCreateMode) {
      summary = 'New Meeting (In Progress)';
    }

    if (!summary || isGenericCalendarTitle(summary)) return;

    // 3. Extract Time / Date Text & ISO timestamps safely
    const timeText = extractEventTime(eventBubble);

    let startTimeIso = null;
    let endTimeIso = null;
    const startDateInput = (eventBubble ? eventBubble.querySelector('input[aria-label*="start date" i], input[data-date]') : null) || document.querySelector('input[aria-label*="start date" i], input[data-date]');
    const startTimeInput = (eventBubble ? eventBubble.querySelector('input[aria-label*="start time" i]') : null) || document.querySelector('input[aria-label*="start time" i]');
    const endTimeInput = (eventBubble ? eventBubble.querySelector('input[aria-label*="end time" i]') : null) || document.querySelector('input[aria-label*="end time" i]');
    const endDateInput = (eventBubble ? eventBubble.querySelector('input[aria-label*="end date" i]') : null) || document.querySelector('input[aria-label*="end date" i]');

    if (startDateInput && startDateInput.value) {
      const datePart = startDateInput.value.trim();
      const startTimePart = startTimeInput && startTimeInput.value ? startTimeInput.value.trim() : '09:00';
      const endTimePart = endTimeInput && endTimeInput.value ? endTimeInput.value.trim() : '10:00';
      const endDatePart = endDateInput && endDateInput.value ? endDateInput.value.trim() : datePart;
      try {
        const s = new Date(`${datePart} ${startTimePart}`);
        if (!isNaN(s.getTime())) startTimeIso = s.toISOString();
        const e = new Date(`${endDatePart} ${endTimePart}`);
        if (!isNaN(e.getTime())) endTimeIso = e.toISOString();
      } catch (err) {}
    }

    // Extract Description & Location
    let description = '';
    const descEl = eventBubble.querySelector('div[aria-label*="description" i], textarea[aria-label*="description" i], [jsname="b0x7B"], .l4V7wb');
    if (descEl) description = (descEl.value || descEl.textContent || '').trim();

    let location = '';
    const locEl = eventBubble.querySelector('input[aria-label*="location" i], div[aria-label*="location" i]');
    if (locEl) location = (locEl.value || locEl.textContent || '').trim();

    // 4. Extract Google Meet link
    let meetUrl = null;
    const meetLinkEl = eventBubble.querySelector('a[href*="meet.google.com"]');
    if (meetLinkEl) {
      meetUrl = meetLinkEl.getAttribute('href');
    } else {
      const meetMatch = eventBubble.textContent.match(/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}/);
      if (meetMatch) {
        meetUrl = `https://${meetMatch[0]}`;
      }
    }

    // 5. Extract Organizer & Attendees
    // ONLY extract from confirmed guest chip elements — NOT from full text scan
    // (text scan incorrectly picks up "Hide schedule of..." calendar overlay emails)
    const seenEmails = new Set();
    const attendeeList = [];
    let organizerEmail = null;
    let organizerName = null;
    const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;

    // Organizer detection from DOM
    const organizerEls = eventBubble.querySelectorAll(
      '[data-organizer], [aria-label*="organizer" i], [aria-label*="Created by" i], div[aria-label*="Calendar:" i]'
    );
    for (const orgEl of organizerEls) {
      const raw = orgEl.getAttribute('data-organizer')
        || orgEl.getAttribute('data-hovercard-id')
        || orgEl.getAttribute('data-email')
        || orgEl.getAttribute('aria-label')
        || orgEl.textContent;
      const em = extractEmailFromString(raw);
      if (em && EMAIL_REGEX.test(em)) {
        organizerEmail = em;
        seenEmails.add(em); // Pre-mark organizer so they're NOT added to attendee list
        const namePart = cleanPersonDisplayName(orgEl.getAttribute('aria-label') || orgEl.textContent || '');
        if (namePart && namePart.length > 1 && namePart.length < 60 && !namePart.includes('@')) {
          organizerName = namePart;
        }
        break;
      }
    }

    // Strict email elements — ONLY target actual guest/attendee chips
    // Explicitly exclude: 'div[role="listitem"]' (causes "Hide schedule of..." picks)
    const emailEls = eventBubble.querySelectorAll(
      '[data-hovercard-id][data-email], [data-chip-value], .wDPhG .nv30rb, a[href^="mailto:"]'
    );

    emailEls.forEach(el => {
      const raw = el.getAttribute('data-hovercard-id')
        || el.getAttribute('data-email')
        || el.getAttribute('data-chip-value')
        || (el.getAttribute('href') || '').replace('mailto:', '')
        || '';

      const email = extractEmailFromString(raw);
      if (!email || !EMAIL_REGEX.test(email)) return;
      if (email.includes('resource.calendar.google.com')) return;
      if (email.includes('.calendar.google.com')) return;
      if (seenEmails.has(email)) return;
      seenEmails.add(email);

      // Check if organizer label is attached
      const isOrg = organizerEmail && email === organizerEmail;

      // Extract clean name from structured guest chip elements
      let name = '';
      const nameEl = el.querySelector('[data-name], .Y5FYJe, span[jsname]:not([role="button"]):not(button)');
      if (nameEl && nameEl.textContent) {
        const candidate = cleanPersonDisplayName(nameEl.textContent);
        if (candidate && candidate.length > 1 && candidate.length < 60 && !EMAIL_REGEX.test(candidate)) {
          name = candidate;
        }
      }

      if (!name) {
        const chipContainer = el.closest('.wDPhG, [data-chip-value], [role="listitem"]');
        if (chipContainer) {
          try {
            const clone = chipContainer.cloneNode(true);
            clone.querySelectorAll('button, [role="button"], svg, [aria-hidden="true"], [data-hovercard-id], [data-email], .nv30rb').forEach(b => b.remove());
            const textCandidate = cleanPersonDisplayName(clone.textContent || '');
            if (textCandidate && textCandidate.length > 1 && textCandidate.length < 60 && !EMAIL_REGEX.test(textCandidate)) {
              name = textCandidate;
            }
          } catch (_) {}
        }
      }

      if (!name) {
        const chipContainer = el.closest('.wDPhG, [data-chip-value], [role="listitem"]');
        const labelEl = (chipContainer || el).querySelector('[aria-label]') || (chipContainer ? chipContainer.getAttribute('aria-label') : null);
        const ariaLabel = typeof labelEl === 'string' ? labelEl : (labelEl?.getAttribute('aria-label') || '');
        if (ariaLabel) {
          const namePart = cleanPersonDisplayName(ariaLabel);
          if (namePart && namePart.length > 1 && namePart.length < 60 && !EMAIL_REGEX.test(namePart)) {
            name = namePart;
          }
        }
      }

      if (!name) {
        const cleaned = cleanPersonDisplayName(el.textContent || '');
        if (cleaned && cleaned.length > 1 && cleaned.length < 60 && !EMAIL_REGEX.test(cleaned) && !cleaned.includes('\n')) {
          name = cleaned;
        }
      }

      attendeeList.push({
        email,
        name: (name && name !== email) ? name : '',
        isOrganizer: isOrg
      });
    });

    // Also scan confirmed guest chips by data-email attribute directly
    eventBubble.querySelectorAll('[data-email]').forEach(el => {
      const email = extractEmailFromString(el.getAttribute('data-email') || '');
      if (!email || !EMAIL_REGEX.test(email)) return;
      if (email.includes('calendar.google.com')) return;
      if (seenEmails.has(email)) return;
      seenEmails.add(email);

      // Only add if this is in an attendee chip context (not a calendar sharing panel)
      const isInGuestSection = el.closest('[aria-label*="guest" i], [aria-label*="attendee" i], .vHoTef, .WMS0m');
      if (!isInGuestSection) return;

      attendeeList.push({ email, name: '', isOrganizer: false });
    });

    // Check guest input value (if user typed an email but hasn't pressed Enter yet)
    const guestInput = eventBubble.querySelector('input[aria-label*="guest" i], input[placeholder*="guest" i]');
    if (guestInput && guestInput.value) {
      const inputEmail = extractEmailFromString(guestInput.value);
      if (inputEmail && EMAIL_REGEX.test(inputEmail) && !seenEmails.has(inputEmail)) {
        seenEmails.add(inputEmail);
        attendeeList.push({ email: inputEmail, name: '', isOrganizer: false });
      }
    }

    // NOTE: Secondary full-text scan REMOVED — it was picking up calendar sharing
    // overlay emails ("Hide schedule of...") as false attendees.

    const isDifferent = !currentContextEvent
      || currentContextEvent.summary !== summary
      || currentContextEvent.eventId !== eventIdAttr
      || currentContextEvent.attendees.length !== attendeeList.length
      || currentContextEvent.organizerEmail !== organizerEmail;

    if (isDifferent) {
      lastActiveCRMData = null; // Clear previous event CRM state immediately
      currentContextEvent = {
        summary,
        eventId: eventIdAttr,
        timeText,
        meetUrl,
        isCreateMode,
        organizerEmail,
        organizerName,
        attendees: attendeeList,
        attendeeEmails: attendeeList.filter(a => a.email).map(a => a.email),
        startTimeIso,
        endTimeIso,
        description,
        location
      };

      if (userHasInteracted) {
        toggleSidebar(true);
      }
      fetchCRMEventContext(currentContextEvent);
    }
  }

  // Called when no dialog is found — clears the sidebar if an event was previously shown
  function clearEventContext() {
    if (!currentContextEvent) return;
    currentContextEvent = null;
    lastActiveCRMData = null;
    currentContextRequestId++;
    const bodyContainer = document.getElementById('econz-cal-body');
    if (bodyContainer) {
      bodyContainer.innerHTML = `
        <div class="econz-cal-empty-state">
          <div style="font-size: 32px; margin-bottom: 12px;">📅</div>
          <p style="font-size: 14.5px; font-weight: 600; color: var(--crm-cal-text); margin-bottom: 6px;">Calendar Assistant Active</p>
          <p style="font-size: 12.5px; line-height: 1.5; color: var(--crm-cal-text-muted);">Click on any event or create a new meeting on your calendar to view CRM contacts, team members, and add new client leads.</p>
        </div>
      `;
    }
  }

  function extractEmailFromString(str) {
    if (!str) return null;
    const match = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?=[^a-zA-Z0-9]|$)/);
    if (!match) return null;
    const email = match[0].toLowerCase();
    const parts = email.split('.');
    const tld = parts[parts.length - 1];
    if (!tld || tld.length > 8 || !/^[a-z]+$/.test(tld)) return null;
    if (tld.endsWith('mobile') || tld.endsWith('phone') || tld.endsWith('tel') || tld.endsWith('fax') || tld.endsWith('email')) {
      return null;
    }
    return email;
  }

  // Helper to extract the signed-in Google account email from Google Calendar DOM
  function getGoogleCalendarUserEmail() {
    const accountEls = document.querySelectorAll(
      'a[href*="SignOutOptions"], [aria-label*="Google Account" i], header a[aria-label*="@"], a[data-email]'
    );
    for (const el of accountEls) {
      const text = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('data-email') || '');
      const em = extractEmailFromString(text);
      if (em) return em;
    }
    const myCal = document.querySelector('div[data-email]');
    if (myCal) {
      const em = extractEmailFromString(myCal.getAttribute('data-email'));
      if (em) return em;
    }
    return null;
  }

  // Helper to determine if the logged-in user is a participant (organizer or attendee)
  function isUserParticipantInEvent(eventContext) {
    if (!eventContext) return false;
    // Draft/create mode is always the user's own new event
    if (eventContext.isCreateMode) return true;

    const candidates = new Set();
    if (currentUser?.email) candidates.add(currentUser.email.trim().toLowerCase());
    const gcalEmail = getGoogleCalendarUserEmail();
    if (gcalEmail) candidates.add(gcalEmail.trim().toLowerCase());

    const orgEmail = eventContext.organizerEmail ? eventContext.organizerEmail.trim().toLowerCase() : null;
    const attEmails = (eventContext.attendeeEmails || []).map(e => e.trim().toLowerCase());

    // 1. Check if user is organizer
    if (orgEmail && candidates.has(orgEmail)) {
      return true;
    }

    // 2. Check if user is in attendees list
    for (const att of attEmails) {
      if (candidates.has(att)) {
        return true;
      }
    }
    if (eventContext.attendees && eventContext.attendees.length > 0) {
      for (const a of eventContext.attendees) {
        if (a.email && candidates.has(a.email.trim().toLowerCase())) {
          return true;
        }
      }
    }

    // If an organizer or attendees are listed and candidates are known, but none matched
    if (candidates.size > 0 && (orgEmail || attEmails.length > 0)) {
      return false;
    }

    // If an explicit organizer was detected on the event that is not the user
    if (orgEmail) {
      return false;
    }

    // If there is no other organizer and no attendees, treat as personal event on user's calendar
    if (!orgEmail && attEmails.length === 0) {
      return true;
    }

    return false;
  }

  // Render view-only state for events where the logged-in user is NOT a participant
  function renderNonParticipantState(eventContext) {
    const bodyContainer = document.getElementById('econz-cal-body');
    if (!bodyContainer) return;

    bodyContainer.innerHTML = `
      <div class="econz-cal-card" style="text-align: center; padding: 26px 16px;">
        <div class="econz-cal-meeting-title" style="margin-bottom: 8px; font-size: 15px;">${escapeHtml(eventContext?.summary || 'View-Only Event')}</div>
        <div class="econz-cal-status-badge econz-cal-status-draft" style="display: inline-block; margin-bottom: 14px; background: #fee2e2; color: #dc2626; border: 1px solid #fca5a5;">
          Not a Participant
        </div>
        <p style="font-size: 13px; font-weight: 600; line-height: 1.5; color: var(--crm-cal-text); margin: 0 0 8px 0;">
          You are not part of this event
        </p>
        <p style="font-size: 12px; line-height: 1.5; color: var(--crm-cal-text-muted); margin: 0 0 14px 0;">
          You are not listed as an organizer or attendee. You are not allowed to access or log these contacts into Econz CRM.
        </p>
        <div style="font-size: 11.5px; line-height: 1.4; color: var(--crm-cal-text-muted); background: var(--crm-cal-card-bg, #f8fafc); padding: 10px 12px; border-radius: 6px; border: 1px dashed var(--crm-cal-border, #e2e8f0); text-align: left;">
          🔒 CRM meeting tracking, attendee associations, and contact creation are restricted to events where you are a participant.
        </div>
      </div>
    `;
    if (userHasInteracted) {
      toggleSidebar(true);
    }
  }

  function buildUpsertEventPayload(eventContext) {
    if (!eventContext) return null;
    const attendees = [];
    const seen = new Set();

    if (eventContext.attendees && Array.isArray(eventContext.attendees)) {
      eventContext.attendees.forEach(a => {
        if (!a.email) return;
        const norm = a.email.trim().toLowerCase();
        if (seen.has(norm)) return;
        seen.add(norm);
        attendees.push({
          email: a.email.trim(),
          displayName: a.name || a.displayName || undefined,
          isOrganizer: !!a.isOrganizer
        });
      });
    }

    if (eventContext.organizerEmail) {
      const orgNorm = eventContext.organizerEmail.trim().toLowerCase();
      if (!seen.has(orgNorm)) {
        seen.add(orgNorm);
        attendees.push({
          email: eventContext.organizerEmail.trim(),
          displayName: eventContext.organizerName || undefined,
          isOrganizer: true
        });
      }
    }

    return {
      eventId: eventContext.eventId || undefined,
      calendarId: 'primary',
      title: eventContext.summary || 'Meeting',
      description: eventContext.description || '',
      startTime: eventContext.startTimeIso || undefined,
      endTime: eventContext.endTimeIso || undefined,
      location: eventContext.location || '',
      meetUrl: eventContext.meetUrl || undefined,
      status: 'confirmed',
      organizerEmail: eventContext.organizerEmail || currentUser?.email || undefined,
      organizerName: eventContext.organizerName || undefined,
      attendees: attendees
    };
  }

  // 6. Query CRM API for Event Context & Categorization
  async function fetchCRMEventContext(eventContext) {
    const bodyContainer = document.getElementById('econz-cal-body');
    if (!bodyContainer) return;

    const thisRequestId = ++currentContextRequestId;

    // Strict client-side check: Block non-participants immediately
    if (!eventContext.isCreateMode && !isUserParticipantInEvent(eventContext)) {
      renderNonParticipantState(eventContext);
      return;
    }

    bodyContainer.innerHTML = `
      <div class="econz-cal-loading">
        <div class="econz-cal-icon-btn spinning" style="margin: 0 auto 12px; background: transparent; color: var(--crm-cal-primary); width:32px; height:32px;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
          </svg>
        </div>
        <p style="font-size: 13.5px; font-weight: 600; color: var(--crm-cal-text); margin-bottom: 4px;">Analyzing CRM Contacts...</p>
        <p style="font-size: 12px; color: var(--crm-cal-text-muted); margin:0;">"${escapeHtml(eventContext.summary)}"</p>
      </div>
    `;

    if (!isExtensionValid()) return;

    try {
      chrome.runtime.sendMessage({
        type: 'GET_CALENDAR_EVENT_CONTEXT',
        payload: {
          eventId: eventContext.eventId || undefined,
          title: eventContext.summary || undefined,
          organizerEmail: eventContext.organizerEmail || undefined,
          attendeeEmails: eventContext.attendeeEmails || []
        }
      }, (res) => {
        // Guard: drop stale responses from previous requests
        if (thisRequestId !== currentContextRequestId) {
          console.debug('[Econz CRM] Dropping stale calendar context response');
          return;
        }

        if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError || !res || !res.success) {
          console.warn('[Econz CRM] Context fetch error/fallback:', chrome.runtime?.lastError || res?.error);
          if (res && (res.status === 401 || (res.error && res.error.toLowerCase().includes('expired')))) {
            authWarningMsg = 'CRM session expired. Please refresh your CRM tab or sign in.';
          } else {
            authWarningMsg = null;
          }
          if (!isUserParticipantInEvent(eventContext)) {
            renderNonParticipantState(eventContext);
          } else {
            renderEventDetails(eventContext, null);
          }
        } else {
          authWarningMsg = null;
          lastActiveCRMData = res.data;
          if (res.data && res.data.isParticipant === false) {
            renderNonParticipantState(eventContext);
          } else if (!isUserParticipantInEvent(eventContext)) {
            renderNonParticipantState(eventContext);
          } else {
            renderEventDetails(eventContext, res.data);
          }
        }
      });
    } catch (err) {
      if (thisRequestId !== currentContextRequestId) return;
      console.warn('[Econz CRM] Context fetch error:', err);
      if (!isUserParticipantInEvent(eventContext)) {
        renderNonParticipantState(eventContext);
      } else {
        renderEventDetails(eventContext, null);
      }
    }
  }

  // 7. Render Event Details with Distinct, Organized Categories
  function renderEventDetails(eventContext, contextData) {
    const bodyContainer = document.getElementById('econz-cal-body');
    if (!bodyContainer) return;

    // Strict participant enforcement: If not a participant, NEVER render event details or contacts
    if (contextData && contextData.isParticipant === false) {
      renderNonParticipantState(eventContext);
      return;
    }
    if (!eventContext.isCreateMode && !isUserParticipantInEvent(eventContext)) {
      renderNonParticipantState(eventContext);
      return;
    }

    const crmMeeting = contextData ? contextData.meeting : null;
    const isSynced = contextData ? contextData.trackedInCrm : false;
    let title = (crmMeeting && crmMeeting.title) ? crmMeeting.title : eventContext.summary;
    if (!title || isGenericCalendarTitle(title)) {
      title = lastActiveCRMData?.meeting?.title || currentContextEvent?.summary || '';
      if (!title || isGenericCalendarTitle(title)) {
        title = 'Meeting Details';
      }
    }
    const cleanTime = sanitizeTimeText(eventContext.timeText || '');
    const meetUrl = (crmMeeting && crmMeeting.googleMeetUrl) ? crmMeeting.googleMeetUrl : eventContext.meetUrl;
    const organizerIsTeam = contextData?.organizer?.resolutionType === 'CRM_USER' || isInternalTeamEmail(eventContext.organizerEmail);
    const organizer = contextData?.organizer || (eventContext.organizerEmail ? {
      email: eventContext.organizerEmail,
      displayName: cleanPersonDisplayName(eventContext.organizerName) || eventContext.organizerEmail,
      resolutionType: organizerIsTeam ? 'CRM_USER' : 'UNKNOWN'
    } : null);

    // Group attendees into 3 distinct categories
    const externalList = [];
    const contactList = [];
    const teamList = [];
    const seenEmails = new Set();

    // Pre-seed seenEmails with organizer — organizer is shown in the header banner,
    // never in any attendee list bucket.
    if (eventContext.organizerEmail) {
      seenEmails.add(eventContext.organizerEmail.toLowerCase().trim());
    }
    if (organizer?.email) {
      seenEmails.add(organizer.email.toLowerCase().trim());
    }

    // 1. Process server resolved attendees
    if (contextData?.crmContactAttendees) {
      contextData.crmContactAttendees.forEach(a => {
        if (a.email && seenEmails.add(a.email.toLowerCase().trim())) {
          contactList.push(a);
        }
      });
    }

    if (contextData?.crmUserAttendees) {
      contextData.crmUserAttendees.forEach(a => {
        if (a.email && seenEmails.add(a.email.toLowerCase().trim())) {
          teamList.push(a);
        }
      });
    }

    if (contextData?.unknownAttendees) {
      contextData.unknownAttendees.forEach(a => {
        if (a.email) {
          const norm = a.email.toLowerCase().trim();
          if (isInternalTeamEmail(norm)) {
            if (seenEmails.add(norm)) {
              teamList.push({
                ...a,
                resolutionType: 'CRM_USER',
                displayName: a.displayName || norm.split('@')[0]
              });
            }
          } else {
            if (seenEmails.add(norm)) {
              externalList.push(a);
            }
          }
        }
      });
    }

    // 2. Process any raw DOM attendees not returned by backend (or when running in client fallback mode)
    const organizerEmailNorm = (eventContext.organizerEmail || '').toLowerCase().trim();
    const teamEmails = new Set(teamList.map(a => (a.email || '').toLowerCase().trim()));

    if (eventContext.attendees) {
      eventContext.attendees.forEach(domAtt => {
        if (!domAtt.email) return;
        const emailNorm = domAtt.email.toLowerCase().trim();
        // Skip if already categorized
        if (seenEmails.has(emailNorm)) return;
        // Skip the organizer (shown separately in header banner)
        if (organizerEmailNorm && emailNorm === organizerEmailNorm) return;
        // Skip internal CRM team members (they should never appear as External)
        if (teamEmails.has(emailNorm)) return;

        seenEmails.add(emailNorm);

        if (isInternalTeamEmail(emailNorm)) {
          teamList.push({
            email: domAtt.email,
            displayName: cleanPersonDisplayName(domAtt.name) || domAtt.email.split('@')[0],
            resolutionType: 'CRM_USER',
            organizer: !!domAtt.isOrganizer,
            meetingAttendeeId: null
          });
        } else {
          externalList.push({
            email: domAtt.email,
            displayName: cleanPersonDisplayName(domAtt.name) || '',
            resolutionType: 'EXTERNAL_UNKNOWN',
            organizer: !!domAtt.isOrganizer,
            meetingAttendeeId: null
          });
        }
      });
    }


    let statusClass = isSynced ? 'econz-cal-status-synced' : (eventContext.isCreateMode ? 'econz-cal-status-draft' : 'econz-cal-status-new');
    let statusLabel = isSynced ? '✓ Synced in CRM' : (eventContext.isCreateMode ? '⚡ Event Draft' : 'Calendar Event');

    const firstContact = contactList.find(c => c.contactId || c.id);
    const firstContactId = firstContact ? (firstContact.contactId || firstContact.id) : null;
    const crmWebUrl = firstContactId ? getCrmWebUrl('/contacts/' + firstContactId) : getCrmWebUrl('/dashboard');

    let authWarningHtml = '';
    if (authWarningMsg) {
      authWarningHtml = `
        <div class="econz-cal-auth-warning" style="background:#fffbeb;border:1px solid #fef3c7;border-left:4px solid #f59e0b;padding:8px 10px;border-radius:6px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <div style="font-size:11.5px;color:#92400e;line-height:1.35;">
            ⚠️ <strong>Session Expired</strong>: Refresh CRM tab or reconnect.
          </div>
          <button id="econz-cal-reauth-btn" style="background:#f59e0b;color:#fff;border:none;border-radius:4px;padding:3px 7px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;">
            🔄 Refresh
          </button>
        </div>
      `;
    }

    let html = `
      ${authWarningHtml}
      <!-- Event Overview Card -->
      <div class="econz-cal-card">
        <div class="econz-cal-card-title">
          <span>Meeting Details</span>
          <span class="econz-cal-status-badge ${statusClass}">
            ${statusLabel}
          </span>
        </div>
        <div class="econz-cal-meeting-title">${escapeHtml(title || 'New Meeting')}</div>
        ${cleanTime ? `<div class="econz-cal-meeting-time">🕒 ${escapeHtml(cleanTime)}</div>` : ''}
        ${crmMeeting && crmMeeting.outcome ? `<div class="econz-cal-outcome-pill">Status: <strong>${escapeHtml(crmMeeting.outcome)}</strong></div>` : ''}
        <div style="margin-top:10px; display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          ${meetUrl ? `
            <a href="${escapeHtml(meetUrl)}" target="_blank" class="econz-meet-btn">
              🎥 Join Google Meet
            </a>` : ''}
          ${isSynced ? `
            <a href="${escapeHtml(crmWebUrl)}" target="_blank" class="econz-btn-open-crm">
              🔗 Open in CRM
            </a>` : `
            <span class="econz-cal-auto-sync-badge" style="font-size:11.5px;color:var(--crm-cal-text-muted);display:inline-flex;align-items:center;gap:4px;">
              ⚡ Auto-sync enabled
            </span>`}
        </div>
      </div>
    `;

    // Organizer Info Banner (if detected)
    if (organizer) {
      const orgIsTeam = organizer.resolutionType === 'CRM_USER';
      const orgIsContact = organizer.resolutionType === 'CRM_CONTACT';
      const badgeText = orgIsTeam ? 'CRM Team (Host)' : (orgIsContact ? 'CRM Contact (Host)' : 'Host / Organizer');
      const badgeClass = orgIsTeam ? 'econz-badge-team' : (orgIsContact ? 'econz-badge-contact' : 'econz-badge-external');

      html += `
        <div class="econz-organizer-box">
          <div class="econz-organizer-avatar">${escapeHtml((organizer.displayName || organizer.email || 'O').charAt(0).toUpperCase())}</div>
          <div class="econz-organizer-info">
            <div class="econz-organizer-name">${escapeHtml(organizer.displayName || organizer.email)}</div>
            <div class="econz-organizer-email">${escapeHtml(organizer.email)}</div>
          </div>
          <span class="econz-attendee-tag ${badgeClass}">${badgeText}</span>
        </div>
      `;
    }

    // ─── CATEGORY 1: External Attendees (Not in CRM) ───────────────────────
    if (externalList.length > 0) {
      html += `
        <div class="econz-category-card econz-category-external">
          <div class="econz-category-header">
            <div class="econz-category-title">
              <span class="econz-cat-dot dot-external"></span>
              <span>External Attendees (Not in CRM)</span>
            </div>
            <span class="econz-cat-count count-external">${externalList.length}</span>
          </div>
          <p class="econz-category-subtitle">These participants are not in your CRM. Add them as contacts in 1 click.</p>
          <div class="econz-attendee-list">
      `;

      externalList.forEach(a => {
        const initial = (a.displayName || a.email || 'E').charAt(0).toUpperCase();
        html += `
          <div class="econz-attendee-card econz-attendee-card-external">
            <div class="econz-card-avatar avatar-external">${initial}</div>
            <div class="econz-attendee-info">
              <div class="econz-attendee-name">${escapeHtml(a.displayName || a.email)}</div>
              <div class="econz-attendee-email">${escapeHtml(a.email)}</div>
            </div>
            <button
              type="button"
              class="econz-btn-add-contact"
              data-meeting-id="${crmMeeting ? crmMeeting.id : ''}"
              data-attendee-id="${a.meetingAttendeeId || ''}"
              data-email="${escapeHtml(a.email)}"
              data-name="${escapeHtml(a.displayName || '')}">
              + Add to CRM
            </button>
          </div>
        `;
      });

      html += `
          </div>
        </div>
      `;
    }

    // ─── CATEGORY 2: CRM Contacts (Already in CRM) ─────────────────────────
    if (contactList.length > 0) {
      html += `
        <div class="econz-category-card econz-category-contact">
          <div class="econz-category-header">
            <div class="econz-category-title">
              <span class="econz-cat-dot dot-contact"></span>
              <span>CRM Contacts</span>
            </div>
            <span class="econz-cat-count count-contact">${contactList.length}</span>
          </div>
          <div class="econz-attendee-list">
      `;

      contactList.forEach(c => {
        const initial = (c.displayName || c.email || 'C').charAt(0).toUpperCase();
        const subInfo = [c.jobTitle, c.companyName].filter(Boolean).join(' · ');
        const cId = c.contactId || c.id;
        html += `
          <div class="econz-attendee-card">
            <div class="econz-card-avatar avatar-contact">${initial}</div>
            <div class="econz-attendee-info">
              <div class="econz-attendee-name">
                ${cId ? `
                  <a href="${escapeHtml(getCrmWebUrl('/contacts/' + cId))}" target="_blank" style="color:inherit;text-decoration:none;font-weight:600;" title="View contact in CRM">
                    ${escapeHtml(c.displayName || c.email)} <span style="font-size:11px;color:#1e593a;">↗</span>
                  </a>` : `<span>${escapeHtml(c.displayName || c.email)}</span>`}
              </div>
              <div class="econz-attendee-email">${escapeHtml(c.email)}${subInfo ? ` · <span style="color:#0284c7;">${escapeHtml(subInfo)}</span>` : ''}</div>
            </div>
            <span class="econz-attendee-tag econz-badge-contact">✓ In CRM</span>
          </div>
        `;
      });

      html += `
          </div>
        </div>
      `;
    }

    // ─── CATEGORY 3: CRM Team Members (Internal) ───────────────────────────
    if (teamList.length > 0) {
      html += `
        <div class="econz-category-card econz-category-team">
          <div class="econz-category-header">
            <div class="econz-category-title">
              <span class="econz-cat-dot dot-team"></span>
              <span>CRM Team Members</span>
            </div>
            <span class="econz-cat-count count-team">${teamList.length}</span>
          </div>
          <div class="econz-attendee-list">
      `;

      teamList.forEach(u => {
        const initial = (u.displayName || u.email || 'U').charAt(0).toUpperCase();
        html += `
          <div class="econz-attendee-card">
            <div class="econz-card-avatar avatar-team">${initial}</div>
            <div class="econz-attendee-info">
              <div class="econz-attendee-name">${escapeHtml(u.displayName || u.email)}</div>
              <div class="econz-attendee-email">${escapeHtml(u.email)}</div>
            </div>
            <span class="econz-attendee-tag econz-badge-team">CRM Team</span>
          </div>
        `;
      });

      html += `
          </div>
        </div>
      `;
    }

    // Empty state if no attendees detected
    if (externalList.length === 0 && contactList.length === 0 && teamList.length === 0) {
      html += `
        <div class="econz-cal-card" style="text-align:center; padding: 24px 15px; color: var(--crm-cal-text-muted);">
          <p style="font-size: 13px; margin-bottom: 4px; font-weight: 500;">No attendees added yet.</p>
          <p style="font-size: 11.5px; margin:0;">Add guests in Google Calendar to identify CRM contacts and team members.</p>
        </div>
      `;
    }

    bodyContainer.innerHTML = html;

    // Attach click listeners to "+ Add to CRM" buttons
    bodyContainer.querySelectorAll('.econz-btn-add-contact').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const meetingId = btn.getAttribute('data-meeting-id');
        const attendeeId = btn.getAttribute('data-attendee-id');
        const email = btn.getAttribute('data-email');
        const name = btn.getAttribute('data-name');
        openQuickAddContactModal(meetingId, attendeeId, email, name);
      });
    });

    document.getElementById('econz-cal-reauth-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const btn = document.getElementById('econz-cal-reauth-btn');
      if (btn) btn.textContent = '⏳ Refreshing...';
      await sendBg({ type: 'REQUEST_AUTH_SYNC' });
      await refreshStoredConfig();
      setTimeout(async () => {
        await refreshStoredConfig();
        if (currentContextEvent) fetchCRMEventContext(currentContextEvent);
      }, 700);
    });



    if (userHasInteracted) {
      toggleSidebar(true);
    }
  }

  // 8. Quick Add Contact Modal Overlay
  function openQuickAddContactModal(meetingId, attendeeId, email, name) {
    const existing = document.getElementById('econz-quick-add-modal');
    if (existing) existing.remove();

    const cleanName = cleanPersonDisplayName(name);
    const parts = (cleanName || '').trim().split(/\s+/).filter(Boolean);
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';

    const GENERIC = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'aol.com', 'protonmail.com', 'zoho.com'];
    const emailDomain = (email || '').split('@')[1];
    const initialDomain = (emailDomain && !GENERIC.includes(emailDomain.toLowerCase())) ? emailDomain : '';

    const modal = document.createElement('div');
    modal.id = 'econz-quick-add-modal';
    modal.innerHTML = `
      <div class="econz-modal-card">
        <div class="econz-modal-header">
          <div>
            <h4 style="margin:0; font-size:14.5px; font-weight:700; color:var(--crm-cal-text);">Add Attendee as CRM Contact</h4>
            <p style="margin:2px 0 0 0; font-size:11.5px; color:var(--crm-cal-text-muted);">Create a new contact lead in Econz CRM</p>
          </div>
          <button type="button" class="econz-cal-close-btn" style="background:none; color:var(--crm-cal-text-muted);" id="econz-modal-close-btn">×</button>
        </div>
        <div class="econz-modal-body">
          <div id="econz-modal-error" class="econz-modal-error-banner" style="display:none;"></div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <div class="econz-form-group">
              <label class="econz-form-label">First Name <span style="color:#ef4444;">*</span></label>
              <input type="text" class="econz-form-input" id="econz-add-first-name" value="${escapeHtml(firstName)}" placeholder="e.g. Jane" required />
            </div>
            <div class="econz-form-group">
              <label class="econz-form-label">Last Name <span style="color:#ef4444;">*</span></label>
              <input type="text" class="econz-form-input" id="econz-add-last-name" value="${escapeHtml(lastName)}" placeholder="e.g. Doe" required />
            </div>
          </div>
          <div class="econz-form-group">
            <label class="econz-form-label">Email Address <span style="color:#ef4444;">*</span></label>
            <input type="email" class="econz-form-input" id="econz-add-email" value="${escapeHtml(email)}" ${email ? 'readonly style="background:#f8fafc;"' : ''} required />
          </div>
          <div class="econz-form-group" style="position:relative;">
            <label class="econz-form-label">Company <span style="color:#ef4444;">*</span></label>
            <input type="text" class="econz-form-input" id="econz-add-company" placeholder="Search or type a company name" autocomplete="off" required />
            <div id="econz-company-hint" style="font-size:11px;color:var(--crm-cal-text-muted);margin-top:4px;"></div>
            <div id="econz-company-results" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:10;background:#fff;border:1px solid #e5e7eb;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);max-height:180px;overflow-y:auto;"></div>
          </div>
          <div class="econz-form-group" id="econz-domain-group" style="display:none;">
            <label class="econz-form-label">Company Domain <span style="color:#ef4444;">*</span></label>
            <input type="text" class="econz-form-input" id="econz-add-domain" value="${escapeHtml(initialDomain)}" placeholder="e.g. acme.com" />
          </div>
          <div class="econz-form-group">
            <label class="econz-form-label">Job Title <span style="color:#ef4444;">*</span></label>
            <input type="text" class="econz-form-input" id="econz-add-job-title" placeholder="e.g. Operations Lead" required />
          </div>
        </div>
        <div class="econz-modal-footer">
          <button type="button" class="econz-btn-modal-cancel" id="econz-modal-cancel-btn">Cancel</button>
          <button type="button" class="econz-btn-modal-save" id="econz-modal-save-btn">
            Save to CRM
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    document.getElementById('econz-modal-close-btn')?.addEventListener('click', () => modal.remove());
    document.getElementById('econz-modal-cancel-btn')?.addEventListener('click', () => modal.remove());

    // ── Company picker ──────────────────────────────────────────────────
    let selectedCompanyId = null;
    let isCreatingNewCompany = false;
    let companyTimer = null;
    const compInput = document.getElementById('econz-add-company');
    const domainGroup = document.getElementById('econz-domain-group');
    const domainInput = document.getElementById('econz-add-domain');
    const compResults = document.getElementById('econz-company-results');
    const compHint = document.getElementById('econz-company-hint');

    const unwrapList = (d) => Array.isArray(d) ? d : (d && (d.content || d.items)) || [];

    function showDomainField() {
      if (domainGroup) domainGroup.style.display = 'flex';
      if (domainInput && !domainInput.value && initialDomain) {
        domainInput.value = initialDomain;
      }
    }

    function hideDomainField() {
      if (domainGroup) domainGroup.style.display = 'none';
      if (domainInput) {
        domainInput.classList.remove('econz-input-invalid');
      }
    }

    function selectCompany(c) {
      selectedCompanyId = c.id;
      isCreatingNewCompany = false;
      compInput.value = c.companyName;
      hideDomainField();
      compResults.style.display = 'none';
      compHint.innerHTML = `<span style="color:#16a34a;font-weight:600;">✓ Linked to CRM company: ${escapeHtml(c.companyName)}</span>`;
    }

    compInput?.addEventListener('input', () => {
      const q = compInput.value.trim();
      selectedCompanyId = null;

      if (!q) {
        isCreatingNewCompany = false;
        hideDomainField();
        compHint.textContent = '';
        compResults.style.display = 'none';
        clearTimeout(companyTimer);
        return;
      }

      compHint.textContent = 'Select existing company or choose to create new.';
      clearTimeout(companyTimer);
      companyTimer = setTimeout(async () => {
        const res = await sendBg({ type: 'SEARCH_COMPANIES', payload: { query: q } });
        const list = res.success ? unwrapList(res.data) : [];

        let resultsHtml = list.map(c => `
          <div class="econz-company-opt" data-id="${escapeHtml(c.id)}" data-name="${escapeHtml(c.companyName)}" data-domain="${escapeHtml(c.domain || '')}"
               style="padding:8px 10px;font-size:12.5px;cursor:pointer;border-bottom:1px solid #f1f5f9;">
            <strong>${escapeHtml(c.companyName)}</strong>${c.domain ? ` <span style="color:#64748b;">· ${escapeHtml(c.domain)}</span>` : ''}
          </div>`).join('');

        // "+ Create '<q>' as new Company" option
        resultsHtml += `
          <div class="econz-company-opt econz-company-create-opt" data-create-name="${escapeHtml(q)}"
               style="padding:8px 10px;font-size:12.5px;cursor:pointer;background:#edf6f0;color:var(--crm-cal-primary,#1e593a);font-weight:600;">
            <span>+ Create "<strong>${escapeHtml(q)}</strong>" as new Company</span>
          </div>`;

        compResults.innerHTML = resultsHtml;
        compResults.style.display = 'block';

        compResults.querySelectorAll('.econz-company-opt:not(.econz-company-create-opt)').forEach(opt => {
          opt.addEventListener('click', (e) => {
            e.stopPropagation();
            selectCompany({
              id: opt.getAttribute('data-id'),
              companyName: opt.getAttribute('data-name'),
              domain: opt.getAttribute('data-domain')
            });
          });
        });

        compResults.querySelector('.econz-company-create-opt')?.addEventListener('click', (e) => {
          e.stopPropagation();
          const createName = e.currentTarget.getAttribute('data-create-name') || q;
          compInput.value = createName;
          selectedCompanyId = null;
          isCreatingNewCompany = true;
          showDomainField();
          compResults.style.display = 'none';
          compHint.innerHTML = `<span style="color:#1e593a;font-weight:600;">+ Creating new company: <strong>${escapeHtml(createName)}</strong></span>`;
        });
      }, 250);
    });

    // Suggest company from email domain (skip generic providers)
    if (emailDomain && !GENERIC.includes(emailDomain.toLowerCase())) {
      sendBg({ type: 'DOMAIN_MATCH_COMPANY', payload: { domain: emailDomain } }).then(res => {
        const c = res.success ? res.data : null;
        if (c && c.id) {
          compHint.innerHTML = `
            <div class="econz-suggested-company-pill">
              <span>Domain match: <strong>${escapeHtml(c.companyName)}</strong></span>
              <button type="button" class="econz-btn-use-company" id="econz-use-suggested-comp">Use</button>
            </div>`;
          document.getElementById('econz-use-suggested-comp')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            selectCompany(c);
          });
          if (!compInput.value) {
            selectCompany(c);
          }
        }
      });
    }

    // ── Input helpers for error management ───────────────────────────────
    const fNameInput = document.getElementById('econz-add-first-name');
    const lNameInput = document.getElementById('econz-add-last-name');
    const mailInput = document.getElementById('econz-add-email');
    const jobInput = document.getElementById('econz-add-job-title');
    const errorBanner = document.getElementById('econz-modal-error');

    const showModalError = (msg) => {
      if (errorBanner) {
        errorBanner.textContent = msg;
        errorBanner.style.display = 'block';
      }
    };
    const hideModalError = () => {
      if (errorBanner) {
        errorBanner.textContent = '';
        errorBanner.style.display = 'none';
      }
    };

    [fNameInput, lNameInput, mailInput, compInput, domainInput, jobInput].forEach(inp => {
      inp?.addEventListener('input', () => {
        inp.classList.remove('econz-input-invalid');
        hideModalError();
      });
    });

    // ── Save ────────────────────────────────────────────────────────────
    document.getElementById('econz-modal-save-btn')?.addEventListener('click', async () => {
      hideModalError();
      [fNameInput, lNameInput, mailInput, compInput, domainInput, jobInput].forEach(inp => inp?.classList.remove('econz-input-invalid'));

      const fName = (fNameInput?.value || '').trim();
      const lName = (lNameInput?.value || '').trim();
      const mail = (mailInput?.value || '').trim();
      const comp = (compInput?.value || '').trim();
      const dom = (domainInput?.value || '').trim();
      const job = (jobInput?.value || '').trim();

      const missing = [];
      if (!fName) { missing.push('First Name'); fNameInput?.classList.add('econz-input-invalid'); }
      if (!lName) { missing.push('Last Name'); lNameInput?.classList.add('econz-input-invalid'); }
      if (!mail) { missing.push('Email Address'); mailInput?.classList.add('econz-input-invalid'); }
      if (!comp && !selectedCompanyId) { missing.push('Company'); compInput?.classList.add('econz-input-invalid'); }

      const isDomainVisible = domainGroup && domainGroup.style.display !== 'none';
      if ((isDomainVisible || isCreatingNewCompany || (!selectedCompanyId && comp)) && !dom) {
        showDomainField();
        missing.push('Company Domain');
        domainInput?.classList.add('econz-input-invalid');
      }

      if (!job) { missing.push('Job Title'); jobInput?.classList.add('econz-input-invalid'); }

      if (missing.length > 0) {
        showModalError(`Please fill in all required fields: ${missing.join(', ')}.`);
        return;
      }

      const saveBtn = document.getElementById('econz-modal-save-btn');
      const resetBtn = () => { if (saveBtn) { saveBtn.textContent = 'Save to CRM'; saveBtn.disabled = false; } };
      if (saveBtn) { saveBtn.textContent = 'Saving...'; saveBtn.disabled = true; }

      let res;
      if (meetingId && attendeeId) {
        // Single atomic call: creates the contact AND links it to the meeting attendee.
        res = await sendBg({
          type: 'ADD_ATTENDEE_AS_CONTACT',
          payload: {
            meetingId,
            attendeeId,
            firstName: fName,
            lastName: lName,
            email: mail,
            companyId: selectedCompanyId || undefined,
            companyName: selectedCompanyId ? undefined : (comp || undefined),
            companyDomain: selectedCompanyId ? undefined : (dom || undefined),
            jobTitle: job || undefined
          }
        });
      } else {
        // Event not tracked in CRM yet (e.g. draft) — create standalone contact.
        res = await sendBg({
          type: 'CREATE_CONTACT',
          payload: {
            firstName: fName,
            lastName: lName,
            email: mail,
            companyId: selectedCompanyId || undefined,
            companyName: selectedCompanyId ? undefined : (comp || undefined),
            companyDomain: selectedCompanyId ? undefined : (dom || undefined),
            jobTitle: job || undefined
          }
        });
      }

      if (!res.success) {
        showModalError(res.error || 'Failed to create contact. Please try again.');
        resetBtn();
        return;
      }

      modal.remove();

      // If meeting was not tracked yet, immediately upsert the meeting now so it is created in CRM
      // and associated with this newly created contact + all existing CRM contacts!
      if (!meetingId) {
        const bodyEl = document.getElementById('econz-cal-body');
        if (bodyEl) {
          bodyEl.innerHTML = `
            <div class="econz-cal-loading">
              <p style="font-size:13px;color:var(--crm-cal-text-muted);margin:0;">Contact saved. Logging meeting to CRM...</p>
            </div>`;
        }

        const upsertPayload = buildUpsertEventPayload(currentContextEvent);
        if (upsertPayload) {
          if (!upsertPayload.attendees.some(a => a.email && a.email.toLowerCase() === mail.toLowerCase())) {
            upsertPayload.attendees.push({
              email: mail,
              displayName: `${fName} ${lName}`.trim(),
              isOrganizer: false
            });
          }

          const upsertRes = await sendBg({
            type: 'UPSERT_CALENDAR_EVENT',
            payload: upsertPayload
          });

          if (upsertRes.success && upsertRes.data) {
            lastActiveCRMData = upsertRes.data;
            renderEventDetails(currentContextEvent, upsertRes.data);
            return;
          }
        }
      }

      if (currentContextEvent) await fetchCRMEventContext(currentContextEvent);
    });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Start initialization
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
