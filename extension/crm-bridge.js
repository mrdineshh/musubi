/**
 * Econz CRM - Web Application Session Bridge (Content Script)
 *
 * Injected into the Econz CRM web application (localhost and Cloud Run domains).
 * Listens for auth state changes from Angular AuthService and synchronizes
 * the Firebase ID token & user profile directly to the Chrome Extension.
 */

(function () {
  'use strict';

  console.log('[Econz CRM Bridge] Initialized on CRM web application.');

  function isExtensionValid() {
    return typeof chrome !== 'undefined' && chrome.runtime && !!chrome.runtime.id;
  }

  // Listen for broadcast auth events from Angular AuthService
  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data) return;

    if (event.data.type === 'ECONZ_CRM_AUTH_SYNC') {
      if (!isExtensionValid()) return;

      const { token, user } = event.data;
      const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const apiBaseUrl = isLocal ? 'http://localhost:8080' : 'https://econz-crm-backend-399149856825.asia-south1.run.app';

      try {
        if (token) {
          chrome.runtime.sendMessage({
            type: 'SET_CONFIG',
            payload: {
              authToken: token,
              apiBaseUrl: apiBaseUrl,
              googleAccessToken: event.data.googleAccessToken || null,
              currentUser: user
            }
          }, (response) => {
            if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) {
              // Extension reloaded or disconnected
              return;
            }
            console.log('[Econz CRM Bridge] Synchronized active session to Chrome Extension:', user?.email, 'API:', apiBaseUrl);
          });
        } else {
          // User logged out
          chrome.runtime.sendMessage({
            type: 'SET_CONFIG',
            payload: {
              authToken: '',
              googleAccessToken: null,
              currentUser: null
            }
          }, () => {
            if (typeof chrome === 'undefined' || !chrome.runtime || chrome.runtime.lastError) return;
            console.log('[Econz CRM Bridge] Cleared session in Chrome Extension.');
          });
        }
      } catch (e) {
        // Extension context was invalidated/reloaded
      }
    }
  });

  // Periodically request auth state on page load in case Angular initialized before content script
  function pingForAuth() {
    if (isExtensionValid()) {
      window.postMessage({ type: 'ECONZ_CRM_REQUEST_AUTH_SYNC' }, '*');
    }
  }

  // Listen for on-demand auth sync requests from extension background / calendar content script
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'ECONZ_CRM_REQUEST_AUTH_SYNC') {
        pingForAuth();
      }
    });
  }

  setTimeout(pingForAuth, 500);
  setTimeout(pingForAuth, 1500);
  setTimeout(pingForAuth, 3000);
})();
