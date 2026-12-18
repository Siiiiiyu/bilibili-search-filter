// ==UserScript==
// @name         B 站搜索过滤 · Lv2 与短促销
// @namespace    local.bili.search.quiet
// @version      1.1.0
// @description  可隐藏 Lv3 及以下账号，支持调整等级上限、按 UID 和短促销规则过滤。仅本地隐藏，不执行站内拉黑。
// @match        https://search.bilibili.com/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// ==/UserScript==

(async function () {
  'use strict';
  if (!document.body || document.querySelector('#bqs-tools-v1')) return;
  const KEY = 'bqs-rules-1';
  const base = {
    block: ['3707048460028009'], allow: [], seconds: 60, mode: 'combo', source: 'card', maxLevel: 3,
    words: ['好价', '神价', '券后', '领券', '到手价', '限时直降', '历史低价', '到手仅', '补贴后仅', '折后价']
  };
  const usingGM = typeof GM_getValue === 'function';
  const read = async key => usingGM ? GM_getValue(key, null) : (await chrome.storage.local.get(key))[key];
  const write = async (key, val) => usingGM ? GM_setValue(key, val) : chrome.storage.local.set({[key]: val});
  const unique = arr => Array.from(new Set(arr));
  const idPattern = /^[1-9]\d{0,19}$/;
  function uidFrom(value) {
    // 保持字符串形式。兼容带语言前缀的空间链接，忽略跟踪参数中的数字。
    let s = String(value || '').trim();
    if (idPattern.test(s)) return s;
    if (/^space\.bilibili\.com\//i.test(s)) s = 'https://' + s;
    try {
      const url = new URL(s, 'https://search.bilibili.com');
      if (url.hostname !== 'space.bilibili.com' || !/^https?:$/.test(url.protocol)) return '';
      return url.pathname.match(/^\/(?:[a-z]{2,3}(?:-[a-z]{2,8})?\/)?([1-9]\d{0,19})(?:\/|$)/i)?.[1] || '';
    } catch { return ''; }
  }
  function parseList(s) {
    const parts = s.split(/[\s,，、;；]+/).filter(Boolean);
    const ids = parts.map(uidFrom);
    if (ids.includes('')) throw Error('无法识别「' + parts[ids.indexOf('')].slice(0,40) + '」。请填 UID 或完整空间链接。');
    return unique(ids);
  }
  function timeInSeconds(text) {
    const s = String(text || '').trim();
    if (!/^(?:\d+:)?\d{1,3}:[0-5]\d$/.test(s)) return 0;
    return s.split(':').reduce((n, p) => n * 60 + Number(p), 0);
  }
  const compact = str => str.normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200d\ufeff]+/gu, '');
  const GROUP = '.b-user-video-card, .b-user-info-card';
  const CARD = '.bili-video-card';
  function tile(el) {
    // 只隐藏单一结果所在的栅格，不能把相邻作者或整行一起藏掉。
    const parent = el.parentElement;
    if (parent && parent.childElementCount === 1 &&
        (parent.matches('.video-list-item, .video-item, .bili-video-card__wrap--inner') ||
         /(?:^|\s)col[_-]/.test(parent.className) ||
         parent.parentElement?.matches('.video-list.row,.media-list.row'))) return parent;
    return el;
  }
  function readCard(el) {
    const t = el.querySelector('.bili-video-card__info--tit, h3[title], h3');
    const href = el.querySelector('a[href*="/video/"]')?.getAttribute('href') || '';
    const title = (t?.getAttribute('title') || t?.textContent || '').trim();
    const length = el.querySelector('.bili-video-card__stats__duration, .duration')?.textContent || '';
    const videoID = href.match(/\/video\/((?:BV|av)[a-z0-9]+)/i)?.[1] || '';
    return {el, title, length: length.trim(), secs: timeInSeconds(length), videoID};
  }
  function collect() {
    const users = new Map();
    function add(uid, name, group, el) {
      if (!uid) return;
      if (!users.has(uid)) users.set(uid, {uid, name, groups: [], videos: []});
      const u = users.get(uid);
      if (!u.name) u.name = name;
      if (group) u.groups.push(group);
      if (el) u.videos.push(readCard(el));
    }
    for (const group of document.querySelectorAll(GROUP)) {
      const a = group.querySelector('a.user-name[href], .user-content h2 a[href*="space.bilibili.com"], h2 a[href*="space.bilibili.com"]') ||
                group.querySelector('a[href*="space.bilibili.com"]');
      const uid = uidFrom(a?.getAttribute('href'));
      const name = a?.textContent.trim() || '';
      add(uid, name, group, null);
      if (uid) for (const el of group.querySelectorAll(CARD)) {
        if (el.closest(GROUP) === group) users.get(uid).videos.push(readCard(el));
      }
    }
    for (const el of document.querySelectorAll(CARD)) {
      if (el.closest(GROUP)) continue;
      const a = el.querySelector('a.bili-video-card__info--owner[href], a[href*="space.bilibili.com"]');
      const name = (a?.querySelector('.bili-video-card__info--author')?.textContent || a?.textContent?.split('·')[0] || '').trim();
      add(uidFrom(a?.getAttribute('href')), name, null, el);
    }
    return users;
  }

  // 只接受明确的账号等级。评论区粉丝勋章、VIP 类型、权限 rank 均不参与。
  function levelValue(x) {
    return (typeof x === 'number' || typeof x === 'string') && /^[0-6]$/.test(String(x)) ? Number(x) : null;
  }
  function badgeLevel(user) {
    for (const root of [...user.groups, ...user.videos.map(v => v.el)]) {
      const badge = root.querySelector('h2 .level-icon, h2 [data-level], .bili-video-card__info--owner .level-icon, .bili-video-card__info--owner [data-level]');
      if (!badge) continue;
      const lv = levelValue(badge.getAttribute('data-level'));
      if (lv !== null) return lv;
      const use = badge.querySelector('use');
      for (const attr of [badge.title, badge.getAttribute('aria-label'), badge.getAttribute('title'),
                          badge.getAttribute('alt'), use?.getAttribute('href'), use?.getAttribute('xlink:href'), badge.textContent]) {
        const match = String(attr || '').trim().match(/(?:^|[#_-])(?:lv|level|等级)[-_ .]*([0-6])$/i);
        if (match) return Number(match[1]);
      }
      // 用户搜索的 LV2 图标没有文字。匹配已核对的形状和颜色，改版时宁可返回未知。
      const path = badge.querySelector('path');
      if (badge.getAttribute('viewBox') === '0 0 26 14' &&
          path?.getAttribute('fill')?.toUpperCase() === '#8BD29B') {
        const d = path.getAttribute('d') || '';
        if (d.length === 1512 && d.startsWith('M24.3302 1C24.6689') && d.endsWith('23.0608 2.3506Z')) return 2;
      }
    }
    return null;
  }

  const CACHE = 'bqs-levels-1';
  const levels = new Map(), missed = new Set();
  function loadRules(saved) {
    return {...base, ...saved, maxLevel: levelValue(saved?.maxLevel) ?? base.maxLevel};
  }
  let rules = loadRules(await read(KEY));
  for (const [id, pair] of Object.entries(await read(CACHE) || {})) {
    if (idPattern.test(id) && Array.isArray(pair) && pair[1] > Date.now() && levelValue(pair[0]) !== null)
      levels.set(id, [Number(pair[0]), pair[1]]);
  }
  let saveTimer;
  function remember(id, lv) {
    if (levelValue(lv) === null || (levels.get(id)?.[0] === lv && levels.get(id)[1] > Date.now())) return;
    levels.delete(id);
    levels.set(id, [lv, Date.now() + 6 * 3600000]);
    if (levels.size > 500) levels.delete(levels.keys().next().value);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => write(CACHE, Object.fromEntries(levels)).catch(() => {}), 250);
  }
  let page = new Map(), waiting = [], pending = false, lookupError = '', nextQuery = 0;
  let queryTimer, peek = false, locationKey = location.href;
  function lookupSoon() {
    if (!queryTimer && !pending && !peek && !lookupError && waiting.length && rules.source !== 'page' && !document.hidden)
      queryTimer = setTimeout(lookup, Math.max(180, nextQuery - Date.now()));
  }
  async function lookup() {
    queryTimer = 0;
    if (pending || peek || lookupError || !waiting.length || rules.source === 'page' || document.hidden) return;
    const source = rules.source;
    const ids = waiting.slice(0, source === 'batch' ? 45 : 1);
    const url = source === 'batch' ?
      'https://api.vc.bilibili.com/account/v1/user/cards?uids=' + ids.join(',') :
      'https://api.bilibili.com/x/web-interface/card?mid=' + ids[0];
    pending = true;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8500);
    try {
      // 只读站内用户卡片。由浏览器按域发送现有登录态，不读取、保存或复制 Cookie。
      const response = await fetch(url, {method: 'GET', credentials: 'include', mode: 'cors',
        referrerPolicy: 'origin', redirect: 'error', signal: ctrl.signal});
      if (!response.ok) throw Error('HTTP ' + response.status);
      const json = await response.json();
      if (json.code !== 0) throw Error(json.code === -101 ? '需登录 B 站' : '返回码 ' + String(json.code).slice(0,10));
      const rows = source === 'batch' ? json.data : [json.data?.card];
      if (!Array.isArray(rows)) throw Error('响应格式变化');
      const found = new Map();
      for (const row of rows) {
        const id = String(row?.mid);
        const lv = levelValue(source === 'batch' ? row?.level : row?.level_info?.current_level);
        if (ids.includes(id) && lv !== null) found.set(id, lv);
      }
      for (const id of ids) {
        if (found.has(id)) remember(id, found.get(id));
        else if (rules.source === source) missed.add(id);
      }
      if (!found.size) throw Error('未返回匹配的账号等级');
    } catch (e) {
      // 网络、未登录、限流、验证码等情况都停止查询，不尝试替代接口。
      if (source === rules.source) lookupError = e.name === 'AbortError' ? '查询超时' :
        (e instanceof TypeError || e instanceof SyntaxError ? '请求受限或网络异常' : e.message);
    } finally {
      clearTimeout(timer);
      pending = false;
      nextQuery = Date.now() + 1200;
      scan();
    }
  }

  function decide(users) {
    const allow = new Set(rules.allow), deny = new Set(rules.block), hide = new Set();
    const levelOnly = rules.mode === 'level' || rules.mode === 'upto';
    const words = rules.words.map(w => [w, compact(w)]).filter(([, word]) => word);
    waiting = [];
    for (const u of users.values()) {
      const badge = badgeLevel(u);
      if (badge !== null) remember(u.uid, badge);
      const cached = levels.get(u.uid);
      u.lv = badge ?? (cached && cached[1] > Date.now() ? cached[0] : null);
      u.white = allow.has(u.uid);
      u.black = !u.white && deny.has(u.uid);
      const hits = [];
      for (const v of u.videos) {
        if (v.secs <= 0 || v.secs > rules.seconds) continue;
        const title = compact(v.title);
        const match = words.find(([, word]) => title.includes(word));
        if (match) { v.word = match[0]; hits.push(v); }
      }
      const relevant = levelOnly || (rules.mode === 'combo' && hits.length > 0);
      u.unknown = !u.white && !u.black && relevant && u.lv === null;
      if (u.unknown && !missed.has(u.uid)) waiting.push(u.uid);
      // 未知等级是 null，直接比较时 JS 会将其转换成 0。仅接受已确认的整数等级。
      const levelHit = levelOnly && Number.isInteger(u.lv) && u.lv >= 0 &&
        (rules.mode === 'level' ? u.lv === 2 : u.lv <= rules.maxLevel);
      const promo = rules.mode === 'promo' || (rules.mode === 'combo' && u.lv === 2);
      const total = new Set(u.videos.map(v => v.videoID || v.el)).size;
      const n = new Set(hits.map(v => v.videoID).filter(Boolean)).size;
      const repeat = promo && n >= 3 && n * 3 >= total * 2;
      u.whole = !u.white && (u.black || levelHit || repeat);
      u.filtered = u.white ? [] : u.whole ? u.videos : promo ? hits : [];
      u.hidden = u.whole || u.filtered.length > 0;
      if (u.whole) {
        for (const g of u.groups) hide.add(tile(g));
      }
      for (const v of u.filtered) {
        if (!u.whole || !v.el.closest(GROUP)) hide.add(tile(v.el));
      }
      u.reason = u.white ? '白名单' : u.black ? '本地屏蔽名单' :
        levelHit ? (rules.mode === 'level' ? '等级恰好为 Lv2' : '账号等级 Lv' + u.lv + ' ≤ Lv' + rules.maxLevel) :
        repeat ? '短促销 ' + n + '/' + total + '，本页隐藏此 UP' :
        u.hidden ? hits[0].length + ' · 标题含“' + hits[0].word + '”' :
        u.unknown ? '等级未知，已保留' : '保留';
    }
    for (const a of document.querySelectorAll('a.watch-more[href*="space.bilibili.com"]')) {
      if (users.get(uidFrom(a.getAttribute('href')))?.whole) {
        hide.add(a.parentElement.childElementCount === 1 && a.parentElement.matches('.i_wrapper') ? a.parentElement : a);
      }
    }
    return hide;
  }

  const sheet = document.createElement('style');
  sheet.textContent = `
    [data-bqs-hidden] {display:none!important}
    :where([data-bqs-owner]) {position:relative}
    button.bqs-hide-up {position:absolute!important;z-index:20;top:7px;left:7px;
      background:#172a38e8;color:white;border:0;border-radius:6px;cursor:pointer;
      font:500 12px/1.5 system-ui,sans-serif;padding:4px 8px;display:none}
    [data-bqs-owner]:hover > button.bqs-hide-up,[data-bqs-owner]:focus-within > button.bqs-hide-up {display:block}
    button.bqs-hide-up:hover{background:#036e7a}
    .b-user-info-card > button.bqs-hide-up,.b-user-video-card > button.bqs-hide-up {left:auto;right:9px}
  `;
  document.head.append(sheet);
  const host = document.createElement('div');
  host.id = 'bqs-tools-v1';
  document.body.append(host);
  const ui = host.attachShadow({mode:'open'});
  ui.innerHTML = `
    <style>
      :host{all:initial;color-scheme:light;position:fixed;left:18px;bottom:24px;
        z-index:2147483600;color:#172939;font:14px/1.55 system-ui,"Microsoft YaHei",sans-serif}
      *{box-sizing:border-box} [hidden]{display:none!important}
      button,select,input,textarea{color:inherit;font:inherit;border:1px solid #d5dfe6;background:#fff;border-radius:8px;
        padding:7px 10px;line-height:1.45}button{cursor:pointer;white-space:nowrap;font-size:13px;font-weight:550}
      button:hover{background:#edf6f6;border-color:#94c7c7}button:focus-visible,select:focus,input:focus,textarea:focus{outline:2px solid #158996;outline-offset:1px}
      button.main{color:#fff;background:#076d75;border-color:#076d75}button.main:hover{background:#04535a}
      #open{display:flex;align-items:center;gap:8px;background:#132f43;color:white;border:1px solid #ffffff44;
        border-radius:22px;padding:9px 14px;box-shadow:0 3px 14px #142c4226}#open:hover{background:#076d75}
      #badge{color:#acede5;font-weight:700;font-variant-numeric:tabular-nums}
      #window{position:absolute;bottom:52px;left:0;background:#fff;box-shadow:0 8px 34px #162b4130;
        border-radius:16px;border:1px solid #dee5eb;width:min(390px,calc(100vw - 36px));padding:17px;
        max-height:calc(100vh - 100px);overflow:auto;overscroll-behavior:contain}
      .bar{display:flex;align-items:center;gap:8px;justify-content:space-between}strong{font-size:17px}
      #close{border:0;font:20px/1 system-ui;padding:4px 8px;color:#526373}
      p,small{font-size:12px;color:#506678;margin:5px 0 0;display:block;overflow-wrap:anywhere}
      #status{padding:9px 11px;background:#eff7f7;border-radius:9px;margin:12px 0;color:#165962}
      #notice{color:#935114;margin:9px 0;font-size:13px}
      #results{max-height:min(350px,43vh);overflow-y:auto;overscroll-behavior:contain;margin:9px 0}
      .row{padding:10px 0;border-bottom:1px solid #e8eff3}.copy{min-width:0;flex:1}
      .row b,.row small,.row .line{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .row .line{font-size:12px;color:#536879;margin:2px 0}.row button{font-size:12px;padding:5px 7px}
      .row small{margin:0}.row.hit b,.row.hit small{color:#086871}.row b{font-size:13px;font-weight:650}
      form label{display:block;margin-top:12px;font-size:13px;font-weight:600}
      textarea,input,select{display:block;width:100%;margin-top:5px;font-weight:400;font-size:13px;resize:vertical}
      form .bar{margin-top:16px}#save{flex:1}
      #more{border:0;color:#126c77;background:transparent;padding:4px 0}
    </style>
    <section id="window" role="dialog" aria-label="B 站搜索过滤" hidden>
      <div class="bar"><strong>搜索过滤</strong><button id="close" aria-label="关闭面板">×</button></div>
      <p>仅在此浏览器隐藏，不改 B 站黑名单。</p>
      <div id="view">
        <p id="status" role="status"></p>
        <div class="bar"><button id="edit" class="main">规则与名单</button><button id="peek">暂时显示全部</button></div>
        <div id="results"></div>
        <button id="more">查看本页全部 UP 主</button>
      </div>
      <form id="form" hidden>
        <label>自动过滤条件
          <select id="mode">
            <option value="combo">Lv2 且符合短促销规则（推荐）</option>
            <option value="level">所有 Lv2（仅限等级恰好为 2）</option>
            <option value="upto" id="upto-label">Lv3 及以下</option>
            <option value="promo">只按短促销规则，不查等级</option>
            <option value="list">仅手动名单，不查等级</option>
          </select>
        </label>
        <div id="level-options">
          <label id="max-level-options" hidden>屏蔽等级上限（含）
            <select id="maxLevel">
              <option value="0">Lv0</option>
              <option value="1">Lv1</option>
              <option value="2">Lv2</option>
              <option value="3" selected>Lv3</option>
              <option value="4">Lv4</option>
              <option value="5">Lv5</option>
              <option value="6">Lv6</option>
            </select>
          </label>
          <label>页面没有显示等级时
            <select id="source">
              <option value="card">按需逐个查 B 站名片</option>
              <option value="batch">向 B 站批量查等级（通常需登录）</option>
              <option value="page">只使用页面徽标和本地缓存</option>
            </select>
          </label>
          <p>查询只发往 B 站，浏览器会附带站内登录态。等级缓存 6 小时。未查到的结果保留。</p>
        </div>
        <div id="promo-options">
          <label>短促销时长上限（秒，含）<input type="number" id="seconds" min="1" max="3600" required></label>
          <label>标题含任一词（逗号或换行分隔）<textarea id="words" rows="2"></textarea></label>
          <p>时长和关键词须同时符合。同一 UP 的不同命中视频至少 3 条，且占其本页视频的 2/3 以上，才临时隐藏该 UP 的整组结果。</p>
        </div>
        <label>本地屏蔽名单<textarea id="block" placeholder="UID 或空间链接，每行一个" rows="3"></textarea></label>
        <label>白名单（优先显示）<textarea id="allow" placeholder="UID 或空间链接，每行一个" rows="2"></textarea></label>
        <p>支持批量粘贴，空格、逗号或换行分隔。删除对应 UID 并保存即可解除。</p>
        <div class="bar"><button id="cancel" type="button">取消</button><button id="save" class="main" type="submit">保存并应用</button></div>
      </form>
      <div id="notice" role="status" hidden></div>
    </section>
    <button id="open" aria-expanded="false" aria-controls="window">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M1 3h14M3.5 8h9M6 13h4"/></svg>
      搜索过滤 <span id="badge">0</span>
    </button>
  `;
  const $ = id => ui.getElementById(id);
  const names = {combo:'Lv2 + 短促销', level:'所有 Lv2', promo:'短促销', list:'仅手动名单'};
  const limitName = value => 'Lv' + value + ' 及以下';
  let seeAll = false, previous = '', editing = false, saving = false;
  function notice(msg) {
    $('notice').textContent = msg;
    $('notice').hidden = !msg;
  }
  function showPanel(open) {
    $('window').hidden = !open;
    $('open').setAttribute('aria-expanded', String(open));
    if (open) render();
  }
  function resetView() {
    editing = false;
    $('form').hidden = true;
    $('view').hidden = false;
    previous = '';
    notice('');
    render();
  }
  function render() {
    const all = [...page.values()], hidden = all.filter(u => u.hidden);
    const count = hidden.length;
    const badgeText = peek ? '已暂停' : count + ' 位';
    if ($('badge').textContent !== badgeText) $('badge').textContent = badgeText;
    if ($('window').hidden || editing) return;
    const unknown = all.filter(u => u.unknown).length;
    const modeName = rules.mode === 'upto' ? limitName(rules.maxLevel) : names[rules.mode];
    const lines = [modeName, peek ? '暂停过滤' : '已过滤 ' + count + ' 位 UP 的结果'];
    if (unknown && !peek) {
      lines.push(unknown + ' 位等级未知，已保留');
      if (lookupError) lines.push('查询暂停（' + lookupError + '）');
      else if (rules.source !== 'page' && waiting.length) lines.push('正在查询 ' + waiting.length + ' 位');
    }
    const message = lines.join(' · ');
    if ($('status').textContent !== message) $('status').textContent = message;
    $('peek').textContent = peek ? '恢复过滤' : '暂时显示全部';
    $('more').textContent = seeAll ? '只看命中结果' : '查看本页全部 UP 主（' + all.length + '）';
    const list = seeAll ? all : hidden;
    const sig = JSON.stringify([seeAll, list.map(u=>[u.uid,u.name,u.lv,u.reason,u.videos[0]?.title,u.filtered[0]?.title])]);
    if (sig === previous) return;
    previous = sig;
    const elements = [];
    function elem(tag, text, cls) {
      const e = document.createElement(tag);
      if (text) e.textContent = text;
      if (cls) e.className = cls;
      return e;
    }
    if (!list.length) elements.push(elem('p', !all.length ? '尚未识别到视频或用户卡片。' : '本页暂无命中。鼠标移到卡片上可单独屏蔽 UP 主。'));
    for (const u of list) {
      const row = elem('div', '', 'bar row' + (u.hidden ? ' hit' : ''));
      const copy = elem('div','','copy');
      const name = elem('b', (u.name || u.uid) + (u.lv === null ? '' : ' · Lv' + u.lv));
      name.title = 'UID ' + u.uid;
      copy.append(name);
      const v = u.filtered[0] || u.videos[0];
      if (v?.title) {
        const txt = elem('div',v.title,'line');
        txt.title = v.title;
        copy.append(txt);
      }
      copy.append(elem('small',u.reason));
      const btn = elem('button', u.white ? '取消白名单' : u.hidden ? '始终显示' : '屏蔽此 UP');
      btn.onclick = () => updateUser(u.uid, u.white ? 'clear' : u.hidden ? 'allow' : 'block');
      row.append(copy,btn);
      elements.push(row);
    }
    $('results').replaceChildren(...elements);
  }

  function options() {
    const mode = $('mode').value;
    $('level-options').hidden = !['level','upto','combo'].includes(mode);
    $('max-level-options').hidden = mode !== 'upto';
    $('upto-label').textContent = limitName($('maxLevel').value);
    $('promo-options').hidden = !['promo','combo'].includes(mode);
    $('seconds').disabled = $('promo-options').hidden;
  }
  function edit() {
    editing = true;
    notice('');
    $('view').hidden = true;
    $('form').hidden = false;
    for (const k of ['mode','source','seconds','maxLevel']) $(k).value = rules[k];
    for (const k of ['block','allow']) $(k).value = rules[k].join('\n');
    $('words').value = rules.words.join('，');
    options();
  }
  function apply(newRules) {
    if (rules.source !== newRules.source) {
      lookupError = '';
      missed.clear();
    }
    rules = loadRules(newRules);
    peek = false;
    scan();
  }
  async function save(next) {
    if (saving) return;
    saving = true;
    try {
      await write(KEY, next);
      apply(next);
      resetView();
    } catch (e) {
      showPanel(true);
      notice('操作未完成，请检查扩展的存储权限。');
    } finally { saving = false; }
  }
  function updateUser(uid, action) {
    if (editing) { showPanel(true); notice('请先保存或取消当前编辑。'); return; }
    const next = {...rules, allow: rules.allow.filter(id=>id!==uid), block: rules.block.filter(id=>id!==uid)};
    if (action !== 'clear') next[action].push(uid);
    return save(next);
  }
  $('open').onclick = () => showPanel($('window').hidden);
  $('close').onclick = () => showPanel(false);
  $('peek').onclick = () => { peek = !peek; scan(); };
  $('more').onclick = () => { seeAll = !seeAll; render(); };
  $('edit').onclick = edit;
  $('cancel').onclick = resetView;
  $('mode').onchange = options;
  $('maxLevel').onchange = options;
  $('form').onsubmit = event => {
    event.preventDefault();
    try {
      const allow = parseList($('allow').value);
      const allowSet = new Set(allow);
      const block = parseList($('block').value).filter(id => !allowSet.has(id));
      const words = unique($('words').value.split(/[，,、;；\n]+/).map(x=>x.trim()).filter(x=>compact(x)));
      if (!$('promo-options').hidden && !words.length) throw Error('请填写至少一个标题词，或切换过滤条件。');
      const seconds = $('seconds').disabled ? rules.seconds : Number($('seconds').value);
      if (!Number.isInteger(seconds) || seconds<1 || seconds>3600) throw Error('时长请填写 1 至 3600 秒。');
      const maxLevel = levelValue($('maxLevel').value) ?? base.maxLevel;
      save({mode:$('mode').value,source:$('source').value,block,allow,words,seconds,maxLevel});
    } catch (e) { notice(e.message); }
  };
  ui.addEventListener('keydown', e => {
    if (e.key === 'Escape') {showPanel(false); $('open').focus();}
    e.stopPropagation();
  });

  function bindQuick(el, uid, enable) {
    let b = el.querySelector(':scope > button.bqs-hide-up');
    if (!enable) {
      if (b) b.remove();
      el.removeAttribute('data-bqs-owner');
      return;
    }
    if (el.getAttribute('data-bqs-owner') !== uid) el.setAttribute('data-bqs-owner', uid);
    if (b) return;
    b = document.createElement('button');
    b.type = 'button';
    b.className = 'bqs-hide-up';
    b.textContent = '屏蔽此 UP';
    b.title = '在此浏览器的搜索结果中隐藏该 UP，点左下角可撤销';
    b.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      // 点击时再次确认当前卡片的作者，避免翻页复用节点造成误操作。
      const a = el.matches(GROUP) ? el.querySelector('h2 a[href*="space.bilibili.com"],a.user-name[href]') :
        el.querySelector('a.bili-video-card__info--owner[href],a[href*="space.bilibili.com"]');
      const id = uidFrom(a?.getAttribute('href'));
      if (id && el.getAttribute('data-bqs-owner') === id) updateUser(id, 'block');
    };
    el.append(b);
  }
  let lastHidden = new Set(), lastBound = new Set();
  function scan() {
    if (location.href !== locationKey) {
      locationKey = location.href;
      peek = false;
      previous = '';
    }
    page = collect();
    const hidden = decide(page);
    if (peek) hidden.clear();
    for (const el of lastHidden) if (!hidden.has(el)) el.removeAttribute('data-bqs-hidden');
    for (const el of hidden) if (!el.hasAttribute('data-bqs-hidden')) el.setAttribute('data-bqs-hidden','');
    lastHidden = hidden;
    const bound = new Set();
    for (const u of page.values()) {
      if (u.white || u.black || u.whole) continue;
      for (const el of [...u.groups,...u.videos.filter(v=>!v.el.closest(GROUP)).map(v=>v.el)]) {
        bindQuick(el, u.uid, true);
        bound.add(el);
      }
    }
    for (const el of lastBound) if (!bound.has(el)) bindQuick(el, '', false);
    lastBound = bound;
    render();
    lookupSoon();
  }
  let scanTimer;
  function schedule() {
    if (!scanTimer) scanTimer = setTimeout(() => { scanTimer = 0; scan(); }, 115);
  }
  const observer = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].some(n =>
        n.nodeType === 1 && (n.matches(CARD + ',' + GROUP + ',a.watch-more') || n.querySelector(CARD + ',' + GROUP + ',a.watch-more')))) return schedule();
      const p = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (p?.closest('.bili-video-card__info,.bili-video-card__stats__duration,.user-content,a.watch-more') ||
          p?.matches(CARD + ',' + GROUP + ',.bili-video-card__wrap,.bili-video-card__stats')) return schedule();
    }
  });
  observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['href','title','data-level']});
  window.addEventListener('popstate', schedule);
  window.addEventListener('pageshow', schedule);
  document.addEventListener('visibilitychange', schedule);
  if (usingGM && typeof GM_addValueChangeListener === 'function') {
    GM_addValueChangeListener(KEY, (k,before,after,remote) => {if (remote && after) apply(after);});
  } else if (!usingGM) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[KEY]?.newValue && !saving) apply(changes[KEY].newValue);
    });
  }
  scan();
})().catch(err=>console.error('B 站搜索过滤初始化失败', err));
