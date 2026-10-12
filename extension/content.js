/**
 * Econz CRM Gmail Integration Content Script (Manifest V3)
 * Observes Gmail thread views, extracts context, categorizes participants into
 * External (Not in CRM), CRM Contacts, and CRM Team Members, and enables 1-click Contact creation.
 */

(function () {
  'use strict';

  let currentThreadId = null;
  let currentSenderEmail = null;
  let currentSenderName = null;
  let currentSubject = null;
  let currentMessageId = null;
  let isSidebarOpen = false;
  let lastResolvedContext = null;
  let currentEmailContext = null;
  let backendUrl = 'https://econz-crm-backend-399149856825.asia-south1.run.app';
  let isRefreshing = false;

  // ── Route-change debounce & concurrency guard ─────────────────────────────
  // onRouteChanged is triggered by MutationObserver, hashchange AND popstate
  // simultaneously on every navigation.  Without these guards the async function
  // can be running concurrently with itself, both passing the contextChanged
  // check before either one updates currentThreadId — producing duplicate syncs.
  let _routeChangeTimer = null;
  let _routeChangeLocked = false;

  const ECONZ_UI_SELECTOR = '#econz-crm-sidebar-container, #econz-quick-add-modal, #econz-crm-floating-btn, .econz-modal-card, .econz-company-opt';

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

  // Prevent Gmail event handlers on document/window from closing or disrupting CRM modal/sidebar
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

  function sendBg(message) {
    return new Promise((resolve) => {
      if (!isExtensionValid()) {
        resolve({ success: false, error: 'Extension reloaded. Refresh the page (F5).' });
        return;
      }
      try {
        chrome.runtime.sendMessage(message, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ success: false, error: chrome.runtime.lastError.message });
          } else {
            resolve(res || { success: false, error: 'No response' });
          }
        });
      } catch (e) {
        resolve({ success: false, error: e.message });
      }
    });
  }

  async function refreshStoredConfig() {
    if (!isExtensionValid()) return;
    try {
      const stored = await chrome.storage.local.get(['authToken', 'jwtToken', 'apiBaseUrl', 'backendUrl', 'customBackendUrl', 'currentUser']);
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

  // Initialize UI
  async function init() {
    if (document.getElementById('econz-crm-floating-btn')) return;

    await refreshStoredConfig();
    installEventIsolation();
    createFloatingButton();
    createSidebar();
    createToast();
    observeGmailNavigation();

    // Listen for automatic auth sync events from storage
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && (changes.authToken || changes.currentUser || changes.apiBaseUrl)) {
          refreshStoredConfig();
          if (isSidebarOpen) {
            refreshCurrentEmailContext();
          }
        }
      });
    }

    // Auto-enable Gmail Watch push notifications (for background email tracking)
    // Run after a short delay so Gmail has finished loading its auth state
    setTimeout(() => ensureGmailWatchActive(), 5000);

    console.log('[Econz CRM] Gmail extension content script initialized.');
  }

  /**
   * Attempts to get a Google OAuth access token from Gmail's own page context.
   * Gmail loads its token via gapi and stores it in window state or cookies.
   * We try chrome.identity first (cleanest), then fall back to gapi.auth2 via injection.
   */
  async function tryExtractGoogleAccessToken() {
    // 1. Check cached token in extension storage
    try {
      const stored = await chrome.storage.local.get(['googleAccessToken', 'googleToken']);
      const t = stored.googleAccessToken || stored.googleToken;
      if (t && typeof t === 'string' && t.length > 20) return t;
    } catch (e) {}

    // 2. Try chrome.identity (requires 'identity' permission — only works if declared in manifest)
    try {
      if (chrome.identity && chrome.identity.getAuthToken) {
        return await new Promise((resolve) => {
          chrome.identity.getAuthToken({ interactive: false }, (token) => {
            resolve(token || null);
          });
        });
      }
    } catch (e) {}

    return null;
  }

  /**
   * Checks Gmail Watch status and enables it if not active.
   * Gmail Watch enables server-side push notifications so emails are
   * automatically tracked in CRM when sent/received, without the user
   * having to manually open each email in Gmail.
   */
  async function ensureGmailWatchActive() {
    if (!isExtensionValid()) return;

    try {
      // Check current watch status
      const statusRes = await sendBg({ type: 'GET_GMAIL_WATCH_STATUS', payload: {} });
      if (!statusRes || !statusRes.success) return; // Not authenticated / CRM not connected

      const watchData = statusRes.data;
      if (watchData && watchData.watchActive === true) {
        // Watch is already active — nothing to do
        console.log('[Econz CRM] Gmail Watch already active until:', watchData.watchExpiry);
        return;
      }

      // Watch not active — try to set it up
      console.log('[Econz CRM] Gmail Watch not active, attempting to enable...');
      const googleToken = await tryExtractGoogleAccessToken();
      if (!googleToken) {
        console.log('[Econz CRM] Gmail Watch: no Google token available, skipping setup.');
        return;
      }

      const setupRes = await sendBg({
        type: 'SETUP_GMAIL_WATCH',
        payload: { googleAccessToken: googleToken }
      });
      if (setupRes && setupRes.success) {
        console.log('[Econz CRM] Gmail Watch enabled — automatic email tracking is now active.');
      } else {
        console.warn('[Econz CRM] Gmail Watch setup failed:', setupRes?.error);
      }
    } catch (e) {
      // Non-fatal — extension continues to work manually
      console.debug('[Econz CRM] ensureGmailWatchActive error (non-fatal):', e.message);
    }
  }

  // Floating Button on the right edge
  function createFloatingButton() {
    const btn = document.createElement('div');
    btn.id = 'econz-crm-floating-btn';
    btn.innerHTML = `
      <svg class="crm-logo-icon" viewBox="0 0 24 24">
        <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
      </svg>
      <span>Econz CRM</span>
    `;
    btn.title = 'Open Econz CRM Sidebar';
    btn.addEventListener('click', toggleSidebar);
    document.body.appendChild(btn);
  }


  // Sidebar Container
  function createSidebar() {
    const sidebar = document.createElement('div');
    sidebar.id = 'econz-crm-sidebar-container';
    sidebar.innerHTML = `
      <div class="crm-header">
        <div class="crm-header-title">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          <span>Econz CRM</span>
        </div>
        <div class="crm-header-actions">
          <button type="button" class="crm-header-btn" id="crm-refresh-btn" title="Refresh CRM Context & Sync">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
            </svg>
          </button>
          <button type="button" class="crm-header-btn" id="crm-close-btn" title="Close Sidebar">✕</button>
        </div>
      </div>
      <div class="crm-body" id="crm-sidebar-body">
        ${renderInitialState()}
      </div>
    `;

    document.body.appendChild(sidebar);

    document.getElementById('crm-close-btn')?.addEventListener('click', () => setSidebarOpen(false));
    document.getElementById('crm-refresh-btn')?.addEventListener('click', () => handleRefresh());
  }

  async function handleRefresh() {
    if (isRefreshing) return;
    isRefreshing = true;
    const refreshBtn = document.getElementById('crm-refresh-btn');
    if (refreshBtn) { refreshBtn.classList.add('spinning'); refreshBtn.disabled = true; }

    try {
      await refreshStoredConfig();
      await refreshCurrentEmailContext();
    } finally {
      isRefreshing = false;
      if (refreshBtn) { refreshBtn.classList.remove('spinning'); refreshBtn.disabled = false; }
    }
  }

  // Toast Notification Element
  function createToast() {
    const toast = document.createElement('div');
    toast.id = 'econz-crm-toast';
    document.body.appendChild(toast);
  }

  function showToast(msg, duration = 3000) {
    const toast = document.getElementById('econz-crm-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
    }, duration);
  }

  function toggleSidebar() {
    setSidebarOpen(!isSidebarOpen);
  }

  function setSidebarOpen(open) {
    isSidebarOpen = open;
    const sidebar = document.getElementById('econz-crm-sidebar-container');
    if (sidebar) {
      if (open) {
        sidebar.classList.add('open');
        refreshCurrentEmailContext();
      } else {
        sidebar.classList.remove('open');
      }
    }
  }

  // Render initial empty / waiting state
  function renderInitialState() {
    return `
      <div class="crm-state-container">
        <div style="font-size: 32px; margin-bottom: 6px;">✉️</div>
        <p class="crm-state-title">No Email Selected</p>
        <p class="crm-state-sub">Open any email thread in Gmail to view Contact details, internal team members, and add new CRM contacts.</p>
      </div>
    `;
  }

  // Render loading state
  function renderLoadingState(text = 'Resolving CRM context...') {
    return `
      <div class="crm-state-container">
        <div class="crm-spinner"></div>
        <p class="crm-state-title">${text}</p>
        <p class="crm-state-sub">Checking Contacts, participants, and conversation state...</p>
      </div>
    `;
  }

  // Extract pure email address using regex.
  // The regex requires a word boundary (\b) after the TLD to prevent
  // accidentally matching things like "user@domain.netMobile" where
  // the email address runs directly into adjacent non-email text in the DOM.
  function extractEmailFromString(str) {
    if (!str) return null;
    // Require the email to end at a word boundary (space, punctuation, EOL)
    const match = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?=[^a-zA-Z0-9]|$)/);
    if (!match) return null;
    const email = match[0].toLowerCase();
    const parts = email.split('.');
    const tld = parts[parts.length - 1];
    if (!tld || tld.length > 8 || !/^[a-z]+$/.test(tld)) return null;
    // Discard run-ons where email collided with adjacent label text (e.g. netmobile, comphone, nettel)
    if (tld.endsWith('mobile') || tld.endsWith('phone') || tld.endsWith('tel') || tld.endsWith('fax') || tld.endsWith('email')) {
      return null;
    }
    return email;
  }

  // Clean and format display name
  function cleanDisplayName(name, email) {
    if (!name) return '';
    let clean = name.replace(/<[^>]+>/g, '').replace(/\s*\(.*?\)/g, '').replace(/["']/g, '').trim();
    if (clean.includes('@') || clean.toLowerCase() === (email || '').toLowerCase()) {
      return '';
    }
    return clean;
  }

  // Determine if currently viewing the Sent Mail folder.
  // IMPORTANT: Only check the URL — the old DOM-based check
  // (tr.zA.yO + any "Sent Mail" label on the page) caused false positives
  // in the Inbox when the left-nav "Sent" label was simply visible.
  function isSentContext() {
    const hash = window.location.hash || '';
    const pathname = window.location.pathname || '';
    return /[#/]sent\b/i.test(hash) || /[#/]sent\b/i.test(pathname);
  }

  // Determine if a specific email thread is currently opened and active in Gmail
  function isSpecificThreadOpen() {
    const hash = window.location.hash || '';
    const hashMatch = hash.match(/#(?:inbox|all|sent|starred|snoozed|trash|spam|label\/[^/]+|search\/[^/]+)\/([a-zA-Z0-9_-]{8,})/);
    if (hashMatch && hashMatch[1]) {
      return hashMatch[1];
    }

    const openMessageCard = document.querySelector('div[role="main"] .adn') ||
                           document.querySelector('div[role="main"] div[data-message-id]');
    const subjectElem = document.querySelector('h2.hP');

    if (openMessageCard && subjectElem && !document.querySelector('div[role="main"] table.zt')) {
      const msgId = openMessageCard.getAttribute('data-legacy-message-id') ||
                    openMessageCard.getAttribute('data-message-id');
      if (msgId) return msgId;
    }

    return null;
  }

  // Extract and process HTML body, converting any inline images to self-contained Base64 Data URIs
  async function extractProcessedBodyHtml(bodyElem) {
    if (!bodyElem) return { bodyText: '', bodyHtml: '', bodySnippet: '' };

    const bodySnippet = (bodyElem.innerText || bodyElem.textContent || '').trim();
    const bodyText = bodySnippet;

    const clone = bodyElem.cloneNode(true);
    const cloneImgs = Array.from(clone.querySelectorAll('img'));
    const originalImgs = Array.from(bodyElem.querySelectorAll('img'));

    await Promise.all(cloneImgs.map(async (cloneImg, i) => {
      const origImg = originalImgs[i];
      const src = cloneImg.getAttribute('src') || cloneImg.src || '';

      if (!src || src.startsWith('data:image/')) {
        return;
      }

      let dataUri = null;

      // 1. Try canvas draw from original DOM element (if already rendered and complete)
      if (origImg && origImg.complete && origImg.naturalWidth > 0 && origImg.naturalHeight > 0) {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = origImg.naturalWidth;
          canvas.height = origImg.naturalHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(origImg, 0, 0);
            const mime = (src.toLowerCase().includes('.png') || src.includes('image/png')) ? 'image/png' : 'image/jpeg';
            dataUri = canvas.toDataURL(mime, 0.92);
          }
        } catch (canvasErr) {
          // Tainted canvas fallback
        }
      }

      // 2. Fallback to fetch via content script (same-origin cookies included)
      if (!dataUri && (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('blob:'))) {
        try {
          const fetchRes = await fetch(src, { credentials: 'include' });
          if (fetchRes.ok) {
            const blob = await fetchRes.blob();
            if (blob && blob.size > 0 && (blob.type.startsWith('image/') || blob.type === 'application/octet-stream')) {
              dataUri = await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
                reader.onerror = () => resolve(null);
                reader.readAsDataURL(blob);
              });
            }
          }
        } catch (fetchErr) {
          console.debug('[Econz CRM] Failed to fetch inline image blob:', fetchErr);
        }
      }

      if (dataUri) {
        cloneImg.setAttribute('src', dataUri);
        cloneImg.removeAttribute('data-image-whitelisted');
        cloneImg.removeAttribute('srcset');
      }
    }));

    const bodyHtml = clone.innerHTML;
    return { bodyText, bodyHtml, bodySnippet };
  }

  // ── Helpers to wait for DOM elements that Gmail renders lazily ──────────────

  /**
   * Poll until `selector` matches an element whose trimmed text is non-empty,
   * or until `maxMs` milliseconds have elapsed.
   * Returns the element (or null on timeout).
   */
  async function waitForElement(selector, maxMs = 3000, intervalMs = 200) {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      const el = document.querySelector(selector);
      if (el && (el.innerText || el.textContent || '').trim().length > 0) return el;
      await new Promise(r => setTimeout(r, intervalMs));
    }
    return document.querySelector(selector) || null; // return whatever is there, even empty
  }

  /**
   * Poll until `fn()` returns a non-null, non-empty string value different from
   * `badValue`, or until `maxMs` ms have elapsed.  Returns the final value.
   */
  async function waitForValue(fn, badValue, maxMs = 2000, intervalMs = 300) {
    const start = Date.now();
    let value = fn();
    while ((value == null || value === badValue) && Date.now() - start < maxMs) {
      await new Promise(r => setTimeout(r, intervalMs));
      value = fn();
    }
    return value;
  }

  // Extract thread, sender, and ALL participants from Gmail DOM.
  // Waits for Gmail's lazy rendering so that body content and the real
  // message ID are available before returning — preventing the empty-body
  // stub that was the root cause of the "two messages stored" bug.
  async function extractContextFromGmail() {
    const threadId = isSpecificThreadOpen();
    if (!threadId) {
      return null;
    }

    const mainContainer = document.querySelector('div[role="main"]');
    const openContainer = document.querySelector('div[role="main"] .adn') ||
                          document.querySelector('div[role="main"] div[data-message-id]') ||
                          document.querySelector('div[role="main"] .h7');

    let senderEmail = null;
    let senderName = null;

    if (openContainer) {
      const senderElem = openContainer.querySelector('span.gD[email]') ||
                         openContainer.querySelector('span.gD') ||
                         openContainer.querySelector('span.go') ||
                         openContainer.querySelector('.adn span[email]');

      if (senderElem) {
        const emailAttr = senderElem.getAttribute('email');
        const text = senderElem.innerText || senderElem.textContent || '';
        senderEmail = extractEmailFromString(emailAttr) || extractEmailFromString(text);
        senderName = cleanDisplayName(senderElem.getAttribute('name') || text, senderEmail);
      }
    }

    if (!senderEmail) {
      const activeHeader = document.querySelector('.adn span.gD[email]') ||
                           document.querySelector('.gE span.gD[email]') ||
                           document.querySelector('.adn span[email]');
      if (activeHeader) {
        const emailAttr = activeHeader.getAttribute('email');
        const text = activeHeader.innerText || activeHeader.textContent || '';
        senderEmail = extractEmailFromString(emailAttr) || extractEmailFromString(text);
        senderName = cleanDisplayName(activeHeader.getAttribute('name') || text, senderEmail);
      }
    }

    if (!senderEmail) {
      return null;
    }

    // 3. Subject from open email view header or page title
    let subject = '';
    const subjectElem = document.querySelector('h2.hP') ||
                        document.querySelector('div[role="main"] h2') ||
                        document.querySelector('h2[data-thread-perm-id]') ||
                        document.querySelector('h2');
    if (subjectElem) {
      subject = (subjectElem.innerText || subjectElem.textContent || '').trim();
    }
    if (!subject || subject.toLowerCase() === 'gmail' || subject.toLowerCase() === 'inbox') {
      const title = document.title || '';
      const parts = title.split(' - ');
      if (parts.length >= 2 && parts[0] && !['Inbox', 'Gmail', 'Mail'].includes(parts[0].trim())) {
        subject = parts[0].trim();
      }
    }
    if (!subject) {
      subject = '(No Subject)';
    }

    // 4. Message ID and Thread ID attributes from open card.
    // We wait for the real data-legacy-message-id because Gmail sets it
    // asynchronously; without waiting the fallback (threadId) is used, causing
    // a stub to be stored under the wrong key and later duplicated.
    const getMsgIdRaw = () =>
      openContainer?.getAttribute('data-legacy-message-id') ||
      openContainer?.querySelector('[data-legacy-message-id]')?.getAttribute('data-legacy-message-id') ||
      document.querySelector('div[role="main"] [data-legacy-message-id]')?.getAttribute('data-legacy-message-id') ||
      document.querySelector('[data-legacy-message-id]')?.getAttribute('data-legacy-message-id') ||
      openContainer?.getAttribute('data-message-id') ||
      document.querySelector('div[role="main"] [data-message-id]')?.getAttribute('data-message-id') ||
      null;

    // Wait up to 2 s for a real message ID (one that differs from threadId)
    let rawMsgId = await waitForValue(
      getMsgIdRaw,
      null,   // bad value = null/undefined → keep polling
      2000,
      250
    );
    // Final fallback: use threadId only if nothing better arrived
    if (!rawMsgId) rawMsgId = threadId;

    let rawThreadId = openContainer?.getAttribute('data-legacy-thread-id') ||
                      openContainer?.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') ||
                      document.querySelector('div[role="main"] [data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') ||
                      document.querySelector('[data-legacy-thread-id]')?.getAttribute('data-legacy-thread-id') ||
                      openContainer?.getAttribute('data-thread-perm-id') ||
                      document.querySelector('div[role="main"] [data-thread-perm-id]')?.getAttribute('data-thread-perm-id') ||
                      document.querySelector('[data-thread-perm-id]')?.getAttribute('data-thread-perm-id') ||
                      threadId;

    let messageId = String(rawMsgId || '');
    let legacyThreadId = String(rawThreadId || '');

    if (legacyThreadId.includes('thread-f:')) {
      const dec = legacyThreadId.substring(legacyThreadId.indexOf('thread-f:') + 9).replace(/[^0-9]/g, '');
      try {
        if (dec) legacyThreadId = BigInt(dec).toString(16);
      } catch (e) {}
    }
    if (messageId.includes('#msg-f:')) {
      const dec = messageId.substring(messageId.indexOf('#msg-f:') + 7).replace(/[^0-9]/g, '');
      try {
        if (dec) messageId = BigInt(dec).toString(16);
      } catch (e) {}
    } else if (messageId.includes('msg-f:')) {
      const dec = messageId.substring(messageId.indexOf('msg-f:') + 6).replace(/[^0-9]/g, '');
      try {
        if (dec) messageId = BigInt(dec).toString(16);
      } catch (e) {}
    }

    // 5. Recipients (To / Cc)
    const toElem = openContainer?.querySelector('span.g2[email]') ||
                   openContainer?.querySelector('span.g2') ||
                   openContainer?.querySelector('.iw span[email]') ||
                   openContainer?.querySelector('.hb span[email]') ||
                   document.querySelector('.adn .hb span[email]');
    let rawTo = toElem ? (toElem.getAttribute('email') || toElem.innerText || '').trim() : '';

    // 6. Extract ALL participants (Senders, To, Cc across all messages in thread)
    const participantMap = new Map();
    const seenEmails = new Set();

    // Add primary sender first
    const normSender = senderEmail.toLowerCase();
    participantMap.set(normSender, {
      email: normSender,
      name: senderName || '',
      isSender: true
    });
    seenEmails.add(normSender);

    // Scan only header areas for participant chips (never the message body)
    const rootScope = openContainer || mainContainer || document.body;
    const candidateChips = rootScope.querySelectorAll(
      'span[email], [data-hovercard-id], [data-email], a[href^="mailto:"], span.gD, span.g2, span.gI, span.gK, span.qu, span.yP, span.zF, .gE span, .ajy span, .hb span, table.cf.gJ span'
    );

    candidateChips.forEach(el => {
      // CRITICAL GUARD: Never extract participants from message body (.a3s, .ii), signatures, or quotes
      if (el.closest('.a3s') || el.closest('.ii') || el.closest('.gmail_quote') || el.closest('blockquote') || el.closest('.crm-signature')) {
        return;
      }

      // Prefer structured email attributes over raw textContent.
      // textContent is only used as a last resort, and only when the trimmed
      // text itself looks like a standalone email address (no other words).
      const attrEmail = el.getAttribute('email')
        || el.getAttribute('data-hovercard-id')
        || el.getAttribute('data-email')
        || (el.getAttribute('href') || '').replace(/^mailto:/i, '')
        || el.getAttribute('aria-label')
        || el.getAttribute('title');

      // Only fall back to textContent if it's a compact standalone address
      // (i.e., no spaces and looks like user@domain.tld).
      const rawText = (el.textContent || '').trim();
      const rawEmail = attrEmail || (/^[^\s@]+@[^\s@]+\.[^\s@]{2,8}$/.test(rawText) ? rawText : null);

      const email = extractEmailFromString(rawEmail);
      if (!email || seenEmails.has(email)) return;
      if (email.includes('.google.com') || email.includes('reply.google.com')) return;
      seenEmails.add(email);

      const nameAttr = el.getAttribute('name') || el.getAttribute('aria-label') || el.getAttribute('title') || rawText;
      const cleanName = cleanDisplayName(nameAttr, email);

      participantMap.set(email, {
        email: email,
        name: cleanName,
        isSender: false
      });
    });

    // Also parse any emails from rawTo string
    if (rawTo) {
      const emailMatches = rawTo.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
      emailMatches.forEach(em => {
        const norm = em.toLowerCase();
        if (!seenEmails.has(norm)) {
          seenEmails.add(norm);
          participantMap.set(norm, {
            email: norm,
            name: '',
            isSender: false
          });
        }
      });
    }

    const participantsList = Array.from(participantMap.values());
    const participantEmails = Array.from(participantMap.keys());
    const recipientEmails = participantsList.filter(p => !p.isSender).map(p => p.email);
    const toAddresses = recipientEmails.length > 0 ? recipientEmails.join(', ') : rawTo;

    // 7. Body snippet & text & html with resolved inline images.
    // Wait for Gmail to finish rendering the email body before capturing it;
    // otherwise the first auto-sync fires with empty content.
    const bodySelectors = [
      () => openContainer?.querySelector('.a3s'),
      () => openContainer?.querySelector('div[dir="ltr"]'),
      () => document.querySelector('.adn .a3s'),
      () => document.querySelector('div[role="main"] .a3s')
    ];

    let bodyElem = null;
    const bodyStart = Date.now();
    while (Date.now() - bodyStart < 3500) {
      // Check if user navigated away while we were waiting
      if (isSpecificThreadOpen() !== threadId) return null;
      for (const sel of bodySelectors) {
        const el = sel();
        if (el && (el.innerText || el.textContent || '').trim().length > 0) {
          bodyElem = el;
          break;
        }
      }
      if (bodyElem) break;
      await new Promise(r => setTimeout(r, 300));
    }
    // If still empty, pick whatever element is present (handles image-only emails)
    if (!bodyElem) {
      for (const sel of bodySelectors) {
        const el = sel();
        if (el) { bodyElem = el; break; }
      }
    }

    const { bodyText, bodyHtml, bodySnippet } = await extractProcessedBodyHtml(bodyElem);

    // 8. Detect if this is an email the CRM user sent (Sent box context)
    const sentByActor = isSentContext();

    return {
      threadId: legacyThreadId || threadId,
      messageId: messageId || threadId,
      senderEmail: normSender,
      senderName: senderName || normSender.split('@')[0],
      subject: subject,
      toAddresses: toAddresses,
      participants: participantsList,
      participantEmails: participantEmails,
      bodySnippet: bodySnippet,
      bodyText: bodyText,
      bodyHtml: bodyHtml,
      sentByActor: sentByActor
    };
  }

  // Observe Gmail Navigation
  function observeGmailNavigation() {
    let lastUrl = location.href;
    const observer = new MutationObserver(() => {
      if (!isExtensionValid()) {
        observer.disconnect();
        return;
      }
      const url = location.href;
      if (url !== lastUrl) {
        lastUrl = url;
        onRouteChanged();
      }
    });

    observer.observe(document.body, { subtree: true, childList: true });
    window.addEventListener('hashchange', () => { if (isExtensionValid()) onRouteChanged(); });
    window.addEventListener('popstate', () => { if (isExtensionValid()) onRouteChanged(); });

    // Periodic check
    setTimeout(() => { if (isExtensionValid()) onRouteChanged(); }, 1200);
  }

  // Debounced + locked route-change handler.
  // Debounce (400 ms) collapses rapid consecutive calls from MutationObserver,
  // hashchange, and popstate into a single execution.
  // The lock ensures only one execution runs at a time — otherwise multiple
  // async invocations can each pass the contextChanged check before any of
  // them update currentThreadId/currentSenderEmail/currentMessageId.
  function onRouteChanged() {
    if (_routeChangeTimer) clearTimeout(_routeChangeTimer);
    _routeChangeTimer = setTimeout(_executeRouteChange, 400);
  }

  async function _executeRouteChange() {
    if (_routeChangeLocked) return;
    _routeChangeLocked = true;
    try {
      if (!isExtensionValid()) return;
      const threadId = isSpecificThreadOpen();

      if (!threadId) {
        if (currentThreadId !== null) {
          currentThreadId = null;
          currentSenderEmail = null;
          currentMessageId = null;
          currentEmailContext = null;
          if (isSidebarOpen) {
            const body = document.getElementById('crm-sidebar-body');
            if (body) body.innerHTML = renderInitialState();
          }
        }
        return;
      }

      const ctx = await extractContextFromGmail();
      if (!ctx || !ctx.senderEmail) return;

      // contextChanged now also checks messageId so that different messages
      // within the same thread each trigger their own auto-sync.
      const contextChanged = (
        ctx.senderEmail !== currentSenderEmail ||
        ctx.threadId   !== currentThreadId ||
        (
          ctx.messageId &&
          ctx.messageId !== ctx.threadId &&   // ignore threadId-fallback value
          ctx.messageId !== currentMessageId
        )
      );

      if (contextChanged) {
        currentThreadId    = ctx.threadId;
        currentSenderEmail = ctx.senderEmail;
        currentSenderName  = ctx.senderName;
        currentSubject     = ctx.subject;
        currentMessageId   = ctx.messageId;
        currentEmailContext = ctx;

        if (isSidebarOpen) {
          refreshCurrentEmailContext();
        }
        // NOTE: No background AUTO_SYNC here.
        // For contacts already in CRM, email logging is fully automatic via
        // Gmail Watch (Pub/Sub). The extension must NOT call AUTO_SYNC for them
        // — that would cause duplicate records and unintended logging.
        // The extension's write path (AUTO_SYNC) is invoked ONLY by the user
        // explicitly clicking "Store in CRM" for contacts NOT yet in the CRM.
      }
    } finally {
      _routeChangeLocked = false;
    }
  }

  // triggerAutoSync is intentionally removed.
  // For contacts that are in CRM, all email logging (both INBOX and SENT)
  // is handled automatically by the Gmail Watch + Pub/Sub pipeline on the backend.
  // The extension must not invoke AUTO_SYNC for them — doing so created duplicates
  // and bypassed the intended automatic pipeline.
  // AUTO_SYNC is still available for the manual "Store in CRM" flow (contacts NOT in CRM).

  // Refresh context and display CRM info (used when sidebar is open).
  // Uses RESOLVE_CONTEXT (read-only) — this endpoint only looks up CRM state
  // and never creates or logs any records.
  // For CRM contacts, email logging is handled automatically by the backend pipeline.
  // The extension only writes to CRM when the user explicitly clicks "Store in CRM"
  // or "Add Contact" (for contacts NOT yet in the CRM).
  async function refreshCurrentEmailContext() {
    if (!isExtensionValid()) return;
    const body = document.getElementById('crm-sidebar-body');
    if (!body) return;

    const ctx = await extractContextFromGmail();
    if (!ctx || !ctx.senderEmail || !ctx.threadId) {
      currentThreadId = null;
      currentSenderEmail = null;
      currentMessageId = null;
      currentEmailContext = null;
      body.innerHTML = renderInitialState();
      return;
    }

    currentThreadId = ctx.threadId;
    currentSenderEmail = ctx.senderEmail;
    currentSenderName = ctx.senderName;
    currentSubject = ctx.subject;
    currentMessageId = ctx.messageId;
    currentEmailContext = ctx;

    body.innerHTML = renderLoadingState(`Resolving ${ctx.senderEmail}...`);

    let responseReceived = false;
    const timeoutHandle = setTimeout(() => {
      if (!responseReceived) {
        renderErrorState(body, 'Request timed out. Please check if the CRM backend server is reachable.');
      }
    }, 8000);

    try {
      chrome.runtime.sendMessage(
        {
          // Use RESOLVE_CONTEXT (read-only) — shows CRM info without creating records.
          // AUTO_SYNC is only used for the manual "Store in CRM" flow for unknown contacts.
          type: 'RESOLVE_CONTEXT',
          payload: {
            senderEmail: ctx.senderEmail,
            gmailMessageId: ctx.messageId,
            gmailThreadId: ctx.threadId,
            participantEmails: ctx.participantEmails || []
          }
        },
        (response) => {
          responseReceived = true;
          clearTimeout(timeoutHandle);

          if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) {
            renderErrorState(body, 'Extension was reloaded. Please refresh the Gmail tab (F5).');
            return;
          }

          if (!response || !response.success) {
            const err = response ? response.error : 'Failed to reach CRM backend';
            renderErrorState(body, err);
            return;
          }

          lastResolvedContext = response.data;
          renderResolvedView(body, response.data, ctx);
        }
      );
    } catch (e) {
      clearTimeout(timeoutHandle);
      renderErrorState(body, 'Extension was reloaded. Please refresh the Gmail tab (F5).');
    }
  }

  function renderErrorState(container, err) {
    const isAuthErr = err && (err.includes('401') || err.includes('Unauthorized') || err.includes('token') || err.includes('Token') || err.includes('JWT') || err.includes('auth') || err.includes('No Auth Token') || err.includes('Authentication Required'));

    container.innerHTML = `
      <div class="econz-cal-card" style="text-align: ${isAuthErr ? 'center' : 'left'}; padding: 20px 16px;">
        <div class="econz-attendee-tag econz-badge-external" style="margin-bottom: 10px; display: inline-block;">
          ${isAuthErr ? 'Authentication Required' : 'Connection Notice'}
        </div>
        <p style="font-size: 13px; color: var(--crm-text-muted); margin: 0 0 14px; line-height: 1.4;">
          ${isAuthErr ? 'Please sign in to Econz CRM to view Contact details, internal members, and sync emails.' : escapeHtml(err)}
        </p>

        ${isAuthErr ? `
          <button class="crm-btn crm-btn-primary crm-btn-full" id="crm-login-open-btn" style="padding: 10px 14px; font-weight: 700; margin-bottom: 8px;">
            🔑 Sign In with Econz CRM
          </button>
          <p style="font-size: 11.5px; color: var(--crm-text-muted); margin: 0 0 10px; line-height: 1.4;">
            Opens CRM in a new tab. When you log in, this extension connects automatically.
          </p>

          <details style="text-align: left; margin-top: 10px; font-size: 11.5px; color: var(--crm-text-muted); border-top: 1px dashed var(--crm-border); padding-top: 8px;">
            <summary style="cursor: pointer; font-weight: 600;">Manual token override</summary>
            <div style="margin-top: 6px; display: flex; flex-direction: column; gap: 6px;">
              <textarea id="crm-quick-token-input" placeholder="Bearer eyJhbGciOi..." rows="2" style="width: 100%; font-size: 11px; padding: 6px; border: 1px solid var(--crm-border); border-radius: 4px; resize: vertical; box-sizing: border-box; font-family: monospace;"></textarea>
              <button class="crm-btn crm-btn-secondary crm-btn-full" id="crm-save-token-btn">Save Token</button>
            </div>
          </details>
        ` : `
          <button class="crm-btn crm-btn-secondary crm-btn-full" id="crm-retry-btn" style="margin-top: 8px;">Retry Connection</button>
        `}
      </div>
    `;

    document.getElementById('crm-login-open-btn')?.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_LOGIN' });
      showToast('Opening CRM Login in a new tab...');
    });

    document.getElementById('crm-retry-btn')?.addEventListener('click', refreshCurrentEmailContext);

    document.getElementById('crm-save-token-btn')?.addEventListener('click', () => {
      const rawToken = document.getElementById('crm-quick-token-input')?.value?.trim();
      if (!rawToken) {
        showToast('Please paste a valid token');
        return;
      }
      const token = rawToken.replace(/^Bearer\s+/i, '');
      chrome.storage.local.set({ authToken: token }, () => {
        showToast('Token saved! Reconnecting...');
        refreshCurrentEmailContext();
      });
    });
  }

  // Render Resolved View with categorized External, CRM Contacts, and CRM Team Members
  function renderResolvedView(container, data, ctx) {
    const { routingStatus, syncStatus, contactId, contactName, contactEmail,
            ownerUserId, ownerName, ownerEmail, crmThreadId, autoSynced,
            internalSender, internalSenderName, sender: serverSender,
            crmContactParticipants, crmUserParticipants, externalParticipants } = data;

    const isTracked = syncStatus === 'ALREADY_SYNCED' || syncStatus === 'SYNCED' || !!crmThreadId;
    const isSent = !!ctx.sentByActor;
    let statusClass = isTracked ? 'econz-cal-status-synced' : 'econz-cal-status-new';
    let statusLabel = isTracked
      ? (isSent ? '✓ Sent — Tracked in CRM' : '✓ Tracked in CRM')
      : (isSent ? '📤 Sent Email' : 'Gmail Thread');

    const threadCrmUrl = crmThreadId ? getCrmWebUrl('/dashboard/emails/' + crmThreadId) : (contactId ? getCrmWebUrl('/contacts/' + contactId) : getCrmWebUrl('/dashboard'));

    // ── Build 3 Distinct Participant Categories ──────────────────────────────
    const externalList = [];
    const contactList = [];
    const teamList = [];
    const seenEmails = new Set();

    // 1. Process server resolved participants
    if (crmContactParticipants && crmContactParticipants.length > 0) {
      crmContactParticipants.forEach(p => {
        if (p.email && seenEmails.add(p.email.toLowerCase())) {
          contactList.push(p);
        }
      });
    }

    if (crmUserParticipants && crmUserParticipants.length > 0) {
      crmUserParticipants.forEach(p => {
        if (p.email && seenEmails.add(p.email.toLowerCase())) {
          teamList.push(p);
        }
      });
    }

    if (externalParticipants && externalParticipants.length > 0) {
      externalParticipants.forEach(p => {
        if (p.email && seenEmails.add(p.email.toLowerCase())) {
          externalList.push(p);
        }
      });
    }

    // 2. If top-level resolved contact exists and is not yet in contactList:
    if (contactId && contactEmail) {
      const contactEmailNorm = contactEmail.toLowerCase();
      if (!seenEmails.has(contactEmailNorm)) {
        seenEmails.add(contactEmailNorm);
        contactList.push({
          email: contactEmail,
          displayName: contactName || contactEmail,
          contactId: contactId,
          companyName: data.companyName,
          resolutionType: 'CRM_CONTACT',
          sender: senderEmailNorm === contactEmailNorm
        });
      }
    }

    // 3. Ensure primary sender is categorized properly:
    const senderEmailNorm = (ctx.senderEmail || '').toLowerCase();
    if (!seenEmails.has(senderEmailNorm)) {
      seenEmails.add(senderEmailNorm);
      if (isSent || internalSender || routingStatus === 'INTERNAL_USER') {
        teamList.push({
          email: ctx.senderEmail,
          displayName: internalSenderName || ctx.senderName || ctx.senderEmail,
          resolutionType: 'CRM_USER',
          sender: true
        });
      } else if (contactName && senderEmailNorm === (contactEmail || '').toLowerCase()) {
        contactList.push({
          email: contactEmail || ctx.senderEmail,
          displayName: contactName || ctx.senderName || ctx.senderEmail,
          contactId: contactId,
          companyName: data.companyName,
          resolutionType: 'CRM_CONTACT',
          sender: true
        });
      } else {
        externalList.push({
          email: ctx.senderEmail,
          displayName: ctx.senderName || '',
          resolutionType: 'EXTERNAL_UNKNOWN',
          sender: true
        });
      }
    }

    // 3. Process any remaining DOM participants not returned by backend
    if (ctx.participants && ctx.participants.length > 0) {
      ctx.participants.forEach(domP => {
        if (!domP.email) return;
        const norm = domP.email.toLowerCase();
        if (seenEmails.has(norm)) return;
        seenEmails.add(norm);

        externalList.push({
          email: domP.email,
          displayName: domP.name || '',
          resolutionType: 'EXTERNAL_UNKNOWN',
          sender: domP.isSender
        });
      });
    }

    // ── Build HTML ───────────────────────────────────────────────────────────
    let html = `
      <!-- Email Overview Card -->
      <div class="econz-cal-card">
        <div class="econz-cal-card-title">
          <span>Email Conversation</span>
          <span class="econz-cal-status-badge ${statusClass}">
            ${statusLabel}
          </span>
        </div>
        <div class="crm-email-title">${escapeHtml(ctx.subject || '(No Subject)')}</div>
        <div class="crm-email-meta">
          <span>${isSent ? 'To:' : 'From:'} <strong>${escapeHtml(isSent ? (ctx.toAddresses || ctx.senderEmail) : ctx.senderEmail)}</strong></span>
        </div>

        <div style="margin-top: 10px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
          ${isTracked ? `
            <a href="${escapeHtml(threadCrmUrl)}" target="_blank" class="econz-btn-open-crm">
              🔗 Open Thread in CRM
            </a>` : ''}
          ${contactId ? `
            <a href="${escapeHtml(getCrmWebUrl('/contacts/' + contactId))}" target="_blank" class="econz-btn-open-crm" style="background:#f0fdf4; border-color:#bbf7d0; color:#15803d;">
              👤 View Contact (${escapeHtml(contactName || 'Lead')})
            </a>` : ''}
        </div>
      </div>
    `;

    // Sender Info Banner
    const senderIsTeam = internalSender || routingStatus === 'INTERNAL_USER';
    const senderIsContact = !senderIsTeam && (routingStatus === 'AUTO_LOG' || routingStatus === 'OWNER_MISMATCH' || routingStatus === 'CONTACT_NO_OWNER' || !!contactName);
    const senderDisplayName = internalSenderName || contactName || ctx.senderName || ctx.senderEmail;
    const senderBadgeText = senderIsTeam ? 'CRM Team (Sender)' : (senderIsContact ? 'CRM Contact (Sender)' : 'External Sender');
    const senderBadgeClass = senderIsTeam ? 'econz-badge-team' : (senderIsContact ? 'econz-badge-contact' : 'econz-badge-external');

    html += `
      <div class="econz-organizer-box">
        <div class="econz-organizer-avatar" style="${senderIsTeam ? 'background:#d6eee0;color:#0a1f13;' : (senderIsContact ? 'background:#edf6f0;color:#1e593a;' : 'background:#fdf7eb;color:#925d07;')}">
          ${escapeHtml((senderDisplayName || 'S').charAt(0).toUpperCase())}
        </div>
        <div class="econz-organizer-info">
          <div class="econz-organizer-name">${escapeHtml(senderDisplayName)}</div>
          <div class="econz-organizer-email">${escapeHtml(ctx.senderEmail)}</div>
        </div>
        <span class="econz-attendee-tag ${senderBadgeClass}">${senderBadgeText}</span>
      </div>
    `;

    // ─── CATEGORY 1: External Participants (Not in CRM) ─────────────────────
    if (externalList.length > 0) {
      html += `
        <div class="econz-category-card econz-category-external">
          <div class="econz-category-header">
            <div class="econz-category-title">
              <span class="econz-cat-dot dot-external"></span>
              <span>External Participants (Not in CRM)</span>
            </div>
            <span class="econz-cat-count count-external">${externalList.length}</span>
          </div>
          <p class="econz-category-subtitle">These participants are not in your CRM. Add them as contacts in 1 click.</p>
          <div class="econz-attendee-list">
      `;

      externalList.forEach(p => {
        const initial = (p.displayName || p.email || 'E').charAt(0).toUpperCase();
        html += `
          <div class="econz-attendee-card econz-attendee-card-external">
            <div class="econz-card-avatar avatar-external">${initial}</div>
            <div class="econz-attendee-info">
              <div class="econz-attendee-name">${escapeHtml(p.displayName || p.email)}${p.sender ? ' <span style="font-size:10px; color:#ea580c; font-weight:700;">(Sender)</span>' : ''}</div>
              <div class="econz-attendee-email">${escapeHtml(p.email)}</div>
            </div>
            <button
              type="button"
              class="econz-btn-add-contact"
              data-email="${escapeHtml(p.email)}"
              data-name="${escapeHtml(p.displayName || '')}">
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

    // ─── CATEGORY 2: CRM Contacts (Already in CRM) ───────────────────────────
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
                ${c.sender ? ' <span style="font-size:10px; color:#1e593a; font-weight:700;">(Sender)</span>' : ''}
              </div>
              <div class="econz-attendee-email">${escapeHtml(c.email)}${subInfo ? ` · <span style="color:#1e593a;">${escapeHtml(subInfo)}</span>` : ''}</div>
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

    // ─── CATEGORY 3: CRM Team Members (Internal) ─────────────────────────────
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
              <div class="econz-attendee-name">${escapeHtml(u.displayName || u.email)}${u.sender ? ' <span style="font-size:10px; color:#153c27; font-weight:700;">(Sender)</span>' : ''}</div>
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

    container.innerHTML = html;

    // Attach click listeners to "+ Add to CRM" buttons
    container.querySelectorAll('.econz-btn-add-contact').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const email = btn.getAttribute('data-email');
        const name = btn.getAttribute('data-name');
        openQuickAddContactModal(email, name, ctx);
      });
    });
  }

  // ── Quick Add Contact Modal Overlay (Identical to Calendar Extension) ────────
  function openQuickAddContactModal(email, name, ctx) {
    const existing = document.getElementById('econz-quick-add-modal');
    if (existing) existing.remove();

    const parts = (name || '').trim().split(' ');
    const firstName = parts[0] || (email ? email.split('@')[0] : '');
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
            <h4 style="margin:0; font-size:14.5px; font-weight:700; color:var(--crm-text);">Add Participant as CRM Contact</h4>
            <p style="margin:2px 0 0 0; font-size:11.5px; color:var(--crm-text-muted);">Create a new contact lead in Econz CRM</p>
          </div>
          <button type="button" class="crm-header-btn" style="background:none; color:var(--crm-text-muted);" id="econz-modal-close-btn">×</button>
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
            <div id="econz-company-hint" style="font-size:11px;color:var(--crm-text-muted);margin-top:4px;"></div>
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

    // ── Company picker ────────────────────────────────────────────────────────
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
               style="padding:8px 10px;font-size:12.5px;cursor:pointer;background:#edf6f0;color:var(--crm-primary,#1e593a);font-weight:600;">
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

    // ── Save Contact ──────────────────────────────────────────────────────────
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

      const res = await sendBg({
        type: 'CREATE_CONTACT',
        payload: {
          firstName: fName,
          lastName: lName,
          email: mail,
          companyId: selectedCompanyId || undefined,
          companyName: selectedCompanyId ? undefined : (comp || undefined),
          companyDomain: selectedCompanyId ? undefined : (dom || undefined),
          jobTitle: job || undefined,
          gmailThreadId: ctx?.threadId,
          triggerGmailMessageId: ctx?.messageId,
          subject: ctx?.subject,
          toAddresses: ctx?.toAddresses,
          bodySnippet: ctx?.bodySnippet,
          bodyText: ctx?.bodyText,
          bodyHtml: ctx?.bodyHtml
        }
      });

      if (!res.success) {
        showModalError(res.error || 'Failed to create contact. Please try again.');
        resetBtn();
        return;
      }

      modal.remove();
      showToast('✓ Contact created & thread synced to CRM!');

      const bodyEl = document.getElementById('crm-sidebar-body');
      if (bodyEl) {
        bodyEl.innerHTML = renderLoadingState('Contact saved! Updating CRM context...');
      }

      await refreshCurrentEmailContext();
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

  // Start extension script
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
