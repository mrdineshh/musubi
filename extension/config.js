/**
 * Econz CRM extension - the ONE place that names the CRM servers.
 * Loaded before the other scripts (manifest content_scripts / import in background.js / popup.html).
 * To point at a custom domain later: change these two values and the matching host_permissions in manifest.json.
 */
self.ECONZ_CONFIG = Object.freeze({
  API_BASE: 'https://econz-crm-backend-399149856825.asia-south1.run.app',
  WEB_BASE: 'https://econz-crm-frontend-399149856825.asia-south1.run.app'
});
