/* ============================================================
 * leaderboard.js —— 排行榜（前端）
 * ------------------------------------------------------------
 * 职责：
 *  1) 用 JSONP 与 Google Apps Script「收发室」通信（绕开跨域限制）
 *  2) 提交成绩：姓名 + 用时(毫秒) + 汉字
 *  3) 拉取榜单：按姓名去重取最快，前 10 名
 *  4) 达标（完成人数 >= 目标）或老师强制显示时，自动展示榜单
 *
 * 配置来自 window.LEADERBOARD_CONFIG（由后台发布到 words.js）：
 *   { url: 'GAS的exec网址', topN: 10 }   —— url 为空则整块功能关闭
 * 目标人数 / 前几名 / 强制显示 由 GAS 端「设置」表统一控制。
 * ============================================================ */
(function (global) {
  'use strict';

  var CFG = global.LEADERBOARD_CONFIG || {};
  var ENDPOINT = (CFG.url || '').trim();
  var ENABLED = /^https:\/\/script\.google\.com\//.test(ENDPOINT);

  // DOM
  var board    = document.getElementById('rank-board');
  var listEl   = document.getElementById('rank-list');
  var summaryEl= document.getElementById('rank-summary');
  var statusEl = document.getElementById('rank-status');

  var seq = 0;                 // JSONP 回调序号
  var lastShown = false;       // 避免每次轮询重复弹出动画
  // 轮询间隔：30 秒。GAS 免费版每天约 2 万次执行，50 人同时在线时
  // 8 秒轮询 = 每秒约 6 次、一天会爆额度；30 秒 + 达标即停，安全很多。
  var POLL_MS = 30000;
  var pollTimer = null;

  // ---------- JSONP：静态页跨域调用 GAS 的唯一可靠方式 ----------
  function jsonp(action, extra, done) {
    if (!ENABLED) { if (done) done({ ok: false, error: 'disabled' }); return; }
    var cbName = '__hzRankCb' + (++seq) + '_' + Date.now();
    var parts = ['action=' + encodeURIComponent(action), 'callback=' + cbName];
    if (extra) {
      Object.keys(extra).forEach(function (k) {
        parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(extra[k]));
      });
    }
    var script = document.createElement('script');
    var timer = setTimeout(function () { finish({ ok: false, error: 'timeout' }); }, 12000);

    function cleanup() {
      clearTimeout(timer);
      try { delete global[cbName]; } catch (e) { global[cbName] = null; }
      if (script.parentNode) script.parentNode.removeChild(script);
    }
    function finish(data) { cleanup(); if (done) done(data || { ok: false }); }

    global[cbName] = function (data) { finish(data); };
    script.onerror = function () { finish({ ok: false, error: 'network' }); };
    script.src = ENDPOINT + (ENDPOINT.indexOf('?') >= 0 ? '&' : '?') + parts.join('&');
    document.head.appendChild(script);
  }

  // ---------- 成绩格式化 ----------
  function fmtTime(ms) {
    ms = Math.max(0, parseInt(ms, 10) || 0);
    var m = Math.floor(ms / 60000);
    var s = Math.floor((ms % 60000) / 1000);
    var cs = Math.floor((ms % 1000) / 10);
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return m > 0 ? (m + ':' + pad(s) + '.' + pad(cs)) : (s + '.' + pad(cs) + ' 秒');
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- 渲染榜单 ----------
  function render(data) {
    if (!board) return;
    var cfg = data.config || {};
    var target = cfg.target || 50;
    var finished = data.finished || 0;
    var ranked = data.ranked || [];
    var show = !!cfg.forceShow || finished >= target;

    // 达标即停轮询：比赛已结束，榜单不会有大变化，省 GAS 免费额度
    if (finished >= target) stopPolling();

    if (summaryEl) {
      summaryEl.textContent = '已完成 ' + finished + ' / ' + target + ' 人' +
        (finished >= target ? ' · 已达标' : '');
    }

    if (!show) {
      // 未达标：隐藏榜单（老师测试时可开强制显示）
      board.classList.add('hidden');
      lastShown = false;
      return;
    }

    // 达标或强制显示：渲染前 N 名
    if (listEl) {
      if (!ranked.length) {
        listEl.innerHTML = '<li class="rk-empty">还没有成绩</li>';
      } else {
        listEl.innerHTML = ranked.map(function (r, i) {
          var medal = ['🥇', '🥈', '🥉'][i] || ('第 ' + (i + 1) + ' 名');
          return '<li class="rk-row">' +
                   '<span class="rk-rank">' + medal + '</span>' +
                   '<span class="rk-name">' + esc(r.name) + '</span>' +
                   '<span class="rk-time">' + fmtTime(r.ms) + '</span>' +
                 '</li>';
        }).join('');
      }
    }
    board.classList.remove('hidden');
    if (!lastShown) {
      lastShown = true;
      if (statusEl) statusEl.textContent = '';
    }
  }

  // ---------- 拉取榜单 ----------
  function refresh(manual) {
    if (!ENABLED) {
      if (manual && statusEl) statusEl.textContent = '排行榜尚未启用：请先在后台填入 GAS 网址并发布。';
      return;
    }
    jsonp('rank', null, function (data) {
      if (!data || !data.ok) {
        if (manual && statusEl) statusEl.textContent = '读取榜单失败，请检查网络或 GAS 网址。';
        return;
      }
      render(data);
    });
  }

  // ---------- 提交一条成绩 ----------
  function submit(name, ms, char, done) {
    if (!ENABLED) { if (done) done(false); return; }
    jsonp('add', { name: name, ms: Math.round(ms), char: char }, function (data) {
      var ok = !!(data && data.ok);
      if (ok) refresh(false);   // 提交后立刻刷一次榜单
      if (done) done(ok);
    });
  }

  // ---------- 定时轮询（页面可见时才拉，省流量与配额） ----------
  function startPolling() {
    if (!ENABLED || pollTimer) return;
    refresh(false);
    pollTimer = setInterval(function () {
      if (document.hidden) return;
      refresh(false);
    }, POLL_MS);
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  global.Leaderboard = {
    enabled: ENABLED,
    submit: submit,
    refresh: refresh,
    startPolling: startPolling,
    stopPolling: stopPolling,
    fmtTime: fmtTime
  };
})(window);
