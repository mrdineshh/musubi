/**
 * Econz CRM Chrome Extension - Background Service Worker (Manifest V3)
 * Handles CRM API communications, auth token storage, and message routing.
 */

const DEFAULT_API_BASE = 'https://econz-crm-backend-399149856825.asia-south1.run.app';
const DEFAULT_WEB_BASE = 'https://econz-crm-frontend-399149856825.asia-south1.run.app';

// Helper to determine the frontend web app URL based on configured API base
function getWebBaseUrl(apiBase) {
  if (!apiBase || apiBase.includes('localhost') || apiBase.includes('127.0.0.1')) {
    return 'http://localhost:4200';
  }
  return DEFAULT_WEB_BASE;
}

// Initialize extension state
chrome.runtime.onInstalled.addListener(() => {
  console.log('[Econz CRM] Extension installed/updated.');
  chrome.storage.local.get(['apiBaseUrl'], (result) => {
    if (!result.apiBaseUrl) {
      chrome.storage.local.set({ apiBaseUrl: DEFAULT_API_BASE });
    }
  });
});

// Helper to get stored auth token and API URL
async function getConfig() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['authToken', 'googleAccessToken', 'apiBaseUrl', 'currentUser'], (res) => {
      let apiBase = res.apiBaseUrl || DEFAULT_API_BASE;
      resolve({
        token: res.authToken || null,
        googleAccessToken: res.googleAccessToken || null,
        apiBase: apiBase,
        webBase: getWebBaseUrl(apiBase),
        user: res.currentUser || null
      });
    });
  });
}

// Universal API request helper
async function apiFetch(endpoint, method = 'GET', body = null) {
  const { token, googleAccessToken, apiBase } = await getConfig();

  // Guard: if no auth token is present, short-circuit gracefully without failing network requests
  if (!token) {
    return {
      success: false,
      status: 401,
      error: 'Authentication Required: Please sign in to Econz CRM.'
    };
  }

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  if (googleAccessToken) {
    headers['Google-Access-Token'] = googleAccessToken;
  }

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
      if (response.status === 401) {
        try {
          chrome.tabs.query({}, (tabs) => {
            if (tabs) {
              tabs.forEach(tab => {
                if (tab.url && (tab.url.includes('localhost') || tab.url.includes('run.app') || tab.url.includes('econz'))) {
                  chrome.tabs.sendMessage(tab.id, { type: 'ECONZ_CRM_REQUEST_AUTH_SYNC' }).catch(() => {});
                }
              });
            }
          });
        } catch (e) {}
      }
      const errMsg = (data && data.error && typeof data.error === 'object' ? data.error.message : null)
                  || (data && data.message)
                  || (data && typeof data.error === 'string' ? data.error : null)
                  || `HTTP error ${response.status}`;
      return { success: false, status: response.status, error: errMsg, data };
    }

    return { success: true, status: response.status, data: data ? (data.data || data) : null };
  } catch (err) {
    console.error(`[Econz CRM] API request failed to ${url}:`, err);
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
          await chrome.storage.local.set(payload);
          sendResponse({ success: true });
          break;
        }

        case 'REQUEST_AUTH_SYNC': {
          try {
            chrome.tabs.query({}, (tabs) => {
              if (tabs) {
                tabs.forEach(tab => {
                  if (tab.url && (tab.url.includes('localhost') || tab.url.includes('run.app') || tab.url.includes('econz'))) {
                    chrome.tabs.sendMessage(tab.id, { type: 'ECONZ_CRM_REQUEST_AUTH_SYNC' }).catch(() => {});
                  }
                });
              }
            });
            sendResponse({ success: true });
          } catch (e) {
            sendResponse({ success: false, error: e.message });
          }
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

        case 'SETUP_GMAIL_WATCH': {
          // POST /api/v1/gmail/watch — activates Gmail push notifications for automatic email tracking
          const res = await apiFetch('/api/v1/gmail/watch', 'POST', {
            googleAccessToken: payload.googleAccessToken
          });
          sendResponse(res);
          break;
        }

        case 'GET_GMAIL_WATCH_STATUS': {
          // GET /api/v1/gmail/watch — check if watch is active for current user
          const res = await apiFetch('/api/v1/gmail/watch', 'GET');
          sendResponse(res);
          break;
        }

        case 'REFRESH_MESSAGE_STUBS': {
          // POST /api/v1/email/extension/refresh-stubs — fetch full content for extension-created message stubs
          const res = await apiFetch('/api/v1/email/extension/refresh-stubs', 'POST', {
            googleAccessToken: payload.googleAccessToken
          });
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
          const { token } = await getConfig();
          if (!token) {
            sendResponse({ success: false, error: 'No Auth Token set. Please login or paste your Firebase/CRM JWT token.' });
            return;
          }
          const res = await apiFetch('/api/v1/users/me', 'GET');
          if (res && res.success && res.data) {
            await chrome.storage.local.set({ currentUser: res.data });
            sendResponse({ success: true, message: `Connected to CRM as ${res.data.displayName || res.data.email}` });
            break;
          }
          if (res.status === 401 || res.status === 403) {
            sendResponse({ success: false, error: 'Authentication failed (401/403). Invalid or expired token.' });
          } else if (res.status === 0) {
            sendResponse({ success: false, error: 'Cannot connect to CRM server. Make sure the server is running.' });
          } else {
            sendResponse({ success: false, error: res.error || 'Connection failed' });
          }
          break;
        }

        case 'OPEN_LOGIN': {
          const config = await getConfig();
          const targetUrl = config.webBase || DEFAULT_WEB_BASE;
          chrome.tabs.create({ url: targetUrl });
          sendResponse({ success: true, url: targetUrl });
          break;
        }

        case 'LOGOUT': {
          await chrome.storage.local.set({ authToken: '', currentUser: null });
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
         * Directly upsert / log a Google Calendar event into Econz CRM.
         * POST /api/v1/integrations/google/calendar/upsert-event
         */
        case 'UPSERT_CALENDAR_EVENT': {
          const res = await apiFetch('/api/v1/integrations/google/calendar/upsert-event', 'POST', payload);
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
      console.error('[Econz CRM] Background message error:', e);
      sendResponse({ success: false, error: e.message });
    }
  })();

  return true; // Keep message channel open for asynchronous sendResponse
});
