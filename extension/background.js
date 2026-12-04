/**
 * Musubi Chrome Extension - Background Service Worker (Manifest V3)
 * Handles CRM API communications, auth token storage, and message routing.
 */

import './config.js';

const { API_BASE, WEB_BASE } = self.ECONZ_CONFIG;

/** Every open tab of the Musubi web app (matched by exact address, never by guessing from the URL text). */
async function appTabs() {
  try {
    return await chrome.tabs.query({ url: `${WEB_BASE}/*` });
  } catch (e) {
    return [];
  }
}

/** Asks the open Musubi tab(s) to send the current sign-in to the extension (the page holds the live Firebase session). */
async function requestAuthSync() {
  for (const tab of await appTabs()) {
    chrome.tabs.sendMessage(tab.id, { type: 'ECONZ_CRM_REQUEST_AUTH_SYNC' }).catch(() => {});
  }
}

/** Resolves true when a newer sign-in than {@code oldToken} has been saved (by the bridge), false after {@code ms}. */
function waitForNewToken(oldToken, ms) {
  return new Promise((resolve) => {
    const finish = (value) => {
      clearTimeout(timer);
      chrome.storage.onChanged.removeListener(listener);
      resolve(value);
    };
    const listener = (changes, area) => {
      const t = area === 'local' && changes.authToken ? changes.authToken.newValue : null;
      if (t && t !== oldToken) finish(true);
    };
    const timer = setTimeout(() => finish(false), ms);
    chrome.storage.onChanged.addListener(listener);
  });
}

const QUIET_RENEW_GAP_MS = 2 * 60 * 1000;
let lastQuietRenew = 0;

/**
 * Gets a fresh sign-in after the server turned the old one down (it lasts about an hour). An open Musubi tab holds the
 * live session and is asked for it. With no Musubi tab open, Musubi is opened for a few seconds in a background tab (the
 * browser keeps the person signed in there), the new sign-in is taken from it, and the tab is closed. Nothing is stored
 * that could be used to sign in later, and it is never tried more than once in two minutes, nor after the person signed
 * out of the extension on purpose. Resolves true when a new sign-in arrived.
 */
async function renewSignIn(oldToken) {
  const { signedOutEmail } = await chrome.storage.local.get('signedOutEmail');
  if (signedOutEmail) return false;

  if ((await appTabs()).length) {
    const waiting = waitForNewToken(oldToken, 4000);
    await requestAuthSync();
    return waiting;
  }
  if (Date.now() - lastQuietRenew < QUIET_RENEW_GAP_MS) return false;
  lastQuietRenew = Date.now();

  const waiting = waitForNewToken(oldToken, 20000);
  let tab = null;
  try {
    tab = await chrome.tabs.create({ url: `${WEB_BASE}/`, active: false });
    return await waiting;
  } catch (e) {
    return false;
  } finally {
    if (tab && tab.id != null) chrome.tabs.remove(tab.id).catch(() => {});
  }
}

// Initialize extension state
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log('[Musubi] Extension installed/updated.');
  // Older versions let the user store a custom server address / manual token; the server is now fixed.
  chrome.storage.local.remove(['apiBaseUrl', 'backendUrl', 'customBackendUrl', 'jwtToken']);

  // Chrome only injects content scripts into pages opened AFTER the install. If Musubi is already open in a tab,
  // connect it now so the sign-in reaches the extension without anyone having to reload the tab.
  if (details.reason === 'install' || details.reason === 'update') {
    for (const tab of await appTabs()) {
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['config.js', 'crm-bridge.js'] });
      } catch (e) { /* tab not scriptable (discarded, loading): it connects on its next load */ }
    }
  }
});

const ACCESS_FRESH_MS = 5 * 60 * 1000;

/**
 * Whether an administrator has switched the extension on for this person (permission extension.use on the server).
 * The answer is kept in storage as {enabled, at}: it is re-checked at most every few minutes, and when the sign-in
 * has lapsed or the network is down the last known answer stands, so a brief outage never makes the panel vanish.
 */
async function refreshAccess(force) {
  const { extensionAccess } = await chrome.storage.local.get('extensionAccess');
  const known = extensionAccess && typeof extensionAccess.enabled === 'boolean' ? extensionAccess : null;
  if (!force && known && Date.now() - (known.at || 0) < ACCESS_FRESH_MS) return known.enabled;

  const { token } = await getConfig();
  if (!token) return known ? known.enabled : false;

  const res = await apiFetch('/api/v1/email/extension/access', 'GET');
  if (res && res.success && res.data && typeof res.data.enabled === 'boolean') {
    await chrome.storage.local.set({ extensionAccess: { enabled: res.data.enabled, at: Date.now() } });
    return res.data.enabled;
  }
  return known ? known.enabled : false;
}

