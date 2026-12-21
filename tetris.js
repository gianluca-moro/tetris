(() => {
  'use strict';

  // ---------- Constants ----------
  const COLS = 10;
  const ROWS = 22;          // 2 hidden rows above the visible field
  const HIDDEN = 2;
  const VISIBLE = ROWS - HIDDEN;

  const DAS = 167;          // ms before auto-repeat starts
  const ARR = 33;           // ms between auto-repeat moves
  const SOFT_INTERVAL = 33; // ms per row while soft dropping
  const LOCK_DELAY = 500;
  const MAX_LOCK_RESETS = 15;
  const RESTART_GUARD = 600; // ms after game over before a restart is accepted
  const LINE_SCORES = [0, 100, 300, 500, 800];
  const BEST_KEY = 'tetris.best';
  const Sound = window.TetrisAudio;

  const SHAPES = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
    O: [[1, 1], [1, 1]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  };

  const COLORS = {
    I: '#31c7ef', J: '#4d6bf0', L: '#ef7921', O: '#f7d308',
    S: '#42b642', T: '#ad4d9c', Z: '#ef2029',
  };

  // SRS wall kicks, (x, y) with y pointing UP as in the guideline tables.
  const KICKS_JLSTZ = {
    '01': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '10': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '12': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '21': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '23': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '32': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '30': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '03': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  };
  const KICKS_I = {
    '01': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '10': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '12': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    '21': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '23': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '32': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '30': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '03': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  };

  const rotateMatrixCW = (m) => m[0].map((_, i) => m.map((row) => row[i]).reverse());

  // Precompute the occupied cells of every rotation state.
  const PIECES = {};
  for (const type of Object.keys(SHAPES)) {
    const rots = [];
    let m = SHAPES[type];
    for (let r = 0; r < 4; r++) {
      const cells = [];
      m.forEach((row, y) => row.forEach((v, x) => { if (v) cells.push([x, y]); }));
      rots.push(cells);
      m = rotateMatrixCW(m);
    }
    PIECES[type] = { size: SHAPES[type].length, rots };
  }

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const boardCanvas = $('board');
  const holdCanvas = $('hold');
  const nextCanvas = $('next');
  const bctx = boardCanvas.getContext('2d');
  const hctx = holdCanvas.getContext('2d');
  const nctx = nextCanvas.getContext('2d');
  const overlay = $('overlay');
  const overlayTitle = $('overlayTitle');
  const overlayText = $('overlayText');
  const overlayBtn = $('overlayBtn');
  const helpEl = $('help');
  const controlsEl = $('controls');
  const ctrlLeft = $('ctrlLeft');
  const ctrlRight = $('ctrlRight');
  const padStatus = $('padStatus');
  const statEls = { score: $('score'), level: $('level'), lines: $('lines'), best: $('best') };

  // ---------- Game state ----------
  let board = emptyBoard();
  let piece = null;          // { type, rot, x, y }
  let queue = [];
  let holdType = null;
  let canHold = true;
  let score = 0, lines = 0, level = 1;
  let best = loadBest();
  let state = 'menu';        // 'menu' | 'playing' | 'paused' | 'over'
  let gravityAcc = 0;
  let lockTimer = 0;
  let lockResets = 0;
  let lowestY = 0;
  let shiftDir = 0, dasTimer = 0, arrTimer = 0;
  let gameOverAt = 0;
  let cellSize = 24;

  function emptyBoard() {
    return Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
  }

  function loadBest() {
    try { return parseInt(localStorage.getItem(BEST_KEY), 10) || 0; } catch (e) { return 0; }
  }
  function saveBest() {
    try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) { /* storage unavailable */ }
  }

  function refillQueue() {
    while (queue.length < 7) {
      const bag = Object.keys(SHAPES);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      queue.push(...bag);
    }
  }

  function nextType() {
    refillQueue();
    const t = queue.shift();
    refillQueue();
    return t;
  }

  function gravityInterval() {
    const l = Math.min(level, 20) - 1;
    return Math.pow(0.8 - l * 0.007, l) * 1000;
  }

  function collides(type, rot, x, y) {
    for (const [cx, cy] of PIECES[type].rots[rot]) {
      const bx = x + cx, by = y + cy;
      if (bx < 0 || bx >= COLS || by < 0 || by >= ROWS) return true;
      if (board[by][bx]) return true;
    }
    return false;
  }

  function isGrounded() {
    return !!piece && collides(piece.type, piece.rot, piece.x, piece.y + 1);
  }

  function spawn(type) {
    const size = PIECES[type].size;
    piece = { type, rot: 0, x: Math.floor((COLS - size) / 2), y: HIDDEN - 1 };
    gravityAcc = 0;
    lockTimer = 0;
    lockResets = 0;
    lowestY = piece.y;
    if (collides(type, 0, piece.x, piece.y)) {
      gameOver();
      return false;
    }
    return true;
  }

  function resetLock() {
    if (lockResets < MAX_LOCK_RESETS) {
      lockTimer = 0;
      lockResets++;
    }
  }

  function reachedNewLow() {
    if (piece.y > lowestY) {
      lowestY = piece.y;
      lockResets = 0;
      lockTimer = 0;
      return true;
    }
    return false;
  }

  function tryMove(dx, dy) {
    if (!piece || collides(piece.type, piece.rot, piece.x + dx, piece.y + dy)) return false;
    const grounded = isGrounded();
    piece.x += dx;
    piece.y += dy;
    if (!reachedNewLow() && grounded && dx !== 0) resetLock();
    return true;
  }

  function tryRotate(dir) {
    if (!piece || piece.type === 'O') return false;
    const from = piece.rot;
    const to = (from + dir + 4) % 4;
    const kicks = (piece.type === 'I' ? KICKS_I : KICKS_JLSTZ)['' + from + to];
    const grounded = isGrounded();
    for (const [kx, ky] of kicks) {
      const nx = piece.x + kx;
      const ny = piece.y - ky; // table y is up, board y is down
      if (!collides(piece.type, to, nx, ny)) {
        piece.x = nx;
        piece.y = ny;
        piece.rot = to;
        if (!reachedNewLow() && grounded) resetLock();
        return true;
      }
    }
    return false;
  }

  function moveH(dir) {
    const moved = tryMove(dir, 0);
    if (moved) Sound.play('move');
    return moved;
  }

  function rotate(dir) {
    if (tryRotate(dir)) Sound.play('rotate');
  }

  function ghostY() {
    let y = piece.y;
    while (!collides(piece.type, piece.rot, piece.x, y + 1)) y++;
    return y;
  }

  function hardDrop() {
    if (!piece) return;
    const y = ghostY();
    score += 2 * (y - piece.y);
    piece.y = y;
    Sound.play('hardDrop');
    lockPiece(true);
  }

  function lockPiece(fromHardDrop) {
    let allHidden = true;
    for (const [cx, cy] of PIECES[piece.type].rots[piece.rot]) {
      const by = piece.y + cy;
      board[by][piece.x + cx] = piece.type;
      if (by >= HIDDEN) allHidden = false;
    }
    piece = null;

    const cleared = clearLines();
    if (cleared > 0) {
      const prevLevel = level;
      score += LINE_SCORES[cleared] * level;
      lines += cleared;
      level = Math.floor(lines / 10) + 1;
      rumble(cleared === 4 ? 1 : 0.4, cleared === 4 ? 250 : 120);
      Sound.play('clear', cleared);
      if (level > prevLevel) {
        Sound.play('levelUp');
        Sound.setLevel(level);
      }
    } else if (!fromHardDrop) {
      Sound.play('lock');
    }

    if (allHidden) { gameOver(); return; }
    canHold = true;
    spawn(nextType());
  }

  function clearLines() {
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (board[y].every((c) => c !== null)) {
        board.splice(y, 1);
        board.unshift(new Array(COLS).fill(null));
        cleared++;
        y++; // re-check the same index, now holding the row above
      }
    }
    return cleared;
  }

  function doHold() {
    if (!piece || !canHold) return;
    const current = piece.type;
    const incoming = holdType !== null ? holdType : nextType();
    holdType = current;
    canHold = false;
    Sound.play('hold');
    spawn(incoming);
  }

  // ---------- Game flow ----------
  function syncShiftFromHeld() {
    shiftDir = isHeld('left') && !isHeld('right') ? -1 : (isHeld('right') && !isHeld('left') ? 1 : 0);
    dasTimer = 0;
    arrTimer = 0;
  }

  function newGame() {
    board = emptyBoard();
    queue = [];
    holdType = null;
    canHold = true;
    score = 0; lines = 0; level = 1;
    state = 'playing';
    syncShiftFromHeld();
    hideOverlay();
    Sound.setLevel(1);
    Sound.play('start');
    Sound.startMusic(true);
    spawn(nextType());
  }

  function tryStart() {
    if (state === 'over' && performance.now() - gameOverAt < RESTART_GUARD) return;
    newGame();
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    Sound.stopMusic();
    Sound.play('pause');
    showOverlay('PAUSED', '', 'RESUME', true);
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    syncShiftFromHeld();
    hideOverlay();
    Sound.play('resume');
    Sound.startMusic(false);
  }

  function gameOver() {
    state = 'over';
    gameOverAt = performance.now();
    const isBest = score > best;
    if (isBest) best = score;
    saveBest();
    rumble(0.8, 400);
    Sound.stopMusic();
    Sound.play('gameOver');
    showOverlay('GAME OVER',
      `Score: ${score}<br>Lines: ${lines} &middot; Level: ${level}${isBest && score > 0 ? '<br><b>New best!</b>' : ''}`,
      'PLAY AGAIN', false);
  }

  function handleStartAction() {
    if (state === 'menu' || state === 'over') tryStart();
    else if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
  }

  function showOverlay(title, html, btn, showHelp) {
    overlayTitle.textContent = title;
    overlayText.innerHTML = html;
    overlayBtn.textContent = btn;
    helpEl.classList.toggle('hidden', !showHelp);
    overlay.classList.remove('hidden');
  }

  function hideOverlay() {
    overlay.classList.add('hidden');
  }

  overlayBtn.addEventListener('click', (e) => {
    e.preventDefault();
    overlayBtn.blur();
    handleStartAction();
  });

  // ---------- Unified input ----------
  // Each action tracks the set of sources (key, gamepad, touch button) holding it.
  const held = {};

  function isHeld(action) {
    return !!held[action] && held[action].size > 0;
  }

  function press(action, src) {
    const set = held[action] || (held[action] = new Set());
    const was = set.size > 0;
    set.add(src);
    if (!was) onActionDown(action);
  }

  function release(action, src) {
    const set = held[action];
    if (!set || !set.has(src)) return;
    set.delete(src);
    if (set.size === 0) onActionUp(action);
  }

  function clearHeld() {
    for (const action of Object.keys(held)) {
      if (held[action].size > 0) {
        held[action].clear();
        onActionUp(action);
      }
    }
    for (const k of Object.keys(padPrev)) delete padPrev[k];
    document.querySelectorAll('#controls button.active').forEach((b) => b.classList.remove('active'));
  }

  function onActionDown(action) {
    if (action === 'toggleMusic' || action === 'toggleSfx') {
      if (action === 'toggleMusic') Sound.toggleMusic(); else Sound.toggleSfx();
      updateSoundButtons();
      return;
    }
    if (state === 'playing') {
      switch (action) {
        case 'left':
        case 'right':
          shiftDir = action === 'left' ? -1 : 1;
          dasTimer = 0;
          arrTimer = 0;
          moveH(shiftDir);
          break;
        case 'softDrop':
          if (tryMove(0, 1)) { score += 1; Sound.play('softDrop'); }
          gravityAcc = 0;
          break;
        case 'hardDrop': hardDrop(); break;
        case 'rotateCW': rotate(1); break;
        case 'rotateCCW': rotate(-1); break;
        case 'hold': doHold(); break;
        case 'pause':
        case 'start': pauseGame(); break;
      }
    } else if (state === 'paused') {
      if (action === 'pause' || action === 'start') resumeGame();
    } else if (action === 'start' || action === 'hardDrop' || action === 'rotateCW') {
      tryStart();
    }
  }

  function onActionUp(action) {
    if ((action === 'left' && shiftDir === -1) || (action === 'right' && shiftDir === 1)) {
      const other = action === 'left' ? 'right' : 'left';
      shiftDir = isHeld(other) ? (other === 'left' ? -1 : 1) : 0;
      dasTimer = 0;
      arrTimer = 0;
    }
  }

  // Keyboard
  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowDown: 'softDrop', KeyS: 'softDrop',
    Space: 'hardDrop',
    ArrowUp: 'rotateCW', KeyX: 'rotateCW', KeyW: 'rotateCW',
    KeyZ: 'rotateCCW', ControlLeft: 'rotateCCW', ControlRight: 'rotateCCW',
    KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold',
    Escape: 'pause', KeyP: 'pause', F1: 'pause',
    Enter: 'start', NumpadEnter: 'start',
    KeyM: 'toggleMusic', KeyN: 'toggleSfx',
  };

  window.addEventListener('keydown', (e) => {
    const action = KEYMAP[e.code];
    if (!action || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (e.repeat) return;
    press(action, 'key:' + e.code);
  });

  window.addEventListener('keyup', (e) => {
    const action = KEYMAP[e.code];
    if (!action) return;
    e.preventDefault();
    release(action, 'key:' + e.code);
  });

  window.addEventListener('blur', () => {
    clearHeld();
    pauseGame();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearHeld();
      pauseGame();
    }
  });

  // Gamepad (Xbox / standard mapping, with fallback for non-standard layouts)
  const padPrev = {};

  function pollGamepads() {
    if (!navigator.getGamepads) return;
    let pads;
    try { pads = navigator.getGamepads(); } catch (e) { return; }
    const seen = new Set();
    let connectedName = '';

    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      seen.add(gp.index);
      connectedName = connectedName || gp.id;

      const btn = (i) => {
        const b = gp.buttons[i];
        return !!b && (b.pressed || b.value > 0.5);
      };
      const axis = (i) => (typeof gp.axes[i] === 'number' ? gp.axes[i] : 0);
      const standard = gp.mapping === 'standard';
      const now = new Set();

      let dLeft = btn(14), dRight = btn(15), dUp = btn(12), dDown = btn(13);
      if (!standard && gp.axes.length >= 8) {
        // Many non-standard drivers expose the D-pad as axes 6/7.
        dLeft = dLeft || axis(6) < -0.5;
        dRight = dRight || axis(6) > 0.5;
        dUp = dUp || axis(7) < -0.5;
        dDown = dDown || axis(7) > 0.5;
      }

      const lx = axis(0), ly = axis(1);
      const stickH = Math.abs(lx) > 0.5 && Math.abs(lx) >= Math.abs(ly);
      const stickDown = ly > 0.5 && ly > Math.abs(lx);

      if (dLeft || (stickH && lx < 0)) now.add('left');
      if (dRight || (stickH && lx > 0)) now.add('right');
      if (dDown || stickDown) now.add('softDrop');
      if (dUp) now.add('hardDrop');
      if (btn(0)) now.add('rotateCW');                 // A
      if (btn(1) || btn(2)) now.add('rotateCCW');      // B / X
      if (btn(3) || btn(4) || btn(5)) now.add('hold'); // Y / LB / RB
      if (standard ? btn(9) : (btn(7) || btn(9))) now.add('start'); // Start / Menu
      if (standard ? btn(8) : btn(6)) now.add('toggleMusic');        // Back / View

      const src = 'pad' + gp.index;
      const prev = padPrev[gp.index] || new Set();
      for (const a of now) if (!prev.has(a)) press(a, src);
      for (const a of prev) if (!now.has(a)) release(a, src);
      padPrev[gp.index] = now;
    }

    for (const k of Object.keys(padPrev)) {
      if (!seen.has(Number(k))) {
        for (const a of padPrev[k]) release(a, 'pad' + k);
        delete padPrev[k];
      }
    }

    const text = connectedName ? '🎮 Controller connected' : '';
    if (padStatus.textContent !== text) padStatus.textContent = text;
  }

  function rumble(strength, ms) {
    if (navigator.getGamepads) {
      let pads = [];
      try { pads = navigator.getGamepads(); } catch (e) { /* ignore */ }
      for (const gp of pads) {
        const va = gp && gp.vibrationActuator;
        if (va && typeof va.playEffect === 'function') {
          try {
            const p = va.playEffect('dual-rumble', {
              startDelay: 0, duration: ms, weakMagnitude: strength, strongMagnitude: strength,
            });
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } catch (e) { /* ignore */ }
        }
      }
    }
    if (document.body.classList.contains('touch') && navigator.vibrate) {
      try { navigator.vibrate(Math.min(ms, 60)); } catch (e) { /* ignore */ }
    }
  }

  // Touch: on-screen buttons
  function enableTouchUI() {
    if (!document.body.classList.contains('touch')) {
      document.body.classList.add('touch');
      layout();
    }
  }

  controlsEl.querySelectorAll('button[data-action]').forEach((el) => {
    const action = el.dataset.action;
    const src = 'btn:' + action;
    const end = (e) => {
      el.classList.remove('active');
      release(action, src);
      if (e && el.hasPointerCapture && el.hasPointerCapture(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.pointerType === 'touch') enableTouchUI();
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      el.classList.add('active');
      press(action, src);
    });
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', () => {
      el.classList.remove('active');
      release(action, src);
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  // Touch: gestures on the board
  let drag = null;

  boardCanvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') enableTouchUI();
    if (state !== 'playing' || drag) return;
    e.preventDefault();
    try { boardCanvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    drag = {
      id: e.pointerId, sx: e.clientX, sy: e.clientY,
      ax: e.clientX, ay: e.clientY, t: performance.now(), moved: false,
    };
  });

  boardCanvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || state !== 'playing') return;
    e.preventDefault();
    const c = cellSize;
    let dx = e.clientX - drag.ax;
    while (dx >= c) { moveH(1); drag.ax += c; dx -= c; drag.moved = true; }
    while (dx <= -c) { moveH(-1); drag.ax -= c; dx += c; drag.moved = true; }
    let dy = e.clientY - drag.ay;
    while (dy >= c) {
      if (tryMove(0, 1)) score += 1;
      drag.ay += c; dy -= c; drag.moved = true;
    }
    if (dy < 0) drag.ay = e.clientY;
  });

  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (cancelled || state !== 'playing') return;
    const dt = performance.now() - d.t;
    const tdx = e.clientX - d.sx;
    const tdy = e.clientY - d.sy;
    const c = cellSize;
    if (dt < 300 && tdy > c * 2.5 && tdy > Math.abs(tdx) * 1.5) {
      hardDrop();
    } else if (dt < 300 && -tdy > c * 2.5 && -tdy > Math.abs(tdx) * 1.5) {
      doHold();
    } else if (!d.moved && dt < 300 && Math.hypot(tdx, tdy) < c * 0.6) {
      rotate(1);
    }
  }

  boardCanvas.addEventListener('pointerup', (e) => endDrag(e, false));
  boardCanvas.addEventListener('pointercancel', (e) => endDrag(e, true));
  boardCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Block pinch-zoom / double-tap zoom on iOS Safari.
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // Sound toggle buttons
  const musicBtn = $('musicBtn');
  const sfxBtn = $('sfxBtn');

  function updateSoundButtons() {
    musicBtn.classList.toggle('off', !Sound.musicEnabled);
    sfxBtn.classList.toggle('off', !Sound.sfxEnabled);
    musicBtn.setAttribute('aria-pressed', String(Sound.musicEnabled));
    sfxBtn.setAttribute('aria-pressed', String(Sound.sfxEnabled));
  }

  for (const [el, action] of [[musicBtn, 'toggleMusic'], [sfxBtn, 'toggleSfx']]) {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      el.blur();
      onActionDown(action);
    });
  }

  // Browsers only allow audio to start from a user gesture.
  for (const type of ['pointerdown', 'keydown', 'touchend', 'click']) {
    window.addEventListener(type, () => Sound.unlock(), { capture: true, passive: true });
  }

  // ---------- Update ----------
  function update(dt) {
    if (state !== 'playing' || !piece) return;

    // Horizontal auto-repeat
    if (shiftDir !== 0) {
      dasTimer += dt;
      if (dasTimer >= DAS) {
        arrTimer += dt;
        while (arrTimer >= ARR) {
          arrTimer -= ARR;
          if (!moveH(shiftDir)) { arrTimer = 0; break; }
        }
      }
    }

    // Gravity and locking
    if (isGrounded()) {
      gravityAcc = 0;
      lockTimer += dt;
      if (lockTimer >= LOCK_DELAY) lockPiece();
    } else {
      const soft = isHeld('softDrop');
      const interval = soft ? Math.min(gravityInterval(), SOFT_INTERVAL) : gravityInterval();
      gravityAcc += dt;
      while (gravityAcc >= interval) {
        gravityAcc -= interval;
        if (tryMove(0, 1)) {
          if (soft) score += 1;
        } else {
          gravityAcc = 0;
          break;
        }
      }
    }
  }

  // ---------- Rendering ----------
  function drawCell(ctx, x, y, s, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, s, s);
    const b = Math.max(1, s * 0.14);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(x, y, s, b);
    ctx.fillRect(x, y, b, s);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x, y + s - b, s, b);
    ctx.fillRect(x + s - b, y, b, s);
  }

  function drawGhostCell(ctx, x, y, s, color) {
    const lw = Math.max(1, Math.round(s * 0.08));
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, s, s);
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.strokeRect(x + lw / 2, y + lw / 2, s - lw, s - lw);
    ctx.globalAlpha = 1;
  }

  function drawMini(ctx, type, cx, cy, m, color) {
    const cells = PIECES[type].rots[0];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of cells) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const ox = cx - ((maxX - minX + 1) * m) / 2 - minX * m;
    const oy = cy - ((maxY - minY + 1) * m) / 2 - minY * m;
    for (const [x, y] of cells) drawCell(ctx, ox + x * m, oy + y * m, m, color);
  }

  function render() {
    const c = cellSize;
    const w = COLS * c, h = VISIBLE * c;
    const ctx = bctx;

    ctx.fillStyle = '#0b0f1a';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < COLS; x++) { ctx.moveTo(x * c + 0.5, 0); ctx.lineTo(x * c + 0.5, h); }
    for (let y = 1; y < VISIBLE; y++) { ctx.moveTo(0, y * c + 0.5); ctx.lineTo(w, y * c + 0.5); }
    ctx.stroke();

    for (let y = HIDDEN; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const t = board[y][x];
        if (t) drawCell(ctx, x * c, (y - HIDDEN) * c, c, COLORS[t]);
      }
    }

    if (piece) {
      const cells = PIECES[piece.type].rots[piece.rot];
      const color = COLORS[piece.type];
      if (state === 'playing' || state === 'paused') {
        const gy = ghostY();
        for (const [cx, cy] of cells) {
          const by = gy + cy;
          if (by >= HIDDEN) drawGhostCell(ctx, (piece.x + cx) * c, (by - HIDDEN) * c, c, color);
        }
      }
      for (const [cx, cy] of cells) {
        const by = piece.y + cy;
        if (by >= HIDDEN) drawCell(ctx, (piece.x + cx) * c, (by - HIDDEN) * c, c, color);
      }
    }

    // Hold
    const m = c * 0.6;
    hctx.clearRect(0, 0, 5 * m, 3 * m);
    if (holdType) {
      drawMini(hctx, holdType, 2.5 * m, 1.5 * m, m, canHold ? COLORS[holdType] : '#555b6e');
    }

    // Next queue
    nctx.clearRect(0, 0, 5 * m, 15 * m);
    if (state !== 'menu') {
      for (let i = 0; i < 5 && i < queue.length; i++) {
        drawMini(nctx, queue[i], 2.5 * m, 1.5 * m + i * 3 * m, m, COLORS[queue[i]]);
      }
    }

    updateStats();
  }

  const shownStats = {};
  function updateStats() {
    const values = { score, level, lines, best: Math.max(best, score) };
    for (const k of Object.keys(values)) {
      if (shownStats[k] !== values[k]) {
        shownStats[k] = values[k];
        statEls[k].textContent = String(values[k]);
      }
    }
  }

  // ---------- Layout ----------
  function sizeCanvas(canvas, ctx, w, h) {
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function layout() {
    const touch = document.body.classList.contains('touch');
    const landscape = window.matchMedia('(orientation: landscape)').matches;
    let availW = window.innerWidth - 16;
    let availH = window.innerHeight - 16;
    if (touch) {
      if (landscape) availW -= 2 * (Math.max(ctrlLeft.offsetWidth, ctrlRight.offsetWidth) + 24);
      else availH -= controlsEl.offsetHeight;
    }
    // Board is 10x20 cells; side panels are 3.6 cells each, plus gaps and borders.
    const c = Math.max(8, Math.floor(Math.min(availH / 20.6, availW / 18.8)));
    cellSize = c;
    document.documentElement.style.setProperty('--cell', c + 'px');
    sizeCanvas(boardCanvas, bctx, COLS * c, VISIBLE * c);
    const m = c * 0.6;
    sizeCanvas(holdCanvas, hctx, 5 * m, 3 * m);
    sizeCanvas(nextCanvas, nctx, 5 * m, 15 * m);
    render();
  }

  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 100));

  window.addEventListener('gamepadconnected', pollGamepads);
  window.addEventListener('gamepaddisconnected', pollGamepads);

  // ---------- Main loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(Math.max(now - last, 0), 100);
    last = now;
    pollGamepads();
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  // ---------- Init ----------
  if (window.matchMedia('(pointer: coarse)').matches) {
    document.body.classList.add('touch');
  }
  showOverlay('TETRIS', '', 'PLAY', true);
  updateSoundButtons();
  layout();
  requestAnimationFrame(frame);
})();
