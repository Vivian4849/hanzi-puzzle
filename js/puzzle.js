/* ============================================================
 * puzzle.js —— 汉字数据 + 图片切割
 * ------------------------------------------------------------
 * 汉字来源统一由 words-store.js 管理（后台录入 / 发布数据 / 默认）。
 * 打开 admin.html 可视化录入汉字与拼音，无需再改本文件。
 * ============================================================ */
(function (global) {
  'use strict';

  // 目标汉字字体：本机楷体优先，没有就回退到系统衬线字体
  var FONT_STACK = "'方正楷体', 'FZKai-Z03', 'KaiTi', 'STKaiti', serif";

  // 出题顺序偏好：'order' 按录入顺序（默认，保证前后台一致）| 'random' 随机
  var MODE_KEY = 'hanziPuzzle_mode_v1';
  var SEQ_KEY = 'hanziPuzzle_seq_v1';

  function getMode() {
    try {
      var m = global.localStorage && global.localStorage.getItem(MODE_KEY);
      return m === 'random' ? 'random' : 'order';
    } catch (e) { return 'order'; }
  }

  function getList() {
    return global.WordsStore ? global.WordsStore.load() : [
      { char: '永', pinyin: 'yǒng', fontSize: 120 }
    ];
  }

  /**
   * 取下一个要练习的汉字。
   * 顺序模式：严格按词表顺序依次出（与后台录入顺序一致），循环。
   * 随机模式：随机抽一个。
   */
  function pickRandomHanzi() {
    var list = getList();
    if (!list.length) return { char: '永', pinyin: 'yǒng', fontSize: 120 };

    if (getMode() === 'random') {
      return list[Math.floor(Math.random() * list.length)];
    }

    // 顺序模式：用 localStorage 记录进度，刷新/再来一个都会前进到下一个
    var seq = 0;
    try {
      seq = parseInt(global.localStorage.getItem(SEQ_KEY), 10) || 0;
    } catch (e) {}
    var item = list[seq % list.length];
    try {
      global.localStorage.setItem(SEQ_KEY, String((seq + 1) % list.length));
    } catch (e) {}
    return item;
  }

  /**
   * 把完整汉字画到离屏 Canvas，再按中心十字均分 4 个象限。
   * 象限索引与田字格索引一致：0 左上、1 右上、2 左下、3 右下。
   *
   * 因为只用本机字体绘制、不加载外部图片，Canvas 不会被污染，
   * toDataURL() 可以正常导出。
   *
   * @param {string} char 汉字
   * @param {number} fontSize 字号
   * @param {number} [tileSize] 指定方块边长（田字格格子边长）。
   *                           手机竖屏版会传入此值，让方块与格子严格相等，
   *                           四块放入后严丝合缝拼成完整汉字；不传则按字号推算。
   * @returns {Array<{correctQuadrant:number, dataURL:string, size:number}>}
   */
  function buildPuzzleImages(char, fontSize, tileSize) {
    fontSize = fontSize || 120;

    // 方块边长：优先用外部指定值，否则按字号推算
    var tile = tileSize || Math.round(fontSize * 1.3);
    var full = tile * 2;                     // 完整汉字 canvas 边长

    // 竖屏版指定了 tileSize：让字几乎填满整个田字格（与截图一致）；
    // 未指定时沿用传入字号（兼容旧调用）
    var drawSize = tileSize ? Math.round(tile * 1.9) : fontSize;

    var canvas = document.createElement('canvas');
    canvas.width = full;
    canvas.height = full;
    var ctx = canvas.getContext('2d');

    // 透明底：这样方块放入田字格后，格子的红线可透过，字与红线叠加（与截图一致）
    ctx.clearRect(0, 0, full, full);

    ctx.font = drawSize + 'px ' + FONT_STACK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1a1a1a';
    ctx.fillText(char, full / 2, full / 2);

    // 四个象限在整字 canvas 上的左上角坐标
    var origins = [
      { sx: 0,    sy: 0    },  // 0 左上
      { sx: tile, sy: 0    },  // 1 右上
      { sx: 0,    sy: tile },  // 2 左下
      { sx: tile, sy: tile }   // 3 右下
    ];

    return origins.map(function (o, idx) {
      var piece = document.createElement('canvas');
      piece.width = tile;
      piece.height = tile;
      var pctx = piece.getContext('2d');
      pctx.clearRect(0, 0, tile, tile); // 透明底，保持四块拼合无缝
      pctx.drawImage(
        canvas,
        o.sx, o.sy, tile, tile,
        0, 0, tile, tile
      );

      return {
        correctQuadrant: idx,
        dataURL: piece.toDataURL('image/png'),
        size: tile
      };
    });
  }

  global.PuzzleData = {
    getList: getList,
    getMode: getMode,
    pickRandomHanzi: pickRandomHanzi,
    buildPuzzleImages: buildPuzzleImages,
    FONT_STACK: FONT_STACK
  };
})(window);