// Helper to get stored auth token and API URL
async function getConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['authToken', 'currentUser'], (res) => {
      resolve({
        token: res.authToken || null,
        apiBase: API_BASE,
        webBase: WEB_BASE,
        user: res.currentUser || null
      });
    });
  });
}

// Universal API request helper
async function apiFetch(endpoint, method = 'GET', body = null, renewed = false) {
  const { token, apiBase } = await getConfig();

  // Guard: if no auth token is present, short-circuit gracefully without failing network requests
  if (!token) {
    return {
      success: false,
      status: 401,
      error: 'Authentication Required: Please sign in to Musubi.'
    };
  }

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  const options = {
    method,
    headers
  };

  if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
    options.body = JSON.stringify(body);
  }

  const url = `${apiBase}${endpoint}`;
  try {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => null);

    if (!response.ok) {
      if (response.status === 403 && data && data.error && data.error.code === 'EXTENSION_NOT_ENABLED') {
        // Switched off by an administrator: every panel hides itself (see EconzUi.gate).
        chrome.storage.local.set({ extensionAccess: { enabled: false, at: Date.now() } });
      }
      if (response.status === 401) {
        // The sign-in token lasts about an hour. Get a new one and try the same request once more (a 401 means it was
        // turned down before anything was done, so repeating it is safe).
        if (!renewed && await renewSignIn(token)) return apiFetch(endpoint, method, body, true);
      }
      const errMsg = (data && data.error && typeof data.error === 'object' ? data.error.message : null)
                  || (data && data.message)
                  || (data && typeof data.error === 'string' ? data.error : null)
                  || `HTTP error ${response.status}`;
      return { success: false, status: response.status, error: errMsg, data };
    }

    return { success: true, status: response.status, data: data ? (data.data || data) : null };
  } catch (err) {
    console.error(`[Musubi] API request failed to ${url}:`, err);
    return { success: false, status: 0, error: err.message || 'Network connection failed' };
  }
}

