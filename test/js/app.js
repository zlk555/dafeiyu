(function () {
  'use strict';

  /* ============================================================
   *  大肥鱼 — DeepSeek Chat (Android WebView UI)
   *  Only https://api.deepseek.com (Messages / Anthropic format)
   * ============================================================ */

  // Public update manifest (GitHub). Users can override it in Settings.
  const DEFAULT_UPDATE_URL = 'https://raw.githubusercontent.com/zlk555/dafeiyu-updates/main/update.json';
  // Bump this only when the stored conversations schema changes; keep load logic backward compatible.
  const CONV_SCHEMA_VERSION = 1;
  const CONTEXT_LIMIT = 1000000;
  const CONTEXT_WARN_RATIO = 0.5;
  // DeepSeek 官方定价（元 / 百万 tokens），来源 https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
  // 单次请求的计费时段按北京时间、以请求发出时刻估算；空闲时段为高峰时段价格的一半。
  const MODEL_PRICES = {
    'deepseek-flash': {
      peak: { cacheHit: 0.04, cacheMiss: 2, output: 8 },
      offpeak: { cacheHit: 0.02, cacheMiss: 1, output: 4 }
    },
    'deepseek-v4-pro': {
      peak: { cacheHit: 0.30, cacheMiss: 9, output: 27 },
      offpeak: { cacheHit: 0.15, cacheMiss: 4.5, output: 13.5 }
    }
  };
  // 中国法定节假日（只列落在周一至周五的日期；依据国务院办公厅 2026/2027 年放假安排）。
  // 未覆盖的年份仅按“周一至周五 + 时段”判断；官方规定周末一律为空闲时段。
  const HOLIDAYS_CN = new Set([
    '2026-01-01', '2026-01-02', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19',
    '2026-02-20', '2026-02-23', '2026-04-06', '2026-05-01', '2026-05-04', '2026-05-05',
    '2026-06-19', '2026-09-25', '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07',
    '2027-01-01', '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11',
    '2027-02-12', '2027-04-05', '2027-05-03', '2027-05-04', '2027-05-05', '2027-06-09',
    '2027-09-15', '2027-10-01', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07'
  ]);
  const DRAW_PROMPT = '【绘图模式已开启】当用户要求你创作图像时，请直接输出一个完整、可独立渲染的 SVG 代码块（使用 ```svg 代码块），不要只描述画面，也不要用 Markdown 表格或 ASCII 艺术代替图像。要求：使用 viewBox（如 0 0 800 600），构图简洁、色彩协调；如需文字，使用常见中文字体（sans-serif），确保文字不超出画布；不要引用外部图片、外部字体或脚本。界面会自动把 SVG 代码块渲染成图片，并支持保存为 PNG。若用户只是追问或与图像无关，则正常回答。';

  const DEFAULT_SETTINGS = {
    model: 'deepseek-flash',
    effort: 'high',
    webSearch: true,
    thinking: true,
    drawMode: false,
    readUrl: true,
    theme: 'dark',
    updateUrl: DEFAULT_UPDATE_URL,
    autoUpdateCheck: true,
    lastUpdateCheck: 0,
    lastTestOk: null,
    lastTestLatency: 0,
    lastActiveId: '',
    // Bumped for one-time settings migrations (v2: fill in the default GitHub update URL).
    settingsVersion: 2
  };

  const MODELS = [
    { id: 'deepseek-flash', name: 'deepseek-flash', tags: ['多模态', '联网', '识图'], desc: '日常首选：支持联网搜索、阅读链接与图片理解' },
    { id: 'deepseek-v4-pro', name: 'deepseek-v4-pro', tags: ['复杂推理', '深度思考'], desc: '更强推理模型，不支持图片理解；联网搜索 / 图片会自动使用 flash，阅读链接仅 flash 生效' }
  ];

  const SUGGESTS = [
    { kind: 'news', emoji: '📰', title: '查今天的热点', desc: '联网搜索最新资讯', text: '查一下今天的热点新闻' },
    { kind: 'image', emoji: '🖼️', title: '看懂这张图', desc: '添加图片让我分析', text: '这张图说明了什么？', attach: true },
    { kind: 'draw', emoji: '🎨', title: '画一只肥鱼', desc: 'SVG 绘图并保存图片', text: '画一只戴着厨师帽、在云上钓鱼的大肥鱼，卡通风格', draw: true },
    { kind: 'code', emoji: '💻', title: '写一段代码', desc: '解释 + 示例代码', text: '用 Python 写一个快速排序并解释思路' }
  ];

  const ICON = {
    wallet: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5A2.5 2.5 0 015.5 5H18a2 2 0 012 2v11a2 2 0 01-2 2H5.5A2.5 2.5 0 013 17.5z"/><path d="M3 8h15"/><path d="M16 12.5h4v3h-4a1.5 1.5 0 010-3z"/></svg>',
    alert: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.5"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5l1.9 5.1 5.1 1.9-5.1 1.9L12 16.5l-1.9-5.1L5 9.5l5.1-1.9L12 2.5z"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.6 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.6-3.8-9S9.5 5.5 12 3z"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 00-14.9-3M4 4v4h4"/><path d="M4 13a8 8 0 0014.9 3M20 20v-4h-4"/></svg>',
    key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2.5 2.5"/></svg>',
    gear: '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.9 2.9l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.9-2.9l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.9-2.9l.1.1a1.7 1.7 0 001.9.3h.1a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5h.1a1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.9 2.9l-.1.1a1.7 1.7 0 00-.3 1.9v.1a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 018 0v3"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 7.8-7 10-4-2.2-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M21 15l-5-5L5 20"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>',
    chevron: '<svg class="row-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>'
  };

  const state = {
    settings: Object.assign({}, DEFAULT_SETTINGS),
    conversations: [],
    activeId: null,
    appInfo: { versionName: '1.0.0', versionCode: 1, packageName: 'com.dafeiyu.app' },
    keyInfo: { hasKey: false, mask: '' },
    balance: { status: 'idle', data: null, message: '', at: 0 },
    balanceSilent: false,
    attachments: [],
    pickPending: false,
    streaming: null,
    updateManifest: null,
    updateChecking: false,
    updateCheckManual: false,
    updateMsg: { text: '', cls: '' },
    download: null,
    drawerOpen: false,
    settingsOpen: false,
    modal: null,
    sheetConvId: null,
    confirmCb: null,
    promptCb: null
  };

  let els = {};
  let toastTimer = null;
  let streamRenderTimer = null;

  /* ---------------- utils ---------------- */
  function $(id) { return document.getElementById(id); }
  function now() { return Date.now(); }
  function uid(prefix) { return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function escAttr(s) { return esc(s); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtTime(ts) { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function fmtShortTime(ts) { const d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n <= 0) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }
  function todayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return String(url || ''); }
  }
  function beijingParts(ts) {
    const d = new Date((Number(ts) || Date.now()) + 8 * 3600 * 1000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), wd: d.getUTCDay() };
  }
  function isPeakTime(ts) {
    const p = beijingParts(ts);
    if (p.wd === 0 || p.wd === 6) return false;
    const key = p.y + '-' + pad2(p.m) + '-' + pad2(p.d);
    if (HOLIDAYS_CN.has(key)) return false;
    return (p.h >= 9 && p.h < 12) || (p.h >= 14 && p.h < 18);
  }
  function computeTurnCost(model, usage, startedAt) {
    if (!usage) return null;
    const key = MODEL_PRICES[model] ? model : 'deepseek-flash';
    const peak = isPeakTime(startedAt);
    const p = MODEL_PRICES[key][peak ? 'peak' : 'offpeak'];
    const inputMiss = Number(usage.input_tokens) || 0;
    const cacheHit = Number(usage.cache_read_input_tokens) || 0;
    const cacheCreate = Number(usage.cache_creation_input_tokens) || 0;
    const output = Number(usage.output_tokens) || 0;
    const yuan = ((inputMiss + cacheCreate) * p.cacheMiss + cacheHit * p.cacheHit + output * p.output) / 1e6;
    return { yuan: yuan, tier: peak ? 'peak' : 'offpeak', model: key, inputMiss: inputMiss, cacheHit: cacheHit, output: output };
  }
  function fmtCost(v) {
    const n = Number(v) || 0;
    if (n >= 0.01) return '¥' + n.toFixed(4);
    if (n > 0) return '¥' + n.toFixed(6);
    return '¥0.0000';
  }
  function latestContextTokens(conv) {
    if (!conv || !Array.isArray(conv.messages)) return 0;
    for (let i = conv.messages.length - 1; i >= 0; i--) {
      const m = conv.messages[i];
      if (m && m.role === 'assistant' && m.meta && typeof m.meta.contextTokens === 'number') return m.meta.contextTokens;
    }
    return 0;
  }
  function isLowBalance() {
    const b = state.balance;
    if (!b || !b.data || !Array.isArray(b.data.balances)) return false;
    const cny = b.data.balances.find(x => x && x.currency === 'CNY');
    if (cny) { const n = Number(cny.total); return isFinite(n) && n < 5; }
    const usd = b.data.balances.find(x => x && x.currency === 'USD');
    if (usd) { const n = Number(usd.total); return isFinite(n) && n < 0.7; }
    return false;
  }
  function updateReminders() {
    if (!els.reminders) return;
    const conv = activeConv();
    const ctx = conv ? latestContextTokens(conv) : 0;
    const showCtx = ctx > CONTEXT_LIMIT * CONTEXT_WARN_RATIO;
    const showBal = isLowBalance();
    let html = '';
    if (showBal) html += '<div class="reminder" role="status">' + ICON.alert + '<span>大白饭要吃完啦</span></div>';
    if (showCtx) html += '<div class="reminder" role="status">' + ICON.alert + '<span>上下文有点长了，接下来的对话会很贵喔</span></div>';
    els.reminders.innerHTML = html;
    els.reminders.hidden = !html;
  }
  function checkBalanceAfterTurn() {
    if (!state.keyInfo.hasKey) return;
    if (state.balance.status === 'loading') return;
    fetchBalance(false, true);
  }
  function toast(msg, ms) {
    if (!els.toast) return;
    els.toast.textContent = String(msg == null ? '' : msg);
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (els.toast) els.toast.hidden = true; }, ms || 2200);
  }
  function isNearBottom() {
    const m = els.messages; if (!m) return true;
    return (m.scrollHeight - m.scrollTop - m.clientHeight) < 120;
  }
  function scrollToBottom(smooth) {
    const m = els.messages; if (!m) return;
    m.scrollTop = m.scrollHeight;
    updateScrollBottomBtn();
  }
  function updateScrollBottomBtn() {
    if (!els.btnScrollBottom || !els.messages) return;
    const conv = activeConv();
    const show = !!(conv && conv.messages.length && (els.messages.scrollHeight - els.messages.scrollTop - els.messages.clientHeight) > 150);
    els.btnScrollBottom.hidden = !show;
  }

  /* ---------------- boot ---------------- */
  function init() {
    cacheEls();
    bindStaticEvents();
    bindDelegatedEvents();
    try { const a = JSON.parse(NF.getAppInfo()); if (a && a.versionCode) state.appInfo = a; } catch (e) {}
    try {
      const saved = JSON.parse(NF.loadSettings() || '{}');
      if (saved && typeof saved === 'object') {
        let migrated = false;
        // v2 migration: earlier builds saved an empty updateUrl; fill the now-published default once.
        if (!saved.settingsVersion) {
          if (DEFAULT_UPDATE_URL && !saved.updateUrl) saved.updateUrl = DEFAULT_UPDATE_URL;
          saved.settingsVersion = 2;
          migrated = true;
        }
        state.settings = normalizeSettings(Object.assign({}, DEFAULT_SETTINGS, saved));
        if (migrated) saveSettings();
      } else {
        state.settings = Object.assign({}, DEFAULT_SETTINGS);
      }
    } catch (e) { state.settings = Object.assign({}, DEFAULT_SETTINGS); }
    try {
      const raw = JSON.parse(NF.getConversations() || '[]');
      let arr = [];
      if (Array.isArray(raw)) arr = raw;
      else if (raw && Array.isArray(raw.conversations)) arr = raw.conversations;
      state.conversations = arr.filter(c => c && c.id && Array.isArray(c.messages));
    } catch (e) { state.conversations = []; }
    const lastId = state.settings.lastActiveId;
    if (lastId && state.conversations.some(c => c.id === lastId)) state.activeId = lastId;
    else state.activeId = state.conversations.length ? sortedConversations()[0].id : null;
    refreshKeyInfo();
    applyTheme();
    renderAll();
    if (!state.keyInfo.hasKey) setTimeout(showOnboarding, 200);
    else {
      setTimeout(maybeAutoUpdate, 700);
      setTimeout(checkBalanceAfterTurn, 1200);
    }
  }

  function cacheEls() {
    els = {
      messages: $('messages'), input: $('input'), attachRow: $('attachRow'), btnSend: $('btnSend'),
      btnWebSearch: $('btnWebSearch'), btnThinking: $('btnThinking'), btnDraw: $('btnDraw'),
      btnAttach: $('btnAttach'), btnMenu: $('btnMenu'), btnNewChatTop: $('btnNewChatTop'),
      modelPill: $('modelPill'), modelPillName: $('modelPillName'), compatHint: $('compatHint'),
      updateBanner: $('updateBanner'), updateBannerText: $('updateBannerText'), btnUpdateBanner: $('btnUpdateBanner'),
      btnScrollBottom: $('btnScrollBottom'), reminders: $('reminders'), drawer: $('drawer'), drawerScrim: $('drawerScrim'),
      btnDrawerClose: $('btnDrawerClose'), btnNewChat: $('btnNewChat'), convSearch: $('convSearch'),
      convList: $('convList'), drawerFoot: $('drawerFoot'), settingsPage: $('settingsPage'),
      settingsBody: $('settingsBody'), btnSettingsBack: $('btnSettingsBack'), btnSettingsDone: $('btnSettingsDone'),
      modalRoot: $('modalRoot'), toast: $('toast'), imagePreview: $('imagePreview'),
      imagePreviewImg: $('imagePreviewImg'), btnPreviewClose: $('btnPreviewClose')
    };
  }

  function normalizeSettings(s) {
    if (!['deepseek-flash', 'deepseek-v4-pro'].includes(s.model)) s.model = 'deepseek-flash';
    if (!['low', 'high', 'max'].includes(s.effort)) s.effort = 'high';
    if (!['dark', 'light', 'system'].includes(s.theme)) s.theme = 'dark';
    ['webSearch', 'thinking', 'drawMode', 'readUrl', 'autoUpdateCheck'].forEach(k => { s[k] = !!s[k]; });
    s.updateUrl = typeof s.updateUrl === 'string' ? s.updateUrl : '';
    s.lastUpdateCheck = Number(s.lastUpdateCheck) || 0;
    s.lastTestLatency = Number(s.lastTestLatency) || 0;
    if (!(s.lastTestOk === true || s.lastTestOk === false || s.lastTestOk === null)) s.lastTestOk = null;
    s.lastActiveId = typeof s.lastActiveId === 'string' ? s.lastActiveId : '';
    s.settingsVersion = Number(s.settingsVersion) || 2;
    return s;
  }

  function bindStaticEvents() {
    els.btnMenu.addEventListener('click', openDrawer);
    els.btnDrawerClose.addEventListener('click', closeDrawer);
    els.drawerScrim.addEventListener('click', closeDrawer);
    els.btnNewChat.addEventListener('click', newChat);
    els.btnNewChatTop.addEventListener('click', newChat);
    els.convSearch.addEventListener('input', renderDrawer);
    els.modelPill.addEventListener('click', showModelSheet);
    els.btnWebSearch.addEventListener('click', function () { toggleTool('webSearch'); });
    els.btnThinking.addEventListener('click', function () { toggleTool('thinking'); });
    els.btnDraw.addEventListener('click', function () {
      toggleTool('drawMode');
      if (state.settings.drawMode) toast('绘图模式已开启：描述你想画的画面');
    });
    els.btnAttach.addEventListener('click', pickImageFlow);
    els.btnSend.addEventListener('click', function () {
      if (state.streaming) stopStreaming(); else sendMessage();
    });
    els.input.addEventListener('input', function () { autoGrowInput(); updateSendButton(); });
    els.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (state.streaming) return;
        sendMessage();
      }
    });
    els.btnScrollBottom.addEventListener('click', function () { scrollToBottom(true); });
    els.messages.addEventListener('scroll', updateScrollBottomBtn, { passive: true });
    els.btnUpdateBanner.addEventListener('click', openUpdateDialog);
    els.btnSettingsBack.addEventListener('click', closeSettings);
    els.btnSettingsDone.addEventListener('click', closeSettings);
    els.btnPreviewClose.addEventListener('click', closePreview);
    els.imagePreview.addEventListener('click', function (e) { if (e.target === els.imagePreview) closePreview(); });
  }

  function bindDelegatedEvents() {
    document.addEventListener('click', function (e) {
      const t = e.target;
      if (!t || !t.closest) return;
      const scrim = t.closest('[data-modal-scrim]');
      if (scrim && t === scrim) { closeModal(); return; }
      const actEl = t.closest('[data-act]');
      if (actEl) {
        const act = actEl.getAttribute('data-act');
        if (act) {
          const r = handleAct(act, actEl, e);
          if (r !== false) e.preventDefault();
          return;
        }
      }
      const tgl = t.closest('[data-toggle]');
      if (tgl) {
        e.preventDefault();
        const box = tgl.closest('.think, .search-card');
        if (box) box.classList.toggle('open');
        return;
      }
      const link = t.closest('a[href]');
      if (link) {
        const url = link.getAttribute('href');
        if (url && /^https?:/i.test(url)) {
          e.preventDefault();
          try { NF.openUrl(url); } catch (err) {}
        }
        return;
      }
      const img = t.closest('img[data-preview]');
      if (img) {
        e.preventDefault();
        openPreview(img.getAttribute('data-preview'));
      }
    });
  }

  /* ---------------- settings persistence ---------------- */
  function saveSettings() {
    try { NF.saveSettings(JSON.stringify(state.settings)); } catch (e) {}
  }
  function persistConversations() {
    try {
      NF.saveConversations(JSON.stringify({ schemaVersion: CONV_SCHEMA_VERSION, conversations: state.conversations }));
    } catch (e) {}
  }
  function refreshKeyInfo() {
    try {
      const o = JSON.parse(NF.getKeyInfo());
      state.keyInfo = { hasKey: !!(o && o.hasKey), mask: (o && o.mask) || '' };
    } catch (e) { state.keyInfo = { hasKey: false, mask: '' }; }
  }
  function saveKey(value) {
    let res = null;
    try { res = JSON.parse(NF.setApiKey(String(value || '').trim())); }
    catch (e) { return { ok: false, error: '保存失败：本地安全存储不可用' }; }
    if (res && res.ok) {
      state.keyInfo = { hasKey: true, mask: res.mask || '' };
      state.balance = { status: 'idle', data: null, message: '', at: 0 };
      state.settings.lastTestOk = null;
      state.settings.lastTestLatency = 0;
      saveSettings();
      renderDrawerFoot();
      return { ok: true };
    }
    return { ok: false, error: (res && res.error) || '保存失败' };
  }

  /* ---------------- theme ---------------- */
  function applyTheme() {
    const setting = state.settings.theme || 'dark';
    let resolved = setting;
    if (setting === 'system') {
      try { resolved = NF.getSystemTheme() === 'dark' ? 'dark' : 'light'; } catch (e) { resolved = 'dark'; }
    }
    document.documentElement.setAttribute('data-theme', resolved);
    const bg = resolved === 'light' ? '#F5F7FB' : '#000000';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
    try { NF.setChrome(bg, resolved === 'light'); } catch (e) {}
  }

  /* ---------------- drawer ---------------- */
  function sortedConversations() {
    return state.conversations.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }
  function activeConv() {
    if (!state.activeId) return null;
    return state.conversations.find(c => c.id === state.activeId) || null;
  }
  function openDrawer() {
    state.drawerOpen = true;
    els.drawer.classList.add('open');
    els.drawerScrim.classList.add('show');
    els.drawer.setAttribute('aria-hidden', 'false');
    els.convSearch.value = '';
    renderDrawer();
    updateComposer();
  }
  function closeDrawer() {
    state.drawerOpen = false;
    if (els.drawer) els.drawer.classList.remove('open');
    if (els.drawerScrim) els.drawerScrim.classList.remove('show');
    if (els.drawer) els.drawer.setAttribute('aria-hidden', 'true');
  }
  function groupOf(ts) {
    const d = new Date(ts || now());
    const n = new Date();
    if (todayKey(d.getTime()) === todayKey(n.getTime())) return '今天';
    const y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1);
    if (todayKey(d.getTime()) === todayKey(y.getTime())) return '昨天';
    if (n.getTime() - d.getTime() < 7 * 24 * 3600 * 1000) return '7 天内';
    return '更早';
  }
  function convSearchText(c) {
    let s = c.title || '';
    for (const m of (c.messages || [])) {
      for (const b of (m.content || [])) {
        if (b && b.type === 'text' && b.text) s += ' ' + b.text;
        else if (b && b.type === 'image_ref') s += ' 图片';
      }
    }
    return s;
  }
  function convSubtitle(c) {
    const msgs = c.messages || [];
    let preview = '';
    for (let i = msgs.length - 1; i >= 0; i--) {
      const m = msgs[i];
      if (m.role === 'assistant') {
        const blocks = m.content || [];
        const text = blocks.filter(b => b && b.type === 'text').map(b => b.text || '').join(' ')
          .replace(/```[\s\S]*?```/g, ' ')
          .replace(/[#*_`>~\[\]()!]/g, '')
          .replace(/\s+/g, ' ').trim();
        const search = blocks.some(b => b && (b.type === 'server_tool_use' || b.type === 'web_search_tool_result'));
        if (search) preview = '已联网搜索';
        if (text) { preview = (preview ? preview + ' · ' : '') + (text.length > 28 ? text.slice(0, 28) + '…' : text); break; }
        if (m.meta && m.meta.error) { preview = '生成失败'; break; }
        if (preview) break;
      } else if (m.role === 'user') {
        const text = (m.content || []).filter(b => b.type === 'text').map(b => b.text || '').join(' ').trim();
        if (text) { preview = text.length > 28 ? text.slice(0, 28) + '…' : text; }
        else preview = '图片对话';
        break;
      }
    }
    if (!preview) preview = '新对话';
    const ts = c.updatedAt || c.createdAt || now();
    const t = groupOf(ts) === '今天' || groupOf(ts) === '昨天' ? fmtTime(ts) : fmtShortTime(ts);
    return preview + ' · ' + t;
  }
  function renderDrawer() {
    if (!els.convList) return;
    const q = (els.convSearch.value || '').trim().toLowerCase();
    const list = sortedConversations().filter(c => !q || convSearchText(c).toLowerCase().includes(q));
    const groups = {};
    for (const c of list) {
      const g = groupOf(c.updatedAt || c.createdAt || now());
      if (!groups[g]) groups[g] = [];
      groups[g].push(c);
    }
    let html = '';
    ['今天', '昨天', '7 天内', '更早'].forEach(g => {
      if (!groups[g]) return;
      html += '<div class="group-label">' + g + '</div>';
      for (const c of groups[g]) {
        const active = c.id === state.activeId ? ' active' : '';
        html += '<div class="convo' + active + '" data-act="open-conv" data-id="' + escAttr(c.id) + '" role="button" tabindex="0">' +
          '<div class="ct"><div class="t">' + esc(c.title || '新对话') + '</div><div class="s">' + esc(convSubtitle(c)) + '</div></div>' +
          '<button class="convo-more" type="button" data-act="conv-more" data-id="' + escAttr(c.id) + '" aria-label="会话操作">⋯</button></div>';
      }
    });
    els.convList.innerHTML = html || ('<div class="nav-empty">' + (q ? '没有匹配的会话' : '还没有会话，开始聊天吧') + '</div>');
    renderDrawerFoot();
  }
  function renderDrawerFoot() {
    if (!els.drawerFoot) return;
    const has = state.keyInfo.hasKey;
    const test = state.settings.lastTestOk;
    let label;
    if (!has) label = '未配置 API Key';
    else if (test === true) label = 'API 已连接';
    else if (test === false) label = 'API 连接失败';
    else label = 'API 已配置';
    const dotCls = (!has || test === false) ? 'red-dot' : 'green-dot';
    els.drawerFoot.innerHTML = '<span class="wait-icon">' + ICON.key + '</span>' +
      '<div class="who"><div class="l1"><span class="' + dotCls + '"></span>' + esc(label) + '</div>' +
      '<div class="l2">' + esc(has ? (state.keyInfo.mask + ' · 本机加密') : '点击右侧齿轮设置') + '</div></div>' +
      '<button class="gear wallet" type="button" data-act="open-settings" aria-label="余额与充值" title="余额与充值">' + ICON.wallet + '</button>' +
      '<button class="gear" type="button" data-act="open-settings" aria-label="设置">' + ICON.gear + '</button>';
  }
  function newChat() {
    if (state.streaming) { toast('请先停止当前回复'); return; }
    state.activeId = null;
    state.settings.lastActiveId = '';
    saveSettings();
    closeDrawer();
    renderChat(true);
    updateComposer();
    try { els.input.focus(); } catch (e) {}
  }
  function switchConversation(id) {
    if (state.streaming) { toast('请先停止当前回复'); return; }
    if (!state.conversations.some(c => c.id === id)) return;
    state.activeId = id;
    state.settings.lastActiveId = id;
    saveSettings();
    closeDrawer();
    renderChat(true);
    updateComposer();
  }
  function deleteConversation(id) {
    if (state.streaming && state.streaming.convId === id) { toast('该会话正在生成回复，请先停止'); return; }
    state.conversations = state.conversations.filter(c => c.id !== id);
    if (state.activeId === id) {
      const first = sortedConversations()[0];
      state.activeId = first ? first.id : null;
      state.settings.lastActiveId = state.activeId || '';
      saveSettings();
    }
    persistConversations();
    renderChat(true);
    renderDrawer();
    updateComposer();
    toast('已删除会话');
  }
  function clearAllConversations() {
    if (state.streaming) { toast('请先停止当前回复'); return; }
    state.conversations = [];
    state.activeId = null;
    state.settings.lastActiveId = '';
    saveSettings();
    persistConversations();
    try { NF.clearImages(); } catch (e) {}
    renderChat(true);
    renderDrawer();
    updateComposer();
    toast('已清空本地会话');
  }
  function exportConversations() {
    const d = new Date();
    const fn = 'dafeiyu-chats-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + '.json';
    const data = {
      app: '大肥鱼',
      version: state.appInfo.versionName,
      schemaVersion: CONV_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      settings: { model: state.settings.model, effort: state.settings.effort },
      conversations: state.conversations
    };
    try { NF.exportText(fn, JSON.stringify(data, null, 2)); } catch (e) { toast('无法导出：' + (e.message || e)); }
  }

  /* ---------------- balance & recharge ---------------- */
  function currencySymbol(c) {
    if (c === 'USD') return '$';
    if (c === 'CNY') return '¥';
    return c ? (c + ' ') : '';
  }
  function fmtAmount(v) {
    const n = Number(v);
    return isFinite(n) ? n.toFixed(2) : String(v == null ? '0.00' : v);
  }
  function balanceView() {
    const has = state.keyInfo.hasKey;
    const b = state.balance || { status: 'idle' };
    let value = '尚未查询', detail = '', badge = '', when = '';
    if (!has) {
      value = '未配置 API Key';
    } else if (b.status === 'loading') {
      value = '查询中…';
    } else if (b.status === 'error') {
      value = '查询失败';
      detail = b.message || '';
      badge = '<span class="status-bad"><i></i>失败</span>';
      when = b.at ? ('更新于 ' + fmtTime(b.at)) : '';
    } else if (b.status === 'ok' && b.data) {
      const list = Array.isArray(b.data.balances) ? b.data.balances : [];
      if (list.length) {
        value = list.map(x => currencySymbol(x.currency) + fmtAmount(x.total)).join(' · ');
        detail = list.map(x => (x.currency || '余额') + '：充值 ' + currencySymbol(x.currency) + fmtAmount(x.toppedUp) + ' · 赠送 ' + currencySymbol(x.currency) + fmtAmount(x.granted)).join(' ｜ ');
      } else {
        value = '暂无余额信息';
      }
      if (b.data.isAvailable === false) badge = '<span class="status-bad"><i></i>余额不足</span>';
      else if (list.length) badge = '<span class="status-ok"><i></i>可用</span>';
      when = b.at ? ('更新于 ' + fmtTime(b.at)) : '';
    }
    return { value: value, detail: detail, badge: badge, when: when };
  }
  function fetchBalance(manual, silent) {
    if (!state.keyInfo.hasKey) {
      if (manual) { toast('请先填写 API Key'); openKeyModal(); }
      return;
    }
    if (state.balance.status === 'loading') return;
    state.balanceSilent = !!silent;
    state.balance.status = 'loading';
    state.balance.message = '';
    refreshSettingsView(true);
    try { NF.fetchBalance(); }
    catch (e) {
      state.balance.status = 'error';
      state.balance.message = '无法发起查询：' + (e && e.message ? e.message : e);
      state.balance.at = now();
      refreshSettingsView(true);
      if (!silent) toast('余额查询失败：' + state.balance.message);
    }
  }

  /* ---------------- settings page ---------------- */
  function openSettings() {
    closeDrawer();
    closeModal();
    state.settingsOpen = true;
    els.settingsPage.classList.add('show');
    els.settingsPage.setAttribute('aria-hidden', 'false');
    renderSettings();
    if (state.keyInfo.hasKey && state.balance.status !== 'loading' && (now() - (state.balance.at || 0) > 15000)) {
      fetchBalance(false);
    }
  }
  function closeSettings() {
    state.settingsOpen = false;
    els.settingsPage.classList.remove('show');
    els.settingsPage.setAttribute('aria-hidden', 'true');
    updateComposer();
    updateBanner();
  }
  function refreshSettingsView(preserveScroll) {
    if (!state.settingsOpen) return;
    const top = preserveScroll && els.settingsBody ? els.settingsBody.scrollTop : 0;
    renderSettings();
    if (preserveScroll && els.settingsBody) els.settingsBody.scrollTop = top;
  }
  function updateStatusText() {
    if (state.updateMsg && state.updateMsg.text) return state.updateMsg.text;
    return state.settings.updateUrl ? '未检查' : '尚未配置更新源，请填写 GitHub 上的 update.json 地址';
  }
  function renderSettings() {
    if (!els.settingsBody) return;
    const s = state.settings;
    const has = state.keyInfo.hasKey;
    const app = state.appInfo;
    let statusHtml;
    if (has) {
      if (s.lastTestOk === true) statusHtml = '<span class="status-ok"><i></i>已连接</span>';
      else if (s.lastTestOk === false) statusHtml = '<span class="status-bad"><i></i>连接失败</span>';
      else statusHtml = '<span class="status-ok"><i></i>已配置</span>';
    } else {
      statusHtml = '<span class="status-bad"><i></i>未配置</span>';
    }
    const lat = (s.lastTestOk === true && s.lastTestLatency) ? ('延迟 ' + s.lastTestLatency + ' ms') : '';
    const modelRows = MODELS.map(m =>
      '<button class="mrow" type="button" data-act="model-select" data-model="' + m.id + '">' +
      '<span class="radio ' + (s.model === m.id ? 'on' : '') + '"></span>' +
      '<div class="mmeta"><div class="t">' + m.name + '</div><div class="tags">' + m.tags.map(t => '<span class="tag blue">' + t + '</span>').join('') + '</div>' +
      '<div class="d">' + esc(m.desc) + '</div></div></button>'
    ).join('');
    const effortHtml = '<div class="srow"><span class="slabel">思考强度<small>仅在开启“深度思考”时生效</small></span><div class="seg">' +
      [['low', '低'], ['high', '高'], ['max', '最大']].map(([v, l]) =>
        '<button type="button" data-act="effort" data-val="' + v + '" class="' + (s.effort === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div>';
    const themeHtml = '<div class="srow"><span class="slabel">主题</span><div class="seg">' +
      [['dark', '深色'], ['light', '浅色'], ['system', '跟随系统']].map(([v, l]) =>
        '<button type="button" data-act="theme" data-val="' + v + '" class="' + (s.theme === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div>';
    const toggle = (key, on, label) => '<button class="toggle ' + (on ? 'on' : '') + '" type="button" data-act="toggle-setting" data-key="' + key + '" aria-label="' + label + '"></button>';
    const bv = balanceView();

    els.settingsBody.innerHTML =
      '<div class="sec-label">API 密钥</div>' +
      '<div class="card"><div class="srow"><span class="key-icon">' + ICON.key + '</span>' +
      '<div class="key-meta"><div class="k">DeepSeek API Key</div><div class="v">' + esc(has ? state.keyInfo.mask : '未设置') + '</div></div>' + statusHtml + '</div>' +
      '<div class="btn-row"><button class="btn" type="button" data-act="test-key">测试连接</button>' +
      '<button class="btn ghost" type="button" data-act="open-key-modal">' + (has ? '更换密钥' : '填写密钥') + '</button>' +
      '<span class="lat" id="settingsLatency">' + esc(lat) + '</span></div></div>' +
      '<div class="sec-note">' + ICON.lock + '<span>密钥使用 Android Keystore (AES-GCM) 加密，仅保存在本机；只会发送到 api.deepseek.com。</span></div>' +

      '<div class="sec-label">余额与充值</div>' +
      '<div class="card"><div class="srow"><span class="key-icon">' + ICON.wallet + '</span>' +
      '<div class="key-meta"><div class="k">DeepSeek API 余额</div><div class="v bal-v">' + esc(bv.value) + '</div>' +
      (bv.detail ? '<div class="bal-detail">' + esc(bv.detail) + '</div>' : '') + '</div>' + bv.badge + '</div>' +
      '<div class="btn-row"><button class="btn" type="button" data-act="refresh-balance"' + (has && state.balance.status !== 'loading' ? '' : ' disabled') + '>' + (state.balance.status === 'loading' ? '查询中…' : '刷新余额') + '</button>' +
      '<button class="btn ghost" type="button" data-act="open-usage">用量 / 账单</button>' +
      '<button class="btn primary" type="button" data-act="open-topup">去充值</button>' +
      '<span class="lat">' + esc(bv.when) + '</span></div></div>' +
      '<div class="sec-note">' + ICON.info + '<span>余额通过 DeepSeek 官方接口 /user/balance 查询，按金额（CNY/USD）显示；DeepSeek 按 token 用量计费。充值与账单会跳转到 platform.deepseek.com 官方网页，支付需在该网页完成。</span></div>' +

      '<div class="sec-label">模型</div>' +
      '<div class="card">' + modelRows + effortHtml + '</div>' +
      '<div class="sec-note">' + ICON.info + '<span>deepseek-v4-pro 不支持图片理解；开启联网搜索或附带图片时，本次请求会自动改用 deepseek-flash。阅读链接工具仅 deepseek-flash 生效。</span></div>' +

      '<div class="sec-label">能力</div>' +
      '<div class="card">' +
      '<div class="srow"><span class="slabel">联网搜索<small>使用 DeepSeek 服务端联网搜索，并附引用来源</small></span>' + toggle('webSearch', s.webSearch, '联网搜索') + '</div>' +
      '<div class="srow"><span class="slabel">阅读链接<small>自动读取消息中的网页（仅 deepseek-flash）</small></span>' + toggle('readUrl', s.readUrl, '阅读链接') + '</div>' +
      '<div class="srow"><span class="slabel">图片理解<small>识别截图、图表与文字（由 deepseek-flash 提供）</small></span><button class="toggle on" type="button" disabled aria-label="图片理解"></button></div>' +
      '</div>' +

      '<div class="sec-label">外观与数据</div>' +
      '<div class="card">' + themeHtml +
      '<button class="row-btn" type="button" data-act="export"><span>导出对话记录</span>' + ICON.chevron + '</button>' +
      '<button class="row-btn danger" type="button" data-act="clear-all"><span>清空本地会话</span>' + ICON.chevron + '</button></div>' +

      '<div class="sec-label">更新</div>' +
      '<div class="card"><div class="update-row">' +
      '<div class="u-label">当前版本 v' + esc(app.versionName) + '（build ' + app.versionCode + '）</div>' +
      '<div class="u-label">更新源（GitHub 上的 update.json 地址，HTTPS）</div>' +
      '<div class="url-row"><input class="url-input" id="updateUrlInput" type="url" value="' + escAttr(s.updateUrl || '') + '" placeholder="https://raw.githubusercontent.com/.../update.json" spellcheck="false" autocomplete="off">' +
      '<button class="btn" type="button" data-act="save-update-url">保存</button></div>' +
      '<div class="update-status ' + esc(state.updateMsg.cls || '') + '" id="updateStatus">' + esc(updateStatusText()) + '</div></div>' +
      '<div class="srow"><span class="slabel">启动时自动检查更新<small>每天最多一次，只检查不自动安装</small></span>' + toggle('autoUpdateCheck', s.autoUpdateCheck, '自动检查更新') + '</div>' +
      '<div class="btn-row"><button class="btn primary" type="button" data-act="check-update"' + (state.updateChecking ? ' disabled' : '') + '>' + (state.updateChecking ? '检查中…' : '检查更新') + '</button><span class="lat">需联网</span></div></div>' +
      '<div class="sec-note">' + ICON.shield + '<span>更新包会校验 SHA-256 与签名，只有签名一致的版本才能覆盖安装；安装前会弹出系统确认。首次使用更新功能需允许「大肥鱼」安装未知应用。</span></div>' +
      '<div class="settings-foot">大肥鱼 · v' + esc(app.versionName) + '<br>仅支持 DeepSeek 官方 API · 由 DeepSeek 模型驱动</div>';
  }

  /* ---------------- composer ---------------- */
  function toggleTool(key) {
    if (typeof state.settings[key] !== 'boolean') return;
    state.settings[key] = !state.settings[key];
    saveSettings();
    updateComposer();
  }
  function autoGrowInput() {
    const ta = els.input; if (!ta) return;
    ta.style.height = 'auto';
    const h = Math.min(120, Math.max(24, ta.scrollHeight));
    ta.style.height = h + 'px';
  }
  function updateSendButton() {
    const btn = els.btnSend; if (!btn) return;
    if (state.streaming) {
      btn.classList.add('stop');
      btn.disabled = false;
      btn.innerHTML = ICON.stop;
      btn.setAttribute('aria-label', '停止');
    } else {
      btn.classList.remove('stop');
      btn.innerHTML = ICON.send;
      btn.setAttribute('aria-label', '发送');
      btn.disabled = !(els.input && els.input.value.trim()) && state.attachments.length === 0;
    }
  }
  function renderAttachRow() {
    if (!els.attachRow) return;
    const items = [];
    state.attachments.forEach((a, i) => {
      items.push('<div class="attach-item"><img src="' + escAttr(a.url || '') + '" alt="">' +
        '<button class="attach-x" type="button" data-act="remove-attach" data-idx="' + i + '" aria-label="移除图片">×</button></div>');
    });
    if (state.pickPending) items.push('<div class="attach-item"><div class="attach-spinner"><span class="spinner"></span></div></div>');
    els.attachRow.innerHTML = items.join('');
    els.attachRow.hidden = items.length === 0;
  }
  function updateComposer() {
    if (!els.modelPillName) return;
    els.modelPillName.textContent = state.settings.model;
    els.btnWebSearch.classList.toggle('on', !!state.settings.webSearch);
    els.btnThinking.classList.toggle('on', !!state.settings.thinking);
    els.btnDraw.classList.toggle('on', !!state.settings.drawMode);
    const showHint = state.settings.model === 'deepseek-v4-pro' && (state.settings.webSearch || state.attachments.length > 0);
    if (els.compatHint) {
      els.compatHint.hidden = !showHint;
      els.compatHint.textContent = (state.attachments.length > 0 && !state.settings.webSearch)
        ? '图片识别将自动使用 deepseek-flash'
        : '联网搜索 / 图片识别将自动使用 deepseek-flash';
    }
    renderAttachRow();
    autoGrowInput();
    updateSendButton();
    updateReminders();
  }
  function pickImageFlow() {
    if (state.pickPending) return;
    if (state.attachments.length >= 4) { toast('最多添加 4 张图片'); return; }
    state.pickPending = true;
    updateComposer();
    try { NF.pickImage(); }
    catch (e) { state.pickPending = false; updateComposer(); toast('无法打开图片选择器'); }
  }

  /* ---------------- markdown ---------------- */
  function collectToolInfo(blocks, meta, streaming) {
    const sources = [];
    const sourceIndex = new Map();
    const steps = [];
    let hasDeep = false, hasRead = false, hasImage = false;
    function addSource(url, title, site) {
      if (!url || sourceIndex.has(url)) return;
      sourceIndex.set(url, sources.length + 1);
      sources.push({ url: url, title: title || url, site: site || hostOf(url) });
    }
    for (const b of blocks) {
      if (!b || typeof b !== 'object') continue;
      const t = b.type;
      if (t === 'server_tool_use') {
        const kind = b.kind || '';
        const input = b.input || {};
        const action = input.action || '';
        let label = '联网搜索', text = '';
        if (kind === 'deep_search' || kind === 'deep_image_search') hasDeep = true;
        if (kind === 'read_link') { hasRead = true; label = '阅读链接'; text = input.url || ''; }
        else if (kind === 'image_search' || kind === 'deep_image_search') { hasImage = true; label = '图片搜索'; text = Array.isArray(input.queries) ? input.queries.join(' · ') : ''; }
        else if (action === 'open_page') { label = '打开网页'; text = input.url || ''; }
        else if (action === 'find_in_page') { label = '页内查找'; text = (input.pattern || '') + (input.url ? ' · ' + input.url : ''); }
        else { text = Array.isArray(input.queries) ? input.queries.join(' · ') : (input.url || ''); }
        steps.push({ label: label, text: text });
      } else if (t === 'web_search_tool_result') {
        const c = b.content;
        if (Array.isArray(c)) {
          for (const item of c) {
            if (!item) continue;
            if (item.type === 'web_search_result') addSource(item.url, item.title, item.site_name);
            else if (item.type === 'web_search_tool_result_error') steps.push({ label: '搜索失败', text: item.error_code || '' });
          }
        } else if (c && c.type === 'web_search_tool_result_error') {
          steps.push({ label: '搜索失败', text: c.error_code || '' });
        }
      } else if (t === 'web_fetch_tool_result') {
        const c = b.content;
        if (c && c.type === 'web_fetch_result') {
          addSource(c.url, (c.content && c.content.title) || c.url, hostOf(c.url));
        } else if (c && c.type === 'web_fetch_tool_result_error') {
          steps.push({ label: '打开网页失败', text: c.error_code || '' });
        }
      } else if (t === 'text' && Array.isArray(b.citations)) {
        for (const cit of b.citations) {
          if (cit && cit.url) addSource(cit.url, cit.title, hostOf(cit.url));
        }
      }
    }
    return { sources: sources, sourceIndex: sourceIndex, steps: steps, hasDeep: hasDeep, hasRead: hasRead, hasImage: hasImage };
  }

  function renderMarkdownBlocks(blocks, tools) {
    let raw = '';
    for (const b of blocks) {
      if (!b || b.type !== 'text') continue;
      raw += (b.text || '');
      const cites = Array.isArray(b.citations) ? b.citations : [];
      for (const c of cites) {
        const idx = c && c.url ? tools.sourceIndex.get(c.url) : 0;
        if (idx) raw += '@@CITE' + idx + '@@';
      }
    }
    return markdownToHtml(raw, tools);
  }

  function markdownToHtml(raw, tools) {
    let html;
    try { html = marked.parse(raw || '', { gfm: true, breaks: true }); }
    catch (e) { html = '<p>' + esc(raw || '').replace(/\n/g, '<br>') + '</p>'; }
    try {
      html = DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true },
        FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'option', 'link', 'meta', 'base', 'svg', 'math'],
        FORBID_ATTR: ['style', 'onerror', 'onclick', 'onload']
      });
    } catch (e) {}
    html = html.replace(/@@CITE(\d+)@@/g, function (m, n) {
      const i = Number(n);
      const src = tools.sources[i - 1];
      if (!src) return '';
      return '<a class="cite" href="' + escAttr(src.url) + '" data-url="' + escAttr(src.url) + '">' + i + '</a>';
    });
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    tmp.querySelectorAll('a[href]').forEach(a => { a.setAttribute('rel', 'noopener noreferrer'); });
    tmp.querySelectorAll('table').forEach(function (table) {
      if (table.parentElement && table.parentElement.classList.contains('table-wrap')) return;
      const wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    });
    tmp.querySelectorAll('pre').forEach(function (pre) {
      const codeEl = pre.querySelector('code');
      const codeText = codeEl ? codeEl.textContent : pre.textContent;
      const cls = codeEl ? (codeEl.className || '') : '';
      const m = /language-([\w+#.-]+)/.exec(cls);
      const lang = m ? m[1] : '';
      const trimmed = String(codeText || '').trim();
      const isSvg = /^<svg[\s>]/i.test(trimmed) && /<\/svg>\s*$/i.test(trimmed) &&
        (!lang || ['svg', 'xml', 'html', 'htm'].includes(lang.toLowerCase()));
      if (isSvg) {
        const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(trimmed);
        const card = document.createElement('div');
        card.className = 'svg-card';
        card.innerHTML = '<div class="svg-preview"><img src="' + escAttr(dataUrl) + '" alt="SVG 图像"></div>' +
          '<div class="svg-bar"><span class="svg-label">' + ICON.image + '<span>SVG 图像</span></span>' +
          '<button type="button" data-act="save-svg">保存图片</button>' +
          '<button type="button" data-act="toggle-svg-code">查看代码</button></div>' +
          '<pre class="svg-code" hidden><code>' + esc(trimmed) + '</code></pre>';
        pre.replaceWith(card);
      } else {
        const wrap = document.createElement('div');
        wrap.className = 'codeblock';
        wrap.innerHTML = '<div class="code-head"><span class="lang">' + esc(lang || 'code') + '</span>' +
          '<button class="code-btn" type="button" data-act="copy-code">' + ICON.copy + '<span>复制</span></button></div>' +
          '<pre><code class="' + escAttr(cls) + '">' + esc(codeText) + '</code></pre>';
        pre.replaceWith(wrap);
      }
    });
    return tmp.innerHTML;
  }

  /* ---------------- chat rendering ---------------- */
  function emptyHtml() {
    return '<div class="empty"><img class="empty-logo" src="icon.png" alt=""><h1>你好，我是大肥鱼</h1>' +
      '<p>DeepSeek 驱动 · 支持联网搜索、图片理解与 SVG 绘图</p><div class="suggests">' +
      SUGGESTS.map(s => '<button class="suggest" type="button" data-act="suggest" data-kind="' + s.kind + '">' +
        '<span class="s-emoji">' + s.emoji + '</span><b>' + esc(s.title) + '</b><span>' + esc(s.desc) + '</span></button>').join('') +
      '</div></div>';
  }

  function renderUserMessage(m, idx) {
    const blocks = Array.isArray(m.content) ? m.content : [];
    const text = blocks.filter(b => b && b.type === 'text').map(b => b.text || '').join('\n');
    const imgs = blocks.filter(b => b && b.type === 'image_ref' && b.imageId);
    let html = '<div class="msg-row user-row" data-idx="' + idx + '"><div class="user-stack">';
    if (imgs.length) {
      html += '<div class="u-imgs">' + imgs.map(b => {
        const url = b.url || ('https://appassets.local/img/' + b.imageId + '.jpg');
        return '<img class="u-img" src="' + escAttr(url) + '" alt="图片" data-preview="' + escAttr(url) + '">';
      }).join('') + '</div>';
    }
    if (text) html += '<div class="bubble-user">' + esc(text) + '</div>';
    html += '</div></div>';
    return html;
  }

  function assistantInner(m, streaming, isLast) {
    const meta = m.meta || {};
    const blocks = Array.isArray(m.content) ? m.content.filter(b => b && typeof b === 'object') : [];
    const tools = collectToolInfo(blocks, meta, streaming);
    const thinkText = blocks.filter(b => b.type === 'thinking').map(b => b.thinking || '').join('\n\n').trim();
    const hasText = blocks.some(b => b.type === 'text' && (b.text || '').length > 0);
    let html = '';

    if (thinkText || (streaming && meta.thinking)) {
      let label;
      if (streaming) label = hasText ? '已深度思考' : '深度思考中…';
      else {
        const secs = Math.max(1, Math.round((meta.thinkMs || 0) / 1000));
        label = '已深度思考（' + secs + ' 秒）';
      }
      const open = streaming && !hasText;
      html += '<div class="think' + (open ? ' open' : '') + '">' +
        '<button class="think-head" type="button" data-toggle="think">' + ICON.spark + '<span>' + esc(label) + '</span>' +
        (streaming && !hasText ? '<span class="spinner"></span>' : '') +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></button>' +
        '<div class="think-body">' + esc(thinkText || '思考中…') + '</div></div>';
    }

    if (tools.sources.length || tools.steps.length) {
      const count = tools.sources.length;
      let title;
      if (count > 0) {
        if (tools.hasDeep) title = '已深度思考搜索 · ' + count + ' 个来源';
        else if (tools.hasRead) title = '已阅读链接 · ' + count + ' 个网页';
        else if (tools.hasImage) title = '已搜索图片 · ' + count + ' 张';
        else title = '已联网搜索 · ' + count + ' 个来源';
      } else if (streaming) {
        if (tools.hasDeep) title = '深度思考搜索中…';
        else if (tools.hasRead) title = '正在阅读链接…';
        else if (tools.hasImage) title = '正在搜索图片…';
        else title = '联网搜索中…';
      } else {
        title = '联网搜索完成（无结果）';
      }
      html += '<div class="search-card"><button class="search-head" type="button" data-toggle="search">' + ICON.globe +
        '<span>' + esc(title) + '</span>' + (streaming && count === 0 ? '<span class="spinner"></span>' : '') +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>' +
        '<div class="search-body">' +
        tools.steps.map(s => '<div class="search-step"><span class="st-dot"></span><div><b>' + esc(s.label) + '</b> ' + esc(s.text) + '</div></div>').join('') +
        (count ? '<div class="src-list">' + tools.sources.map((s, i) =>
          '<a class="src-item" href="' + escAttr(s.url) + '" data-url="' + escAttr(s.url) + '"><span class="src-num">' + (i + 1) + '</span>' +
          '<div class="src-main"><div class="src-title">' + esc(s.title || s.url) + '</div><div class="src-site">' + esc(s.site || hostOf(s.url)) + '</div></div></a>').join('') + '</div>' : '') +
        '</div></div>';
    }

    if (hasText) {
      html += '<div class="answer">' + renderMarkdownBlocks(blocks, tools) + '</div>';
    } else if (streaming) {
      html += '<div class="typing"><i></i><i></i><i></i></div>';
    }

    if (meta.refusal) html += '<div class="refusal-note">该回答因内容安全策略被拒绝或中止，请修改问题后重试。</div>';
    if (meta.error) {
      html += '<div class="err-box"><div class="err-main">' + esc(meta.error) + '</div>' +
        ((!streaming && isLast) ? '<button class="err-retry" type="button" data-act="retry">重试</button>' : '') + '</div>';
    }
    if (!streaming && (hasText || meta.error)) {
      html += '<div class="actions">' +
        (hasText ? '<button class="act-btn" type="button" data-act="copy-msg">' + ICON.copy + '<span>复制</span></button>' : '') +
        (isLast ? '<button class="act-btn" type="button" data-act="regen">' + ICON.refresh + '<span>重新生成</span></button>' : '') +
        '</div>';
    }
    if (!streaming && meta.cost && typeof meta.cost.yuan === 'number') {
      const c = meta.cost;
      const detail = '按 DeepSeek 官网定价估算（' + (c.tier === 'peak' ? '高峰时段' : '空闲时段') + '）' +
        ' · 输入未命中 ' + (c.inputMiss || 0) + ' tokens' +
        ' · 缓存命中 ' + (c.cacheHit || 0) + ' tokens' +
        ' · 输出 ' + (c.output || 0) + ' tokens' +
        (c.model ? ' · ' + c.model : '');
      html += '<div class="turn-cost" title="' + escAttr(detail) + '">本次花费约 <b>' + fmtCost(c.yuan) + '</b>' +
        '<span class="turn-cost-tier">' + (c.tier === 'peak' ? '高峰时段' : '空闲时段') + '</span></div>';
    }
    return html;
  }

  function renderMessage(m, idx, conv, isLast) {
    if (m.role === 'user') return renderUserMessage(m, idx);
    const streaming = !!(state.streaming && state.streaming.msg === m);
    return '<div class="msg-row assistant" data-idx="' + idx + '"' + (streaming ? ' id="stream-msg"' : '') + '>' +
      '<img class="avatar" src="icon.png" alt=""><div class="body">' + assistantInner(m, streaming, isLast) + '</div></div>';
  }

  function renderChat(forceBottom) {
    updateComposer();
    if (!els.messages) return;
    const conv = activeConv();
    if (!conv || !conv.messages.length) {
      els.messages.innerHTML = emptyHtml();
      if (els.btnScrollBottom) els.btnScrollBottom.hidden = true;
      return;
    }
    const near = isNearBottom();
    let html = '';
    conv.messages.forEach((m, i) => {
      if (m && m.role === 'assistant' && m.meta && m.meta.usage && !m.meta.cost) {
        m.meta.cost = computeTurnCost(m.meta.model || 'deepseek-flash', m.meta.usage, m.meta.startedAt);
      }
      html += renderMessage(m, i, conv, i === conv.messages.length - 1);
    });
    els.messages.innerHTML = html;
    if (forceBottom || near) scrollToBottom(true);
    updateScrollBottomBtn();
  }

  function renderAll() {
    renderChat(true);
    renderDrawer();
    updateComposer();
    updateBanner();
  }

  function scheduleStreamRender() {
    if (!state.streaming || streamRenderTimer) return;
    streamRenderTimer = setTimeout(function () {
      streamRenderTimer = null;
      const st = state.streaming;
      if (!st || st.done) return;
      const conv = state.conversations.find(c => c.id === st.convId);
      if (!conv || state.activeId !== conv.id) return;
      const el = $('stream-msg');
      if (!el) { renderChat(false); return; }
      const near = isNearBottom();
      el.innerHTML = '<img class="avatar" src="icon.png" alt=""><div class="body">' + assistantInner(st.msg, true, false) + '</div>';
      if (near) scrollToBottom(true);
      updateScrollBottomBtn();
    }, 70);
  }

  /* ---------------- AI request / stream ---------------- */
  function systemPrompt(opts) {
    const d = new Date();
    const dateStr = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    let p = '你是“大肥鱼”，一个友好、可靠的 AI 助手，由 DeepSeek 模型提供支持。请使用用户的语言回答，力求准确、清晰、简洁；对不确定的信息请如实说明。当前日期：' + dateStr + '（北京时间）。';
    p += '\n\n当用户明确要求你创作图像、插画、海报或图表时，请优先输出一个完整、可独立渲染的 SVG 代码块（使用 ```svg 代码块），界面会自动把它渲染成图片并支持保存为 PNG；不要引用外部图片、外部字体或脚本。';
    if (opts.drawMode) p += '\n\n' + DRAW_PROMPT;
    const hasTools = opts.model === 'deepseek-flash' && (opts.webSearch || opts.readUrl);
    if (hasTools) p += '\n\n当问题涉及最新信息、事实核查或用户给出链接时，请按需使用联网搜索、阅读链接工具，并在回答中给出引用来源。';
    return p;
  }

  function buildApiMessages(conv) {
    const out = [];
    for (const m of (conv.messages || [])) {
      if (m.role === 'user') {
        const content = [];
        for (const b of (m.content || [])) {
          if (b.type === 'text' && b.text) content.push({ type: 'text', text: b.text });
          else if (b.type === 'image_ref') content.push({ type: 'image_ref', imageId: b.imageId, mediaType: b.mediaType || 'image/jpeg' });
        }
        if (content.length) out.push({ role: 'user', content: content });
      } else if (m.role === 'assistant') {
        if (!m.meta || !m.meta.complete) {
          // Never resend partial thinking / tool blocks from an interrupted turn.
          const texts = (m.content || []).filter(b => b && b.type === 'text' && b.text).map(b => ({ type: 'text', text: b.text }));
          if (texts.length) out.push({ role: 'assistant', content: texts });
          continue;
        }
        let blocks = [];
        try { blocks = JSON.parse(JSON.stringify(m.content || [])); } catch (e) { blocks = []; }
        // A thinking block without a signature (e.g. a truncated/aborted turn) must not be replayed.
        blocks = blocks.filter(b => b && !(b.type === 'thinking' && !b.signature));
        if (blocks.length) out.push({ role: 'assistant', content: blocks });
      }
    }
    // Merge consecutive user turns (can happen after an empty/aborted assistant turn)
    const merged = [];
    for (const m of out) {
      const prev = merged[merged.length - 1];
      if (m.role === 'user' && prev && prev.role === 'user') {
        prev.content = prev.content.concat(m.content);
      } else {
        merged.push(m);
      }
    }
    return merged;
  }

  function currentOpts(hasImages) {
    let model = state.settings.model === 'deepseek-v4-pro' ? 'deepseek-v4-pro' : 'deepseek-flash';
    if (hasImages || state.settings.webSearch) model = 'deepseek-flash';
    return {
      model: model,
      effort: state.settings.effort || 'high',
      webSearch: !!state.settings.webSearch,
      readUrl: !!state.settings.readUrl,
      thinking: !!state.settings.thinking,
      drawMode: !!state.settings.drawMode
    };
  }

  function buildPayload(conv, opts) {
    const payload = {
      model: opts.model,
      max_tokens: 16384,
      stream: true,
      thinking: { type: opts.thinking ? 'enabled' : 'disabled' },
      system: systemPrompt(opts),
      messages: buildApiMessages(conv)
    };
    if (opts.thinking) payload.output_config = { effort: opts.effort || 'high' };
    if (opts.model === 'deepseek-flash') {
      const tools = [];
      if (opts.webSearch) tools.push({ type: 'deepseek_web_search', name: 'deepseek_web_search' });
      if (opts.readUrl) tools.push({ type: 'deepseek_read_url', name: 'deepseek_read_url' });
      if (tools.length) payload.tools = tools;
      if (!conv.titled) payload.title = { enabled: true };
    }
    return payload;
  }

  function newConversation() {
    return { id: uid('c'), title: '', titled: false, createdAt: now(), updatedAt: now(), messages: [] };
  }

  function sendMessage() {
    if (state.streaming) return;
    const text = els.input.value.trim();
    const atts = state.attachments.slice();
    if (!text && !atts.length) return;
    if (!state.keyInfo.hasKey) { showOnboarding(); return; }
    let conv = activeConv();
    if (!conv) {
      conv = newConversation();
      state.conversations.unshift(conv);
      state.activeId = conv.id;
    }
    const content = [];
    if (text) content.push({ type: 'text', text: text });
    atts.forEach(a => content.push({
      type: 'image_ref', imageId: a.id, mediaType: a.mediaType || 'image/jpeg',
      url: a.url, name: a.name, width: a.width, height: a.height, size: a.size
    }));
    conv.messages.push({ role: 'user', content: content, ts: now() });
    if (!conv.title) conv.title = text ? (text.length > 24 ? text.slice(0, 24) + '…' : text) : '图片对话';
    conv.updatedAt = now();
    state.attachments = [];
    els.input.value = '';
    autoGrowInput();
    const opts = currentOpts(atts.length > 0);
    state.settings.lastActiveId = conv.id;
    saveSettings();
    renderChat(true);
    runAssistant(conv, opts);
  }

  function regenerate() {
    if (state.streaming) return;
    const conv = activeConv();
    if (!conv || !conv.messages.length) return;
    while (conv.messages.length && conv.messages[conv.messages.length - 1].role === 'assistant') conv.messages.pop();
    const last = conv.messages[conv.messages.length - 1];
    if (!last || last.role !== 'user') { renderChat(true); return; }
    const hasImages = (last.content || []).some(b => b.type === 'image_ref');
    const opts = currentOpts(hasImages);
    renderChat(true);
    runAssistant(conv, opts);
  }

  function runAssistant(conv, opts) {
    const reqId = uid('req');
    const msg = {
      role: 'assistant', content: [],
      meta: Object.assign({}, opts, { complete: false, startedAt: now(), error: '', stopped: false, stopReason: '', usage: null })
    };
    conv.messages.push(msg);
    conv.updatedAt = now();
    state.streaming = {
      reqId: reqId, convId: conv.id, msg: msg, startedAt: now(), textStart: 0, thinkStart: 0,
      stopReason: '', usage: null, title: '', apiModel: '', aborted: false, done: false
    };
    persistConversations();
    renderChat(true);
    renderDrawer();
    let payload;
    try { payload = buildPayload(conv, opts); }
    catch (e) { failStream(state.streaming, '构建请求失败：' + (e && e.message ? e.message : e)); return; }
    try { NF.sendMessage(reqId, JSON.stringify(payload)); }
    catch (e) { failStream(state.streaming, '无法调用本地接口：' + (e && e.message ? e.message : e)); }
  }

  function httpErrText(status, message) {
    let hint = '';
    if (status === 401) hint = 'API Key 无效或已过期，请到设置中检查。';
    else if (status === 402) hint = '账户余额不足，请到 DeepSeek 开放平台充值。';
    else if (status === 429) hint = '请求过于频繁，请稍后再试。';
    else if (status === 400) {
      if (/content exists risk|content.*risk|内容安全|risk/i.test(message || '')) hint = '输入内容被安全策略拦截，请修改后重试。';
      else hint = '请求参数错误。';
    } else if (status >= 500) hint = 'DeepSeek 服务暂时不可用，请稍后重试。';
    else hint = '请求失败。';
    return hint + (message ? '\n' + message : '');
  }

  function stopStreaming() {
    const st = state.streaming;
    if (!st) return;
    st.aborted = true;
    try { NF.abort(st.reqId); } catch (e) {}
    finalizeStream(st, true);
  }

  function finalizeStream(st, stopped) {
    if (!st || st.done) return;
    st.done = true;
    if (state.streaming === st) state.streaming = null;
    const conv = state.conversations.find(c => c.id === st.convId);
    const msg = st.msg;
    const meta = msg.meta || (msg.meta = {});
    if (Array.isArray(msg.content)) msg.content = msg.content.filter(b => b && typeof b === 'object');
    else msg.content = [];
    meta.stopped = !!stopped;
    meta.stopReason = st.stopReason || '';
    meta.usage = st.usage || null;
    meta.model = st.apiModel || meta.model;
    if (st.startInputTokens > 0) meta.contextTokens = st.startInputTokens;
    if (meta.usage) meta.cost = computeTurnCost(meta.model || 'deepseek-flash', meta.usage, st.startedAt || meta.startedAt);
    if (st.thinkStart || st.textStart) {
      meta.thinkMs = Math.max(0, (st.textStart || now()) - st.startedAt);
    } else {
      meta.thinkMs = meta.thinkMs || 0;
    }
    if (stopped) {
      meta.complete = false;
    } else if (!st.stopReason) {
      meta.complete = false;
      if (!meta.error) meta.error = '连接中断，回答可能不完整，请重试。';
    } else {
      meta.complete = true;
      if (st.stopReason === 'refusal') meta.refusal = true;
    }
    if (st.title && conv) { conv.title = st.title; conv.titled = true; }
    if (conv) {
      conv.updatedAt = now();
      if (meta.complete && !conv.titled) conv.titled = true;
      const hasText = (msg.content || []).some(b => b.type === 'text' && b.text);
      if (!hasText && !meta.error && !stopped) {
        meta.error = '模型没有返回内容，请重试。';
        meta.complete = false;
      }
      if (stopped && (!msg.content || !msg.content.length)) {
        conv.messages = conv.messages.filter(m => m !== msg);
      }
    }
    persistConversations();
    if (conv && state.activeId === conv.id) renderChat(false);
    renderDrawer();
    updateComposer();
    if (!stopped && !meta.error) checkBalanceAfterTurn();
  }

  function failStream(st, message) {
    if (!st || st.done) return;
    st.msg.meta = st.msg.meta || {};
    st.msg.meta.error = message || '请求失败';
    st.msg.meta.complete = false;
    st.done = true;
    if (state.streaming === st) state.streaming = null;
    try { NF.abort(st.reqId); } catch (e) {}
    persistConversations();
    if (state.activeId === st.convId) renderChat(false);
    renderDrawer();
    updateComposer();
  }

  window.__onStream = function (reqId, type, dataStr) {
    const st = state.streaming;
    if (!st || st.reqId !== reqId || st.done) return;
    let data = null;
    try { data = dataStr ? JSON.parse(dataStr) : null; } catch (e) { data = null; }
    switch (type) {
      case 'message_start':
        if (data && data.message) {
          st.apiModel = data.message.model || st.apiModel;
          const su = data.message.usage;
          if (su) {
            st.startInputTokens = (Number(su.input_tokens) || 0)
              + (Number(su.cache_read_input_tokens) || 0)
              + (Number(su.cache_creation_input_tokens) || 0);
          }
        }
        break;
      case 'content_block_start': {
        if (!data) break;
        const idx = Number(data.index) || 0;
        const block = JSON.parse(JSON.stringify(data.content_block || {}));
        if (block.type === 'thinking') {
          if (!('thinking' in block)) block.thinking = '';
          if (!('signature' in block)) block.signature = '';
          st.thinkStart = st.thinkStart || now();
        }
        if (block.type === 'text' && !('text' in block)) block.text = '';
        if (block.type === 'text') st.textStart = st.textStart || now();
        st.msg.content[idx] = block;
        scheduleStreamRender();
        break;
      }
      case 'content_block_delta': {
        if (!data) break;
        const idx = Number(data.index) || 0;
        const block = st.msg.content[idx];
        const d = data.delta || {};
        if (!block) break;
        if (d.type === 'thinking_delta') block.thinking = (block.thinking || '') + (d.thinking || '');
        else if (d.type === 'signature_delta') block.signature = (block.signature || '') + (d.signature || '');
        else if (d.type === 'text_delta') {
          block.text = (block.text || '') + (d.text || '');
          st.textStart = st.textStart || now();
        } else if (d.type === 'citations_delta') {
          if (d.citation) {
            if (!Array.isArray(block.citations)) block.citations = [];
            block.citations.push(d.citation);
          }
        }
        scheduleStreamRender();
        break;
      }
      case 'message_delta':
        if (data) {
          if (data.delta) {
            if (data.delta.stop_reason) st.stopReason = data.delta.stop_reason;
            if (data.delta.title) st.title = String(data.delta.title);
          }
          if (data.usage) st.usage = data.usage;
        }
        break;
      case 'message_stop':
        finalizeStream(st, false);
        break;
      case 'error': {
        const m = (data && data.error && data.error.message) || (data && data.message) || '生成失败';
        failStream(st, m);
        break;
      }
      case 'http_error': {
        const status = data ? Number(data.status) : 0;
        failStream(st, httpErrText(status, data && data.message));
        break;
      }
      case 'client_error':
      case 'net_error':
        failStream(st, (data && data.message) || '网络请求失败');
        break;
      case 'end':
        if (!st.done) {
          if (st.aborted) finalizeStream(st, true);
          else if (st.stopReason) finalizeStream(st, false);
          else failStream(st, '连接中断，回答可能不完整，请重试。');
        }
        break;
      default:
        break;
    }
  };

  /* ---------------- modals ---------------- */
  function openModal(innerHtml, opts) {
    opts = opts || {};
    const center = opts.center !== false;
    els.modalRoot.innerHTML = '<div class="modal-scrim' + (center ? ' center' : '') + '" data-modal-scrim="1">' +
      '<div class="modal" role="dialog" aria-modal="true">' + innerHtml + '</div></div>';
    state.modal = { type: opts.type || 'generic', center: center, locked: !!opts.locked };
    if (opts.focus !== false) {
      const inp = els.modalRoot.querySelector('input, textarea');
      if (inp) setTimeout(function () { try { inp.focus(); } catch (e) {} }, 120);
    }
  }
  function closeModal(force) {
    if (state.modal && state.modal.locked && !force) return;
    state.modal = null;
    if (els.modalRoot) els.modalRoot.innerHTML = '';
  }
  function showConfirm(title, text, yesLabel, danger, cb) {
    state.confirmCb = cb;
    openModal('<h3 class="modal-title">' + esc(title) + '</h3><p class="modal-text">' + esc(text) + '</p>' +
      '<div class="modal-actions"><button class="mbtn" type="button" data-act="close-modal">取消</button>' +
      '<button class="mbtn ' + (danger ? 'danger' : 'primary') + '" type="button" data-act="confirm-yes">' + esc(yesLabel || '确定') + '</button></div>',
      { center: true, type: 'confirm', focus: false });
  }
  function showPrompt(title, value, cb) {
    state.promptCb = cb;
    openModal('<h3 class="modal-title">' + esc(title) + '</h3>' +
      '<input class="modal-input" id="promptInput" type="text" maxlength="60" value="' + escAttr(value || '') + '" autocomplete="off">' +
      '<div class="modal-actions"><button class="mbtn" type="button" data-act="close-modal">取消</button>' +
      '<button class="mbtn primary" type="button" data-act="prompt-save">确定</button></div>',
      { center: true, type: 'prompt' });
  }
  function showConvMenu(id) {
    const conv = state.conversations.find(c => c.id === id);
    if (!conv) return;
    state.sheetConvId = id;
    openModal('<div class="sheet-title">' + esc(conv.title || '新对话') + '</div>' +
      '<button class="sheet-item" type="button" data-act="conv-rename">' + ICON.edit + '<span>重命名</span></button>' +
      '<button class="sheet-item danger" type="button" data-act="conv-delete">' + ICON.trash + '<span>删除会话</span></button>' +
      '<button class="sheet-item" type="button" data-act="close-modal"><span>取消</span></button>',
      { center: false, type: 'sheet', focus: false });
  }
  function showModelSheet() {
    const s = state.settings;
    const options = MODELS.map(m =>
      '<button class="model-option" type="button" data-act="model-select" data-model="' + m.id + '">' +
      '<span class="radio ' + (s.model === m.id ? 'on' : '') + '"></span>' +
      '<div class="mmeta"><div class="t">' + m.name + '</div><div class="tags">' + m.tags.map(t => '<span class="tag blue">' + t + '</span>').join('') + '</div>' +
      '<div class="d">' + esc(m.desc) + '</div></div></button>').join('');
    openModal('<div class="sheet-title">选择模型</div>' + options +
      '<div class="effort-row"><span class="slabel">思考强度</span><div class="seg">' +
      [['low', '低'], ['high', '高'], ['max', '最大']].map(([v, l]) =>
        '<button type="button" data-act="effort" data-val="' + v + '" class="' + (s.effort === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div>' +
      '<div class="modal-note">deepseek-flash 支持联网搜索、阅读链接与图片理解；deepseek-v4-pro 推理更强但不支持识图。开启联网搜索或附带图片时，会自动使用 deepseek-flash。思考强度仅开启“深度思考”时生效。</div>',
      { center: false, type: 'model', focus: false });
  }

  function showOnboarding() {
    openModal('<div class="onboard-head"><img src="icon.png" alt=""><h2>欢迎使用大肥鱼</h2>' +
      '<p>接入 DeepSeek 官方 API，开始聊天。<br>仅支持 DeepSeek API · Key 加密保存在本机</p></div>' +
      '<div class="onboard-form">' +
      '<input class="modal-input" id="onboardKey" type="password" placeholder="sk-..." autocomplete="off" spellcheck="false">' +
      '<div class="key-status" id="onboardStatus"></div>' +
      '<button class="link-btn" type="button" data-act="open-key-page">没有 Key？去 DeepSeek 开放平台获取 →</button>' +
      '<div class="modal-actions"><button class="mbtn" type="button" data-act="close-modal">稍后</button>' +
      '<button class="mbtn primary" type="button" data-act="onboard-save">保存并开始</button></div>' +
      '<div class="modal-note">保存后可随时在「设置」中测试连接或更换 Key。</div></div>',
      { center: true, type: 'onboarding' });
  }
  function openKeyModal() {
    const has = state.keyInfo.hasKey;
    openModal('<h3 class="modal-title">' + (has ? '更换 API 密钥' : '填写 API 密钥') + '</h3>' +
      '<p class="modal-text">仅支持 DeepSeek 官方 API（api.deepseek.com）。密钥将使用 Android Keystore 加密后保存在本机。</p>' +
      '<input class="modal-input" id="apiKeyInput" type="password" placeholder="' + (has ? '输入新的 API Key（sk-...）' : 'sk-...') + '" autocomplete="off" spellcheck="false">' +
      '<div class="key-status" id="keyStatus"></div>' +
      '<button class="link-btn" type="button" data-act="open-key-page">去 DeepSeek 开放平台获取 API Key →</button>' +
      '<div class="modal-actions"><button class="mbtn" type="button" data-act="test-key">测试连接</button>' +
      '<button class="mbtn primary" type="button" data-act="save-key">' + (has ? '保存新密钥' : '保存') + '</button></div>',
      { center: true, type: 'api' });
  }

  function setKeyStatus(text, cls, id) {
    const el = $(id || 'keyStatus');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'key-status ' + (cls || '');
  }
  function onboardSave() {
    const inp = $('onboardKey');
    const v = inp ? inp.value.trim() : '';
    if (!v) { setKeyStatus('请输入 API Key', 'err', 'onboardStatus'); return; }
    const r = saveKey(v);
    if (!r.ok) { setKeyStatus(r.error || '保存失败', 'err', 'onboardStatus'); return; }
    closeModal(true);
    toast('API Key 已保存');
    updateComposer();
    maybeAutoUpdate();
  }
  function saveKeyFromModal() {
    const inp = $('apiKeyInput');
    const v = inp ? inp.value.trim() : '';
    if (!v) {
      if (state.keyInfo.hasKey) { closeModal(true); return; }
      setKeyStatus('请输入 API Key', 'err');
      return;
    }
    const r = saveKey(v);
    if (!r.ok) { setKeyStatus(r.error || '保存失败', 'err'); return; }
    closeModal(true);
    toast('API Key 已保存');
    updateComposer();
    refreshSettingsView(true);
    if (state.settingsOpen) fetchBalance(false);
    maybeAutoUpdate();
  }
  function testKeyAction() {
    const modal = state.modal && state.modal.type === 'api';
    if (modal) {
      const inp = $('apiKeyInput');
      const v = inp ? inp.value.trim() : '';
      if (v) {
        const r = saveKey(v);
        if (!r.ok) { setKeyStatus(r.error || '保存失败', 'err'); return; }
        if (inp) inp.value = '';
      }
      if (!state.keyInfo.hasKey) { setKeyStatus('请先输入 API Key', 'err'); return; }
      setKeyStatus('正在测试连接…', '');
      try { NF.testConnection(); } catch (e) { setKeyStatus('无法发起测试', 'err'); }
      return;
    }
    if (!state.keyInfo.hasKey) { toast('请先填写 API Key'); openKeyModal(); return; }
    const lat = $('settingsLatency');
    if (lat) lat.textContent = '测试中…';
    try { NF.testConnection(); } catch (e) { toast('无法发起测试'); }
  }

  /* ---------------- updates ---------------- */
  function updateBanner() {
    if (!els.updateBanner) return;
    const m = state.updateManifest;
    const cur = Number(state.appInfo.versionCode) || 0;
    if (m && Number(m.versionCode) > cur) {
      els.updateBanner.hidden = false;
      els.updateBannerText.textContent = '发现新版本 v' + (m.versionName || m.versionCode);
    } else {
      els.updateBanner.hidden = true;
    }
  }
  function setUpdateMsg(text, cls) {
    state.updateMsg = { text: text || '', cls: cls || '' };
    const u = $('updateStatus');
    if (u) { u.textContent = text || ''; u.className = 'update-status ' + (cls || ''); }
  }
  function syncUpdateUrlFromInput() {
    const inp = $('updateUrlInput');
    if (!inp) return;
    const v = inp.value.trim();
    if (v !== state.settings.updateUrl) {
      state.settings.updateUrl = v;
      saveSettings();
    }
  }
  function saveUpdateUrlFromSettings() {
    syncUpdateUrlFromInput();
    const u = (state.settings.updateUrl || '').trim();
    if (u && !/^https:\/\//i.test(u)) {
      toast('更新源必须是 HTTPS 地址');
      return;
    }
    state.updateMsg = { text: '', cls: '' };
    refreshSettingsView(true);
    toast(u ? '更新源已保存' : '已清空更新源');
  }
  function checkUpdate(manual) {
    if (state.updateChecking) return;
    syncUpdateUrlFromInput();
    const url = (state.settings.updateUrl || '').trim();
    if (!/^https:\/\//i.test(url)) {
      setUpdateMsg('请先填写 HTTPS 更新源地址', 'err');
      refreshSettingsView(true);
      if (manual) toast('请先在设置中填写 HTTPS 更新源地址');
      return;
    }
    state.updateChecking = true;
    state.updateCheckManual = !!manual;
    setUpdateMsg('正在检查更新…', '');
    refreshSettingsView(true);
    try { NF.checkUpdate(url); }
    catch (e) {
      state.updateChecking = false;
      setUpdateMsg('检查失败：' + (e.message || '无法调用更新接口'), 'err');
      refreshSettingsView(true);
    }
  }
  window.__onUpdateChecked = function (obj) {
    state.updateChecking = false;
    const manual = state.updateCheckManual;
    state.updateCheckManual = false;
    if (!obj || !obj.ok) {
      const msg = (obj && obj.error) || '网络错误';
      setUpdateMsg('检查失败：' + msg, 'err');
      refreshSettingsView(true);
      if (manual) toast('检查更新失败：' + msg);
      return;
    }
    const m = obj.manifest || {};
    state.settings.lastUpdateCheck = now();
    saveSettings();
    const latest = Number(m.versionCode) || 0;
    const current = Number(state.appInfo.versionCode) || 0;
    if (latest > current) {
      state.updateManifest = m;
      setUpdateMsg('发现新版本 v' + (m.versionName || latest), 'ok');
      updateBanner();
      refreshSettingsView(true);
      if (manual) openUpdateDialog();
    } else {
      state.updateManifest = null;
      setUpdateMsg('已是最新版本', 'ok');
      updateBanner();
      refreshSettingsView(true);
      if (manual) toast('已是最新版本');
    }
  };
  function updateAreaHtml() {
    const d = state.download;
    if (!d) {
      return '<div class="modal-actions"><button class="mbtn" type="button" data-act="close-modal">稍后</button>' +
        '<button class="mbtn primary" type="button" data-act="update-download">立即更新</button></div>';
    }
    if (d.status === 'downloading') {
      const pct = d.total > 0 ? Math.min(100, Math.round(d.received / d.total * 100)) : 0;
      return '<div class="progress-wrap"><div class="progress-bar" style="width:' + pct + '%"></div></div>' +
        '<div class="progress-text">正在下载… ' + fmtBytes(d.received) + (d.total ? ' / ' + fmtBytes(d.total) : '') + (d.total ? '（' + pct + '%）' : '') + '</div>' +
        '<div class="modal-actions"><button class="mbtn" type="button" data-act="close-modal">后台下载</button>' +
        '<button class="mbtn danger" type="button" data-act="update-cancel">取消下载</button></div>';
    }
    if (d.status === 'done') {
      return '<div class="update-result ok">下载完成，SHA-256 校验通过。</div>' +
        (d.installMsg ? '<div class="update-result ' + (d.installCls || '') + '">' + esc(d.installMsg) + '</div>' : '') +
        '<div class="modal-actions"><button class="mbtn" type="button" data-act="close-modal">稍后</button>' +
        '<button class="mbtn primary" type="button" data-act="update-install">安装更新</button></div>';
    }
    return '<div class="update-result err">' + esc(d.error || '下载失败') + '</div>' +
      '<div class="modal-actions"><button class="mbtn" type="button" data-act="close-modal">关闭</button>' +
      '<button class="mbtn primary" type="button" data-act="update-download">重试下载</button></div>';
  }
  function refreshUpdateArea() {
    const area = $('updateArea');
    if (area) area.innerHTML = updateAreaHtml();
  }
  function openUpdateDialog() {
    const m = state.updateManifest;
    if (!m) return;
    const cur = Number(state.appInfo.versionCode) || 0;
    if (!(Number(m.versionCode) > cur)) { toast('已是最新版本'); return; }
    const log = Array.isArray(m.changelog) ? m.changelog : (m.changelog ? [String(m.changelog)] : []);
    openModal('<h3 class="modal-title">发现新版本</h3>' +
      '<div class="update-version"><b>v' + esc(m.versionName || m.versionCode) + '</b> · 当前 v' + esc(state.appInfo.versionName) + '（build ' + state.appInfo.versionCode + '）</div>' +
      (log.length ? '<ul class="update-log">' + log.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
      '<div class="update-meta">安装包 ' + fmtBytes(Number(m.size) || 0) + ' · SHA-256 ' + esc(String(m.sha256 || '').slice(0, 16)) + '…</div>' +
      '<div id="updateArea">' + updateAreaHtml() + '</div>' +
      '<div class="modal-note">下载后会校验 SHA-256 与签名，再由系统安装器确认覆盖安装；你的会话与设置会保留。</div>',
      { center: true, type: 'update', focus: false });
  }
  function startUpdateDownload() {
    const m = state.updateManifest;
    if (!m) return;
    if (state.download && state.download.status === 'downloading') return;
    const reqId = uid('upd');
    state.download = { reqId: reqId, received: 0, total: Number(m.size) || 0, status: 'downloading', error: '', installMsg: '', installCls: '' };
    refreshUpdateArea();
    try { NF.downloadUpdate(m.apkUrl, m.sha256, reqId); }
    catch (e) {
      state.download.status = 'error';
      state.download.error = '无法开始下载：' + (e.message || e);
      refreshUpdateArea();
    }
  }
  function cancelUpdateDownload() {
    if (!state.download || state.download.status !== 'downloading') return;
    try { NF.cancelUpdate(state.download.reqId); } catch (e) {}
    const area = $('updateArea');
    if (area) { const pt = area.querySelector('.progress-text'); if (pt) pt.textContent = '正在取消下载…'; }
  }
  function installUpdate() {
    if (!state.download || state.download.status !== 'done') return;
    let can = 'false';
    try { can = String(NF.canInstallPackages()); } catch (e) {}
    if (can !== 'true') {
      state.download.installMsg = '请开启「允许安装未知应用」，返回后点击「安装更新」重试。';
      state.download.installCls = 'err';
      try { NF.openInstallPermissionSettings(); } catch (e) {}
      refreshUpdateArea();
      return;
    }
    state.download.installMsg = '正在准备安装…';
    state.download.installCls = '';
    refreshUpdateArea();
    try { NF.installUpdate(); }
    catch (e) {
      state.download.installMsg = '安装失败：' + (e.message || e);
      state.download.installCls = 'err';
      refreshUpdateArea();
    }
  }
  window.__onUpdateProgress = function (obj) {
    if (!obj || !state.download || obj.id !== state.download.reqId) return;
    state.download.received = Number(obj.received) || 0;
    if (Number(obj.total) > 0) state.download.total = Number(obj.total);
    const area = $('updateArea');
    if (area && state.download.status === 'downloading') {
      const d = state.download;
      const pct = d.total > 0 ? Math.min(100, Math.round(d.received / d.total * 100)) : 0;
      const bar = area.querySelector('.progress-bar');
      const txt = area.querySelector('.progress-text');
      if (bar) bar.style.width = pct + '%';
      if (txt) txt.textContent = '正在下载… ' + fmtBytes(d.received) + (d.total ? ' / ' + fmtBytes(d.total) : '') + (d.total ? '（' + pct + '%）' : '');
    }
  };
  window.__onUpdateDownloaded = function (obj) {
    if (!obj || !state.download || obj.id !== state.download.reqId) return;
    if (obj.ok) {
      state.download.status = 'done';
      state.download.error = '';
    } else {
      state.download.status = obj.cancelled ? 'cancelled' : 'error';
      state.download.error = obj.error || (obj.cancelled ? '已取消下载' : '下载失败');
    }
    refreshUpdateArea();
    if (!document.getElementById('updateArea')) {
      if (obj.ok) toast('更新包已下载并校验通过，可在设置 → 更新中安装');
      else if (!obj.cancelled) toast('更新下载失败：' + state.download.error);
    }
  };
  window.__onUpdateInstallResult = function (obj) {
    if (!obj) return;
    let msg = obj.message || '';
    let cls = obj.ok ? 'ok' : (obj.needPermission || obj.pending ? '' : 'err');
    if (obj.pending) { msg = msg || '已调起系统安装器，请确认覆盖安装'; cls = ''; }
    if (obj.ok && !obj.pending) { msg = msg || '安装完成'; cls = 'ok'; }
    if (state.download) {
      state.download.installMsg = msg;
      state.download.installCls = cls;
    }
    refreshUpdateArea();
    if (!document.getElementById('updateArea')) toast(msg);
  };
  function maybeAutoUpdate() {
    const s = state.settings;
    if (!s.autoUpdateCheck || !s.updateUrl || state.updateChecking) return;
    const last = Number(s.lastUpdateCheck) || 0;
    if (now() - last < 24 * 3600 * 1000) return;
    setTimeout(function () { checkUpdate(false); }, 500);
  }

  /* ---------------- actions ---------------- */
  function handleAct(act, el, e) {
    switch (act) {
      case 'close-modal': closeModal(true); return true;
      case 'confirm-yes': {
        const cb = state.confirmCb; state.confirmCb = null;
        closeModal(true);
        if (typeof cb === 'function') cb();
        return true;
      }
      case 'prompt-save': {
        const inp = $('promptInput'); const v = inp ? inp.value.trim() : '';
        const cb = state.promptCb; state.promptCb = null;
        closeModal(true);
        if (v && typeof cb === 'function') cb(v);
        return true;
      }
      case 'open-key-page':
        try { NF.openUrl('https://platform.deepseek.com/api_keys'); } catch (err) {}
        return true;
      case 'onboard-save': onboardSave(); return true;
      case 'save-key': saveKeyFromModal(); return true;
      case 'test-key': testKeyAction(); return true;
      case 'open-key-modal': openKeyModal(); return true;
      case 'refresh-balance': fetchBalance(true); return true;
      case 'open-topup':
        try { NF.openUrl('https://platform.deepseek.com/top_up'); } catch (err) {}
        return true;
      case 'open-usage':
        try { NF.openUrl('https://platform.deepseek.com/usage'); } catch (err) {}
        return true;
      case 'model-select': {
        const m = el.getAttribute('data-model');
        if (m === 'deepseek-flash' || m === 'deepseek-v4-pro') {
          state.settings.model = m; saveSettings(); updateComposer();
          if (state.modal && state.modal.type === 'model') showModelSheet();
          else refreshSettingsView(true);
        }
        return true;
      }
      case 'effort': {
        const v = el.getAttribute('data-val');
        if (['low', 'high', 'max'].includes(v)) {
          state.settings.effort = v; saveSettings(); updateComposer();
          if (state.modal && state.modal.type === 'model') showModelSheet();
          else refreshSettingsView(true);
        }
        return true;
      }
      case 'toggle-setting': {
        const k = el.getAttribute('data-key');
        if (k && typeof state.settings[k] === 'boolean') {
          state.settings[k] = !state.settings[k];
          saveSettings(); updateComposer(); refreshSettingsView(true);
        }
        return true;
      }
      case 'theme': {
        const v = el.getAttribute('data-val');
        if (['dark', 'light', 'system'].includes(v)) {
          state.settings.theme = v; saveSettings(); applyTheme(); refreshSettingsView(true);
        }
        return true;
      }
      case 'open-settings': openSettings(); return true;
      case 'open-conv': {
        const id = el.getAttribute('data-id');
        if (id) switchConversation(id);
        return true;
      }
      case 'conv-more': {
        const id = el.getAttribute('data-id');
        if (id) showConvMenu(id);
        return true;
      }
      case 'conv-rename': {
        const id = state.sheetConvId; closeModal(true);
        const conv = state.conversations.find(c => c.id === id);
        if (conv) showPrompt('重命名会话', conv.title || '', function (v) {
          conv.title = v.slice(0, 60); conv.titled = true;
          persistConversations(); renderDrawer();
        });
        return true;
      }
      case 'conv-delete': {
        const id = state.sheetConvId; closeModal(true);
        const conv = state.conversations.find(c => c.id === id);
        if (conv) showConfirm('删除会话', '确定删除「' + (conv.title || '新对话') + '」吗？删除后无法恢复。', '删除', true, function () { deleteConversation(id); });
        return true;
      }
      case 'remove-attach': {
        const i = Number(el.getAttribute('data-idx'));
        if (!isNaN(i)) { state.attachments.splice(i, 1); updateComposer(); }
        return true;
      }
      case 'suggest': applySuggest(el.getAttribute('data-kind')); return true;
      case 'export': exportConversations(); return true;
      case 'clear-all':
        showConfirm('清空本地会话', '确定清空全部本地会话吗？此操作不可恢复；API Key 与设置会保留。', '清空', true, clearAllConversations);
        return true;
      case 'save-update-url': saveUpdateUrlFromSettings(); return true;
      case 'check-update': checkUpdate(true); return true;
      case 'update-download': startUpdateDownload(); return true;
      case 'update-cancel': cancelUpdateDownload(); return true;
      case 'update-install': installUpdate(); return true;
      case 'copy-msg': copyMessage(el); return true;
      case 'copy-code': copyCode(el); return true;
      case 'save-svg': {
        const card = el.closest('.svg-card');
        const code = card ? card.querySelector('.svg-code code') : null;
        if (code) saveSvgAsPng(code.textContent || '');
        return true;
      }
      case 'toggle-svg-code': {
        const card = el.closest('.svg-card');
        const pre = card ? card.querySelector('.svg-code') : null;
        if (pre) {
          const show = pre.hasAttribute('hidden');
          if (show) pre.removeAttribute('hidden'); else pre.setAttribute('hidden', '');
          el.textContent = show ? '收起代码' : '查看代码';
        }
        return true;
      }
      case 'regen':
      case 'retry': regenerate(); return true;
      default: return false;
    }
  }

  function applySuggest(kind) {
    const s = SUGGESTS.find(x => x.kind === kind);
    if (!s) return;
    if (s.draw) { state.settings.drawMode = true; saveSettings(); }
    if (s.text) { els.input.value = s.text; }
    autoGrowInput(); updateComposer();
    if (s.attach) {
      state.pickPending = true; updateComposer();
      try { NF.pickImage(); } catch (e) { state.pickPending = false; updateComposer(); toast('无法打开图片选择器'); }
    }
    try { els.input.focus(); } catch (e) {}
  }

  function copyMessage(el) {
    const row = el.closest('.msg-row');
    const conv = activeConv();
    if (!row || !conv) return;
    const idx = Number(row.getAttribute('data-idx'));
    const msg = conv.messages[idx];
    if (!msg) return;
    const text = (msg.content || []).filter(b => b && b.type === 'text').map(b => b.text || '').join('\n\n').trim();
    if (!text) { toast('没有可复制的文字'); return; }
    try { NF.copyText(text); toast('已复制'); } catch (e) { toast('复制失败'); }
  }
  function copyCode(el) {
    const wrap = el.closest('.codeblock');
    const code = wrap ? wrap.querySelector('code') : null;
    if (!code) return;
    try { NF.copyText(code.textContent || ''); toast('已复制'); } catch (e) { toast('复制失败'); }
  }

  /* ---------------- svg -> png ---------------- */
  function parseSvgSize(svg) {
    let w = 0, h = 0;
    const tag = svg.match(/<svg[^>]*>/i);
    if (tag) {
      const tw = /\swidth\s*=\s*["']\s*([\d.]+)\s*(?:px)?\s*["']/i.exec(tag[0]);
      const th = /\sheight\s*=\s*["']\s*([\d.]+)\s*(?:px)?\s*["']/i.exec(tag[0]);
      if (tw) w = parseFloat(tw[1]);
      if (th) h = parseFloat(th[1]);
    }
    if ((!w || !h) && /viewBox\s*=/i.test(svg)) {
      const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(svg);
      if (vb) { w = parseFloat(vb[1]); h = parseFloat(vb[2]); }
    }
    if (!w || !h || !isFinite(w) || !isFinite(h)) { w = 800; h = 600; }
    return { w: w, h: h };
  }
  function svgToPng(svgText) {
    return new Promise(function (resolve, reject) {
      const size = parseSvgSize(svgText);
      let scale = Math.min(2, 2048 / Math.max(size.w, size.h));
      if (!(scale > 0) || !isFinite(scale)) scale = 1;
      const cw = Math.max(1, Math.round(size.w * scale));
      const ch = Math.max(1, Math.round(size.h * scale));
      if (cw * ch > 16e6) { reject(new Error('图像尺寸过大，无法导出')); return; }
      const img = new Image();
      img.onload = function () {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = cw; canvas.height = ch;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('无法创建画布');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          resolve(canvas.toDataURL('image/png').split(',')[1]);
        } catch (e) { reject(new Error('无法导出图像：' + (e.message || e))); }
      };
      img.onerror = function () { reject(new Error('SVG 渲染失败，无法导出')); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
    });
  }
  function saveSvgAsPng(svgText) {
    toast('正在生成 PNG…');
    svgToPng(svgText).then(function (b64) {
      try { NF.saveImage(b64, 'dafeiyu-' + Date.now() + '.png'); }
      catch (e) { toast('保存失败：' + (e.message || e)); }
    }).catch(function (e) { toast(e.message || '保存失败'); });
  }

  /* ---------------- preview ---------------- */
  function openPreview(src) {
    if (!src) return;
    els.imagePreviewImg.src = src;
    els.imagePreview.hidden = false;
  }
  function closePreview() {
    if (!els.imagePreview) return;
    els.imagePreview.hidden = true;
    els.imagePreviewImg.removeAttribute('src');
  }

  /* ---------------- global callbacks from Android ---------------- */
  window.__onTestResult = function (res) {
    res = res || {};
    state.settings.lastTestOk = !!res.ok;
    state.settings.lastTestLatency = Number(res.latency) || 0;
    saveSettings();
    const msg = (res.ok ? '连接成功' : '连接失败') + (res.message ? '：' + res.message : '') +
      (res.ok && res.latency ? '（' + res.latency + ' ms）' : '');
    if (state.modal && state.modal.type === 'api') setKeyStatus(msg, res.ok ? 'ok' : 'err');
    renderDrawerFoot();
    if (state.settingsOpen) {
      const latEl = $('settingsLatency');
      if (latEl) latEl.textContent = res.ok && res.latency ? ('延迟 ' + res.latency + ' ms') : '';
      refreshSettingsView(true);
    }
    if (res.ok && state.settingsOpen) fetchBalance(false);
    if (!res.ok) toast('连接失败：' + (res.message || '未知错误'));
  };

  window.__onBalance = function (res) {
    res = res || {};
    const at = now();
    if (res.ok) state.balance = { status: 'ok', data: res, message: '', at: at };
    else state.balance = { status: 'error', data: state.balance ? state.balance.data : null, message: res.message || '查询失败', at: at };
    const silent = state.balanceSilent;
    state.balanceSilent = false;
    if (state.settingsOpen) refreshSettingsView(true);
    updateReminders();
    if (!res.ok && !silent) toast('余额查询失败：' + (res.message || '未知错误'));
  };

  window.__onImagePicked = function (obj) {
    state.pickPending = false;
    if (obj && obj.ok && obj.id) {
      if (state.attachments.length >= 4) toast('最多添加 4 张图片');
      else {
        state.attachments.push(obj);
        if (state.settings.model === 'deepseek-v4-pro') toast('图片识别将使用 deepseek-flash');
      }
    } else if (obj && obj.error && obj.error !== '已取消选择') {
      toast(obj.error);
    }
    updateComposer();
  };
  window.__onImageSaved = function (ok, msg) { toast(msg || (ok ? '已保存到相册' : '保存失败')); };
  window.__onExported = function (ok, msg) { toast(msg || (ok ? '已导出对话记录' : '导出失败')); };
  window.__onSystemTheme = function () { if (state.settings.theme === 'system') applyTheme(); };

  window.__handleBack = function () {
    if (state.modal) {
      if (state.modal.locked) return true;
      closeModal(true);
      return true;
    }
    if (els.imagePreview && !els.imagePreview.hidden) { closePreview(); return true; }
    if (state.settingsOpen) { closeSettings(); return true; }
    if (state.drawerOpen) { closeDrawer(); return true; }
    return false;
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
