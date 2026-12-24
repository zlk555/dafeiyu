const puppeteer = require('puppeteer-core');
const path = require('path');

const BASE = 'file:///D:/ai/fairy/dafeiyu/test/index.html?scene=';
const SHOTS = path.join(__dirname, '..', 'shots');

async function openScene(browser, scene) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
  await page.goto(BASE + scene, { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 700));
  page.__errors = errors;
  return page;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless: true,
    args: ['--allow-file-access-from-files', '--disable-gpu', '--hide-scrollbars']
  });

  // ---- 1. onboarding: empty error, then save key ----
  {
    const page = await openScene(browser, 'onboard');
    await page.click('[data-act="onboard-save"]');
    await sleep(100);
    const errText = await page.$eval('#onboardStatus', el => el.textContent);
    await page.type('#onboardKey', 'sk-test-1234567890abcdef');
    await page.click('[data-act="onboard-save"]');
    await sleep(300);
    const info = await page.evaluate(() => ({
      modal: !!document.querySelector('.modal-scrim'),
      foot: document.getElementById('drawerFoot').innerText.replace(/\n/g, ' | '),
      errors: window.__errors || []
    }));
    console.log('TEST onboard', JSON.stringify({ emptyError: errText, ...info, browserErrors: page.__errors }));
    await page.screenshot({ path: path.join(SHOTS, 'flow-onboard-saved.png') });
    await page.close();
  }

  // ---- 2. empty -> send -> stream -> second send (history) ----
  {
    const page = await openScene(browser, 'empty');
    await page.type('#input', '介绍一下 DeepSeek 的联网搜索能力');
    await page.click('#btnSend');
    await sleep(2600);
    const first = await page.evaluate(() => {
      const p = window.__lastPayload || {};
      return {
        msgCount: document.querySelectorAll('.msg-row').length,
        actionBtns: document.querySelectorAll('.actions .act-btn').length,
        errorBoxes: document.querySelectorAll('.err-box').length,
        payload: {
          model: p.model, stream: p.stream, thinking: p.thinking, output_config: p.output_config,
          tools: p.tools, title: p.title, max_tokens: p.max_tokens,
          roles: (p.messages || []).map(m => m.role),
          systemHasDate: /当前日期：\d{4}-\d{2}-\d{2}/.test(p.system || ''),
          lastUser: p.messages && p.messages[p.messages.length - 1]
        },
        errors: window.__errors || []
      };
    });
    await page.type('#input', '继续');
    await page.click('#btnSend');
    await sleep(2600);
    const second = await page.evaluate(() => {
      const p = window.__payloads[window.__payloads.length - 1] || {};
      const roles = (p.messages || []).map(m => m.role);
      const lastAssistant = (p.messages || []).filter(m => m.role === 'assistant').pop() || {};
      return {
        roles: roles,
        assistantTypes: (lastAssistant.content || []).map(b => b.type),
        assistantNonEmpty: (lastAssistant.content || []).map(b => ({ t: b.type, len: (b.text || b.thinking || '').length, cites: (b.citations || []).length, kind: b.kind || '' })),
        msgCount: document.querySelectorAll('.msg-row').length
      };
    });
    console.log('TEST send', JSON.stringify({ first, second, browserErrors: page.__errors }, null, 1));
    await page.screenshot({ path: path.join(SHOTS, 'flow-chat-after-send.png') });
    await page.close();
  }

  // ---- 3. svg save / copy / toggle ----
  {
    const page = await openScene(browser, 'svg');
    await page.click('[data-act="save-svg"]');
    await sleep(400);
    const res1 = await page.evaluate(() => ({ saved: window.__mock && window.__mock.savedImage, errors: window.__errors || [] }));
    await page.click('[data-act="toggle-svg-code"]');
    const res2 = await page.evaluate(() => {
      const pre = document.querySelector('.svg-code');
      return { codeVisible: !pre.hasAttribute('hidden'), btnText: document.querySelector('[data-act="toggle-svg-code"]').textContent };
    });
    await page.click('[data-act="copy-msg"]');
    const res3 = await page.evaluate(() => ({ copied: (window.__mock && window.__mock.copied || '').slice(0, 40) }));
    console.log('TEST svg', JSON.stringify({ ...res1, ...res2, ...res3, browserErrors: page.__errors }));
    await page.close();
  }

  // ---- 4. image attach in pro mode forces flash + image_ref payload ----
  {
    const page = await openScene(browser, 'pro');
    await page.keyboard.press('Escape');
    // close model sheet
    await page.evaluate(() => { const m = document.querySelector('.modal-scrim'); if (m) m.click(); });
    await sleep(200);
    await page.click('#btnAttach');
    await sleep(400);
    const att = await page.evaluate(() => ({ attachVisible: !document.getElementById('attachRow').hidden, hint: document.getElementById('compatHint').hidden ? '' : document.getElementById('compatHint').textContent }));
    await page.type('#input', '这张图说明了什么？');
    await page.click('#btnSend');
    await sleep(400);
    const payloadInfo = await page.evaluate(() => {
      const p = window.__lastPayload || {};
      const last = (p.messages || [])[(p.messages || []).length - 1] || {};
      return { model: p.model, content: (last.content || []).map(b => b.type === 'image_ref' ? { type: b.type, imageId: b.imageId } : b), tools: (p.tools || []).map(t => t.type) };
    });
    await page.screenshot({ path: path.join(SHOTS, 'flow-pro-image.png') });
    console.log('TEST pro-image', JSON.stringify({ ...att, ...payloadInfo, browserErrors: page.__errors }));
    await page.close();
  }

  // ---- 5. update flow ----
  {
    const page = await openScene(browser, 'update');
    await sleep(900);
    const before = await page.evaluate(() => ({ modal: !!document.querySelector('.modal-scrim'), title: (document.querySelector('.modal-title') || {}).textContent || '' }));
    if (before.modal) {
      await page.click('[data-act="update-download"]');
      await sleep(1600);
    }
    const mid = await page.evaluate(() => ({
      area: (document.getElementById('updateArea') || {}).innerText || '',
      installBtn: !!document.querySelector('[data-act="update-install"]')
    }));
    await page.screenshot({ path: path.join(SHOTS, 'flow-update-downloaded.png') });
    if (mid.installBtn) {
      await page.click('[data-act="update-install"]');
      await sleep(600);
    }
    const after = await page.evaluate(() => ({ area: (document.getElementById('updateArea') || {}).innerText || '', errors: window.__errors || [] }));
    await page.screenshot({ path: path.join(SHOTS, 'flow-update-installing.png') });
    console.log('TEST update', JSON.stringify({ before, mid, after, browserErrors: page.__errors }));
    await page.close();
  }

  // ---- 6. settings interactions ----
  {
    const page = await openScene(browser, 'settings');
    await sleep(500);
    await page.click('[data-act="theme"][data-val="light"]');
    await sleep(200);
    await page.click('[data-act="toggle-setting"][data-key="webSearch"]');
    await sleep(150);
    await page.click('[data-act="model-select"][data-model="deepseek-v4-pro"]');
    await sleep(150);
    const s1 = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      chrome: document.documentElement.getAttribute('data-test-chrome'),
      pill: document.getElementById('modelPillName').textContent,
      webSearchSetting: document.querySelector('[data-act="toggle-setting"][data-key="webSearch"]').className,
      proRadio: document.querySelector('[data-act="model-select"][data-model="deepseek-v4-pro"] .radio').className
    }));
    await page.click('#btnSettingsDone');
    await sleep(250);
    const s2 = await page.evaluate(() => ({
      settingsOpen: document.getElementById('settingsPage').classList.contains('show'),
      chipWeb: document.getElementById('btnWebSearch').className,
      hintHidden: document.getElementById('compatHint').hidden,
      hint: document.getElementById('compatHint').textContent
    }));
    console.log('TEST settings', JSON.stringify({ s1, s2, browserErrors: page.__errors }));
    await page.close();
  }

  // ---- 7. drawer rename ----
  {
    const page = await openScene(browser, 'chat');
    await page.click('#btnMenu');
    await sleep(350);
    const drawer = await page.evaluate(() => ({ convCount: document.querySelectorAll('.convo').length, titles: Array.from(document.querySelectorAll('.convo .t')).map(e => e.textContent) }));
    await page.click('.convo-more');
    await sleep(200);
    await page.click('[data-act="conv-rename"]');
    await sleep(200);
    await page.click('#promptInput', { clickCount: 3 });
    await page.type('#promptInput', '我的新标题');
    await page.click('[data-act="prompt-save"]');
    await sleep(300);
    const renamed = await page.evaluate(() => ({
      titles: Array.from(document.querySelectorAll('.convo .t')).map(e => e.textContent),
      hdr: ""
    }));
    await page.screenshot({ path: path.join(SHOTS, 'flow-drawer-renamed.png') });
    console.log('TEST drawer', JSON.stringify({ drawer, renamed, browserErrors: page.__errors }));
    await page.close();
  }

  await browser.close();
})().catch(e => { console.error('FLOW FAILED', e); process.exit(1); });