// Message Listener for Content Script & Popup actions
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const { type, payload } = request;

  (async () => {
    try {
      switch (type) {
        case 'GET_CONFIG': {
          const config = await getConfig();
          sendResponse({ success: true, data: config });
          break;
        }

        case 'SET_CONFIG': {
          // Only the signed-in session may be written this way (never the server address).
          const allowed = {};
          for (const k of ['authToken', 'currentUser']) {
            if (payload && Object.prototype.hasOwnProperty.call(payload, k)) allowed[k] = payload[k];
          }
          // Signed out here on purpose: an open Musubi tab keeps offering its sign-in, which must not undo that. The hold
          // ends when that person signs out of Musubi too, another person signs in there, or Sign In is pressed here.
          const { signedOutEmail } = await chrome.storage.local.get('signedOutEmail');
          if (signedOutEmail) {
            if (allowed.authToken && allowed.currentUser && allowed.currentUser.email === signedOutEmail) {
              sendResponse({ success: true, ignored: true });
              break;
            }
            await chrome.storage.local.remove('signedOutEmail');
          }
          await chrome.storage.local.set(allowed);
          // Signed out: the remembered "switched on" belonged to that person.
          if (allowed.authToken === '') await chrome.storage.local.remove('extensionAccess');
          sendResponse({ success: true });
          // A new sign-in may be a different person: ask the server who is selected (fresh answer, not the cached one).
          if (allowed.authToken) refreshAccess(true).catch(() => {});
          break;
        }

        case 'GET_ACCESS': {
          sendResponse({ success: true, data: { enabled: await refreshAccess(!!(payload && payload.force)) } });
          break;
        }

        case 'REQUEST_AUTH_SYNC': {
          await requestAuthSync();
          sendResponse({ success: true });
          break;
        }

        case 'RESOLVE_CONTEXT': {
          // POST /api/v1/email/extension/resolve — read-only CRM lookup, no side effects
          const res = await apiFetch('/api/v1/email/extension/resolve', 'POST', {
            senderEmail: payload.senderEmail,
            gmailMessageId: payload.gmailMessageId,
            gmailThreadId: payload.gmailThreadId,
            participantEmails: payload.participantEmails || []
          });
          sendResponse(res);
          break;
        }

        case 'AUTO_SYNC': {
          // V3.1 correction #1 — POST /api/v1/email/extension/auto-sync
          // Called automatically when a Gmail thread is opened for a known Contact.
          const res = await apiFetch('/api/v1/email/extension/auto-sync', 'POST', payload);
          sendResponse(res);
          break;
        }

        case 'STORE_THREAD': {
          // POST /api/v1/email/extension/store
          const res = await apiFetch('/api/v1/email/extension/store', 'POST', payload);
          sendResponse(res);
          break;
        }

        // V3.1 correction #6: LOOP_IN_OWNER removed — owner routing not performed by extension.
        // The email is automatically synchronized regardless of who owns the Contact.

        case 'GET_STATUS': {
          // GET /api/v1/email/extension/status?gmailThreadId=...
          const res = await apiFetch(`/api/v1/email/extension/status?gmailThreadId=${encodeURIComponent(payload.gmailThreadId)}`, 'GET');
          sendResponse(res);
          break;
        }

        case 'ADD_CONTACT':
        case 'CREATE_CONTACT': {
          // POST /api/v1/email/extension/create-contact
          const res = await apiFetch('/api/v1/email/extension/create-contact', 'POST', payload);
          sendResponse(res);
          break;
        }

        case 'GET_CALENDAR_EVENT_CONTEXT': {
          // GET /api/v1/integrations/google/calendar/context
          const params = new URLSearchParams();
          if (payload.eventId) params.append('eventId', payload.eventId);
          if (payload.title) params.append('title', payload.title);
          if (payload.calendarId) params.append('calendarId', payload.calendarId);
          if (payload.organizerEmail) params.append('organizerEmail', payload.organizerEmail);
          if (Array.isArray(payload.attendeeEmails)) {
            payload.attendeeEmails.forEach(e => {
              if (e) params.append('attendeeEmails', e);
            });
          }
          const res = await apiFetch(`/api/v1/integrations/google/calendar/context?${params.toString()}`, 'GET');
          sendResponse(res);
          break;
        }

        case 'GET_CURRENT_USER': {
          const config = await getConfig();
          if (config.user && config.user.email) {
            sendResponse({ success: true, data: config.user });
            break;
          }
          const res = await apiFetch('/api/v1/users/me', 'GET');
          if (res && res.success && res.data) {
            await chrome.storage.local.set({ currentUser: res.data });
            sendResponse({ success: true, data: res.data });
          } else {
            sendResponse({ success: false });
          }
          break;
        }

        case 'TEST_CONNECTION': {
          // Test auth / ping by querying status or user profile
          const { token, user } = await getConfig();
          if (!token) {
            sendResponse({ success: false, signedOut: true, error: 'Not signed in yet. Use the button below to sign in.' });
            return;
          }
          const res = await apiFetch('/api/v1/users/me', 'GET');
          if (res && res.success && res.data) {
            // Testing only reads: the signed-in person is saved by the web app, and here only if nothing is saved yet.
            if (!user || !user.email) await chrome.storage.local.set({ currentUser: res.data });
            sendResponse({ success: true, role: res.data.role, message: `Connected to Musubi as ${res.data.name || res.data.email}` });
            break;
          }
          if (res.status === 401 || res.status === 403) {
            // The server's own words say why (not an Econz account, deactivated...); the token wording does not help anyone.
            const why = res.error && !/token|authorization|HTTP error/i.test(res.error)
              ? res.error : 'Your sign-in has expired. Open Musubi and sign in again.';
            sendResponse({ success: false, error: why });
          } else if (res.status === 0) {
            sendResponse({ success: false, error: 'Cannot reach Musubi. Check your internet connection and try again.' });
          } else {
            sendResponse({ success: false, error: res.error || 'Connection failed' });
          }
          break;
        }

        case 'OPEN_LOGIN': {
          await chrome.storage.local.remove('signedOutEmail');
          requestAuthSync();   // an already signed-in Musubi tab connects straight away
          const config = await getConfig();
          const targetUrl = config.webBase || WEB_BASE;
          chrome.tabs.create({ url: targetUrl });
          sendResponse({ success: true, url: targetUrl });
          break;
        }

        case 'LOGOUT': {
          const { user } = await getConfig();
          if (user && user.email) await chrome.storage.local.set({ signedOutEmail: user.email });
          await chrome.storage.local.set({ authToken: '', currentUser: null });
          await chrome.storage.local.remove('extensionAccess');
          sendResponse({ success: true });
          break;
        }

        // ─── MEETINGS ─────────────────────────────────────────────────────────

        /**
         * Fetch meetings linked to a CRM Contact.
         * Returns: list of MeetingResponse (with unknownAttendees populated).
         * CRM Users are excluded server-side from the unknownAttendees list.
         */
        case 'FETCH_MEETINGS_FOR_CONTACT': {
          // GET /api/v1/meetings/by-contact/{contactId}
          const res = await apiFetch(
            `/api/v1/meetings/by-contact/${encodeURIComponent(payload.contactId)}`,
            'GET'
          );
          sendResponse(res);
          break;
        }

        /**
         * Convert an unknown external meeting attendee to a CRM Contact.
         * Extension "Add" button → POST /api/v1/meetings/{meetingId}/attendees/{attendeeId}/contact
         */
        case 'ADD_ATTENDEE_AS_CONTACT': {
          const res = await apiFetch(
            `/api/v1/meetings/${encodeURIComponent(payload.meetingId)}/attendees/${encodeURIComponent(payload.attendeeId)}/contact`,
            'POST',
            {
              firstName: payload.firstName,
              lastName: payload.lastName,
              email: payload.email,
              companyId: payload.companyId || undefined,
              companyName: payload.companyName || undefined,
              companyDomain: payload.companyDomain || undefined,
              jobTitle: payload.jobTitle || undefined
            }
          );
          sendResponse(res);
          break;
        }

        /**
         * Update the CRM outcome of a meeting (e.g. COMPLETED, NO_SHOW).
         * Does NOT push the change to Google Calendar.
         * PATCH /api/v1/meetings/{meetingId}/outcome
         */
        case 'UPDATE_MEETING_OUTCOME': {
          const res = await apiFetch(
            `/api/v1/meetings/${encodeURIComponent(payload.meetingId)}/outcome`,
            'PATCH',
            { outcome: payload.outcome }
          );
          sendResponse(res);
          break;
        }

        /**
         * Trigger an incremental Google Calendar sync for the current user.
         * POST /api/v1/integrations/google/calendar/sync
         */
        case 'SYNC_CALENDAR': {
          const res = await apiFetch('/api/v1/integrations/google/calendar/sync', 'POST');
          sendResponse(res);
          break;
        }

        /**
         * Ask the server to pull ONE event from the user's own Google Calendar (after a Contact was added from
         * the open event). The extension never uploads event data: the server's own sync is the only way events
         * enter the CRM.
         * POST /api/v1/integrations/google/calendar/sync-event
         */
        case 'SYNC_CALENDAR_EVENT': {
          const res = await apiFetch('/api/v1/integrations/google/calendar/sync-event', 'POST', {
            eventId: payload.eventId,
            calendarId: payload.calendarId || 'primary',
            title: payload.title,
            organizerEmail: payload.organizerEmail,
            attendeeEmails: payload.attendeeEmails || []
          });
          sendResponse(res);
          break;
        }

        // ─── COMPANY ─────────────────────────────────────────────────────────

        /**
         * Search CRM Companies by name/domain.
         * GET /api/v1/companies?search=q&size=20
         */
        case 'SEARCH_COMPANIES': {
          const q = encodeURIComponent((payload.query || '').trim());
          const res = await apiFetch(`/api/v1/companies?search=${q}&size=20`, 'GET');
          sendResponse(res);
          break;
        }

        /**
         * Find a CRM Company that matches an email domain.
         * GET /api/v1/companies/by-domain?domain=acme.com
         */
        case 'DOMAIN_MATCH_COMPANY': {
          const d = encodeURIComponent((payload.domain || '').trim());
          const res = await apiFetch(`/api/v1/companies/by-domain?domain=${d}`, 'GET');
          sendResponse(res);
          break;
        }

        /**
         * Create a new CRM Company (used when user chooses "+ Create Company" in extension).
         * POST /api/v1/companies
         */
        case 'CREATE_COMPANY': {
          const res = await apiFetch('/api/v1/companies', 'POST', {
            companyName: payload.companyName,
            domain: payload.domain || undefined
          });
          sendResponse(res);
          break;
        }

        default:
          sendResponse({ success: false, error: `Unknown action type: ${type}` });
      }
    } catch (e) {
      console.error('[Musubi] Background message error:', e);
      sendResponse({ success: false, error: e.message });
    }
  })();

  return true; // Keep message channel open for asynchronous sendResponse
});
