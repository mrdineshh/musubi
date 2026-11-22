/**
 * Musubi extension - the ONE place that names the servers.
 * Loaded before the other scripts (manifest content_scripts / import in background.js / popup.html).
 *
 * WEB_BASE: the web app (https://musubi.econz.ai). The extension opens it for sign-in and listens to it for the session.
 * API_BASE: the backend the extension calls. It is not behind the custom domain; it keeps its Cloud Run address.
 *
 * To move either one: change the value here AND the matching entries in manifest.json (host_permissions, and the
 * crm-bridge.js "matches" for WEB_BASE). Chrome asks existing users to approve new hosts, so do this before sharing.
 */
self.ECONZ_CONFIG = Object.freeze({
  API_BASE: 'https://econz-crm-backend-399149856825.asia-south1.run.app',
  WEB_BASE: 'https://musubi.econz.ai'
});
