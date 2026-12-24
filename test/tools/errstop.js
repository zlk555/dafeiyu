const puppeteer = require('puppeteer-core');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--allow-file-access-from-files','--disable-gpu','--hide-scrollbars'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('file:///D:/ai/fairy/dafeiyu/test/index.html?scene=empty', { waitUntil: 'load' });
  await sleep(500);
  // --- error path
  await page.type('#input', '测试错误');
  await page.click('#btnSend');
  await sleep(120);
  await page.evaluate(() => { window.__onStream(window.__mock.lastReqId, 'http_error', JSON.stringify({ status: 401, message: 'Invalid API key' })); });
  await sleep(250);
  const err1 = await page.evaluate(() => ({
    errBox: (document.querySelector('.err-box') || {}).innerText || '',
    retry: !!document.querySelector('[data-act="retry"]'),
    sendLabel: document.getElementById('btnSend').getAttribute('aria-label'),
    msgCount: document.querySelectorAll('.msg-row').length,
    errors: window.__errors || []
  }));
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', 'flow-error.png') });
  // retry then stop quickly
  await page.click('[data-act="retry"]');
  await sleep(180);
  const beforeStop = await page.evaluate(() => document.getElementById('btnSend').getAttribute('aria-label'));
  await page.click('#btnSend');
  await sleep(350);
  const err2 = await page.evaluate(() => ({
    sendLabel: document.getElementById('btnSend').getAttribute('aria-label'),
    typing: !!document.querySelector('.typing'),
    errBox: (document.querySelector('.err-box') || {}).innerText || '',
    think: (document.querySelector('.think-head span') || {}).textContent || '',
    msgs: document.querySelectorAll('.msg-row').length,
    errors: window.__errors || []
  }));
  await page.screenshot({ path: path.join(__dirname, '..', 'shots', 'flow-stopped.png') });
  console.log(JSON.stringify({ err1, beforeStop, err2, pageErrors: errs }, null, 1));
  await browser.close();
})();
