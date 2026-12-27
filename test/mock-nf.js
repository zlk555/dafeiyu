/* Headless-browser test harness: mocks the Android JS bridge ("NF"). Not shipped in the APK. */
(function () {
  window.__errors = [];
  window.addEventListener('error', function (e) {
    window.__errors.push((e.message || 'error') + ' @ ' + (e.filename || '') + ':' + (e.lineno || 0));
    document.documentElement.setAttribute('data-js-error', window.__errors.join(' | '));
  });
  window.addEventListener('unhandledrejection', function (e) {
    window.__errors.push('rejection: ' + (e.reason && e.reason.message ? e.reason.message : e.reason));
    document.documentElement.setAttribute('data-js-error', window.__errors.join(' | '));
  });
  const params = new URLSearchParams(location.search);
  const scene = params.get('scene') || 'chat';
  const now = Date.now();

  const THINK = '用户想了解 DeepSeek V4.1 Flash 的最新更新。我需要先搜索官方更新日志，以核实发布时间与能力范围；再核对联网搜索的调用方式与计费说明，最后提炼要点，避免引用过时信息。';

  function searchResult(title, url, site, snippet) {
    return { type: 'web_search_result', title: title, url: url, site_name: site, snippet: snippet || '', page_age: '2026-12-01T00:00:00Z' };
  }

  const DEMO_CONV = {
    id: 'c_demo', title: 'DeepSeek V4.1 更新要点', titled: true, createdAt: now - 120000, updatedAt: now - 30000,
    messages: [
      { role: 'user', ts: now - 120000, content: [{ type: 'text', text: '帮我查一下 DeepSeek V4.1 Flash 最近更新了什么？重点说说联网搜索能力' }] },
      {
        role: 'assistant', meta: { complete: true, thinking: true, webSearch: true, readUrl: true, model: 'deepseek-flash', effort: 'high', thinkMs: 12000, stopReason: 'end_turn', usage: { input_tokens: 2450, output_tokens: 612 } },
        content: [
          { type: 'thinking', thinking: THINK, signature: 'sig-demo' },
          { type: 'server_tool_use', id: 'srvtoolu_demo_1', name: 'deepseek_web_search', input: { action: 'search', queries: ['DeepSeek V4.1 Flash 更新', 'DeepSeek 联网搜索 API 计费'] }, kind: 'search' },
          {
            type: 'web_search_tool_result', tool_use_id: 'srvtoolu_demo_1', kind: 'search', content: [
              searchResult('DeepSeek V4.1 Flash 发布', 'https://api-docs.deepseek.com/zh-cn/news/news260910/', 'DeepSeek API Docs'),
              searchResult('联网工具 | DeepSeek API Docs', 'https://api-docs.deepseek.com/zh-cn/guides/web_tools/', 'DeepSeek API Docs'),
              searchResult('DeepSeek 发布全家桶应用 API', 'https://api-docs.deepseek.com/zh-cn/news/news261113/', 'DeepSeek API Docs')
            ]
          },
          { type: 'text', text: 'DeepSeek 在 9 月发布了 **V4.1 Flash**，原生支持多模态；并在 11 月把「全家桶应用 API」开放给了开发者：**联网搜索、深度思考搜索、阅读链接**等能力都整合进了 `deepseek-flash`。', citations: [{ type: 'web_search_result_location', url: 'https://api-docs.deepseek.com/zh-cn/news/news260910/', title: 'DeepSeek V4.1 Flash 发布', cited_text: '...' }] },
          { type: 'text', text: '\n\n- **联网搜索**：非思考模式下声明 `deepseek_web_search`，模型自动搜索并附引用作答。\n- **深度思考搜索**：开启思考后可在多步推理中搜索、打开网页、页内查找，最多约 20 次工具调用。\n- **图片理解**：支持 JPEG / PNG / GIF / WebP，单张图片最多约 1024 tokens。', citations: [{ type: 'web_search_result_location', url: 'https://api-docs.deepseek.com/zh-cn/guides/web_tools/', title: '联网工具', cited_text: '...' }] },
          { type: 'text', text: '\n\n```json\n{"model":"deepseek-flash","stream":true,"tools":[{"type":"deepseek_web_search","name":"deepseek_web_search"}]}\n```\n\n搜索与抓取都由服务端完成，客户端不需要执行工具；自 2026 年 11 月 18 日起工具调用本身不计费，只按模型 token 用量计费。', citations: [{ type: 'web_search_result_location', url: 'https://api-docs.deepseek.com/zh-cn/news/news261113/', title: '全家桶应用 API', cited_text: '...' }] }
        ]
      }
    ]
  };

  const SVG_TEXT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500">' +
    '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dcecff"/><stop offset="1" stop-color="#f8fcff"/></linearGradient>' +
    '<linearGradient id="fish" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7fa2ff"/><stop offset="1" stop-color="#2b55d8"/></linearGradient></defs>' +
    '<rect width="800" height="500" fill="url(#sky)"/>' +
    '<circle cx="680" cy="80" r="46" fill="#fff2b8"/><circle cx="680" cy="80" r="34" fill="#ffe27a"/>' +
    '<g fill="#ffffff"><ellipse cx="150" cy="350" rx="110" ry="44"/><ellipse cx="225" cy="322" rx="75" ry="54"/><ellipse cx="92" cy="326" rx="62" ry="40"/></g>' +
    '<g fill="#ffffff"><ellipse cx="590" cy="150" rx="82" ry="30"/><ellipse cx="640" cy="132" rx="52" ry="36"/><ellipse cx="552" cy="138" rx="44" ry="26"/></g>' +
    '<path d="M330 300 C250 270 220 330 170 310 C215 360 260 355 330 328 Z" fill="#3d66e0"/>' +
    '<ellipse cx="390" cy="315" rx="112" ry="86" fill="url(#fish)"/>' +
    '<ellipse cx="390" cy="345" rx="68" ry="42" fill="#e9f0ff" opacity=".85"/>' +
    '<circle cx="360" cy="292" r="13" fill="#fff"/><circle cx="362" cy="294" r="6" fill="#18306e"/>' +
    '<circle cx="428" cy="292" r="13" fill="#fff"/><circle cx="430" cy="294" r="6" fill="#18306e"/>' +
    '<path d="M380 320 Q392 332 404 320" stroke="#18306e" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="345" cy="328" rx="11" ry="6" fill="#ffb3c1" opacity=".8"/><ellipse cx="447" cy="328" rx="11" ry="6" fill="#ffb3c1" opacity=".8"/>' +
    '<g><ellipse cx="390" cy="222" rx="72" ry="20" fill="#ffffff"/><path d="M330 222 Q318 150 390 146 Q462 150 450 222 Z" fill="#ffffff"/><path d="M342 190 Q390 174 438 190" stroke="#dbe4f6" stroke-width="6" fill="none"/>' +
    '<rect x="376" y="136" width="28" height="18" rx="8" fill="#ffffff"/><path d="M332 222 H448" stroke="#4f77ff" stroke-width="9" stroke-linecap="round"/></g>' +
    '<path d="M470 300 Q600 210 620 330" stroke="#6b4a2b" stroke-width="8" fill="none" stroke-linecap="round"/>' +
    '<path d="M620 330 Q626 400 600 430" stroke="#7c8aa5" stroke-width="3" fill="none"/>' +
    '<circle cx="600" cy="436" r="8" fill="none" stroke="#7c8aa5" stroke-width="3"/>' +
    '<path d="M700 300 l8 20 20 8 -20 8 -8 20 -8 -20 -20 -8 20 -8 z" fill="#ffd45e"/>' +
    '<text x="400" y="476" text-anchor="middle" font-family="Microsoft YaHei, PingFang SC, sans-serif" font-size="26" font-weight="bold" fill="#2b55d8">大肥鱼 · 云上钓鱼</text>' +
    '</svg>';

  const SVG_CONV = {
    id: 'c_svg', title: '画一只云上钓鱼的肥鱼', titled: true, createdAt: now - 60000, updatedAt: now - 20000,
    messages: [
      { role: 'user', ts: now - 60000, content: [{ type: 'text', text: '画一只戴着厨师帽、在云上钓鱼的大肥鱼，卡通风格' }] },
      {
        role: 'assistant', meta: { complete: true, thinking: true, webSearch: true, drawMode: true, model: 'deepseek-flash', effort: 'high', thinkMs: 6000, stopReason: 'end_turn' },
        content: [
          { type: 'thinking', thinking: '用户想要一张卡通风格的 SVG 插画。我用蓝色系渐变画一条圆滚滚的大肥鱼，戴上厨师帽，坐在云朵上钓鱼，配上海面与小太阳。', signature: 'sig' },
          { type: 'text', text: '下面是一只戴着厨师帽、坐在云朵上钓鱼的大肥鱼：\n\n```svg\n' + SVG_TEXT + '\n```\n\n画面用了蓝白主色：圆滚滚的鱼身、白色厨师帽、云朵和鱼竿。你可以点「保存图片」，把它存为 PNG 到相册。' }
        ]
      }
    ]
  };

  const STREAM_CONV = {
    id: 'c_stream', title: '联网搜索演示', titled: true, createdAt: now - 8000, updatedAt: now - 8000,
    messages: [{ role: 'user', ts: now - 8000, content: [{ type: 'text', text: '介绍一下 DeepSeek 的联网搜索能力' }] }]
  };

  const REMIND_CONV = JSON.parse(JSON.stringify(DEMO_CONV));
  REMIND_CONV.id = 'c_remind';
  REMIND_CONV.messages[1].meta.contextTokens = 600000;

  let keyInfo = { hasKey: scene !== 'onboard', mask: 'sk-••••••••••••••••9f3a' };
  let conversations = [];
  if (scene === 'svg') conversations = [SVG_CONV];
  else if (scene === 'stream' || scene === 'stream-svg') conversations = [STREAM_CONV];
  else if (scene === 'remind') conversations = [REMIND_CONV];
  else if (scene === 'empty' || scene === 'onboard' || scene === 'settings' || scene === 'model' || scene === 'update' || scene === 'api') conversations = [];
  else conversations = [DEMO_CONV];

  let settings = {
    model: scene === 'pro' ? 'deepseek-v4-pro' : 'deepseek-flash',
    effort: 'high', webSearch: true, thinking: true, drawMode: false, readUrl: true,
    theme: scene === 'light' ? 'light' : 'dark',
    updateUrl: (scene === 'update' || scene === 'settings') ? 'https://raw.githubusercontent.com/dafeiyu-updates/dafeiyu/main/update.json' : '',
    autoUpdateCheck: false, lastUpdateCheck: Date.now(), lastTestOk: scene === 'settings' ? true : null, lastTestLatency: 320,
    lastActiveId: conversations.length ? conversations[0].id : ''
  };
  if (scene === 'stream-svg') { settings.drawMode = true; }

  const timers = [];
  function later(fn, ms) { return setTimeout(fn, ms); }

  function simulateStream(reqId, payload) {
    const events = [];
    const add = (type, data, delay) => events.push({ type: type, data: data, delay: delay });
    add('message_start', { type: 'message_start', message: { id: 'msg_demo', model: 'deepseek-flash', role: 'assistant', content: [], usage: { input_tokens: 1850, output_tokens: 1 } } }, 30);
    add('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }, 40);
    add('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: '用户想了解联网搜索能力。我先搜索官方文档确认：deepseek_web_search 在非思考模式下是联网搜索，开启思考后是深度思考搜索。' } }, 60);
    add('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig-demo' } }, 40);
    add('content_block_stop', { type: 'content_block_stop', index: 0 }, 30);
    add('content_block_start', { type: 'content_block_start', index: 1, content_block: { type: 'server_tool_use', id: 'srvtoolu_s1', name: 'deepseek_web_search', input: { action: 'search', queries: ['DeepSeek 联网搜索 API', 'deepseek_web_search 用法'] }, caller: { type: 'direct' }, kind: 'search' } }, 80);
    add('content_block_stop', { type: 'content_block_stop', index: 1 }, 20);
    add('content_block_start', { type: 'content_block_start', index: 2, content_block: { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_s1', kind: 'search', content: [searchResult('联网工具 | DeepSeek API Docs', 'https://api-docs.deepseek.com/zh-cn/guides/web_tools/', 'DeepSeek API Docs'), searchResult('DeepSeek 发布全家桶应用 API', 'https://api-docs.deepseek.com/zh-cn/news/news261113/', 'DeepSeek API Docs')] } }, 80);
    add('content_block_stop', { type: 'content_block_stop', index: 2 }, 20);
    add('content_block_start', { type: 'content_block_start', index: 3, content_block: { type: 'text', text: '' } }, 120);
    const chunks = ['DeepSeek 的联网搜索由 **服务端** 完成：', '在请求里声明 `deepseek_web_search` 工具，模型会自己判断是否搜索、何时搜索。', '\n\n- 非思考模式：联网搜索，附引用作答\n- 思考模式：深度思考搜索，可在多步推理中搜索、打开网页、页内查找\n- 搜索和抓取都在服务端完成，客户端只需展示结果块'];
    chunks.forEach((c, i) => add('content_block_delta', { type: 'content_block_delta', index: 3, delta: { type: 'text_delta', text: c } }, i === 0 ? 200 : 150));
    add('content_block_delta', { type: 'content_block_delta', index: 3, delta: { type: 'citations_delta', citation: { type: 'web_search_result_location', url: 'https://api-docs.deepseek.com/zh-cn/guides/web_tools/', title: '联网工具', cited_text: '...' } } }, 50);
    add('content_block_stop', { type: 'content_block_stop', index: 3 }, 40);
    add('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null, title: 'DeepSeek 联网搜索能力' }, usage: { input_tokens: 4210, output_tokens: 268, server_tool_use: { web_search_requests: 1, tool_search: 1 } } }, 120);
    add('message_stop', { type: 'message_stop' }, 30);
    let t = 0;
    events.forEach(e => {
      t += e.delay;
      later(function () { if (!aborted[reqId] && window.__onStream) window.__onStream(reqId, e.type, JSON.stringify(e.data)); }, t);
    });
    later(function () { if (!aborted[reqId] && window.__onStream) window.__onStream(reqId, 'end', '{}'); }, t + 10);
  }

  const aborted = {};

  window.NF = {
    getAppInfo: function () { return JSON.stringify({ versionName: '1.0.0', versionCode: 1, packageName: 'com.dafeiyu.app' }); },
    loadSettings: function () { return JSON.stringify(settings); },
    saveSettings: function (s) { try { settings = JSON.parse(s); window.__mock = window.__mock || {}; window.__mock.lastSettings = settings; document.documentElement.setAttribute('data-test-saved-url', settings.updateUrl || ''); } catch (e) {} },
    getConversations: function () {
      const s = JSON.stringify(scene === 'wrapped' ? { schemaVersion: 1, conversations: conversations } : conversations);
      document.documentElement.setAttribute('data-test-convs', s.length + ':' + s.slice(0, 60));
      return s;
    },
    saveConversations: function (s) { try { conversations = JSON.parse(s); } catch (e) {} },
    getKeyInfo: function () { return JSON.stringify(keyInfo); },
    setApiKey: function (k) { keyInfo = { hasKey: true, mask: 'sk-••••••••••••••••' + String(k).slice(-4) }; return JSON.stringify({ ok: true, mask: keyInfo.mask }); },
    clearApiKey: function () { keyInfo = { hasKey: false, mask: '' }; },
    testConnection: function () { later(function () { if (window.__onTestResult) window.__onTestResult({ ok: true, message: '连接成功', latency: 286 }); }, 300); },
    fetchBalance: function () {
      window.__mock = window.__mock || {};
      window.__mock.balanceCalls = (window.__mock.balanceCalls || 0) + 1;
      later(function () {
        if (window.__onBalance) window.__onBalance({
          ok: true, isAvailable: true, latency: 180,
          balances: [{ currency: 'CNY', total: scene === 'remind' ? '3.20' : '12.34', granted: '2.34', toppedUp: '10.00' }]
        });
      }, 250);
    },
    getSystemTheme: function () { return 'dark'; },
    sendMessage: function (reqId, payload) { try { window.__mock = window.__mock || {}; window.__mock.lastReqId = reqId; window.__lastPayload = JSON.parse(payload); window.__payloads = window.__payloads || []; window.__payloads.push(window.__lastPayload); } catch (e) {} simulateStream(reqId, payload); },
    abort: function (reqId) { aborted[reqId] = true; },
    pickImage: function () { later(function () { if (window.__onImagePicked) window.__onImagePicked({ ok: true, id: 'img_demo1', url: 'icon.png', name: 'chart-2026.png', width: 1024, height: 768, size: 42123, mediaType: 'image/jpeg' }); }, 120); },
    saveImage: function (b64, name) { window.__mock = window.__mock || {}; window.__mock.savedImage = { len: String(b64 || '').length, name: name }; later(function () { if (window.__onImageSaved) window.__onImageSaved(true, '已保存到相册（Pictures/大肥鱼）'); }, 150); },
    copyText: function (t) { window.__mock = window.__mock || {}; window.__mock.copied = t; },
    openUrl: function (u) { window.__mock = window.__mock || {}; window.__mock.opened = u; },
    setChrome: function (bg, light) { document.documentElement.setAttribute('data-test-chrome', bg + '|' + light); },
    exportText: function (fn, content) { later(function () { if (window.__onExported) window.__onExported(true, '已导出对话记录'); }, 120); },
    clearImages: function () { return true; },
    checkUpdate: function (url) {
      later(function () {
        if (window.__onUpdateChecked) window.__onUpdateChecked({
          ok: true, manifest: {
            versionCode: 2, versionName: '1.1.0',
            apkUrl: 'https://github.com/dafeiyu-updates/dafeiyu/releases/download/v1.1.0/dafeiyu-1.1.0.apk',
            sha256: 'a'.repeat(64), size: 18430000, publishedAt: '2026-12-24',
            changelog: ['新增：对话内 SVG 图片保存为 PNG', '优化：联网搜索来源展示', '修复：部分情况下停止生成后无法发送新消息']
          }
        });
      }, 300);
    },
    downloadUpdate: function (url, sha, reqId) {
      let got = 0;
      const total = 18430000;
      const timer = setInterval(function () {
        got = Math.min(total, got + 2500000);
        if (window.__onUpdateProgress) window.__onUpdateProgress({ id: reqId, received: got, total: total });
        if (got >= total) {
          clearInterval(timer);
          later(function () { if (window.__onUpdateDownloaded) window.__onUpdateDownloaded({ id: reqId, ok: true, error: '', cancelled: false }); }, 120);
        }
      }, 80);
    },
    cancelUpdate: function (reqId) { later(function () { if (window.__onUpdateDownloaded) window.__onUpdateDownloaded({ id: reqId, ok: false, error: '已取消下载', cancelled: true }); }, 100); },
    installUpdate: function () { later(function () { if (window.__onUpdateInstallResult) window.__onUpdateInstallResult({ ok: true, pending: true, message: '已调起系统安装器，请确认覆盖安装' }); }, 250); },
    openInstallPermissionSettings: function () {},
    canInstallPackages: function () { return 'true'; }
  };

  document.addEventListener('DOMContentLoaded', function () {
    function clickSel(sel) { const el = document.querySelector(sel); if (el) el.click(); else console.warn('test: not found ' + sel); }
    setTimeout(function () {
      if (scene === 'settings' || scene === 'update' || scene === 'api') clickSel('[data-act="open-settings"]');
    }, 250);
    if (scene === 'drawer') later(function () { clickSel('#btnMenu'); }, 250);
    if (scene === 'model' || scene === 'pro') later(function () { clickSel('#modelPill'); }, 250);
    if (scene === 'api') later(function () { clickSel('[data-act="open-key-modal"]'); }, 700);
    if (scene === 'update') later(function () { clickSel('[data-act="check-update"]'); }, 800);
    if (scene === 'stream' || scene === 'stream-svg') {
      later(function () {
        const inp = document.getElementById('input');
        inp.value = '介绍一下 DeepSeek 的联网搜索能力';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        clickSel('#btnSend');
      }, 350);
    }
  });
})();
