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

  // Load existing config & render
  function loadAndRender() {
    chrome.runtime.sendMessage({ type: 'GET_CONFIG' }, (res) => {
      if (!res || !res.success) return;
      const config = res.data;

      renderAuthState(config.token, config.user);
      testConnection();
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
      loadAndRender();
    });
  });

  // Test Connection
  btnTest.addEventListener('click', () => {
    testConnection();
  });

  function testConnection() {
    statusDot.className = 'status-dot';
    statusText.textContent = 'Testing connection...';

    chrome.runtime.sendMessage({ type: 'TEST_CONNECTION' }, (res) => {
      if (res && res.success) {
        statusDot.className = 'status-dot connected';
        statusText.textContent = 'Connected to CRM';
        // The panels in Gmail and Calendar only show for people an administrator has selected.
        chrome.runtime.sendMessage({ type: 'GET_ACCESS' }, (a) => {
          if (a && a.success && a.data && a.data.enabled === false) {
            statusText.textContent = 'Connected, but the extension is not switched on for your account. Ask an administrator.';
          }
        });
      } else {
        statusDot.className = 'status-dot error';
        statusText.textContent = res ? (res.error || 'Connection failed') : 'Connection failed';
      }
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
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.authToken || changes.currentUser)) {
      loadAndRender();
    }
  });

  // Initialize
  loadAndRender();
});
