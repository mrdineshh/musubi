const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  
  // Inject some JS to catch console logs and network errors
  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('response', response => {
    if (response.request().method() === 'DELETE') {
      console.log('DELETE RESPONSE STATUS:', response.status());
    }
  });

  await page.goto('http://localhost:4200/deals');
  
  // Wait for the rows to render
  await new Promise(r => setTimeout(r, 3000));
  
  const rows = await page.$$('.btn-delete');
  console.log('Delete buttons found:', rows.length);
  
  if (rows.length > 0) {
    await rows[0].click();
    await new Promise(r => setTimeout(r, 1000));
    
    await page.click('#confirm-ok-btn');
    await new Promise(r => setTimeout(r, 1000));
    
    const toasts = await page.$$eval('.toast-error', els => els.map(e => e.innerText));
    console.log('Toasts:', toasts);
  }
  
  await browser.close();
})();
