/**
 * Musubi Extension Popup Script
 */

document.addEventListener('DOMContentLoaded', () => {
  // The version always comes from the manifest, so it can never be out of date.
  const version = 'v' + chrome.runtime.getManifest().version;
  document.querySelectorAll('[data-version]').forEach((el) => { el.textContent = version; });

  const btnTest = document.getElementById('btn-test-conn');
  const btnLoginCrm = document.getElementById('btn-login-crm');
  const btnOpenDashboard = document.getElementById('btn-open-dashboard');
  const btnLogout = document.getElementById('btn-logout');

  const statusDot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const userProfileCard = document.getElementById('user-profile-card');
  const signinCard = document.getElementById('signin-card');
  const userAvatar = document.getElementById('user-avatar');
  const userDisplayName = document.getElementById('user-display-name');
  const userDisplayEmail = document.getElementById('user-display-email');
  const toast = document.getElementById('toast');

  const RETEST_PAUSE_MS = 10000;
  let testing = false;
  let connected = false;
  let lastTestAt = 0;

  // Draws who is signed in; the connection is only tested when asked to (opening, the Test button, a sign-in or out).
  function loadAndRender(andTest) {
    chrome.runtime.sendMessage({ type: 'GET_CONFIG' }, (res) => {
      if (!res || !res.success) return;
      const config = res.data;

      renderAuthState(config.token, config.user);
      if (andTest) testConnection();
    });
  }

  function renderAuthState(token, user) {
    if (token) {
      signinCard.style.display = 'none';
      userProfileCard.style.display = 'flex';

      const email = user?.email || 'Logged in User';
      const name = user?.displayName || email.split('@')[0];
      userDisplayName.textContent = name;
      userDisplayEmail.textContent = email;

      if (user?.photoURL) {
        userAvatar.style.backgroundImage = `url(${user.photoURL})`;
        userAvatar.textContent = '';
      } else {
        userAvatar.style.backgroundImage = 'none';
        userAvatar.textContent = (name || email).charAt(0).toUpperCase();
      }
    } else {
      userProfileCard.style.display = 'none';
      signinCard.style.display = 'flex';
    }
  }

  // Quick Sign In Button
  btnLoginCrm?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_LOGIN' }, () => {
      showToast('Opening CRM Login in new tab...');
    });
  });

  // Open Dashboard Button
  btnOpenDashboard?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_LOGIN' });
  });

  // Logout Button
  btnLogout?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'LOGOUT' }, () => {
      showToast('Signed out from extension.');
    });
  });

  // Test Connection
  btnTest.addEventListener('click', () => {
    testConnection();
  });

  function showStatus(kind, text) {
    statusDot.className = kind ? `status-dot ${kind}` : 'status-dot';
    statusText.textContent = text;
  }

  function finishTest(ok, kind, text) {
    testing = false;
    connected = ok;
    showStatus(kind, text);
  }

  function testConnection() {
    if (testing) return;
    testing = true;
    lastTestAt = Date.now();
    showStatus('', 'Testing connection...');

    chrome.runtime.sendMessage({ type: 'TEST_CONNECTION' }, (res) => {
      if (!res || !res.success) {
        // not being signed in is where everyone starts, not a fault: no red dot for it
        finishTest(false, res && res.signedOut ? '' : 'error', res ? (res.error || 'Connection failed') : 'Connection failed');
        return;
      }
      // The panels in Gmail and Calendar only show for people an administrator has selected. Ask the server now (not
      // the remembered answer), so a switch that was just turned on is seen at once. One message, shown once.
      chrome.runtime.sendMessage({ type: 'GET_ACCESS', payload: { force: true } }, (a) => {
        const off = a && a.success && a.data && a.data.enabled === false;
        const waiting = res.role === 'NO_ROLE';
        finishTest(true, 'connected', waiting
          ? 'Signed in with view-only access. An administrator needs to give you a role and switch on the extension.'
          : off
            ? 'Connected, but the extension is not switched on for your account. Ask an administrator.'
            : 'Connected to Musubi');
      });
    });
  }

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
    }, 2500);
  }

  // React in real-time if auth changes in background/storage
  // A test must never be the reason for the next test: saved user details only redraw the card, and a renewed token
  // is tested again only if we were not connected (and not more often than every few seconds).
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(changes.authToken || changes.currentUser)) return;
    const token = changes.authToken;
    const signedInOrOut = !!token && !!token.oldValue !== !!token.newValue;
    const retry = !!token && !!token.newValue && !connected && Date.now() - lastTestAt > RETEST_PAUSE_MS;
    loadAndRender(signedInOrOut || retry);
  });

  // Initialize
  loadAndRender(true);
});
