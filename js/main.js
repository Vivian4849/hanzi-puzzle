/* ============================================================
 * main.js —— 汉字拼图核心交互（手机竖屏版）
 * 上层：目标汉字 → 方块放置区；下层：田字格
 * 方块中心圆形箭头按钮点击旋转 90°，旋转严格落在 0/90/180/270
 * 方块边长 = 格子边长，四块归位后无缝拼成完整汉字
 * ============================================================ */
(function (global) {
  'use strict';

  var PD = global.PuzzleData;
  var TTS = global.TTS;
  var Sound = global.Sound;
  var LB = global.Leaderboard;

  // 排行榜：用时计时（从点「开始」那一刻算起）
  var roundStartAt = 0;
  var submittedThisRound = false;   // 同一轮只上报一次，避免重复提交刷榜
  var playerName = '';

  // ---------- DOM ----------
  var overlay   = document.getElementById('name-overlay');
  var nameInput = document.getElementById('name-input');
  var startBtn  = document.getElementById('start-btn');
  var nameError = document.getElementById('name-error');
  var app       = document.getElementById('app');
  var greeting  = document.getElementById('greeting');
  var targetEl  = document.getElementById('target-char');
  var pinyinEl  = document.getElementById('pinyin');
  var meaningEl = document.getElementById('meaning');
  var hintZhEl  = document.getElementById('hint-zh');
  var hintPtEl  = document.getElementById('hint-pt');
  var submitBtn = document.getElementById('submit-btn');
  var nextBtn   = document.getElementById('next-btn');
  var feedback  = document.getElementById('feedback');
  var container = document.getElementById('konva-container');

  // ---------- 布局：按屏宽自适应，方块边长 = 格子边长 ----------
  var stage, layer;
  var blocks = [];              // 4 个 Konva.Group（图 + 旋转按钮）
  var currentHanzi = null;
  var TILE = 150;               // 方块 / 格子边长（运行时按屏宽计算）
  var STAGE_W, STAGE_H;
  var POOL_Y, GRID_Y;           // 方块池、田字格的舞台纵坐标
  var GAP = 10;                 // 方块池内方块间距
  var POOL_GAP = 26;            // 方块池与田字格之间的间距

  var GRID_COLOR = '#d6452c';   // 田字格红色（截图中为红色线框）

  // 一屏自适应：方块尺寸同时受「宽度」和「剩余高度」约束，取较小值。
  // 这样无论高屏矮屏，示范字、提示、方块、田字格都在同一屏内，无需滚动。
  function computeLayout() {
    var availW = container.clientWidth || 320;

    // 宽度约束：2 个方块 + 中间间距，刚好占满可用宽度
    var byWidth = Math.floor((availW - GAP) / 2);

    // 高度约束：量出拼图板容器实际分到的高度，反推方块能有多大。
    // 舞台固定开销 = 顶部留白 + 方块池自身间距 + 方块区与田字格间距 + 底部留白
    var fixedV = 6 + GAP + POOL_GAP + 6;
    var board = container.parentElement;   // .board-scroll（flex:1，高度已确定）
    var availH = 0;
    if (board && board.clientHeight) availH = board.clientHeight;
    if (!availH && global.innerHeight) {
      // 兜底：容器还没布局好时，用视口高度粗估（留给头部与按钮约 260px）
      availH = Math.max(200, global.innerHeight - 260);
    }
    var byHeight = Math.floor((availH - fixedV) / 4);

    // 取较小值；设下限避免极端矮屏上小到无法操作
    TILE = Math.max(52, Math.min(byWidth, byHeight));

    POOL_Y = 6;
    GRID_Y = POOL_Y + TILE * 2 + GAP + POOL_GAP;
    STAGE_H = GRID_Y + TILE * 2 + 6;

    // 舞台宽度 = 内容实际宽度（2 块 + 间距），不再等于容器整宽。
    // 配合容器 margin:0 auto，方块与田字格整体水平居中，不再靠左。
    STAGE_W = TILE * 2 + GAP;
  }

  // 方块池内第 k 块（0..3）中心坐标，2×2 排列
  function poolSlot(k) {
    var col = k % 2, row = Math.floor(k / 2);
    return {
      x: col * (TILE + GAP) + TILE / 2,
      y: POOL_Y + row * (TILE + GAP) + TILE / 2
    };
  }

  // 田字格第 i 格中心与矩形
  function gridRect(i) {
    var col = i % 2, row = Math.floor(i / 2);
    var x = col * TILE, y = GRID_Y + row * TILE;
    return {
      x: x, y: y, w: TILE, h: TILE,
      cx: x + TILE / 2, cy: y + TILE / 2
    };
  }

  // ---------- 舞台初始化（只做一次） ----------
  function initStage() {
    computeLayout();
    stage = new Konva.Stage({
      container: container,
      width: STAGE_W,
      height: STAGE_H
    });
    // 舞台按内容宽度创建，此处显式居中，避免靠左
    if (stage.content) {
      stage.content.style.marginLeft = 'auto';
      stage.content.style.marginRight = 'auto';
    }
    container.style.display = 'flex';
    container.style.justifyContent = 'center';
    layer = new Konva.Layer();
    stage.add(layer);

    drawTianzige();
    layer.draw();
  }

  // 底部田字格：红色外框 + 红色十字实线 + 红色对角虚线（如截图）
  function drawTianzige() {
    var gx = 0, gy = GRID_Y, side = TILE * 2;

    layer.add(new Konva.Rect({
      x: gx, y: gy, width: side, height: side,
      fill: '#ffffff', stroke: GRID_COLOR, strokeWidth: 2,
      listening: false
    }));

    // 十字实线
    layer.add(new Konva.Line({
      points: [gx + side / 2, gy, gx + side / 2, gy + side],
      stroke: GRID_COLOR, strokeWidth: 1.2, listening: false
    }));
    layer.add(new Konva.Line({
      points: [gx, gy + side / 2, gx + side, gy + side / 2],
      stroke: GRID_COLOR, strokeWidth: 1.2, listening: false
    }));

    // 对角虚线
    layer.add(new Konva.Line({
      points: [gx, gy, gx + side, gy + side],
      stroke: GRID_COLOR, strokeWidth: 1, dash: [6, 5], opacity: 0.75, listening: false
    }));
    layer.add(new Konva.Line({
      points: [gx + side, gy, gx, gy + side],
      stroke: GRID_COLOR, strokeWidth: 1, dash: [6, 5], opacity: 0.75, listening: false
    }));
  }

  // 旋转箭头图片（透明底、红色、50%透明），按需异步加载
  var arrowImage = null;

  // 旋转按钮：使用用户提供的箭头图片（透明底/红色/50%透明），放在方块中心
  function makeRotateButton(group) {
    var btn = new Konva.Group({ x: 0, y: 0 });
    var size = TILE * 0.42;
    var imgNode = new Konva.Image({
      name: 'rotateArrow',
      x: -size / 2, y: -size / 2,
      width: size, height: size
    });
    btn.add(imgNode);

    // 图片只加载一次，所有方块共享同一个图片源
    if (arrowImage) {
      imgNode.image(arrowImage);
    } else {
      var loader = new Image();
      loader.onload = function () {
        arrowImage = loader;
        blocks.forEach(function (g) {
          var im = g.findOne('.rotateArrow');
          if (im && !im.image()) { im.image(loader); }
        });
        layer.batchDraw();
      };
      loader.src = 'assets/rotate-arrow.png';
    }

    // 点击按钮：逆时针旋转 90°（箭头指向左，与图片方向一致）
    btn.on('click tap', function (e) {
      e.cancelBubble = true;
      rotateBlock(group, -90);
    });

    return btn;
  }

  function rotateBlock(group, delta) {
    var img = group.findOne('.piece');
    if (!img) return;
    var next = ((Math.round(img.rotation()) + delta) % 360 + 360) % 360;
    img.rotation(next); // 永远落在 0/90/180/270，严格吸附
    layer.batchDraw();
  }

  // ---------- 生成本轮 4 个方块 ----------
  function buildBlocks(hanzi) {
    blocks.forEach(function (b) { b.destroy(); });
    blocks = [];

    // 传入 TILE，使方块边长与田字格格子边长严格相等 → 无缝拼合
    var pieces = PD.buildPuzzleImages(hanzi.char, hanzi.fontSize, TILE);

    // 打乱象限出现顺序与方向
    var order = [0, 1, 2, 3];
    for (var i = order.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }

    var loaded = 0;
    pieces.forEach(function (piece, slotIndex) {
      var img = new Image();
      img.onload = function () {
        var slot = order[slotIndex];
        var pos = poolSlot(slot);

        var group = new Konva.Group({
          x: pos.x, y: pos.y, draggable: true
        });

        var pieceImg = new Konva.Image({
          name: 'piece',
          image: img,
          x: -TILE / 2, y: -TILE / 2,
          width: TILE, height: TILE,
          offsetX: 0, offsetY: 0,
          stroke: '#cfd6df', strokeWidth: 1   // 池中方块边界；入格后隐藏
        });
        // 绕自身中心旋转
        pieceImg.offsetX(TILE / 2);
        pieceImg.offsetY(TILE / 2);
        pieceImg.x(0);
        pieceImg.y(0);

        var rots = [0, 90, 180, 270];
        pieceImg.rotation(rots[Math.floor(Math.random() * 4)]);

        group.add(pieceImg);

        var btn = makeRotateButton(group);
        btn.name('rotBtn');
        group.add(btn);

        group.correctQuadrant = piece.correctQuadrant;
        group.gridIndex = null;
        group.poolSlotIndex = slot;

        group.on('dragstart', function () {
          group.moveToTop();
          group.shadowColor = '#000';
          group.shadowBlur = 10;
          group.shadowOpacity = 0.3;
          layer.batchDraw();
        });

        group.on('dragend', function () {
          group.shadowBlur = 0;
          group.shadowOpacity = 0;
          handleDrop(group);
          layer.batchDraw();
        });

        layer.add(group);
        blocks.push(group);
        loaded++;
        if (loaded === pieces.length) layer.batchDraw();
      };
      img.src = piece.dataURL;
    });
  }

  // ---------- 拖拽落点处理 ----------
  function handleDrop(group) {
    var cx = group.x(), cy = group.y();
    var target = null;
    for (var i = 0; i < 4; i++) {
      var r = gridRect(i);
      if (cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) {
        target = i;
        break;
      }
    }

    if (target !== null) {
      // 目标格若已有别的方块，把它移回方块池
      blocks.forEach(function (b) {
        if (b !== group && b.gridIndex === target) {
          b.gridIndex = null;
          var p = poolSlot(b.poolSlotIndex);
          b.position({ x: p.x, y: p.y });
        }
      });
      var g = gridRect(target);
      group.position({ x: g.cx, y: g.cy }); // 吸附到格子中心
      group.gridIndex = target;
    } else {
      group.gridIndex = null; // 放错留在原地，可继续调整
    }

    // 入格后隐藏方块边框（旋转按钮保留，方便继续调整方向），保证拼合无缝
    blocks.forEach(function (b) {
      var inGrid = b.gridIndex !== null;
      var im = b.findOne('.piece');
      if (im) im.stroke(inGrid ? 'transparent' : '#cfd6df');
    });

    refreshSubmit();
  }

  // 四格填满才显示「提交」
  function refreshSubmit() {
    var filled = [0, 1, 2, 3].every(function (i) {
      return blocks.some(function (b) { return b.gridIndex === i; });
    });
    submitBtn.classList.toggle('hidden', !filled);
  }

  // ---------- 评判 ----------
  function checkAnswer() {
    for (var i = 0; i < 4; i++) {
      var b = null;
      for (var k = 0; k < blocks.length; k++) {
        if (blocks[k].gridIndex === i) { b = blocks[k]; break; }
      }
      if (!b) return false;
      if (b.correctQuadrant !== i) return false;
      var img = b.findOne('.piece');
      var rot = ((Math.round(img.rotation()) % 360) + 360) % 360;
      if (rot !== 0) return false;
    }
    return true;
  }

  submitBtn.addEventListener('click', function () {
    if (checkAnswer()) {
      feedback.innerHTML =
        '<div class="ok">太棒了！你拼对了！</div>' +
        '<span class="sub">Muito bem! Você acertou!</span>';
      // 先响正确音效，语音延后一点，避免两个声音重叠
      if (Sound) Sound.playCorrect();
      if (TTS) setTimeout(function () { TTS.speakChinese('太棒了！你拼对了！'); }, 800);
      submitBtn.classList.add('hidden');
      nextBtn.classList.remove('hidden');
      // 拼对后隐藏旋转按钮，露出完整汉字
      blocks.forEach(function (b) {
        var rb = b.findOne('.rotBtn');
        if (rb) rb.hide();
      });
      layer.batchDraw();

      // ---------- 上报成绩到排行榜（每轮只记一次） ----------
      if (LB && LB.enabled && !submittedThisRound && playerName) {
        submittedThisRound = true;
        var elapsed = Date.now() - roundStartAt;
        LB.submit(playerName, elapsed, currentHanzi.char, function (ok) {
          if (!ok) submittedThisRound = false;  // 失败允许重试，不白白丢一次成绩
        });
      }
    } else {
      feedback.innerHTML =
        '<div class="no">还差一点点，调整一下方块的位置和方向再试试吧～</div>' +
        '<span class="sub">Quase lá! Ajuste a posição e a direção das peças e tente de novo.</span>';
      // 错误只放提示音，不播放鼓励语音（可继续调整）
      if (Sound) Sound.playWrong();
    }
  });

  nextBtn.addEventListener('click', function () { startRound(); });

  // 只设置当前字与文字（含释义）。必须在测量布局前调用，
  // 否则 header 高度变化会让舞台按旧高度创建、内容溢出遮挡提示。
  function showCurrentHanzi() {
    currentHanzi = PD.pickRandomHanzi();
    targetEl.textContent = currentHanzi.char;
    pinyinEl.textContent = currentHanzi.pinyin;
    // 汉字旁的葡语释义（后台可输入；没有就留空不显示）
    if (meaningEl) meaningEl.textContent = currentHanzi.meaning || '';
  }

  function startRound(useCurrent) {
    // useCurrent=true 时沿用已选好的字（首次进入已提前渲染文字），不再重复抽字
    if (!useCurrent) showCurrentHanzi();
    feedback.innerHTML = '';
    submitBtn.classList.add('hidden');
    nextBtn.classList.add('hidden');
    // 每轮从零计时，允许重新上报
    roundStartAt = Date.now();
    submittedThisRound = false;
    buildBlocks(currentHanzi);
  }

  // ---------- 姓名开始 ----------
  function tryStart() {
    var name = nameInput.value.trim();
    if (!name) {
      nameError.textContent = '请先输入名字 / Por favor, digite seu nome';
      nameInput.focus();
      return;
    }
    nameError.textContent = '';
    playerName = name;
    greeting.textContent = name + '，你好 / Olá, ' + name;
    // 注入后台定制的页面说明语言
    if (global.WordsStore && global.WordsStore.loadUi) {
      var ui = global.WordsStore.loadUi();
      if (hintZhEl) hintZhEl.textContent = ui.hintZh;
      if (hintPtEl) hintPtEl.textContent = ui.hintPt;
    }
    // 先渲染汉字与释义，再显示页面、测量布局，保证 header 高度已稳定
    showCurrentHanzi();
    overlay.classList.add('hidden');
    app.classList.remove('hidden');

    if (typeof Konva === 'undefined') {
      feedback.innerHTML =
        '<div class="no">组件加载失败，请连网后刷新页面 / Falha ao carregar. Verifique a conexão e recarregue.</div>';
      return;
    }
    initStage();
    startRound(true);   // 沿用上面已渲染的汉字，保证文字与方块一致

    // 排行榜：显示入口、启动轮询（启用时）
    if (LB && LB.enabled) {
      var rankOpen = document.getElementById('rank-open');
      if (rankOpen) rankOpen.classList.remove('hidden');
      LB.startPolling();
    }
  }

  // 窗口尺寸变化（手机横竖屏切换、浏览器地址栏收起）时重排，
  // 保持当前汉字与“已开始”状态，只按新尺寸重算方块大小和位置。
  var resizeTimer = null;
  global.addEventListener('resize', function () {
    if (!stage || app.classList.contains('hidden')) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var oldW = STAGE_W, oldH = STAGE_H;
      computeLayout();
      if (TILE <= 0 || (STAGE_W === oldW && STAGE_H === oldH)) return;
      stage.size({ width: STAGE_W, height: STAGE_H });
      stage.getLayers().forEach(function (l) { l.destroy(); });
      layer = new Konva.Layer();
      stage.add(layer);
      drawTianzige();
      if (currentHanzi) {
        buildBlocks(currentHanzi);
        layer.batchDraw();
      }
    }, 180);
  });

  startBtn.addEventListener('click', tryStart);
  nameInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') tryStart();
  });

  // ---------- 排行榜面板开关 ----------
  var rankBoard = document.getElementById('rank-board');
  var rankOpen  = document.getElementById('rank-open');
  var rankClose = document.getElementById('rank-close');
  if (rankOpen) rankOpen.addEventListener('click', function () {
    if (LB) LB.refresh(true);
    if (rankBoard) rankBoard.classList.remove('hidden');
  });
  if (rankClose) rankClose.addEventListener('click', function () {
    if (rankBoard) rankBoard.classList.add('hidden');
  });
  // 达标自动弹出：leaderboard.js 会在 render 里移除 hidden，这里监听一下确保可见
  if (rankBoard && LB) {
    global.addEventListener('hzrank:show', function () { rankBoard.classList.remove('hidden'); });
  }

})(window);
