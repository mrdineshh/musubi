/**
 * Production environment configuration.
 *
 * IMPORTANT: After deploying the backend to Cloud Run, replace the apiBaseUrl
 * value below with the actual backend Cloud Run URL:
 *   https://econz-crm-backend-[HASH]-as.a.run.app/api/v1
 *
 * The Firebase config values are identical to development — same Firebase project
 * (testing-pardhesh). Firebase Web API keys are public client identifiers and are
 * safe to include in source code. Restrict the key to your domain in GCP Console.
 */
export const environment = {
  production: true,
  firebase: {
    apiKey: 'AIzaSyBFpvo9wYspQMWf74sYutvYw7uRmRXuJ4w',
    // our own address: nginx passes /__/auth/ through to Firebase (see nginx.conf)
    authDomain: 'musubi.econz.ai',
    projectId: 'testing-pardhesh',
    storageBucket: 'testing-pardhesh.firebasestorage.app',
    messagingSenderId: '399149856825',
    appId: '1:399149856825:web:708b41f5fcf6d1438e35e8',
  },
  // Replace with your actual Cloud Run backend URL after first deploy.
  // Example: 'https://econz-crm-backend-xxxx-as.a.run.app/api/v1'
  apiBaseUrl: 'https://econz-crm-backend-399149856825.asia-south1.run.app/api/v1',
};
