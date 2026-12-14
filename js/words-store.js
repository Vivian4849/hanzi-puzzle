/* ============================================================
 * words-store.js —— 汉字词表数据层（前台 / 后台共用）
 * ------------------------------------------------------------
 * 数据来源优先级：
 *   1) window.WORD_LIST —— 由 js/words.js 提供（后台“发布到前台”生成，
 *      部署到 GitHub Pages 后所有学生看到的都是这份，顺序即录入顺序）
 *   2) localStorage    —— 本机后台录入、尚未发布时的测试数据
 *   3) 内置默认 4 字   —— 首次打开、什么都没有时
 * ============================================================ */
(function (global) {
  'use strict';

  var LS_KEY = 'hanziPuzzle_wordList_v1';
  var PREVIEW_KEY = 'hanziPuzzle_localPreview_v1';
  var UI_KEY = 'hanziPuzzle_uiText_v1';       // 页面说明语言（可后台定制）

  // 页面说明文字默认值（后台可改；葡语即页面说明语言）
  var DEFAULT_UI = {
    hintZh: '请将下面的方块放到底部的田字格中，并通过旋转方向拼成一个完整正确的汉字。',
    hintPt: 'Por favor, arraste os blocos abaixo para a grade no fim e gire-os para formar um caractere chinês completo e correto.'
  };

  var DEFAULT_LIST = [
    { char: '永', pinyin: 'yǒng', meaning: 'eterno (para sempre)', fontSize: 120 },
    { char: '字', pinyin: 'zì',   meaning: 'caractere (letra)', fontSize: 120 },
    { char: '拼', pinyin: 'pīn',  meaning: 'juntar (montar)', fontSize: 120 },
    { char: '音', pinyin: 'yīn',  meaning: 'som (sons)', fontSize: 120 }
  ];

  function normalize(list) {
    return (list || []).filter(function (w) {
      return w && typeof w.char === 'string' && w.char.length > 0;
    }).map(function (w) {
      return {
        char: w.char.charAt(0),
        pinyin: w.pinyin || '',
        meaning: w.meaning || '',   // 汉字对应的葡语释义（显示在汉字旁）
        fontSize: w.fontSize || 120
      };
    });
  }

  // 取当前生效词表：本机“预览模式” > 发布数据 > 本机录入 > 默认
  // 预览模式：在后台录入后开启，让本机测试始终看到刚录入的字，
  // 即使 js/words.js 已发布过也不会被挡住；学生端没有这个开关，照常用发布词表。
  function load() {
    try {
      if (global.localStorage && global.localStorage.getItem(PREVIEW_KEY) === '1') {
        var p = global.localStorage.getItem(LS_KEY);
        if (p) {
          var pa = JSON.parse(p);
          if (Array.isArray(pa) && pa.length) return normalize(pa);
        }
      }
    } catch (e) {}
    if (Array.isArray(global.WORD_LIST) && global.WORD_LIST.length) {
      return normalize(global.WORD_LIST);
    }
    try {
      var raw = global.localStorage && global.localStorage.getItem(LS_KEY);
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) return normalize(arr);
      }
    } catch (e) {}
    return normalize(DEFAULT_LIST);
  }

  // 预览模式开关：后台录入后开启，发布后关闭
  function setPreview(on) {
    try {
      if (on) global.localStorage.setItem(PREVIEW_KEY, '1');
      else global.localStorage.removeItem(PREVIEW_KEY);
    } catch (e) {}
  }
  function isPreview() {
    try { return global.localStorage && global.localStorage.getItem(PREVIEW_KEY) === '1'; }
    catch (e) { return false; }
  }

  // 后台保存到本机（测试用）
  function saveLocal(list) {
    var arr = normalize(list);
    global.localStorage.setItem(LS_KEY, JSON.stringify(arr));
    return arr;
  }

  function clearLocal() {
    try { global.localStorage.removeItem(LS_KEY); } catch (e) {}
  }

  // ---------- 页面说明语言（可定制） ----------
  function normUi(o) {
    o = o || {};
    return {
      hintZh: o.hintZh || DEFAULT_UI.hintZh,
      hintPt: o.hintPt || DEFAULT_UI.hintPt
    };
  }
  // 取生效的说明文字：预览模式本机 > 发布数据 > 本机 > 默认
  function loadUi() {
    try {
      if (global.localStorage && global.localStorage.getItem(PREVIEW_KEY) === '1') {
        var p = global.localStorage.getItem(UI_KEY);
        if (p) return normUi(JSON.parse(p));
      }
    } catch (e) {}
    if (global.UI_TEXT && (global.UI_TEXT.hintZh || global.UI_TEXT.hintPt)) {
      return normUi(global.UI_TEXT);
    }
    try {
      var raw = global.localStorage && global.localStorage.getItem(UI_KEY);
      if (raw) return normUi(JSON.parse(raw));
    } catch (e) {}
    return normUi(DEFAULT_UI);
  }
  function saveUi(o) {
    var ui = normUi(o);
    global.localStorage.setItem(UI_KEY, JSON.stringify(ui));
    global.localStorage.setItem(PREVIEW_KEY, '1');
    return ui;
  }

  // 判断当前用的是已发布数据还是本机测试数据
  function source() {
    if (Array.isArray(global.WORD_LIST) && global.WORD_LIST.length) return 'published';
    try {
      var raw = global.localStorage && global.localStorage.getItem(LS_KEY);
      if (raw && JSON.parse(raw).length) return 'local';
    } catch (e) {}
    return 'default';
  }

  global.WordsStore = {
    DEFAULT_LIST: DEFAULT_LIST,
    DEFAULT_UI: DEFAULT_UI,
    load: load,
    saveLocal: saveLocal,
    clearLocal: clearLocal,
    loadUi: loadUi,
    saveUi: saveUi,
    source: source,
    setPreview: setPreview,
    isPreview: isPreview
  };
})(window);
