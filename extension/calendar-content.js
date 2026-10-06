// ── Econz CRM Google Calendar Content Script (MV3) ──
// Automatically opens on event click/creation, detects context, categorizes attendees, and allows 1-click Contact creation.

(function () {
  'use strict';

  let currentContextEvent = null;
  let lastActiveCRMData = null;
  let authToken = null;
  let currentUser = null;
  let backendUrl = 'https://econz-crm-backend-399149856825.asia-south1.run.app';
  let activeInputListenerEl = null;
  let pendingClearTimer = null;
  let observerTimer = null;
  let isRefreshing = false;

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

      // Re-check periodically or on navigation
      window.addEventListener('popstate', () => {
        setTimeout(detectOpenedCalendarEvent, 300);
      });

      setTimeout(detectOpenedCalendarEvent, 600);
      setTimeout(detectOpenedCalendarEvent, 1500);
      setTimeout(detectOpenedCalendarEvent, 3000);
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
    } catch (e) {
      // Ignore if extension reloaded
    }
  }

  // 2. Inject Floating Launcher Button
  function injectFloatingLauncher() {
    if (document.getElementById('econz-cal-floating-launcher')) return;

    const launcher = document.createElement('div');
    launcher.id = 'econz-cal-floating-launcher';
    launcher.title = 'Econz CRM Calendar Assistant';
    launcher.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
        <line x1="16" y1="2" x2="16" y2="6"></line>
        <line x1="8" y1="2" x2="8" y2="6"></line>
        <line x1="3" y1="10" x2="21" y2="10"></line>
      </svg>
    `;

    launcher.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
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

      if (currentContextEvent) {
        await fetchCRMEventContext(currentContextEvent);
      } else {
        detectOpenedCalendarEvent();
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
    const isCreateOrEvent = target.closest(
      '[data-eventid], [data-eventchip], .N4iAWc, .jPtX2e, .ynRLse, .KF4T6b, .g35053, .j66bLc, .EiZ8Dd, [jsname="ah72vd"], [aria-label*="Create" i], [aria-label*="Event" i], div[role="button"]'
    );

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
      const mainEdit = document.querySelector('div[role="main"], #eb9yod, .eb9yod, body');
      if (mainEdit) return mainEdit;
    }

    return null;
  }

  function detectOpenedCalendarEvent() {
    const eventBubble = findActiveCalendarDialog();
    if (!eventBubble) {
      // Dialog closed/discarded — clear after a short debounce so transient
      // re-renders by Google Calendar don't wipe the sidebar.
      if (currentContextEvent && !pendingClearTimer) {
        pendingClearTimer = setTimeout(() => {
          pendingClearTimer = null;
          if (!findActiveCalendarDialog()) clearEventContext();
        }, 400);
      }
      return;
    }
    if (pendingClearTimer) {
      clearTimeout(pendingClearTimer);
      pendingClearTimer = null;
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

    // 1. Extract Title / Summary
    let summary = '';
    const titleInput = eventBubble.querySelector(
      'input[aria-label*="title" i], input[placeholder*="title" i], input[name="title"], input[data-initial-value], input[jsname="YPqjbf"], #xTiTb'
    );
    if (titleInput && titleInput.value && titleInput.value.trim()) {
      summary = titleInput.value.trim();
    }

    if (!summary) {
      const titleEl = eventBubble.querySelector(
        '#rAEK2c, [jsname="rAEK2c"], [role="heading"], span[role="heading"], div[role="heading"], .JAPqpe, .nBzR2c, span.Y00a9d, .mvR4te, h1, h2, h3'
      );
      if (titleEl && titleEl.textContent && titleEl.textContent.trim()) {
        const text = titleEl.textContent.trim();
        if (text !== 'Econz CRM' && !text.includes('Google Calendar')) {
          summary = text;
        }
      }
    }

    if (!summary) {
      const headings = eventBubble.querySelectorAll('span, div');
      for (const h of headings) {
        const text = h.textContent.trim();
        if (text && text.length > 2 && text !== 'Econz CRM' && !text.includes('Google Calendar') && !text.includes('Join with Google Meet') && !text.includes('guests')) {
          const style = window.getComputedStyle(h);
          const fontSize = parseFloat(style.fontSize) || 0;
          if (fontSize >= 18) {
            summary = text;
            break;
          }
        }
      }
    }

    // If creating a meeting and title is blank, default to Draft Meeting
    const isCreateMode = eventBubble.querySelector('input[aria-label*="title" i], input[placeholder*="title" i], input[aria-label*="guest" i]') !== null;
    if (!summary && isCreateMode) {
      summary = 'New Meeting (In Progress)';
    }

    if (!summary || summary === 'Econz CRM') return;

    // 2. Extract Event ID
    let eventIdAttr = eventBubble.getAttribute('data-eventid') || '';
    if (!eventIdAttr) {
      const elWithId = eventBubble.querySelector('[data-eventid]');
      if (elWithId) eventIdAttr = elWithId.getAttribute('data-eventid') || '';
    }

    // 3. Extract Time / Date Text
    let timeText = '';
    const timeMatch = eventBubble.textContent.match(/(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)[^,\n]+,\s+[^\n]+(?:\d{1,2}:\d{2}\s*(?:am|pm|AM|PM)|\d{1,2}\s*[–-]\s*\d{1,2})/);
    if (timeMatch) {
      timeText = timeMatch[0].trim();
    }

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
        const namePart = (orgEl.getAttribute('aria-label') || orgEl.textContent || '').replace(/\s*\(.*?\)/g, '').replace(/Calendar:/i, '').trim();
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

      // Extract clean name from aria-label
      let name = '';
      const labelEl = el.querySelector('[aria-label]') || el.closest('[aria-label]');
      if (labelEl) {
        const ariaLabel = labelEl.getAttribute('aria-label') || '';
        const namePart = ariaLabel.replace(/\s*\(.*?\)/g, '').trim();
        if (namePart && namePart.length > 1 && namePart.length < 60 && !EMAIL_REGEX.test(namePart)) {
          name = namePart;
        }
      }
      if (!name) {
        const cleaned = (el.textContent || '').replace(/\s*\(.*?\)/g, '').trim();
        if (cleaned && cleaned.length > 1 && cleaned.length < 60 && !EMAIL_REGEX.test(cleaned) && !cleaned.includes('\n')) {
          const uiWords = ['visibility', 'close', 'edit', 'delete', 'check_box', 'meeting_room', 'person', 'star', 'help', 'remove', 'organizer', 'hide schedule'];
          if (!uiWords.some(w => cleaned.toLowerCase().includes(w))) {
            name = cleaned;
          }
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
      currentContextEvent = {
        summary,
        eventId: eventIdAttr,
        timeText,
        meetUrl,
        isCreateMode,
        organizerEmail,
        organizerName,
        attendees: attendeeList,
        attendeeEmails: attendeeList.filter(a => a.email).map(a => a.email)
      };

      toggleSidebar(true);
      fetchCRMEventContext(currentContextEvent);
    }
  }

  // Called when no dialog is found — clears the sidebar if an event was previously shown
  function clearEventContext() {
    if (!currentContextEvent) return;
    currentContextEvent = null;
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
    const match = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    return match ? match[0].toLowerCase() : null;
  }

  // Helper to determine if the logged-in user is a participant (organizer or attendee)
  function isUserParticipantInEvent(eventContext, userEmail) {
    if (!userEmail) return true; // if user not known, let backend decide
    const myEmail = userEmail.trim().toLowerCase();

    // Draft/create mode is always the user's own new event
    if (eventContext.isCreateMode) return true;

    // 1. Check if user is organizer
    if (eventContext.organizerEmail && eventContext.organizerEmail.trim().toLowerCase() === myEmail) {
      return true;
    }

    // 2. Check if user is in attendees list
    if (eventContext.attendees && eventContext.attendees.length > 0) {
      for (const att of eventContext.attendees) {
        if (att.email && att.email.trim().toLowerCase() === myEmail) {
          return true;
        }
      }
    }

    // 3. Check attendeeEmails array
    if (eventContext.attendeeEmails && eventContext.attendeeEmails.length > 0) {
      for (const em of eventContext.attendeeEmails) {
        if (em && em.trim().toLowerCase() === myEmail) {
          return true;
        }
      }
    }

    return false;
  }

  // Render view-only state for events where the logged-in user is NOT a participant
  function renderNonParticipantState(eventContext) {
    const bodyContainer = document.getElementById('econz-cal-body');
    if (!bodyContainer) return;

    bodyContainer.innerHTML = `
      <div class="econz-cal-card" style="text-align: center; padding: 26px 16px;">
        <div class="econz-cal-meeting-title" style="margin-bottom: 8px; font-size: 15px;">${escapeHtml(eventContext.summary || 'View-Only Event')}</div>
        <div class="econz-cal-status-badge econz-cal-status-draft" style="display: inline-block; margin-bottom: 14px;">
          Not a Participant
        </div>
        <p style="font-size: 12.5px; line-height: 1.5; color: var(--crm-cal-text-muted); margin: 0 0 14px 0;">
          You have visibility into this calendar, but are not listed as an attendee or organizer.
        </p>
        <div style="font-size: 11.5px; line-height: 1.4; color: var(--crm-cal-text-muted); background: var(--crm-cal-card-bg, #f8fafc); padding: 10px 12px; border-radius: 6px; border: 1px dashed var(--crm-cal-border, #e2e8f0); text-align: left;">
          CRM meeting tracking, attendee associations, and contact creation are restricted to events you participate in.
        </div>
      </div>
    `;
    toggleSidebar(true);
  }

  // 6. Query CRM API for Event Context & Categorization
  async function fetchCRMEventContext(eventContext) {
    const bodyContainer = document.getElementById('econz-cal-body');
    if (!bodyContainer) return;

    // Fast client-side check if user email is known and event has identifiable organizer/guests
    const myEmail = currentUser?.email;
    if (myEmail && !eventContext.isCreateMode && (eventContext.organizerEmail || (eventContext.attendees && eventContext.attendees.length > 0))) {
      if (!isUserParticipantInEvent(eventContext, myEmail)) {
        renderNonParticipantState(eventContext);
        return;
      }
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
        if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError || !res || !res.success) {
          console.warn('[Econz CRM] Context fetch error/fallback:', chrome.runtime?.lastError || res?.error);
          if (myEmail && !isUserParticipantInEvent(eventContext, myEmail)) {
            renderNonParticipantState(eventContext);
          } else {
            renderEventDetails(eventContext, null);
          }
        } else {
          lastActiveCRMData = res.data;
          if (res.data && res.data.isParticipant === false) {
            renderNonParticipantState(eventContext);
          } else {
            renderEventDetails(eventContext, res.data);
          }
        }
      });
    } catch (err) {
      console.warn('[Econz CRM] Context fetch error:', err);
      if (myEmail && !isUserParticipantInEvent(eventContext, myEmail)) {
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

    // Double check participation flag from backend
    if (contextData && contextData.isParticipant === false) {
      renderNonParticipantState(eventContext);
      return;
    }

    const crmMeeting = contextData ? contextData.meeting : null;
    const isSynced = contextData ? contextData.trackedInCrm : false;
    const title = (crmMeeting && crmMeeting.title) ? crmMeeting.title : eventContext.summary;
    const meetUrl = (crmMeeting && crmMeeting.googleMeetUrl) ? crmMeeting.googleMeetUrl : eventContext.meetUrl;
    const organizer = contextData?.organizer || (eventContext.organizerEmail ? {
      email: eventContext.organizerEmail,
      displayName: eventContext.organizerName || eventContext.organizerEmail,
      resolutionType: 'UNKNOWN'
    } : null);

    // Group attendees into 3 distinct categories
    const externalList = [];
    const contactList = [];
    const teamList = [];
    const seenEmails = new Set();

    // Pre-seed seenEmails with organizer — organizer is shown in the header banner,
    // never in any attendee list bucket.
    if (eventContext.organizerEmail) {
      seenEmails.add(eventContext.organizerEmail.toLowerCase());
    }
    if (organizer?.email) {
      seenEmails.add(organizer.email.toLowerCase());
    }

    // 1. Process server resolved attendees
    if (contextData?.crmContactAttendees) {
      contextData.crmContactAttendees.forEach(a => {
        if (a.email && seenEmails.add(a.email.toLowerCase())) {
          contactList.push(a);
        }
      });
    }

    if (contextData?.crmUserAttendees) {
      contextData.crmUserAttendees.forEach(a => {
        if (a.email && seenEmails.add(a.email.toLowerCase())) {
          teamList.push(a);
        }
      });
    }

    if (contextData?.unknownAttendees) {
      contextData.unknownAttendees.forEach(a => {
        if (a.email && seenEmails.add(a.email.toLowerCase())) {
          externalList.push(a);
        }
      });
    }

    // 2. Process any raw DOM attendees not returned by backend
    // Only adds genuinely uncategorized attendees the server didn't return.
    // Excludes: organizer email, emails already categorized by server (seenEmails),
    //           and emails that appear to match CRM users/contacts.
    const organizerEmailNorm = (eventContext.organizerEmail || '').toLowerCase();
    const teamEmails = new Set(teamList.map(a => (a.email || '').toLowerCase()));

    if (eventContext.attendees) {
      eventContext.attendees.forEach(domAtt => {
        if (!domAtt.email) return;
        const emailNorm = domAtt.email.toLowerCase();
        // Skip if already categorized by the server
        if (seenEmails.has(emailNorm)) return;
        // Skip the organizer (shown separately in header banner)
        if (organizerEmailNorm && emailNorm === organizerEmailNorm) return;
        // Skip internal CRM team members (they should never appear as External)
        if (teamEmails.has(emailNorm)) return;

        seenEmails.add(emailNorm);
        externalList.push({
          email: domAtt.email,
          displayName: domAtt.name || '',
          resolutionType: 'EXTERNAL_UNKNOWN',
          organizer: domAtt.isOrganizer,
          // No meetingAttendeeId since this isn't tracked in CRM yet
          meetingAttendeeId: null
        });
      });
    }


    let statusClass = isSynced ? 'econz-cal-status-synced' : (eventContext.isCreateMode ? 'econz-cal-status-draft' : 'econz-cal-status-new');
    let statusLabel = isSynced ? '✓ Synced in CRM' : (eventContext.isCreateMode ? '⚡ Event Draft' : 'Calendar Event');

    const firstContact = contactList.find(c => c.contactId || c.id);
    const firstContactId = firstContact ? (firstContact.contactId || firstContact.id) : null;
    const crmWebUrl = firstContactId ? getCrmWebUrl('/contacts/' + firstContactId) : getCrmWebUrl('/dashboard');

    let html = `
      <!-- Event Overview Card -->
      <div class="econz-cal-card">
        <div class="econz-cal-card-title">
          <span>Meeting Details</span>
          <span class="econz-cal-status-badge ${statusClass}">
            ${statusLabel}
          </span>
        </div>
        <div class="econz-cal-meeting-title">${escapeHtml(title || 'New Meeting')}</div>
        ${eventContext.timeText ? `<div class="econz-cal-meeting-time">🕒 ${escapeHtml(eventContext.timeText)}</div>` : ''}
        ${crmMeeting && crmMeeting.outcome ? `<div class="econz-cal-outcome-pill">Status: <strong>${escapeHtml(crmMeeting.outcome)}</strong></div>` : ''}
        <div style="margin-top:10px; display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          ${meetUrl ? `
            <a href="${escapeHtml(meetUrl)}" target="_blank" class="econz-meet-btn">
              🎥 Join Google Meet
            </a>` : ''}
          ${isSynced ? `
            <a href="${escapeHtml(crmWebUrl)}" target="_blank" class="econz-btn-open-crm">
              🔗 Open in CRM
            </a>` : ''}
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
                    ${escapeHtml(c.displayName || c.email)} <span style="font-size:11px;color:#6366f1;">↗</span>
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

    toggleSidebar(true);
  }

  // 8. Quick Add Contact Modal Overlay
  function openQuickAddContactModal(meetingId, attendeeId, email, name) {
    const existing = document.getElementById('econz-quick-add-modal');
    if (existing) existing.remove();

    const parts = (name || '').trim().split(' ');
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';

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
            <label class="econz-form-label">Company</label>
            <input type="text" class="econz-form-input" id="econz-add-company" placeholder="Search or type a company name" autocomplete="off" />
            <div id="econz-company-hint" style="font-size:11px;color:var(--crm-cal-text-muted);margin-top:4px;"></div>
            <div id="econz-company-results" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:10;background:#fff;border:1px solid #e5e7eb;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);max-height:180px;overflow-y:auto;"></div>
          </div>
          <div class="econz-form-group">
            <label class="econz-form-label">Job Title</label>
            <input type="text" class="econz-form-input" id="econz-add-job-title" placeholder="e.g. VP of Operations" />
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
    let companyTimer = null;
    const compInput = document.getElementById('econz-add-company');
    const compResults = document.getElementById('econz-company-results');
    const compHint = document.getElementById('econz-company-hint');

    const unwrapList = (d) => Array.isArray(d) ? d : (d && (d.content || d.items)) || [];

    function selectCompany(c) {
      selectedCompanyId = c.id;
      compInput.value = c.companyName;
      compResults.style.display = 'none';
      compHint.innerHTML = `<span style="color:#16a34a;font-weight:600;">✓ Linked to CRM company: ${escapeHtml(c.companyName)}</span>`;
    }

    compInput?.addEventListener('input', () => {
      selectedCompanyId = null;
      compHint.textContent = compInput.value.trim() ? 'New company will be created if none selected.' : '';
      clearTimeout(companyTimer);
      const q = compInput.value.trim();
      if (q.length < 2) { compResults.style.display = 'none'; return; }
      companyTimer = setTimeout(async () => {
        const res = await sendBg({ type: 'SEARCH_COMPANIES', payload: { query: q } });
        const list = res.success ? unwrapList(res.data) : [];

        let resultsHtml = list.map(c => `
          <div class="econz-company-opt" data-id="${escapeHtml(c.id)}" data-name="${escapeHtml(c.companyName)}"
               style="padding:8px 10px;font-size:12.5px;cursor:pointer;border-bottom:1px solid #f1f5f9;">
            <strong>${escapeHtml(c.companyName)}</strong>${c.domain ? ` <span style="color:#64748b;">· ${escapeHtml(c.domain)}</span>` : ''}
          </div>`).join('');

        // Also add "+ Create '<q>' as new Company" option
        resultsHtml += `
          <div class="econz-company-opt econz-company-create-opt" data-create-name="${escapeHtml(q)}"
               style="padding:8px 10px;font-size:12.5px;cursor:pointer;">
            <span>+ Create "<strong>${escapeHtml(q)}</strong>" as new Company</span>
          </div>`;

        compResults.innerHTML = resultsHtml;
        compResults.style.display = 'block';

        compResults.querySelectorAll('.econz-company-opt:not(.econz-company-create-opt)').forEach(opt => {
          opt.addEventListener('click', (e) => {
            e.stopPropagation();
            selectCompany({ id: opt.getAttribute('data-id'), companyName: opt.getAttribute('data-name') });
          });
        });

        compResults.querySelector('.econz-company-create-opt')?.addEventListener('click', async (e) => {
          e.stopPropagation();
          const createName = e.currentTarget.getAttribute('data-create-name');
          const domain = (email || '').split('@')[1];
          const createRes = await sendBg({
            type: 'CREATE_COMPANY',
            payload: { companyName: createName, domain: domain && !GENERIC.includes(domain.toLowerCase()) ? domain : undefined }
          });
          if (createRes.success && createRes.data) {
            selectCompany({ id: createRes.data.id, companyName: createRes.data.companyName || createName });
          } else {
            compHint.textContent = 'Company will be created with contact.';
            compResults.style.display = 'none';
          }
        });
      }, 250);
    });

    // Suggest company from email domain (skip generic providers)
    const GENERIC = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'aol.com', 'protonmail.com', 'zoho.com'];
    const domain = (email || '').split('@')[1];
    if (domain && !GENERIC.includes(domain.toLowerCase())) {
      sendBg({ type: 'DOMAIN_MATCH_COMPANY', payload: { domain } }).then(res => {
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

    // ── Save ────────────────────────────────────────────────────────────
    document.getElementById('econz-modal-save-btn')?.addEventListener('click', async () => {
      const fName = (document.getElementById('econz-add-first-name')?.value || '').trim();
      const lName = (document.getElementById('econz-add-last-name')?.value || '').trim();
      const mail = (document.getElementById('econz-add-email')?.value || '').trim();
      const comp = (compInput?.value || '').trim();
      const job = (document.getElementById('econz-add-job-title')?.value || '').trim();

      if (!fName || !lName || !mail) {
        alert('Please fill in First Name, Last Name, and Email Address.');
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
          payload: { meetingId, attendeeId, firstName: fName, lastName: lName, email: mail, companyId: selectedCompanyId || undefined }
        });
      } else {
        // Event not tracked in CRM yet (e.g. draft) — create standalone contact.
        res = await sendBg({
          type: 'CREATE_CONTACT',
          payload: {
            firstName: fName, lastName: lName, email: mail,
            companyId: selectedCompanyId || undefined,
            companyName: selectedCompanyId ? undefined : (comp || undefined),
            jobTitle: job || undefined
          }
        });
      }

      if (!res.success) {
        alert(res.error || 'Failed to create contact');
        resetBtn();
        return;
      }

      modal.remove();

      const bodyEl = document.getElementById('econz-cal-body');
      if (bodyEl) {
        bodyEl.innerHTML = `
          <div class="econz-cal-loading">
            <p style="font-size:13px;color:var(--crm-cal-text-muted);margin:0;">Contact saved. Updating meeting...</p>
          </div>`;
      }

      if (!meetingId || !attendeeId) await sendBg({ type: 'SYNC_CALENDAR' });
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
