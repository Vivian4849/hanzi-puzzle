/* ============================================================================
 * 汉字拼图 · 排行榜「收发室」脚本  (Google Apps Script)
 * ----------------------------------------------------------------------------
 * 作用：把每位学生的成绩存进一张 Google 表格，并算出前 10 名排行榜。
 * 为什么需要它：网站是纯静态的，各台手机互相不知道对方成绩；这个脚本就是
 *             所有人共用的「记账本」，谁拼完了就往这里记一笔、再从这里读榜单。
 *
 * 【三步部署，只需做一次】
 *  1. 打开 https://script.google.com ，点「新建项目」，把本文件全部内容
 *     复制进去，覆盖默认的 myFunction，保存（左侧软盘图标）。
 *  2. 点左侧「服务」旁边的 + ，添加「Google 表格」，新建一个空白表格，
 *     把表格复制一份放到你的 Google 云端硬盘，记下它。脚本会自动建工作表。
 *     （更省事：直接跳过这步，脚本第一次运行时会自动新建一张表格。）
 *  3. 点右上角「部署」→「新建部署」→ 类型选「Web 应用」：
 *       - 执行身份：选择「我」
 *       - 有权访问的人：选择「任何人」  ← 关键，学生无需登录也能提交
 *     点「部署」，第一次会让你授权（点「高级」→「仍然继续」）。
 *     部署完成后会得到一个网址，形如：
 *       https://script.google.com/macros/s/AKfycbxxxxxxxxxxxx/exec
 *     把这个网址填到后台 admin.html 的「排行榜设置」里即可。
 *
 * 【常用操作】
 *  - 改目标人数 / 前几名：在后台「排行榜设置」里改，保存到 GAS 设置即可，
 *    不用重新部署本脚本。
 *  - 清空成绩开始新一轮：后台点「清空所有成绩」，或访问
 *    <你的网址>?action=reset （浏览器打开即清空，谨慎）。
 *  - 重新部署脚本后网址不变；若换了新部署，记得更新后台里的网址。
 *
 * 【安全说明】这个网址是公开的，任何拿到的人都能提交成绩。请勿外传。
 * ========================================================================== */

var SHEET_SCORES = '成绩明细';
var SHEET_CONFIG = '设置';

// ---------- 入口：所有请求都走 GET，方便手机端用 JSONP 跨域调用 ----------
function doGet(e) {
  var p = e && e.parameter ? e.parameter : {};
  var action = p.action || 'rank';
  var cb = p.callback || '';          // JSONP 回调名
  var data;

  try {
    switch (action) {
      case 'add':   data = addScore(p); break;
      case 'rank':  data = getRank(p); break;
      case 'config':data = getConfig(); break;
      case 'setconfig': data = setConfig(p); break;
      case 'reset': data = resetScores(); break;
      case 'ping':  data = { ok: true, msg: 'pong' }; break;
      default:      data = { ok: false, error: 'unknown action' };
    }
  } catch (err) {
    data = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  return respond(data, cb);
}

// POST 也支持（备用，前端默认用 GET+JSONP）
function doPost(e) {
  var p = e && e.parameter ? e.parameter : {};
  return doGet({ parameter: p });
}

// ---------- 返回 JSONP 或纯 JSON ----------
function respond(data, cb) {
  var json = JSON.stringify(data);
  var safe = /^[A-Za-z0-9_$.]+$/.test(cb || '') ? cb : '';
  var out = safe ? (safe + '(' + json + ');') : json;
  var mime = safe ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON;
  return ContentService.createTextOutput(out).setMimeType(mime);
}

// ---------- 表格初始化 ----------
function getSheet(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) ss = SpreadsheetApp.create('汉字拼图排行榜');
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (headers && headers.length) sh.appendRow(headers);
  }
  return sh;
}

function scoreSheet() {
  return getSheet(SHEET_SCORES, ['提交时间', '姓名', '用时毫秒', '汉字']);
}

// ---------- 读取设置 ----------
function getConfigRaw() {
  var sh = getSheet(SHEET_CONFIG, ['键', '值']);
  var cfg = { target: 50, topN: 10, forceShow: false };
  var vals = sh.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    var k = String(vals[i][0] || '').trim();
    var v = vals[i][1];
    if (k === 'target') cfg.target = Math.max(1, parseInt(v, 10) || 50);
    else if (k === 'topN') cfg.topN = Math.max(1, parseInt(v, 10) || 10);
    else if (k === 'forceShow') cfg.forceShow = (String(v) === 'true' || v === true);
  }
  return cfg;
}

function getConfig() {
  return { ok: true, config: getConfigRaw() };
}

// ---------- 写入设置（后台可改，无需重新部署） ----------
function setConfig(p) {
  var sh = getSheet(SHEET_CONFIG, ['键', '值']);
  var key = String(p.key || '').trim();
  if (['target', 'topN', 'forceShow'].indexOf(key) < 0) {
    return { ok: false, error: 'invalid key' };
  }
  var val = String(p.value == null ? '' : p.value);
  var vals = sh.getDataRange().getValues();
  var found = 0;
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][0] || '').trim() === key) { found = i + 1; break; }
  }
  if (found) sh.getRange(found, 2).setValue(val);
  else sh.appendRow([key, val]);
  return { ok: true, config: getConfigRaw() };
}

// ---------- 记一笔成绩 ----------
function addScore(p) {
  var name = String(p.name || '').trim().slice(0, 20);
  var ms = parseInt(p.ms, 10);
  var char = String(p.char || '').trim().slice(0, 2);
  if (!name) return { ok: false, error: 'empty name' };
  if (!isFinite(ms) || ms < 0) return { ok: false, error: 'invalid ms' };
  var sh = scoreSheet();
  sh.appendRow([new Date(), name, ms, char]);

  // 顺手返回当前是否已达标，前端可即时刷新
  var rank = computeRank();
  return {
    ok: true,
    finished: rank.finished,
    target: rank.config.target
  };
}

// ---------- 计算榜单：按姓名去重，每人取最快一次 ----------
function computeRank() {
  var cfg = getConfigRaw();
  var sh = scoreSheet();
  var vals = sh.getDataRange().getValues();
  var best = {};   // name -> {name, ms, char}
  for (var i = 1; i < vals.length; i++) {
    var name = String(vals[i][1] || '').trim();
    var ms = parseInt(vals[i][2], 10);
    if (!name || !isFinite(ms)) continue;
    if (!best[name] || ms < best[name].ms) {
      best[name] = { name: name, ms: ms, char: String(vals[i][3] || '') };
    }
  }
  var arr = [];
  for (var k in best) { if (best.hasOwnProperty(k)) arr.push(best[k]); }
  arr.sort(function (a, b) { return a.ms - b.ms; });
  return {
    config: cfg,
    finished: arr.length,
    ranked: arr.slice(0, cfg.topN),
    total: vals.length - 1
  };
}

function getRank() {
  var r = computeRank();
  r.ok = true;
  return r;
}

// ---------- 清空成绩（开始新一轮） ----------
function resetScores() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss && ss.getSheetByName(SHEET_SCORES);
  if (sh) {
    // 保留表头，清掉数据行
    var last = sh.getLastRow();
    if (last > 1) sh.getRange(2, 1, last - 1, 4).clearContent();
  }
  return { ok: true, msg: '成绩已清空' };
}
