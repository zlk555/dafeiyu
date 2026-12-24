const puppeteer = require('puppeteer-core');
const path = require('path');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless: true,
    args: ['--allow-file-access-from-files', '--disable-gpu', '--hide-scrollbars']
  });
  const scenes = process.argv.slice(2);
  for (const scene of scenes) {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
    const url = 'file:///D:/ai/fairy/dafeiyu/test/index.html?scene=' + scene;
    await page.goto(url, { waitUntil: 'load' });
    const wait = (scene === 'stream' || scene === 'stream-svg' || scene === 'update') ? 3200 : 1800;
    await new Promise(r => setTimeout(r, wait));
    const info = await page.evaluate(() => ({
      errors: window.__errors || [],
      msgCount: document.querySelectorAll('.msg-row').length,
      hasModal: !!document.querySelector('.modal-scrim'),
      settingsOpen: document.getElementById('settingsPage').classList.contains('show'),
      drawerOpen: document.getElementById('drawer').classList.contains('open'),
      bodyText: document.body.innerText.slice(0, 160)
    }));
    await page.screenshot({ path: path.join(__dirname, '..', 'shots', scene + '.png') });
    console.log('SCENE', scene, JSON.stringify(info));
    if (errors.length) console.log('  BROWSER:', errors.slice(0, 5).join(' || '));
    await page.close();
  }
  await browser.close();
})();
