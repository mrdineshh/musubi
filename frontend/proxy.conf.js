// Local development: `npm start` serves the app on http://localhost:4200 and sends /api to the LIVE backend (same data as
// musubi.econz.ai). The browser's Origin/Referer are dropped on the way so the backend's CORS list does not need localhost.
// To run against a backend on this machine instead: `npm run start:local` (uses proxy.local.json, port 8080).
const target = process.env.API_TARGET || 'https://econz-crm-backend-xeuhfncoxa-el.a.run.app';
module.exports = {
  '/api': {
    target,
    secure: true,
    changeOrigin: true,
    onProxyReq: (proxyReq) => { proxyReq.removeHeader('origin'); proxyReq.removeHeader('referer'); },
  },
};
