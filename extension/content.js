/**
 * Econz CRM Gmail Integration Content Script (Manifest V3)
 * Observes Gmail thread views, extracts context, and manages the CRM sidebar.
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

  console.log('[Econz CRM] Content script loaded on Gmail.');

  // Initialize UI
  function init() {
    if (document.getElementById('econz-crm-floating-btn')) return;

    createFloatingButton();
    createSidebar();
    createToast();
    observeGmailNavigation();

    // Listen for automatic auth sync events from storage
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && (changes.authToken || changes.currentUser)) {
          console.log('[Econz CRM] Auth state changed. Re-resolving context in Gmail...');
          if (isSidebarOpen) {
            refreshCurrentEmailContext();
          }
        }
      });
    }
  }

  // Floating Button on the right edge
  function createFloatingButton() {
    const btn = document.createElement('div');
    btn.id = 'econz-crm-floating-btn';
    btn.innerHTML = `
      <svg class="crm-logo-icon" viewBox="0 0 24 24">
        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14.5v-9l6 4.5-6 4.5z"/>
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
          <svg width="20" height="20" viewBox="0 0 24 24" fill="white">
            <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
          </svg>
          <span>Econz CRM</span>
        </div>
        <div class="crm-header-actions">
          <button class="crm-header-btn" id="crm-refresh-btn" title="Refresh">↻</button>
          <button class="crm-header-btn" id="crm-close-btn" title="Close Sidebar">✕</button>
        </div>
      </div>
      <div class="crm-body" id="crm-sidebar-body">
        ${renderInitialState()}
      </div>
    `;

    document.body.appendChild(sidebar);

    document.getElementById('crm-close-btn').addEventListener('click', () => setSidebarOpen(false));
    document.getElementById('crm-refresh-btn').addEventListener('click', () => refreshCurrentEmailContext());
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
        <svg width="48" height="48" viewBox="0 0 24 24" fill="#9ca3af">
          <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
        </svg>
        <p class="crm-state-title">No Email Selected</p>
        <p class="crm-state-sub">Open any email thread in Gmail to view Contact details, store conversations, or loop in owners.</p>
      </div>
    `;
  }

  // Render loading state
  function renderLoadingState(text = 'Resolving CRM context...') {
    return `
      <div class="crm-state-container">
        <div class="crm-spinner"></div>
        <p class="crm-state-title">${text}</p>
        <p class="crm-state-sub">Checking Contact and conversation state...</p>
      </div>
    `;
  }

  // Extract pure email address using regex
  function extractEmailFromString(str) {
    if (!str) return null;
    const match = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    return match ? match[0].toLowerCase() : null;
  }

  // Determine if a specific email thread is currently opened and active in Gmail
  function isSpecificThreadOpen() {
    const hash = window.location.hash || '';
    // Gmail thread hash: #inbox/18d8a... or #all/FMfcgz... or #sent/18d... or #starred/FMfc... or #search/query/FMfc... or #label/Name/FMfc...
    const hashMatch = hash.match(/#(?:inbox|all|sent|starred|snoozed|trash|spam|label\/[^/]+|search\/[^/]+)\/([a-zA-Z0-9_-]{8,})/);
    if (hashMatch && hashMatch[1]) {
      return hashMatch[1];
    }

    // Check if an active open message card and subject header exist in the DOM (e.g. split-pane mode)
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

  // Extract thread & sender context from Gmail DOM — ONLY when a specific email is open
  function extractContextFromGmail() {
    const threadId = isSpecificThreadOpen();
    if (!threadId) {
      // Not in an open message view (e.g. inbox list view)
      return null;
    }

    // Only search WITHIN the open email message card container, never the inbox table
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
        senderName = senderElem.getAttribute('name') || text.replace(/<[^>]+>/g, '').trim();
      }
    }

    // Fallback: search specifically within .adn / message headers if container wasn't directly found
    if (!senderEmail) {
      const activeHeader = document.querySelector('.adn span.gD[email]') ||
                           document.querySelector('.gE span.gD[email]') ||
                           document.querySelector('.adn span[email]');
      if (activeHeader) {
        const emailAttr = activeHeader.getAttribute('email');
        const text = activeHeader.innerText || activeHeader.textContent || '';
        senderEmail = extractEmailFromString(emailAttr) || extractEmailFromString(text);
        senderName = activeHeader.getAttribute('name') || text.replace(/<[^>]+>/g, '').trim();
      }
    }

    if (!senderEmail) {
      // Could not find sender in an active email message card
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

    // 4. Message ID and Thread ID attributes from open card
    let rawMsgId = openContainer?.getAttribute('data-legacy-message-id') ||
                   openContainer?.querySelector('[data-legacy-message-id]')?.getAttribute('data-legacy-message-id') ||
                   document.querySelector('div[role="main"] [data-legacy-message-id]')?.getAttribute('data-legacy-message-id') ||
                   document.querySelector('[data-legacy-message-id]')?.getAttribute('data-legacy-message-id') ||
                   openContainer?.getAttribute('data-message-id') ||
                   document.querySelector('div[role="main"] [data-message-id]')?.getAttribute('data-message-id') ||
                   threadId;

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

    // Convert decimal thread-f: / #msg-f: to 16-char hex if needed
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

    // 5. Recipients (To)
    const toElem = openContainer?.querySelector('span.g2[email]') ||
                   openContainer?.querySelector('span.g2') ||
                   openContainer?.querySelector('.hb span[email]') ||
                   document.querySelector('.adn .hb span[email]');
    const toAddresses = toElem ? (toElem.getAttribute('email') || toElem.innerText || '').trim() : '';

    // 6. Body content (Snippet & HTML)
    const bodyElem = openContainer?.querySelector('.a3s') ||
                     openContainer?.querySelector('div[dir="ltr"]') ||
                     document.querySelector('.adn .a3s') ||
                     document.querySelector('div[role="main"] .a3s');
    const bodySnippet = bodyElem ? (bodyElem.innerText || bodyElem.textContent || '').trim() : '';
    const bodyHtml = bodyElem ? bodyElem.innerHTML : '';

    return {
      threadId: legacyThreadId || threadId,
      messageId: messageId || threadId,
      senderEmail: senderEmail.toLowerCase(),
      senderName: senderName || senderEmail.split('@')[0],
      subject: subject,
      toAddresses: toAddresses,
      bodySnippet: bodySnippet,
      bodyText: bodySnippet,
      bodyHtml: bodyHtml
    };
  }

  function isExtensionValid() {
    return typeof chrome !== 'undefined' && chrome.runtime && !!chrome.runtime.id;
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

    // Initial check
    setTimeout(() => { if (isExtensionValid()) onRouteChanged(); }, 1500);
  }

  function onRouteChanged() {
    if (!isExtensionValid()) return;
    const threadId = isSpecificThreadOpen();

    if (!threadId) {
      // Not a specific thread — clear current context and reset sidebar to waiting state
      if (currentThreadId !== null) {
        currentThreadId = null;
        currentSenderEmail = null;
        currentMessageId = null;
        if (isSidebarOpen) {
          const body = document.getElementById('crm-sidebar-body');
          if (body) body.innerHTML = renderInitialState();
        }
      }
      return;
    }

    const ctx = extractContextFromGmail();
    if (!ctx || !ctx.senderEmail) {
      return;
    }

    const contextChanged = (
      ctx.senderEmail !== currentSenderEmail || ctx.threadId !== currentThreadId
    );

    if (contextChanged) {
      currentThreadId = ctx.threadId;
      currentSenderEmail = ctx.senderEmail;
      currentSenderName = ctx.senderName;
      currentSubject = ctx.subject;
      currentMessageId = ctx.messageId;

      // Auto-sync immediately when thread is opened for known contact
      if (isSidebarOpen) {
        refreshCurrentEmailContext();
      } else {
        // Even if sidebar is closed, trigger background auto-sync silently
        triggerAutoSync(ctx);
      }
    }
  }

  // V3.1 correction #1: Trigger background auto-sync (silently) even when sidebar is closed.
  // This ensures the thread is stored in CRM as soon as the user opens a Gmail message.
  function triggerAutoSync(ctx) {
    if (!isExtensionValid()) return;
    if (!ctx || !ctx.senderEmail || !ctx.threadId) return;
    try {
      chrome.runtime.sendMessage(
        {
          type: 'AUTO_SYNC',
          payload: {
            senderEmail: ctx.senderEmail,
            gmailThreadId: ctx.threadId,
            gmailMessageId: ctx.messageId,
            subject: ctx.subject,
            toAddresses: ctx.toAddresses,
            bodySnippet: ctx.bodySnippet,
            bodyText: ctx.bodyText,
            bodyHtml: ctx.bodyHtml
          }
        },
        (response) => {
          if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) {
            return;
          }
          if (response && response.success) {
            const d = response.data;
            if (d && d.autoSynced) {
              console.log('[Econz CRM] Auto-synced thread to CRM:', d.crmThreadId);
            }
          }
        }
      );
    } catch (e) {
      // Ignored if extension context invalidated
    }
  }

  // Refresh context and query CRM (used when sidebar is open)
  async function refreshCurrentEmailContext() {
    if (!isExtensionValid()) return;
    const body = document.getElementById('crm-sidebar-body');
    if (!body) return;

    const ctx = extractContextFromGmail();
    if (!ctx || !ctx.senderEmail || !ctx.threadId) {
      currentThreadId = null;
      currentSenderEmail = null;
      currentMessageId = null;
      body.innerHTML = renderInitialState();
      return;
    }

    currentThreadId = ctx.threadId;
    currentSenderEmail = ctx.senderEmail;
    currentSenderName = ctx.senderName;
    currentSubject = ctx.subject;
    currentMessageId = ctx.messageId;

    body.innerHTML = renderLoadingState(`Resolving ${ctx.senderEmail}...`);

    let responseReceived = false;
    const timeoutHandle = setTimeout(() => {
      if (!responseReceived) {
        renderErrorState(body, 'Request timed out. Please check if the CRM backend server is running on http://localhost:8080.');
      }
    }, 8000);

    // V3.1 correction #1: use AUTO_SYNC as the primary sidebar action.
    // For unknown contacts, falls back to CONTACT_NOT_FOUND UI.
    try {
      chrome.runtime.sendMessage(
        {
          type: 'AUTO_SYNC',
          payload: {
            senderEmail: ctx.senderEmail,
            gmailMessageId: ctx.messageId,
            gmailThreadId: ctx.threadId,
            subject: ctx.subject,
            toAddresses: ctx.toAddresses,
            bodySnippet: ctx.bodySnippet,
            bodyText: ctx.bodyText,
            bodyHtml: ctx.bodyHtml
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
    const isAuthErr = err && (err.includes('401') || err.includes('Unauthorized') || err.includes('token') || err.includes('Token') || err.includes('JWT') || err.includes('auth') || err.includes('No Auth Token'));

    container.innerHTML = `
      <div class="crm-card" style="text-align: ${isAuthErr ? 'center' : 'left'}; padding: 18px 14px;">
        <div class="crm-badge crm-badge-warning" style="margin-bottom: 8px;">${isAuthErr ? 'Authentication Required' : 'Connection Notice'}</div>
        <p style="font-size: 13px; color: var(--crm-gray-700); margin: 0 0 12px; line-height: 1.4;">
          ${isAuthErr ? 'Please sign in to Econz CRM to view Contact details and sync emails.' : escapeHtml(err)}
        </p>
        
        ${isAuthErr ? `
          <button class="crm-btn crm-btn-primary crm-btn-full" id="crm-login-open-btn" style="padding: 10px 14px; font-weight: 700; margin-bottom: 8px;">
            🔑 Sign In with Econz CRM
          </button>
          <p style="font-size: 11px; color: var(--crm-gray-500); margin: 0 0 10px; line-height: 1.3;">
            Opens CRM in a new tab. When you log in, this extension connects automatically.
          </p>

          <details style="text-align: left; margin-top: 8px; font-size: 11px; color: var(--crm-gray-600); border-top: 1px dashed var(--crm-gray-200); padding-top: 8px;">
            <summary style="cursor: pointer; font-weight: 600;">Manual token override</summary>
            <div style="margin-top: 6px; display: flex; flex-direction: column; gap: 6px;">
              <textarea id="crm-quick-token-input" placeholder="Bearer eyJhbGciOi..." rows="2" style="width: 100%; font-size: 11px; padding: 6px; border: 1px solid var(--crm-gray-300); border-radius: 4px; resize: vertical; box-sizing: border-box; font-family: monospace;"></textarea>
              <button class="crm-btn crm-btn-secondary crm-btn-full crm-btn-sm" id="crm-save-token-btn">Save Token</button>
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

  // Render Resolved View based on routingStatus / syncStatus
  function renderResolvedView(container, data, ctx) {
    const { routingStatus, syncStatus, contactId, contactName, contactEmail,
            ownerUserId, ownerName, ownerEmail, crmThreadId, autoSynced,
            internalSender, internalSenderName } = data;

    // ── Internal CRM Team Member ─────────────────────────────────────────────
    if (routingStatus === 'INTERNAL_USER' || internalSender) {
      const name = internalSenderName || contactName || ctx.senderName || ctx.senderEmail;
      const initials = getInitials(name);
      container.innerHTML = `
        <div class="crm-card">
          <div class="crm-contact-header">
            <div class="crm-avatar" style="background: linear-gradient(135deg, #1e40af, #3b82f6);">${initials}</div>
            <div class="crm-contact-info">
              <h3 class="crm-contact-name">${escapeHtml(name)}</h3>
              <p class="crm-contact-meta">${escapeHtml(ctx.senderEmail)}</p>
            </div>
          </div>
          <div style="margin-top: 10px;">
            <span class="crm-badge" style="background: #dbeafe; color: #1e40af; border: 1px solid #93c5fd; font-size: 11px; padding: 3px 8px; border-radius: 12px; font-weight: 600;">
              🏢 Internal CRM Team Member
            </span>
          </div>
          <p style="font-size: 12px; color: var(--crm-gray-500); margin: 10px 0 0; line-height: 1.4;">
            This email is from a colleague in your CRM organization. Internal emails are not tracked as contact activities.
          </p>
        </div>
      `;
      return;
    }

    let html = '';

    // Status Banner
    if (syncStatus === 'ALREADY_SYNCED' || syncStatus === 'SYNCED' || crmThreadId) {
      const label = syncStatus === 'SYNCED' ? 'Just Synced to CRM' : 'Tracked in CRM';
      html += `
        <div class="crm-banner crm-banner-success">
          <span>✓</span>
          <div><strong>${escapeHtml(label)}:</strong> This conversation is recorded in CRM.</div>
        </div>
      `;
    } else if (routingStatus === 'AUTO_LOG') {
      html += `
        <div class="crm-banner crm-banner-info">
          <span>★</span>
          <div><strong>Primary Owner:</strong> You own this contact. Syncing email...</div>
        </div>
      `;
    } else if (routingStatus === 'OWNER_MISMATCH') {
      html += `
        <div class="crm-banner crm-banner-info">
          <span>ℹ</span>
          <div><strong>Owned by ${escapeHtml(ownerName || ownerEmail || 'Another User')}:</strong> Email auto-synced to CRM for this Contact.</div>
        </div>
      `;
    } else if (routingStatus === 'CONTACT_NO_OWNER') {
      html += `
        <div class="crm-banner crm-banner-warning">
          <span>ℹ</span>
          <div><strong>Unassigned Contact:</strong> This contact has no assigned owner. Email synced to CRM.</div>
        </div>
      `;
    }

    // Contact Details Card
    if (routingStatus !== 'CONTACT_NOT_FOUND' && contactName) {
      const initials = getInitials(contactName);
      html += `
        <div class="crm-card">
          <div class="crm-contact-header">
            <div class="crm-avatar">${initials}</div>
            <div class="crm-contact-info">
              <h3 class="crm-contact-name">${escapeHtml(contactName)}</h3>
              <p class="crm-contact-meta">${escapeHtml(contactEmail || ctx.senderEmail)}</p>
            </div>
          </div>

          <div class="crm-info-row">
            <span class="crm-info-label">CRM Owner:</span>
            <span class="crm-info-val">${escapeHtml(ownerName || 'Unassigned')}</span>
          </div>

          <div class="crm-info-row">
            <span class="crm-info-label">Thread Status:</span>
            <span class="crm-info-val">
              ${crmThreadId ? '<span class="crm-badge crm-badge-success">Tracked</span>' : '<span class="crm-badge crm-badge-neutral">Syncing...</span>'}
            </span>
          </div>

          <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 6px;">
            ${crmThreadId ? `
              <button class="crm-btn crm-btn-secondary crm-btn-full" id="crm-open-thread-btn" data-thread-id="${crmThreadId}">
                ↗ Open in CRM
              </button>
            ` : ''}
          </div>
        </div>
      `;
    } else {
      // CONTACT NOT FOUND -> Render Quick Add Contact Form (No Company field per requirement)
      const parsed = parseName(ctx.senderName || ctx.senderEmail);

      html += `
        <div class="crm-card">
          <div class="crm-badge crm-badge-warning">Contact Not Found</div>
          <p style="font-size: 13px; color: var(--crm-gray-600); margin: 0;">
            <strong>${escapeHtml(ctx.senderEmail)}</strong> is not in your CRM contacts.
          </p>

          <form id="crm-add-contact-form" style="display: flex; flex-direction: column; gap: 10px; margin-top: 4px;">
            <div class="crm-form-group">
              <label>First Name *</label>
              <input type="text" class="crm-input" id="crm-field-first-name" value="${escapeHtml(parsed.firstName)}" required />
            </div>

            <div class="crm-form-group">
              <label>Last Name *</label>
              <input type="text" class="crm-input" id="crm-field-last-name" value="${escapeHtml(parsed.lastName)}" required />
            </div>

            <div class="crm-form-group">
              <label>Email *</label>
              <input type="email" class="crm-input" id="crm-field-email" value="${escapeHtml(ctx.senderEmail)}" required readonly style="background: var(--crm-gray-50);" />
            </div>

            <div class="crm-form-group">
              <label>Phone</label>
              <input type="text" class="crm-input" id="crm-field-phone" placeholder="+1 (555) 000-0000" />
            </div>

            <button type="submit" class="crm-btn crm-btn-primary crm-btn-full" id="crm-save-contact-btn" style="margin-top: 6px;">
              ➕ Add Contact & Store Thread
            </button>
          </form>
        </div>
      `;
    }

    container.innerHTML = html;

    // Attach Event Listeners
    attachActionListeners(container, ctx);

    // Load Meetings section for known CRM contacts
    if (contactId && routingStatus !== 'CONTACT_NOT_FOUND') {
      fetchAndRenderMeetings(container, contactId);
    }
  }

  function attachActionListeners(container, ctx) {
    // Open in CRM button (only shown when thread is tracked)
    const openBtn = container.querySelector('#crm-open-thread-btn');
    if (openBtn) {
      openBtn.addEventListener('click', () => {
        const threadId = openBtn.getAttribute('data-thread-id');
        if (!isExtensionValid()) {
          window.open(`http://localhost:4200/dashboard/emails/${threadId}`, '_blank');
          return;
        }
        chrome.storage.local.get(['apiBaseUrl'], (res) => {
          const base = (res && res.apiBaseUrl) || 'http://localhost:4200';
          window.open(`${base}/dashboard/emails/${threadId}`, '_blank');
        });
      });
    }

    // Store in CRM button (shown for unknown/manual flow only)
    const storeBtn = container.querySelector('#crm-store-btn');
    if (storeBtn) {
      storeBtn.addEventListener('click', () => {
        const contactId = storeBtn.getAttribute('data-contact-id');
        storeThreadInCrm(contactId, ctx);
      });
    }

    // Add Contact form submission (CONTACT_NOT_FOUND flow)
    const form = container.querySelector('#crm-add-contact-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        saveNewContactAndStore(ctx);
      });
    }
  }

  // Action: Store Thread in CRM
  function storeThreadInCrm(contactId, ctx) {
    if (!isExtensionValid()) {
      showToast('Extension reloaded. Please refresh the Gmail tab (F5).');
      return;
    }

    const btn = document.getElementById('crm-store-btn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Storing...';
    }

    try {
      chrome.runtime.sendMessage(
        {
          type: 'STORE_THREAD',
          payload: {
            contactId: contactId,
            gmailThreadId: ctx.threadId,
            triggerGmailMessageId: ctx.messageId,
            subject: ctx.subject,
            toAddresses: ctx.toAddresses,
            bodySnippet: ctx.bodySnippet,
            bodyText: ctx.bodyText,
            bodyHtml: ctx.bodyHtml
          }
        },
        (response) => {
          if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) {
            showToast('Extension reloaded. Please refresh Gmail tab.');
            return;
          }
          if (response && response.success) {
            showToast('✓ Conversation stored in CRM!');
            refreshCurrentEmailContext();
          } else {
            showToast(`⚠ Store failed: ${response ? response.error : 'Unknown error'}`);
            if (btn) {
              btn.disabled = false;
              btn.textContent = '📥 Store in CRM';
            }
          }
        }
      );
    } catch (e) {
      showToast('Extension reloaded. Please refresh Gmail tab.');
    }
  }

  // Action: Add Contact & Store Thread (Company omitted per requirement)
  function saveNewContactAndStore(ctx) {
    if (!isExtensionValid()) {
      showToast('Extension reloaded. Please refresh the Gmail tab (F5).');
      return;
    }

    const firstName = document.getElementById('crm-field-first-name')?.value?.trim();
    const lastName = document.getElementById('crm-field-last-name')?.value?.trim();
    const email = document.getElementById('crm-field-email')?.value?.trim();
    const phone = document.getElementById('crm-field-phone')?.value?.trim();

    if (!firstName || !lastName || !email) {
      showToast('Please provide First Name, Last Name and Email');
      return;
    }

    const saveBtn = document.getElementById('crm-save-contact-btn');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Creating & Storing...';
    }

    try {
      chrome.runtime.sendMessage(
        {
          type: 'CREATE_CONTACT',
          payload: {
            firstName,
            lastName,
            email,
            phone,
            gmailThreadId: ctx.threadId,
            triggerGmailMessageId: ctx.messageId,
            subject: ctx.subject,
            toAddresses: ctx.toAddresses,
            bodySnippet: ctx.bodySnippet,
            bodyText: ctx.bodyText,
            bodyHtml: ctx.bodyHtml
          }
        },
        (response) => {
          if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) {
            showToast('Extension reloaded. Please refresh Gmail tab.');
            return;
          }
          if (response && response.success) {
            showToast('✓ Contact created & thread stored in CRM!');
            refreshCurrentEmailContext();
          } else {
            showToast(`⚠ Creation failed: ${response ? response.error : 'Unknown error'}`);
            if (saveBtn) {
              saveBtn.disabled = false;
              saveBtn.textContent = '➕ Add Contact & Store Thread';
            }
          }
        }
      );
    } catch (e) {
      showToast('Extension reloaded. Please refresh Gmail tab.');
    }
  }

  function getInitials(name) {
    if (!name) return 'C';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function parseName(fullName) {
    if (!fullName) return { firstName: '', lastName: '' };
    const clean = fullName.replace(/["']/g, '').trim();
    const parts = clean.split(/\s+/);
    if (parts.length === 1) return { firstName: parts[0], lastName: '-' };
    return {
      firstName: parts[0],
      lastName: parts.slice(1).join(' ')
    };
  }

  function deriveCompany(email) {
    if (!email || !email.includes('@')) return '';
    const domain = email.split('@')[1].toLowerCase();
    if (['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'aol.com'].includes(domain)) {
      return '';
    }
    const base = domain.split('.')[0];
    return CharacterToUpperCase(base);
  }

  function CharacterToUpperCase(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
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

  // ─── MEETINGS SECTION ───────────────────────────────────────────────────────

  /**
   * Fetch upcoming meetings for a CRM Contact and render the Meetings section.
   * Rules enforced here:
   *   - CRM Users shown in crmUserAttendees are NOT displayed.
   *   - CRM Contacts in crmContactAttendees shown as linked.
   *   - unknownAttendees listed with "+ Add as Contact" button.
   */
  function fetchAndRenderMeetings(container, contactId) {
    if (!isExtensionValid() || !contactId) return;

    // Append a meetings loading placeholder
    const meetingsSection = document.createElement('div');
    meetingsSection.id = 'crm-meetings-section';
    meetingsSection.innerHTML = `
      <div class="crm-card" style="margin-top:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span style="font-size:13px; font-weight:700; color:var(--crm-gray-800);">📅 Meetings</span>
          <button class="crm-btn crm-btn-secondary crm-btn-sm" id="crm-sync-calendar-btn" title="Sync Google Calendar">↻ Sync</button>
        </div>
        <div id="crm-meetings-list"><div class="crm-spinner" style="margin:8px auto;"></div></div>
      </div>
    `;
    container.appendChild(meetingsSection);

    document.getElementById('crm-sync-calendar-btn')?.addEventListener('click', () => {
      triggerCalendarSync();
    });

    // Fetch meetings for this contact from CRM
    try {
      chrome.runtime.sendMessage(
        { type: 'FETCH_MEETINGS_FOR_CONTACT', payload: { contactId } },
        (response) => {
          if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) return;
          const listEl = document.getElementById('crm-meetings-list');
          if (!listEl) return;
          if (!response || !response.success) {
            listEl.innerHTML = `<p style="font-size:12px; color:var(--crm-gray-500); margin:0;">Could not load meetings.</p>`;
            return;
          }
          renderMeetingsList(listEl, response.data || []);
        }
      );
    } catch (e) { /* Ignored */ }
  }

  function renderMeetingsList(container, meetings) {
    if (!meetings || meetings.length === 0) {
      container.innerHTML = `<p style="font-size:12px; color:var(--crm-gray-500); margin:0; text-align:center;">No upcoming meetings found.<br><small>Connect Google Calendar to sync your meetings.</small></p>`;
      return;
    }

    const html = meetings.slice(0, 5).map(m => {
      const start = m.startTime ? new Date(m.startTime) : null;
      const dateStr = start ? start.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'TBD';
      const outcomeClass = m.outcome === 'COMPLETED' ? 'crm-badge-success' : m.outcome === 'CANCELLED' ? 'crm-badge-warning' : 'crm-badge-neutral';
      const statusIcon = m.status === 'CANCELLED' ? '❌' : m.outcome === 'COMPLETED' ? '✓' : '📅';

      // Build external unknown attendees list (CRM Users are excluded per business rules)
      const unknownAttendeesHtml = (m.unknownAttendees || []).map(a => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:4px 0; border-top:1px solid var(--crm-gray-100);">
          <span style="font-size:11px; color:var(--crm-gray-600);">${escapeHtml(a.displayName || a.email)}</span>
          <button class="crm-btn crm-btn-secondary crm-btn-sm crm-add-attendee-btn"
            data-meeting-id="${m.id}"
            data-attendee-id="${a.id}"
            data-email="${escapeHtml(a.email)}"
            data-name="${escapeHtml(a.displayName || '')}"
            style="font-size:10px; padding:2px 6px;">
            + Add
          </button>
        </div>
      `).join('');

      const meetUrl = m.googleMeetUrl ? `<a href="${escapeHtml(m.googleMeetUrl)}" target="_blank" style="font-size:11px; color:#4285f4;">🎥 Join Meet</a>` : '';

      return `
        <div class="crm-meeting-card" style="border:1px solid var(--crm-gray-200); border-radius:8px; padding:10px; margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:4px;">
            <span style="font-size:13px; font-weight:600; color:var(--crm-gray-800);">${statusIcon} ${escapeHtml(m.title || 'Meeting')}</span>
            <span class="crm-badge ${outcomeClass}" style="font-size:10px;">${m.outcome || m.status}</span>
          </div>
          <div style="font-size:11px; color:var(--crm-gray-500); margin-bottom:4px;">🕐 ${dateStr}</div>
          ${m.location ? `<div style="font-size:11px; color:var(--crm-gray-500); margin-bottom:4px;">📍 ${escapeHtml(m.location)}</div>` : ''}
          ${meetUrl ? `<div style="margin-bottom:4px;">${meetUrl}</div>` : ''}
          ${unknownAttendeesHtml ? `
            <div style="margin-top:6px; padding-top:4px; border-top:1px solid var(--crm-gray-200);">
              <p style="font-size:11px; color:var(--crm-gray-500); margin:0 0 4px; font-weight:600;">External attendees not in CRM:</p>
              ${unknownAttendeesHtml}
            </div>` : ''}
          ${m.outcome !== 'COMPLETED' && m.outcome !== 'CANCELLED' ? `
            <div style="margin-top:6px; display:flex; gap:6px;">
              <button class="crm-btn crm-btn-secondary crm-btn-sm crm-mark-completed-btn"
                data-meeting-id="${m.id}" style="font-size:11px;">✓ Mark Done</button>
            </div>` : ''}
        </div>
      `;
    }).join('');

    container.innerHTML = html;

    // Attach event listeners for "Add as Contact" buttons
    container.querySelectorAll('.crm-add-attendee-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const meetingId = btn.getAttribute('data-meeting-id');
        const attendeeId = btn.getAttribute('data-attendee-id');
        const email = btn.getAttribute('data-email');
        const name = btn.getAttribute('data-name');
        addAttendeeAsContact(meetingId, attendeeId, email, name, btn);
      });
    });

    // Attach event listeners for "Mark Done" buttons
    container.querySelectorAll('.crm-mark-completed-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const meetingId = btn.getAttribute('data-meeting-id');
        markMeetingCompleted(meetingId, btn);
      });
    });
  }

  /**
   * Convert an unknown external attendee to a CRM Contact.
   * Called from the extension sidebar "+ Add" button.
   */
  function addAttendeeAsContact(meetingId, attendeeId, email, displayName, btn) {
    if (!isExtensionValid()) return;
    btn.disabled = true;
    btn.textContent = '...';

    const parsed = parseName(displayName || email);
    try {
      chrome.runtime.sendMessage(
        {
          type: 'ADD_ATTENDEE_AS_CONTACT',
          payload: {
            meetingId,
            attendeeId,
            email,
            firstName: parsed.firstName,
            lastName: parsed.lastName
          }
        },
        (response) => {
          if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) return;
          if (response && response.success) {
            btn.textContent = '✓ Added';
            btn.style.color = 'var(--crm-green-600, #16a34a)';
            showToast(`✓ ${email} added as CRM Contact`);
          } else {
            btn.disabled = false;
            btn.textContent = '+ Add';
            showToast(`⚠ Failed: ${response ? response.error : 'Unknown error'}`);
          }
        }
      );
    } catch (e) {
      btn.disabled = false;
      btn.textContent = '+ Add';
    }
  }

  /**
   * Mark a meeting as COMPLETED from the extension.
   */
  function markMeetingCompleted(meetingId, btn) {
    if (!isExtensionValid()) return;
    btn.disabled = true;
    btn.textContent = '...';

    try {
      chrome.runtime.sendMessage(
        { type: 'UPDATE_MEETING_OUTCOME', payload: { meetingId, outcome: 'COMPLETED' } },
        (response) => {
          if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) return;
          if (response && response.success) {
            btn.textContent = '✓ Done';
            showToast('Meeting marked as completed');
          } else {
            btn.disabled = false;
            btn.textContent = '✓ Mark Done';
            showToast('⚠ Failed to update meeting');
          }
        }
      );
    } catch (e) {
      btn.disabled = false;
      btn.textContent = '✓ Mark Done';
    }
  }

  /**
   * Trigger Calendar sync for the current user.
   */
  function triggerCalendarSync() {
    if (!isExtensionValid()) return;
    showToast('↻ Syncing Google Calendar...');
    try {
      chrome.runtime.sendMessage({ type: 'SYNC_CALENDAR' }, (response) => {
        if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) return;
        showToast(response && response.success ? '✓ Calendar synced!' : '⚠ Sync failed');
      });
    } catch (e) { /* Ignored */ }
  }

  // Start extension script
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

