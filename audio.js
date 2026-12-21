// Synthesized sound effects and music (Web Audio API, no audio files).
window.TetrisAudio = (() => {
  'use strict';

  const AC = window.AudioContext || window.webkitAudioContext;
  const MUSIC_VOL = 0.3;
  const SFX_VOL = 0.7;

  let ctx = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null;

  function loadPref(key, def) {
    try { const v = localStorage.getItem(key); return v === null ? def : v === '1'; } catch (e) { return def; }
  }
  function savePref(key, v) {
    try { localStorage.setItem(key, v ? '1' : '0'); } catch (e) { /* storage unavailable */ }
  }

  const prefs = { music: loadPref('tetris.music', true), sfx: loadPref('tetris.sfx', true) };

  function init() {
    if (ctx) return true;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { ctx = null; return false; }
    master = ctx.createGain();
    master.gain.value = 0.6;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp);
    comp.connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = prefs.music ? MUSIC_VOL : 0;
    musicBus.connect(master);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = prefs.sfx ? SFX_VOL : 0;
    sfxBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return true;
  }

  // Must be called from a user gesture (key press, tap, click) to allow playback.
  function unlock() {
    if (!init()) return;
    if (ctx.state !== 'running') {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    // Playing a silent buffer inside the gesture is required by some iOS versions.
    try {
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.connect(ctx.destination);
      src.start(0);
    } catch (e) { /* ignore */ }
  }

  const running = () => !!ctx && ctx.state === 'running';

  function tone({ freq, to = 0, dur, type = 'square', vol = 0.2, at = null, delay = 0, bus = sfxBus, attack = 0.005 }) {
    const t = (at !== null ? at : ctx.currentTime) + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise({ dur, vol = 0.2, filter = 'lowpass', freq = 1000, to = 0, at = null, delay = 0, bus = sfxBus }) {
    const t = (at !== null ? at : ctx.currentTime) + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(bus);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // ---------- Sound effects ----------
  const ARP = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568.0];

  const SFX = {
    move() { tone({ freq: 200, dur: 0.035, type: 'square', vol: 0.06 }); },
    rotate() { tone({ freq: 420, to: 640, dur: 0.06, type: 'triangle', vol: 0.18 }); },
    softDrop() { tone({ freq: 140, dur: 0.02, type: 'triangle', vol: 0.05 }); },
    lock() { tone({ freq: 150, to: 90, dur: 0.07, type: 'square', vol: 0.1 }); },
    hardDrop() {
      noise({ dur: 0.12, vol: 0.35, freq: 900, to: 150 });
      tone({ freq: 130, to: 45, dur: 0.15, type: 'sine', vol: 0.45 });
    },
    hold() {
      tone({ freq: 330, dur: 0.06, type: 'triangle', vol: 0.16 });
      tone({ freq: 495, dur: 0.08, type: 'triangle', vol: 0.16, delay: 0.06 });
    },
    clear(n) {
      if (n >= 4) {
        ARP.forEach((f, i) => tone({ freq: f, dur: 0.12, type: 'square', vol: 0.13, delay: i * 0.045 }));
        [1046.5, 1318.5, 1568.0].forEach((f) =>
          tone({ freq: f, dur: 0.5, type: 'triangle', vol: 0.14, delay: 0.28 }));
        noise({ dur: 0.45, vol: 0.12, filter: 'highpass', freq: 600, to: 8000 });
      } else {
        for (let i = 0; i <= n; i++) tone({ freq: ARP[i], dur: 0.12, type: 'square', vol: 0.13, delay: i * 0.06 });
        noise({ dur: 0.2, vol: 0.08, filter: 'highpass', freq: 2000, to: 6000 });
      }
    },
    levelUp() {
      [1046.5, 1318.5, 1568.0, 2093.0].forEach((f, i) =>
        tone({ freq: f, dur: 0.14, type: 'triangle', vol: 0.15, delay: 0.35 + i * 0.07 }));
    },
    gameOver() {
      [392, 349.2, 311.1, 261.6, 196].forEach((f, i) =>
        tone({ freq: f, dur: 0.3, type: 'sawtooth', vol: 0.12, delay: i * 0.18 }));
      tone({ freq: 98, to: 40, dur: 1.2, type: 'sine', vol: 0.3, delay: 0.9 });
    },
    pause() {
      tone({ freq: 660, dur: 0.07, type: 'square', vol: 0.08 });
      tone({ freq: 440, dur: 0.1, type: 'square', vol: 0.08, delay: 0.08 });
    },
    resume() {
      tone({ freq: 440, dur: 0.07, type: 'square', vol: 0.08 });
      tone({ freq: 660, dur: 0.1, type: 'square', vol: 0.08, delay: 0.08 });
    },
    start() {
      [523.25, 659.25, 783.99].forEach((f, i) =>
        tone({ freq: f, dur: 0.1, type: 'square', vol: 0.1, delay: i * 0.07 }));
    },
  };

  function play(name, arg) {
    if (!prefs.sfx || !running() || !SFX[name]) return;
    try { SFX[name](arg); } catch (e) { /* never let audio break the game */ }
  }

  // ---------- Music: "Korobeiniki" (traditional, public domain) ----------
  // Durations are in eighth notes; '-' is a rest.
  const PART_A = [
    ['E5', 2], ['B4', 1], ['C5', 1], ['D5', 2], ['C5', 1], ['B4', 1],
    ['A4', 2], ['A4', 1], ['C5', 1], ['E5', 2], ['D5', 1], ['C5', 1],
    ['B4', 3], ['C5', 1], ['D5', 2], ['E5', 2],
    ['C5', 2], ['A4', 2], ['A4', 2], ['-', 2],
    ['-', 1], ['D5', 2], ['F5', 1], ['A5', 2], ['G5', 1], ['F5', 1],
    ['E5', 3], ['C5', 1], ['E5', 2], ['D5', 1], ['C5', 1],
    ['B4', 2], ['B4', 1], ['C5', 1], ['D5', 2], ['E5', 2],
    ['C5', 2], ['A4', 2], ['A4', 2], ['-', 2],
  ];
  const PART_B = [
    ['E5', 4], ['C5', 4], ['D5', 4], ['B4', 4],
    ['C5', 4], ['A4', 4], ['G#4', 4], ['B4', 4],
    ['E5', 4], ['C5', 4], ['D5', 4], ['B4', 4],
    ['C5', 2], ['E5', 2], ['A5', 2], ['A5', 2], ['G#5', 8],
  ];
  const BASS_A = ['E2', 'A2', 'E2', 'A2', 'D2', 'C2', 'E2', 'A2'];
  const BASS_B = ['A2', 'E2', 'A2', 'E2', 'A2', 'E2', 'A2', 'E2'];

  const SEMI = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  function freqOf(name) {
    const m = /^([A-G]#?)(\d)$/.exec(name);
    const midi = (Number(m[2]) + 1) * 12 + SEMI[m[1]];
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  const melody = [];
  const bass = [];
  (function build() {
    let pos = 0;
    for (const part of [PART_A, PART_A, PART_B]) {
      for (const [n, len] of part) {
        if (n !== '-') melody[pos] = { f: freqOf(n), len };
        pos += len;
      }
    }
    for (const roots of [BASS_A, BASS_A, BASS_B]) for (const r of roots) bass.push(freqOf(r));
  })();
  const LOOP = bass.length * 8; // eighth-note steps per loop

  let musicOn = false, timer = null, step = 0, nextTime = 0, bpm = 150;

  function scheduleStep(s, t, eighth) {
    const m = melody[s];
    if (m) {
      tone({ freq: m.f, dur: m.len * eighth * 0.92, type: 'square', vol: 0.1, at: t, bus: musicBus, attack: 0.01 });
      tone({ freq: m.f * 1.003, dur: m.len * eighth * 0.92, type: 'triangle', vol: 0.08, at: t, bus: musicBus, attack: 0.01 });
    }
    const root = bass[Math.floor(s / 8)];
    tone({ freq: s % 2 === 0 ? root : root * 2, dur: eighth * 0.85, type: 'triangle', vol: 0.28, at: t, bus: musicBus, attack: 0.008 });
    if (s % 2 === 1) noise({ dur: 0.035, vol: 0.05, filter: 'highpass', freq: 7000, at: t, bus: musicBus });
    else if (s % 4 === 0) noise({ dur: 0.08, vol: 0.09, freq: 300, at: t, bus: musicBus });
  }

  function tick() {
    if (!musicOn || !ctx) return;
    if (ctx.state !== 'running') { nextTime = ctx.currentTime + 0.05; return; }
    const eighth = 60 / bpm / 2;
    if (nextTime < ctx.currentTime - 0.1) nextTime = ctx.currentTime + 0.05; // recover after throttling
    while (nextTime < ctx.currentTime + 0.15) {
      try { scheduleStep(step, nextTime, eighth); } catch (e) { /* ignore */ }
      nextTime += eighth;
      step = (step + 1) % LOOP;
    }
  }

  function startMusic(fromStart) {
    if (!init()) return;
    if (fromStart) step = 0;
    musicOn = true;
    nextTime = ctx.currentTime + 0.05;
    if (!timer) timer = setInterval(tick, 25);
    tick();
  }

  function stopMusic() {
    musicOn = false;
    if (timer) { clearInterval(timer); timer = null; }
  }

  function setLevel(level) {
    bpm = Math.min(150 + (level - 1) * 6, 230);
  }

  function setBusGain(bus, value) {
    if (!bus) return;
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setTargetAtTime(value, ctx.currentTime, 0.02);
  }

  function toggleMusic() {
    prefs.music = !prefs.music;
    savePref('tetris.music', prefs.music);
    setBusGain(musicBus, prefs.music ? MUSIC_VOL : 0);
    return prefs.music;
  }

  function toggleSfx() {
    prefs.sfx = !prefs.sfx;
    savePref('tetris.sfx', prefs.sfx);
    setBusGain(sfxBus, prefs.sfx ? SFX_VOL : 0);
    return prefs.sfx;
  }

  return {
    unlock, play, startMusic, stopMusic, setLevel, toggleMusic, toggleSfx,
    get musicEnabled() { return prefs.music; },
    get sfxEnabled() { return prefs.sfx; },
  };
})();
