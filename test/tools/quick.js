const puppeteer = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--allow-file-access-from-files','--disable-gpu'] });
  // onboarding foot textContent
  let page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.goto('file:///D:/ai/fairy/dafeiyu/test/index.html?scene=onboard', { waitUntil: 'load' });
  await sleep(500);
  await page.type('#onboardKey', 'sk-test-abcdef123456');
  await page.click('[data-act="onboard-save"]');
  await sleep(300);
  const a = await page.evaluate(() => ({ foot: document.getElementById('drawerFoot').textContent, modal: !!document.querySelector('.modal-scrim'), toast: document.getElementById('toast').textContent }));
  await page.close();
  // settings test connection
  page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.goto('file:///D:/ai/fairy/dafeiyu/test/index.html?scene=settings', { waitUntil: 'load' });
  await sleep(500);
  await page.click('[data-act="test-key"]');
  await sleep(600);
  const b = await page.evaluate(() => ({ latency: document.getElementById('settingsLatency').textContent, status: document.querySelector('.card .status-ok, .card .status-bad').textContent, errors: window.__errors }));
  await page.close();
  // wrapped storage loads
  page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await page.goto('file:///D:/ai/fairy/dafeiyu/test/index.html?scene=wrapped', { waitUntil: 'load' });
  await sleep(600);
  const c = await page.evaluate(() => ({ msgCount: document.querySelectorAll('.msg-row').length, convCount: document.querySelectorAll('.convo').length, errors: window.__errors }));
  await page.close();
  console.log(JSON.stringify({ onboard: a, testKey: b, wrapped: c }, null, 1));
  await browser.close();
})();
