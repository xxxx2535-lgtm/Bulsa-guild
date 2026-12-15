/* 세나 러너 — 게임 본체 (도트 리뉴얼) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var app = $('app'), cv = $('cv'), ctx = cv.getContext('2d');
  var TAU = Math.PI * 2;
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  /* ---------------- 저장 ---------------- */
  var K = {
    best: 'sena_run_best_score', bestChar: 'sena_run_best_char',
    total: 'sena_run_total_runs', char: 'sena_run_selected_char',
    pet: 'sena_run_selected_pet', mute: 'sena_run_muted'
  };
  function gs(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function ss(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { } }

  /* ---------------- 사운드 ---------------- */
  var AC = null, muted = gs(K.mute, '0') === '1';
  function initAudio() {
    if (AC) return;
    try {
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      AC = new Ctor();
      if (AC.state === 'suspended') AC.resume();
    } catch (e) { AC = null; }
  }
  function tone(freq, dur, type, vol, toFreq) {
    if (!AC || muted) return;
    try {
      var t0 = AC.currentTime;
      var o = AC.createOscillator(), g = AC.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(freq, t0);
      if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.07, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(AC.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { }
  }
  var SFX = {
    jump: function () { tone(420, 0.14, 'square', 0.05, 700); },
    jump2: function () { tone(560, 0.12, 'square', 0.045, 880); },
    slide: function () { tone(240, 0.16, 'square', 0.03, 120); },
    jelly: function () { tone(880, 0.08, 'square', 0.045, 1180); },
    ruby: function () { tone(700, 0.12, 'square', 0.05, 1400); },
    key: function () { tone(1040, 0.09, 'square', 0.05, 1560); setTimeout(function () { tone(1560, 0.16, 'square', 0.045); }, 60); },
    potion: function () { tone(520, 0.18, 'square', 0.05, 780); },
    hurt: function () { tone(180, 0.26, 'sawtooth', 0.07, 70); },
    shield: function () { tone(300, 0.2, 'square', 0.05, 620); },
    fever: function () { tone(520, 0.14, 'square', 0.05, 780); setTimeout(function () { tone(780, 0.26, 'square', 0.045, 1180); }, 110); },
    pop: function () { tone(880, 0.1, 'square', 0.05, 220); },
    over: function () { tone(300, 0.45, 'triangle', 0.06, 90); },
    tap: function () { tone(660, 0.05, 'square', 0.03); }
  };

  /* ---------------- 상태 ---------------- */
  var S = {
    mode: 'lobby', W: 390, H: 844, u: 1, dpr: 1, ground: 620,
    t: 0, elapsed: 0, speed: 0, runX: 0, distance: 0, score: 0, keys: 0,
    hero: gs(K.char, 'rudy'), pet: gs(K.pet, 'none'),
    best: parseInt(gs(K.best, '0'), 10) || 0, bestChar: gs(K.bestChar, ''),
    totalRuns: parseInt(gs(K.total, '0'), 10) || 0,
    biomeIdx: 0, shake: 0, flash: 0, imgErrors: [], lobbyCam: 0,
    fever: 0, lastHud: '', stars: []
  };
  if (!ART.CHARS.some(function (c) { return c.id === S.hero; })) S.hero = 'rudy';
  if (!ART.PETS.some(function (p) { return p.id === S.pet; })) S.pet = 'none';

  var P = {
    x: 100, y: 0, vy: 0, onGround: true, jumps: 0, maxJumps: 2, slide: false,
    phase: 0, hp: 3, maxHp: 3, shield: 0, invuln: 0, dashT: 0, magnetT: 0,
    feverT: 0, gauge: 0, pose: 'run', prevPose: 'run', prevPhase: 0, poseT: 1,
    sqx: 1, sqy: 1, dead: 0, dust: 0
  };

  var IMGS = {};
  function loadImg(src) {
    if (!src || IMGS[src]) return IMGS[src];
    var im = new Image();
    im.onerror = function () { S.imgErrors.push(src); };
    im.src = src;
    IMGS[src] = im;
    return im;
  }
  function preload() {
    ART.CHARS.forEach(function (c) {
      loadImg(c.file);
      c.frames.forEach(loadImg);
    });
    ART.PETS.forEach(function (p) { if (p.file) loadImg(p.file); });
    ['assets/obs/puki_0.png', 'assets/obs/puki_1.png', 'assets/obs/happy_0.png', 'assets/obs/happy_1.png'].forEach(loadImg);
    BIOMES.forEach(function (b) { loadImg(b.strip); loadImg(b.floor); });
  }

  /* ---------------- 배경(스테이지) ---------------- */
  var BIOMES = [
    {
      id: 'castle', name: '어둠의 성채',
      sky: ['#312a54', '#312a54', '#2a2450'], skyTop: '#312a54',
      strip: 'assets/bg/castle_strip.png', floor: 'assets/bg/castle_floor.png',
      accent: '#ffb45c', groundFill: '#191026', fog: 'rgba(255,150,80,.08)',
      stripH: 0.64, floorAlpha: 1
    },
    {
      id: 'night', name: '별의 밤',
      sky: ['#111828', '#111828', '#0d1322'], skyTop: '#111828',
      strip: 'assets/bg/night_strip.png', floor: 'assets/bg/night_floor.png',
      accent: '#7fd4ff', groundFill: '#0a1024', fog: 'rgba(110,170,255,.08)',
      stripH: 0.60, floorAlpha: 1
    },
    {
      id: 'snow', name: '서리 설원',
      sky: ['#8fb5be', '#8fb5be', '#7799a6'], skyTop: '#8fb5be',
      strip: 'assets/bg/snow_strip.png', floor: 'assets/bg/snow_floor.png',
      accent: '#dff3ff', groundFill: '#22384a', fog: 'rgba(200,235,255,.10)',
      stripH: 0.60, floorAlpha: 1
    }
  ];

  /* ---------------- 스폰 ---------------- */
  var obs = [], items = [], parts = [], pits = [], flings = [], nextSpawn = 0;

  function addPuki(x, scale) { obs.push({ type: 'puki', x: x, w: 44, h: 46, sc: scale || 1, dead: false, ph: Math.random() * 6.28, y: 0, vy: 0, squash: 1 }); }
  function addHappy(x) { obs.push({ type: 'happy', x: x, w: 46, h: 0, dead: false, ph: Math.random() * 6.28 }); }
  function addPit(x, w) { pits.push({ x: x, w: w }); }
  function addItem(x, kind, y) {
    items.push({ kind: kind, x: x, y: y == null ? -64 : y, r: kind === 'ruby' ? 10 : (kind === 'key' ? 10 : 9), dead: false, ph: Math.random() * 6.28 });
  }
  function addJellyLine(x, y, n) { for (var i = 0; i < n; i++) addItem(x + i * 28, 'jelly', y); }
  function addJellyArc(x, y, n) {
    for (var i = 0; i < n; i++) {
      var t = n === 1 ? 0.5 : i / (n - 1);
      addItem(x + (t - 0.5) * 116, 'jelly', y - Math.sin(t * Math.PI) * -36);
    }
  }
  function diff() { return clamp(S.elapsed / 115, 0, 1); }
  function gapAfter() { return S.speed * (1.42 - 0.4 * diff()) * rnd(0.95, 1.35); }

  function spawnPattern() {
    var d = diff(), r = Math.random();
    var x = nextSpawn;
    if (r < 0.26) {
      addPuki(x, rnd(0.94, 1.06));
      if (Math.random() < 0.6) addJellyArc(x + 110, -70, 4);
      x += 74;
    } else if (r < 0.42) {
      addPuki(x, 0.95); addPuki(x + (d > 0.45 ? 128 : 154), 1.02);
      x += 186;
    } else if (r < 0.56) {
      addHappy(x + 20);
      addJellyLine(x + 10, -30, 3);
      if (d > 0.35) addPuki(x + 196);
      x += 216;
    } else if (r < 0.69) {
      var w = Math.min(170, 84 + S.speed * 0.11);
      addPit(x + 30, w);
      addJellyArc(x + 30 + w / 2, -74, 4);
      x += w + 82;
    } else if (r < 0.79) {
      addPuki(x, 0.92); addPuki(x + 62, 1.05); addPuki(x + 124, 0.96);
      x += 180;
    } else if (r < 0.90) {
      var kinds = ['potion', 'magnet', 'star', 'ruby', 'ruby', 'key'];
      var kind = kinds[(Math.random() * kinds.length) | 0];
      if (S.pet === 'yeonji' && Math.random() < 0.4) kind = 'potion';
      addItem(x + 50, kind, -62);
      addJellyLine(x + 10, -30, 4);
      x += 124;
    } else {
      addPit(x + 20, 92);
      addHappy(x + 196);
      x += 264;
    }
    if (Math.random() < 0.16) addItem(x + 90, 'key', -70);
    nextSpawn = x + gapAfter();
  }

  /* ---------------- 파티클 ---------------- */
  function burst(x, y, n, col, spd, size) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU, v = rnd(spd * 0.3, spd);
      parts.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
        life: rnd(0.35, 0.75), max: 0.75, col: col, r: size || rnd(1.5, 3)
      });
    }
  }
  function dust(x, y, n, dir) {
    for (var i = 0; i < n; i++) {
      parts.push({
        x: x + rnd(-8, 8), y: y + rnd(-2, 2),
        vx: rnd(-40, 40) + (dir || 0), vy: rnd(-70, -20),
        life: rnd(0.25, 0.5), max: 0.5, col: 'rgba(226,214,196,.85)', r: rnd(2, 3.6)
      });
    }
  }
  function updateParts(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += 420 * dt; p.vx *= 0.985;
      p.life -= dt;
      if (p.life <= 0) parts.splice(i, 1);
    }
    for (var j = flings.length - 1; j >= 0; j--) {
      var f = flings[j];
      f.x += f.vx * dt; f.y += f.vy * dt;
      f.vy += 1500 * dt; f.rot += f.vr * dt;
      f.life -= dt;
      if (f.life <= 0) flings.splice(j, 1);
    }
  }

  /* ---------------- 시작/종료 ---------------- */
  function charDef() { return ART.charOf(S.hero); }

  function startRun() {
    initAudio();
    SFX.tap();
    var c = charDef();
    P.maxHp = S.hero === 'rudy' ? 5 : 3;
    P.hp = P.maxHp;
    P.x = Math.round(clamp(S.W * 0.28, 96, 132));
    P.y = 0; P.vy = 0; P.onGround = true; P.jumps = 0;
    P.maxJumps = S.hero === 'delonze' ? 3 : 2;
    P.slide = false; P.phase = 0; P.shield = S.hero === 'karma' ? 1 : 0;
    P.invuln = S.hero === 'rudy' ? 3.2 : 0.6;
    P.dashT = S.hero === 'rudy' ? 3.2 : 0;
    P.magnetT = 0; P.feverT = 0; P.gauge = 0; P.dead = 0; P.pose = 'run';
    P.prevPose = 'run'; P.poseT = 1; P.sqx = 1; P.sqy = 1;
    S.elapsed = 0; S.speed = 330 * S.u; S.runX = 0; S.distance = 0; S.score = 0;
    S.keys = 0; S.shake = 0; S.flash = 0; S.biomeIdx = 0; S.fever = 0; S.milestone = 0;
    obs.length = 0; items.length = 0; parts.length = 0; pits.length = 0; flings.length = 0;
    nextSpawn = S.W + 170;
    S.mode = 'playing';
    $('lobby').classList.add('hidden');
    $('over').classList.add('hidden');
    $('pause').classList.add('hidden');
    var rs = document.getElementById('rankSave');
    if (rs) { rs.textContent = ''; rs.classList.remove('on'); }
    app.classList.add('playing');
    app.classList.remove('fever');
    buildHud();
    updateHud(true);
    toast(c.cast || (c.name + ' 출발!'));
  }

  function die(cause, pitFall) {
    if (S.mode !== 'playing') return;
    window.__lastDeath = { cause: cause, y: Math.round(P.y), speed: Math.round(S.speed) };
    S.mode = 'dying';
    P.dead = 0.0001; P.pose = 'fall'; P.prevPose = P.pose; P.poseT = 1;
    P.fallPit = !!pitFall;
    if (!pitFall) { P.vy = -520; P.onGround = false; }
    S.shake = 1;
    SFX.over();
    burst(P.x, S.ground + P.y - 40, 14, '#ff7a52', 300, 3);
    app.classList.remove('fever');
    setTimeout(function () { if (S.mode === 'dying') showOver(cause); }, 1100);
  }

  function showOver(cause) {
    S.mode = 'over';
    app.classList.remove('playing');
    S.totalRuns += 1;
    ss(K.total, S.totalRuns);
    var isBest = S.score > S.best;
    if (isBest) { S.best = Math.round(S.score); S.bestChar = S.hero; ss(K.best, S.best); ss(K.bestChar, S.hero); }
    $('overWhy').textContent = cause || '성채의 어둠에 잡혔습니다';
    $('overScore').textContent = Math.round(S.score).toLocaleString('ko-KR');
    $('overDist').textContent = Math.round(S.distance) + ' m';
    $('overKeys').textContent = S.keys;
    $('overBest').textContent = S.best.toLocaleString('ko-KR');
    $('overChar').innerHTML = '<img src="' + charDef().file + '" alt=""><b>' + charDef().name + '</b>';
    $('bestBadge').innerHTML = isBest ? '<div class="newbest">NEW BEST</div>' : '';
    $('overTitle').textContent = isBest ? '최고 기록!' : '달리기 종료';
    buildLobbyBest();
    // 길드 랭킹 자동 등록 (로그인 상태에서 최고 기록을 넘겼을 때만 upsert)
    if (window.SenaRank) {
      try {
        window.SenaRank.submit({
          score: Math.round(S.score), distance: Math.round(S.distance),
          hero: S.hero, pet: S.pet
        });
      } catch (e) { }
    }
    $('over').classList.remove('hidden');
  }

  function toLobby() {
    S.mode = 'lobby';
    app.classList.remove('playing', 'fever');
    $('pause').classList.add('hidden');
    $('over').classList.add('hidden');
    $('lobby').classList.remove('hidden');
    buildLobbyBest();
  }

  /* ---------------- 입력 ---------------- */
  function jump() {
    if (S.mode !== 'playing') return;
    if (P.jumps >= P.maxJumps) return;
    P.vy = -(P.onGround ? 980 : 880) * S.u;
    P.jumps += 1;
    P.onGround = false;
    P.slide = false;
    P.sqx = 0.9; P.sqy = 1.12;
    P.jumps === 1 ? SFX.jump() : SFX.jump2();
    dust(P.x, S.ground + P.y, 4, 0);
  }
  function setSlide(on) {
    if (S.mode !== 'playing') { P.slide = false; return; }
    if (on && !P.onGround) { P.vy = Math.max(P.vy, 760); }
    if (on && !P.slide) { SFX.slide(); dust(P.x - 6, S.ground + P.y, 5, -60); }
    P.slide = on;
  }

  var jumpBtn = $('jumpBtn'), slideBtn = $('slideBtn');
  jumpBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); initAudio(); jumpBtn.classList.add('on'); jump(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
    jumpBtn.addEventListener(ev, function () { jumpBtn.classList.remove('on'); });
  });
  slideBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); initAudio(); slideBtn.classList.add('on'); setSlide(true); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
    slideBtn.addEventListener(ev, function () { slideBtn.classList.remove('on'); setSlide(false); });
  });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowUp' || e.key === ' ' || e.code === 'Space') {
      if (S.mode === 'playing') { e.preventDefault(); jump(); }
    } else if (e.key === 'ArrowDown') {
      if (S.mode === 'playing') { e.preventDefault(); setSlide(true); slideBtn.classList.add('on'); }
    } else if (e.key === 'Escape' && S.mode === 'playing') { doPause(); }
  });
  window.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowDown') { setSlide(false); slideBtn.classList.remove('on'); }
  });

  $('startBtn').addEventListener('click', startRun);
  $('retryBtn').addEventListener('click', startRun);
  $('changeBtn').addEventListener('click', toLobby);
  $('pauseBtn').addEventListener('click', doPause);
  $('resumeBtn').addEventListener('click', function () {
    S.mode = 'playing'; app.classList.add('playing');
    $('pause').classList.add('hidden'); SFX.tap();
    last = performance.now();
  });
  $('quitBtn').addEventListener('click', toLobby);
  $('muteBtn').addEventListener('click', function () {
    muted = !muted; ss(K.mute, muted ? '1' : '0');
    $('muteBtn').textContent = muted ? '🔇' : '🔊';
    if (!muted) { initAudio(); SFX.tap(); }
  });
  $('muteBtn').textContent = muted ? '🔇' : '🔊';

  function doPause() {
    if (S.mode !== 'playing') return;
    S.mode = 'paused';
    app.classList.remove('playing');
    $('pauseScore').textContent = Math.round(S.score).toLocaleString('ko-KR');
    $('pauseDist').textContent = Math.round(S.distance) + ' m';
    $('pauseKeys').textContent = S.keys;
    $('pauseChar').innerHTML = '<img src="' + charDef().file + '" alt=""><b>' + charDef().name + '</b>';
    $('pause').classList.remove('hidden');
  }

  /* ---------------- HUD ---------------- */
  function buildHud() {
    var hp = $('hp');
    hp.innerHTML = '';
    for (var i = 0; i < P.maxHp; i++) {
      var d = document.createElement('i');
      d.className = 'pip';
      hp.appendChild(d);
    }
    $('keyCount').textContent = '0';
    $('score').textContent = '0';
    $('dist').textContent = '0 m';
    $('feverFill').style.width = '0%';
  }
  function updateHud(force) {
    var pips = $('hp').children;
    for (var i = 0; i < pips.length; i++) pips[i].className = 'pip' + (i < P.hp ? '' : ' empty');
    var sc = Math.round(S.score);
    var sig = sc + '|' + Math.round(S.distance) + '|' + S.keys + '|' + Math.round(P.gauge);
    if (!force && sig === S.lastHud) return;
    S.lastHud = sig;
    $('score').textContent = sc.toLocaleString('ko-KR');
    $('dist').textContent = Math.round(S.distance) + ' m';
    $('keyCount').textContent = S.keys;
    var f = P.feverT > 0 ? (P.feverT / 5.6) * 100 : Math.round(P.gauge);
    $('feverFill').style.width = clamp(f, 0, 100) + '%';
  }

  var toastTimer = null;
  function toast(txt) {
    var el = $('toast');
    el.textContent = txt;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1200);
  }

  /* ---------------- 로비 ---------------- */
  function buildLobby() {
    var grid = $('heroGrid');
    grid.innerHTML = ART.CHARS.map(function (c) {
      return '<button class="hcard' + (c.id === S.hero ? ' sel' : '') + '" data-hero="' + c.id + '">' +
        (c.id === S.bestChar && S.best > 0 ? '<span class="crown">♛</span>' : '') +
        '<span class="frame"><img src="' + c.file + '" alt="' + c.name + '"></span>' +
        '<b>' + c.name + '</b><small>' + c.ability + '</small></button>';
    }).join('');
    Array.prototype.forEach.call(grid.querySelectorAll('.hcard'), function (el) {
      el.addEventListener('click', function () {
        S.hero = el.getAttribute('data-hero');
        ss(K.char, S.hero);
        SFX.tap();
        buildLobby();
      });
    });
    var info = $('heroInfo');
    var c = charDef();
    info.innerHTML = '<h2>' + c.name + ' · ' + c.epi + '</h2>' +
      '<p><span class="tagline" style="color:' + c.accent + '">◆ ' + c.ability + '</span><br>' + c.desc + '</p>';

    var row = $('petRow');
    row.innerHTML = ART.PETS.map(function (p) {
      var inner = p.file ? '<img src="' + p.file + '" alt="' + p.name + '">'
        : '<img alt="없음" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2296%22 height=%2296%22%3E%3Crect width=%2296%22 height=%2296%22 fill=%22%232a2145%22/%3E%3Ctext x=%2248%22 y=%2260%22 font-size=%2240%22 text-anchor=%22middle%22 fill=%22%23847aa8%22%3E%C3%97%3C/text%3E%3C/svg%3E">';
      return '<button class="pet' + (p.id === S.pet ? ' sel' : '') + '" data-pet="' + p.id + '">' +
        inner + '<span>' + (p.id === 'none' ? '선택 안 함' : p.name) + '</span>' +
        '<small>' + (p.perk || '효과 없음') + '</small></button>';
    }).join('');
    Array.prototype.forEach.call(row.querySelectorAll('.pet'), function (el) {
      el.addEventListener('click', function () {
        S.pet = el.getAttribute('data-pet');
        ss(K.pet, S.pet);
        SFX.tap();
        buildLobby();
      });
    });
    buildLobbyBest();
  }
  function buildLobbyBest() {
    var el = $('bestline');
    if (S.best > 0) {
      var bc = ART.CHARS.filter(function (c) { return c.id === S.bestChar; })[0];
      el.innerHTML = '<span>BEST</span><b style="font-weight:700;color:#ffe6a8">' + S.best.toLocaleString('ko-KR') + '</b>' +
        (bc ? '<span>· ' + bc.name + '</span>' : '') +
        '<span>· ' + S.totalRuns + '회 달림</span>';
    } else {
      el.innerHTML = '<span>첫 기록을 세워 보세요</span>';
    }
  }

  /* ---------------- 업데이트 ---------------- */
  function update(dt) {
    S.t += dt;
    if (S.mode === 'playing') {
      S.elapsed += dt;
      var heroMul = S.hero === 'gideon' ? 1.12 : 1;
      var petMul = S.pet === 'pike' ? 1.04 : 1;
      var ramp = 1 + 0.46 * Math.min(1, S.elapsed / 75) + 0.3 * Math.min(1, Math.max(0, (S.elapsed - 75) / 95));
      var target = 330 * S.u * heroMul * petMul * ramp * (P.feverT > 0 ? 1.55 : 1);
      S.speed = lerp(S.speed, target, clamp(dt * 1.6, 0, 1));
      S.runX += S.speed * dt;
      S.distance += S.speed * dt / 20;
      S.score += S.speed * dt * 0.26 * (S.hero === 'gideon' ? 1.5 : 1) * (S.hero === 'rachel' ? 1.3 : 1);

      P.phase += (P.pose === 'slide' ? 0.6 : 1) * S.speed * dt * 0.031;

      // 물리
      P.y += P.vy * dt;
      P.vy += 3000 * S.u * dt;
      if (P.y >= 0) {
        if (!P.onGround) {
          // 착지: 눌림 + 먼지
          var hard = clamp(P.vy / 1800, 0, 1);
          P.sqx = 1 + 0.16 * hard; P.sqy = 1 - 0.16 * hard;
          dust(P.x, S.ground, 5 + Math.round(4 * hard), 0);
        }
        P.y = 0; P.vy = 0;
        P.onGround = true; P.jumps = 0;
      } else P.onGround = false;

      // 탄성(스쿼시) 복원
      P.sqx = lerp(P.sqx, 1, clamp(dt * 9, 0, 1));
      P.sqy = lerp(P.sqy, 1, clamp(dt * 9, 0, 1));

      // 자세 전환
      var newPose = P.slide && P.onGround ? 'slide' : (P.y < -6 ? 'jump' : (P.slide ? 'jump' : 'run'));
      if (newPose !== P.pose) {
        P.prevPose = P.pose; P.prevPhase = P.phase; P.pose = newPose; P.poseT = 0;
        if (newPose === 'slide') { P.sqy = 0.9; }
      }
      P.poseT = Math.min(1, P.poseT + dt / 0.13);

      if (P.slide && P.onGround && Math.random() < dt * 26) dust(P.x - 10, S.ground, 1, -90);

      P.invuln = Math.max(0, P.invuln - dt);
      P.dashT = Math.max(0, P.dashT - dt);
      P.magnetT = Math.max(0, P.magnetT - dt);
      if (P.feverT > 0) {
        P.feverT = Math.max(0, P.feverT - dt);
        if (P.feverT === 0) { app.classList.remove('fever'); S.fever = 0; }
      }

      spawnAhead();
      moveWorld(dt);
      collide(dt);
      updateParts(dt);
      S.shake = Math.max(0, S.shake - dt * 3);
      S.flash = Math.max(0, S.flash - dt * 4);

      var ms = Math.floor(S.distance / 500);
      if (ms > (S.milestone || 0)) { S.milestone = ms; if (ms > 0) toast((ms * 500) + 'm 돌파!'); }
      var bi = Math.floor(S.distance / 650) % BIOMES.length;
      if (bi !== S.biomeIdx) { S.biomeIdx = bi; S.flash = 0.6; toast(BIOMES[bi].name); }
      updateHud(false);
    } else if (S.mode === 'dying') {
      P.dead += dt;
      S.speed *= 0.985;
      S.runX += S.speed * dt * 0.5;
      P.y += P.vy * dt;
      P.vy += (P.fallPit ? 2200 : 2400) * S.u * dt;
      P.phase += 2 * dt;
      moveWorld(dt);
      updateParts(dt);
      S.shake = Math.max(0, S.shake - dt * 2.4);
    } else {
      S.lobbyCam += dt * 70;
      updateParts(dt);
    }
  }

  function spawnAhead() {
    var guard = 0;
    while (nextSpawn < S.runX + S.W + 240 && guard++ < 12) spawnPattern();
    var lim = S.runX - 170;
    while (obs.length && obs[0].x + obs[0].w < lim) obs.shift();
    while (items.length && items[0].x + 30 < lim) items.shift();
    while (pits.length && pits[0].x + pits[0].w < lim) pits.shift();
  }

  function moveWorld(dt) {
    var magnetR = P.magnetT > 0 ? (S.hero === 'eileen' ? 340 : 175) : (S.hero === 'eileen' ? 105 : 0);
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.dead) continue;
      if (it.kind === 'jelly' || it.kind === 'ruby' || it.kind === 'key') {
        if (magnetR > 0) {
          var sx = it.x - S.runX, sy = S.ground + it.y;
          var dx = P.x - sx, dy = (S.ground + P.y - 40) - sy;
          var dd = Math.hypot(dx, dy);
          if (dd < magnetR && dd > 1) {
            var k = clamp(dt * 7, 0, 0.6);
            it.x += dx * k; it.y += dy * k;
          }
        }
      }
    }
  }

  function playerBox() {
    var h = P.slide && P.onGround ? 34 : 66;
    var w = P.slide && P.onGround ? 52 : 40;
    return { x: P.x - w / 2, y: S.ground + P.y - h, w: w, h: h };
  }

  function obstacleBox(o, sx) {
    if (o.type === 'puki') {
      var h = 44 * (o.sc || 1);
      return { x: sx - o.w / 2, y: S.ground - h, w: o.w * 0.9, h: h };
    }
    // happy: 삼지창 끝이 지면 위 46 → 슬라이드(높이 34)로 통과
    return { x: sx - 22, y: S.ground - 136, w: 44, h: 90 };
  }

  function collide(dt) {
    var box = playerBox();
    for (var j = 0; j < pits.length; j++) {
      var pt = pits[j];
      var psx = pt.x - S.runX;
      if (psx > S.W + 40 || psx + pt.w < -40) continue;
      if (box.x + box.w > psx + 8 && box.x < psx + pt.w - 8 && P.y > -8 && P.vy > -60) {
        die('발밑의 구멍으로 떨어졌습니다', true);
        return;
      }
    }
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i];
      if (o.dead) continue;
      var sx = o.x - S.runX;
      if (sx > S.W + 90 || sx < -90) continue;
      var b = obstacleBox(o, sx);
      if (box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y) {
        if (P.feverT > 0 || P.dashT > 0) {
          popObstacle(o, sx);
          S.score += P.feverT > 0 ? 90 : 45;
          SFX.pop();
        } else {
          hurt(o.type === 'puki' ? '푸키에 부딪혔습니다' : '해피의 삼지창에 걸렸습니다');
          if (S.mode !== 'playing') return;
        }
      }
    }
    var cx = P.x, cy = S.ground + P.y - 40;
    for (var k = 0; k < items.length; k++) {
      var it = items[k];
      if (it.dead) continue;
      var ix = it.x - S.runX, iy = S.ground + it.y;
      if (Math.abs(ix - cx) < it.r + 26 && Math.abs(iy - cy) < it.r + 30) collect(it, ix, iy);
    }
  }

  function popObstacle(o, sx) {
    o.dead = true;
    var img = IMGS[o.type === 'puki' ? 'assets/obs/puki_1.png' : 'assets/obs/happy_0.png'];
    flings.push({ img: img, x: sx, y: S.ground - 40, vx: rnd(120, 260), vy: rnd(-620, -420), rot: 0, vr: rnd(-9, 9), life: 1.1, max: 1.1 });
    burst(sx, S.ground - 36, 12, 'rgba(255,220,150,.95)', 260, 3);
  }

  function collect(it, ix, iy) {
    it.dead = true;
    if (it.kind === 'jelly') {
      var v = 10 * (S.hero === 'rachel' ? 2 : 1) * (S.pet === 'lu' ? 1.1 : 1) * (S.hero === 'rachel' ? 1.3 : 1);
      addGauge(4); S.score += v; SFX.jelly();
      burst(ix, iy, 4, 'rgba(255,120,110,.95)', 110, 2.2);
    } else if (it.kind === 'ruby') {
      addGauge(9); S.score += 60 * (S.hero === 'rachel' ? 1.3 : 1); SFX.ruby();
      burst(ix, iy, 8, 'rgba(255,80,110,.95)', 180, 2.6);
    } else if (it.kind === 'key') {
      S.keys += 1; S.score += 120;
      $('keys').classList.add('bump');
      setTimeout(function () { $('keys').classList.remove('bump'); }, 320);
      SFX.key(); burst(ix, iy, 10, 'rgba(255,220,120,.95)', 200, 2.6);
    } else if (it.kind === 'potion') {
      if (P.hp < P.maxHp) P.hp += 1;
      P.invuln = Math.max(P.invuln, 0.5); SFX.potion();
      burst(ix, iy, 10, 'rgba(120,255,150,.95)', 170, 2.6); toast('체력 회복');
    } else if (it.kind === 'magnet') {
      P.magnetT = 7 * (S.pet === 'irin' ? 1.25 : 1); SFX.potion();
      burst(ix, iy, 8, 'rgba(120,200,255,.95)', 160, 2.4); toast('자석!');
    } else if (it.kind === 'star') {
      addGauge(48); S.score += 30; SFX.ruby();
      burst(ix, iy, 12, 'rgba(255,220,120,.95)', 220, 3);
    }
    updateHud(true);
  }

  function addGauge(v) {
    if (P.feverT > 0) return;
    P.gauge = Math.min(100, P.gauge + v);
    if (P.gauge >= 100) startFever();
  }
  function startFever() {
    P.feverT = 5.6; P.gauge = 100;
    app.classList.add('fever');
    SFX.fever(); toast('FEVER · ' + (charDef().fever || 'FEVER!'));
    S.shake = 0.6;
    burst(P.x, S.ground + P.y - 40, 18, 'rgba(255,200,80,.95)', 280, 3);
  }

  function hurt(msg) {
    if (P.invuln > 0 || P.feverT > 0 || S.mode !== 'playing') return;
    if (P.shield > 0) {
      P.shield = 0; P.invuln = 1.4; S.shake = 0.7; SFX.shield();
      burst(P.x, S.ground + P.y - 40, 14, 'rgba(140,255,220,.95)', 240, 3);
      toast('과오의 화옥!');
      return;
    }
    P.hp -= 1; P.invuln = 1.7; S.shake = 1; SFX.hurt();
    burst(P.x, S.ground + P.y - 40, 10, 'rgba(255,120,80,.95)', 200, 3);
    var pips = $('hp').children;
    if (pips[P.hp]) pips[P.hp].classList.add('hit');
    updateHud(true);
    if (P.hp <= 0) die(msg);
  }

  /* ---------------- 그리기 ---------------- */
  var skyCache = {};
  function skyGrad(b) {
    if (skyCache[b.id]) return skyCache[b.id];
    var g = ctx.createLinearGradient(0, 0, 0, S.ground);
    g.addColorStop(0, b.sky[0]);
    g.addColorStop(0.5, b.sky[1]);
    g.addColorStop(1, b.sky[2]);
    skyCache[b.id] = g;
    return g;
  }

  function drawStars(b, cam) {
    var n = 40;
    for (var i = 0; i < n; i++) {
      var x = ((hash(i * 3.1) * S.W * 1.6 - cam * 0.04) % (S.W * 1.6) + S.W * 1.6) % (S.W * 1.6);
      var y = hash(i * 7.7) * S.ground * 0.62 + 12;
      var tw = 0.5 + 0.5 * Math.sin(S.t * 1.7 + i);
      if (tw < 0.35) continue;
      var s = hash(i * 5.3) > 0.85 ? 3 : 2;
      ctx.globalAlpha = b.id === 'snow' ? 0.25 : 0.55 + 0.35 * tw;
      ctx.fillStyle = b.id === 'snow' ? '#ffffff' : (i % 5 === 0 ? '#cfe6ff' : '#fff6e0');
      ctx.fillRect(Math.round(x), Math.round(y), s, s);
    }
    ctx.globalAlpha = 1;
  }

  function drawMoon(b) {
    if (b.id === 'snow') return;
    var mx = Math.round(S.W * 0.74), my = Math.round(S.ground * 0.18), R = 27;
    var col = b.id === 'night' ? '#e8f2ff' : '#ffd9a0';
    ART.glow(ctx, mx, my, R * 4.2, b.id === 'night' ? 'rgba(140,190,255,.30)' : 'rgba(255,170,90,.30)', 0.8);
    for (var y = -R; y <= R; y += 2) {
      var span = Math.sqrt(Math.max(0, R * R - y * y));
      var w = Math.round(span / 2) * 2;
      ctx.fillStyle = col;
      ctx.fillRect(mx - w, my + y, w * 2, 2);
    }
    ctx.fillStyle = 'rgba(150,120,90,.30)';
    ctx.fillRect(mx - 9, my - 5, 4, 4);
    ctx.fillRect(mx + 3, my + 4, 3, 3);
    ctx.fillRect(mx - 3, my + 11, 2, 2);
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.fillRect(mx - 6, my - 8, 4, 2);
  }

  /* 좌우 미러로 이어 붙이는 패럴랙스 스트립 */
  function drawStrip(img, destY, destH, cam, par, alpha, darkCol) {
    if (!img || !img.complete || !img.naturalWidth) return;
    var dw = Math.round(img.width * (destH / img.height));
    var off = ((cam * par) % dw + dw) % dw;
    var k0 = -1, kN = Math.ceil(S.W / dw) + 1;
    for (var k = k0; k <= kN; k++) {
      var x = k * dw - off;
      if (x > S.W || x + dw < 0) continue;
      var flip = (((k % 2) + 2) % 2) === 1;
      ctx.save();
      ctx.globalAlpha = alpha == null ? 1 : alpha;
      ctx.translate(Math.round(x), Math.round(destY));
      if (flip) { ctx.translate(dw, 0); ctx.scale(-1, 1); }
      ctx.drawImage(img, 0, 0, dw, Math.round(destH));
      ctx.restore();
    }
  }

  function drawBackdrop(b) {
    var cam = (S.mode === 'lobby' ? S.lobbyCam : S.runX);
    var stripH = Math.round(S.ground * b.stripH);
    var stripTop = S.ground - stripH;
    // 하늘: 스트립과 같은 색으로 채워 이음선을 없앤다
    ctx.fillStyle = b.skyTop;
    ctx.fillRect(0, 0, S.W, S.ground + 2);
    var dk = ctx.createLinearGradient(0, 0, 0, stripTop + 20);
    dk.addColorStop(0, 'rgba(4,2,10,.42)');
    dk.addColorStop(1, 'rgba(4,2,10,0)');
    ctx.fillStyle = dk;
    ctx.fillRect(0, 0, S.W, stripTop + 20);

    drawStars(b, cam);
    drawMoon(b);

    // 배경 스트립 (미러 타일링 패럴랙스)
    drawStrip(IMGS[b.strip], stripTop, stripH, cam, 0.10, 1);
    // 가까운 레이어 (조금 더 크고 어둡게)
    ctx.save();
    ctx.globalAlpha = 0.5;
    drawStrip(IMGS[b.strip], S.ground - Math.round(stripH * 0.66), Math.round(stripH * 0.66), cam, 0.22, 1);
    ctx.restore();
    // 지평선 안개
    var fg = ctx.createLinearGradient(0, S.ground - stripH * 0.3, 0, S.ground);
    fg.addColorStop(0, 'rgba(0,0,0,0)');
    fg.addColorStop(1, b.fog);
    ctx.fillStyle = fg;
    ctx.fillRect(0, S.ground - stripH * 0.3, S.W, stripH * 0.3);
    // 바닥 경계 어둡게
    var eg = ctx.createLinearGradient(0, S.ground - 26, 0, S.ground + 2);
    eg.addColorStop(0, 'rgba(0,0,0,0)');
    eg.addColorStop(1, 'rgba(0,0,0,.45)');
    ctx.fillStyle = eg;
    ctx.fillRect(0, S.ground - 26, S.W, 28);
  }

  function drawGround(b) {
    var gy = S.ground, cam = (S.mode === 'lobby' ? S.lobbyCam : S.runX);
    var fl = IMGS[b.floor];
    ctx.fillStyle = b.groundFill;
    ctx.fillRect(0, gy, S.W, S.H - gy);
    if (fl && fl.complete && fl.naturalWidth) {
      var dh = Math.round(fl.height * 1.5);
      drawStrip(fl, gy, dh, cam, 1, 1);
      // 아래로 이어지는 석조 벽 (위아래 반전 타일)
      var y = gy + dh, i = 0;
      while (y < S.H && i < 6) {
        var hh = Math.min(dh, S.H - y + 2);
        ctx.save();
        ctx.translate(0, y + hh);
        ctx.scale(1, -1);
        drawStrip(fl, 0, hh, cam * 0.85, 1, 0.85);
        ctx.restore();
        y += hh; i++;
      }
      // 아래쪽 어둡게
      var g2 = ctx.createLinearGradient(0, gy + dh * 0.2, 0, S.H);
      g2.addColorStop(0, 'rgba(0,0,0,0)');
      g2.addColorStop(1, 'rgba(0,0,0,.72)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, gy, S.W, S.H - gy);
      // 지면 위쪽 하이라이트
      ctx.fillStyle = b.accent;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(0, gy - 2, S.W, 2);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = b.accent;
      ctx.fillRect(0, gy - 2, S.W, 2);
    }
  }

  function drawPits(b) {
    var gy = S.ground;
    for (var i = 0; i < pits.length; i++) {
      var pt = pits[i], x = Math.round(pt.x - S.runX), w = Math.round(pt.w);
      if (x > S.W + 20 || x + w < -20) continue;
      // 구멍 안쪽 (아래로 갈수록 캄캄)
      var g = ctx.createLinearGradient(0, gy, 0, gy + 200);
      g.addColorStop(0, '#0b0714');
      g.addColorStop(0.5, '#05030a');
      g.addColorStop(1, '#000000');
      ctx.fillStyle = g;
      ctx.fillRect(x, gy - 1, w, S.H - gy + 2);
      // 위쪽 가장자리 부서진 벽돌
      var brick = b.id === 'snow' ? '#cfe4ee' : '#6a5a80';
      var brickD = b.id === 'snow' ? '#9fb8c8' : '#3d3152';
      for (var q = 0; q < 3; q++) {
        var d = q * 5;
        px(x - 4, gy, 4, 5, brick);
        px(x - 4, gy + 4, 4, 2, brickD);
        px(x + w, gy + 2 + d, 4, 3, brick);
        px(x + w, gy + 5 + d, 4, 2, brickD);
      }
      px(x - 2, gy, 2, 2, brickD);
      px(x + w, gy, 2, 2, brickD);
      // 깊은 곳 잔불
      var t = (S.t * 0.9 + i) % 1;
      ctx.globalAlpha = (1 - t) * 0.55;
      px(x + w * 0.3, S.H - 60 - t * 70, 3, 3, b.id === 'snow' ? '#bff0ff' : '#ff9a4a');
      px(x + w * 0.6, S.H - 30 - t * 50, 2, 2, b.id === 'snow' ? '#bff0ff' : '#ffb066');
      ctx.globalAlpha = 1;
    }
  }

  /* ---------------- 아이템(도트) ---------------- */
  function px(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }

  function drawItem(it, x) {
    var y = S.ground + it.y + Math.sin(S.t * 2.4 + it.ph) * 3;
    var k = it.kind;
    if (k === 'jelly') {
      var bob = Math.sin(S.t * 4 + it.ph) * 1;
      px(x - 2, y - 11 + bob, 4, 2, '#ffd9d9');
      px(x - 4, y - 9 + bob, 8, 2, '#ff8a8a');
      px(x - 5, y - 7 + bob, 10, 9, '#e02141');
      px(x - 4, y + 2 + bob, 8, 2, '#b8132e');
      px(x - 2, y + 4 + bob, 4, 2, '#8f0f26');
      px(x - 4, y - 7 + bob, 2, 5, '#ff6b7d');
      px(x - 3, y - 6 + bob, 2, 2, '#ffe8ea');
    } else if (k === 'ruby') {
      px(x - 1, y - 12, 3, 2, '#ffe3ec');
      px(x - 3, y - 10, 7, 2, '#ff7d9c');
      px(x - 5, y - 8, 11, 6, '#ee2350');
      px(x - 4, y - 2, 9, 4, '#c01336');
      px(x - 2, y + 2, 5, 3, '#8d0a26');
      px(x - 3, y - 7, 2, 4, '#fff2f5');
      px(x + 2, y - 6, 1, 3, '#ff9ab0');
    } else if (k === 'key') {
      px(x - 5, y - 10, 5, 5, '#ffd76a');
      px(x - 4, y - 9, 3, 3, '#8a5c12');
      px(x - 4, y - 5, 3, 2, '#ffd76a');
      px(x - 3, y - 3, 3, 12, '#ffcc55');
      px(x, y + 5, 4, 2, '#ffcc55');
      px(x, y + 1, 3, 2, '#ffcc55');
      px(x - 3, y - 1, 1, 8, '#fff0bf');
    } else if (k === 'potion') {
      px(x - 1, y - 12, 3, 2, '#8a5a38');
      px(x - 2, y - 10, 5, 3, '#e6f7ff');
      px(x - 4, y - 7, 8, 3, '#b9e6f5');
      px(x - 5, y - 4, 10, 9, '#37d97a');
      px(x - 4, y + 5, 8, 2, '#1f9c52');
      px(x - 3, y - 3, 2, 4, '#b6ffd0');
      px(x + 2, y + 1, 1, 3, '#8ef0b4');
    } else if (k === 'magnet') {
      px(x - 6, y - 8, 3, 10, '#6fc4ff');
      px(x + 4, y - 8, 3, 10, '#6fc4ff');
      px(x - 6, y - 11, 3, 3, '#ff6a6a');
      px(x + 4, y - 11, 3, 3, '#ff6a6a');
      px(x - 3, y + 1, 6, 3, '#4a9fe0');
      px(x - 3, y - 3, 6, 4, '#8fd8ff');
      px(x - 5, y - 7, 1, 8, '#bfe8ff');
    } else if (k === 'star') {
      var pulse = 0.6 + 0.4 * Math.sin(S.t * 6 + it.ph);
      ctx.globalAlpha = 0.45 * pulse;
      px(x - 2, y - 14, 3, 6, '#ffe89a');
      px(x - 2, y + 8, 3, 6, '#ffe89a');
      px(x - 14, y - 2, 6, 3, '#ffe89a');
      px(x + 8, y - 2, 6, 3, '#ffe89a');
      ctx.globalAlpha = 1;
      px(x - 5, y - 7, 10, 4, '#ffd246');
      px(x - 7, y - 5, 14, 4, '#ffd246');
      px(x - 5, y - 1, 10, 4, '#e8a81e');
      px(x - 3, y + 3, 6, 3, '#c98a12');
      px(x - 3, y - 5, 4, 3, '#fff6c8');
    }
  }

  /* ---------------- 장애물 ---------------- */
  function drawPuki(o, sx) {
    var img = IMGS[o.dead ? 'assets/obs/puki_1.png' : 'assets/obs/puki_0.png'];
    if (!img || !img.complete || !img.naturalWidth) return;
    // 통통 튀기: 0~1 위상
    var ph = (S.t * 2.2 + o.ph) % 1;
    var hop = Math.sin(ph * Math.PI);            // 0 → 1 → 0
    var lift = Math.round(hop * 9);
    var squashY = 1 - 0.10 * Math.cos(ph * Math.PI * 2);
    var squashX = 1 + 0.10 * Math.cos(ph * Math.PI * 2);
    var img2 = IMGS[(hop > 0.45 ? 'assets/obs/puki_1.png' : 'assets/obs/puki_0.png')];
    var sc = (o.sc || 1);
    var w = img2.width * sc * squashX, h = img2.height * sc * squashY;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    // 그림자
    ctx.globalAlpha = 0.3 * (1 - hop * 0.5);
    px(sx - w * 0.3, S.ground + 1, w * 0.6, 4, '#000000');
    ctx.globalAlpha = 1;
    ctx.drawImage(img2, Math.round(sx - w / 2), Math.round(S.ground + 2 - h - lift), Math.round(w), Math.round(h));
    ctx.restore();
  }

  function drawHappy(o, sx) {
    var ph = (S.t * 1.6 + o.ph) % 1;
    var float = Math.sin(ph * Math.PI * 2);
    var img = IMGS[(float > 0 ? 'assets/obs/happy_1.png' : 'assets/obs/happy_0.png')];
    if (!img || !img.complete || !img.naturalWidth) return;
    var lift = Math.round(float * 5);
    var st = 1 + 0.02 * float;             // 살짝 늘었다 줄었다
    var h = img.height * st, w = img.width * st;
    // 삼지창 끝(아래)이 지면 위 40px에 오도록
    var bottom = S.ground - 40 - lift;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    // 둥실거리는 빛무리
    ART.glow(ctx, sx, S.ground - 96 - lift, 46, 'rgba(255,120,180,.30)', 0.6);
    ctx.drawImage(img, Math.round(sx - w / 2), Math.round(bottom - h), Math.round(w), Math.round(h));
    ctx.restore();
  }

  function drawFling(f) {
    if (!f.img || !f.img.complete) return;
    var a = clamp(f.life / f.max, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.imageSmoothingEnabled = false;
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    ctx.drawImage(f.img, -f.img.width / 2, -f.img.height / 2);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* ---------------- 플레이어 ---------------- */
  function drawPlayer() {
    var sy = S.ground + P.y;
    var sc = 1;
    // 그림자
    var sh = clamp(1 + P.y / 240, 0.3, 1);
    ctx.save();
    ctx.globalAlpha = 0.32 * sh;
    px(P.x - 24 * sh, S.ground - 1, 48 * sh, 5, '#000000');
    ctx.restore();

    if (P.magnetT > 0) {
      var mr = (S.hero === 'eileen' ? 340 : 175);
      ctx.save();
      ctx.globalAlpha = 0.12 + 0.05 * Math.sin(S.t * 6);
      ctx.strokeStyle = '#8fd8ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(P.x, sy - 40, mr * 0.5, mr * 0.28, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (P.shield > 0) {
      ctx.save();
      ctx.globalAlpha = 0.6 + 0.2 * Math.sin(S.t * 4);
      ART.glow(ctx, P.x, sy - 44, 46, 'rgba(120,255,200,.45)', 0.7);
      ctx.restore();
    }
    if (P.feverT > 0) ART.glow(ctx, P.x, sy - 50, 66, 'rgba(255,190,70,.5)', 0.75);
    if (P.dashT > 0) ART.glow(ctx, P.x, sy - 46, 54, 'rgba(150,215,255,.45)', 0.5);

    var blink = 1;
    if (P.invuln > 0 && P.feverT === 0 && P.dashT <= 0 && S.mode === 'playing') {
      blink = 0.72 + 0.28 * Math.abs(Math.sin(S.t * 15));
    }
    // 달리기 잔상 (피버)
    if (P.feverT > 0) {
      for (var g = 1; g <= 2; g++) {
        ART.drawHero(ctx, S.hero, {
          pose: P.pose, phase: P.phase - g * 0.16, blend: 1,
          sx: P.sqx, sy: P.sqy, x: P.x - g * 13, y: sy + 1, scale: sc, alpha: 0.18 / g
        });
      }
    }
    ART.drawHero(ctx, S.hero, {
      pose: P.pose, phase: P.phase,
      prevPose: P.prevPose, prevPhase: P.prevPhase,
      blend: ART.ease(P.poseT), sx: P.sqx, sy: P.sqy,
      x: P.x, y: sy + 1, scale: sc, alpha: blink
    });
    ctx.globalAlpha = 1;

    var pd = petDef(S.pet);
    if (pd.file) {
      ART.drawPet(ctx, IMGS[pd.file], {
        x: P.x - 34 + Math.sin(S.t * 1.8) * 3,
        y: sy - 72 + Math.sin(S.t * 2.2) * 3,
        scale: 0.45, t: S.t
      });
    }
  }

  function petDef(id) { return ART.PETS.filter(function (p) { return p.id === id; })[0] || ART.PETS[0]; }

  function drawLobbyStage() {
    var petsEl = document.querySelector('#lobby .pets');
    var btnEl = document.getElementById('startBtn');
    if (!petsEl || !btnEl) return;
    var pr = petsEl.getBoundingClientRect();
    var br = btnEl.getBoundingClientRect();
    var avail = br.top - pr.bottom - 10;
    if (avail < 145) return;
    var maxTop = pr.bottom + 16;
    // 픽셀 스프라이트는 정수 배율로만 그린다(129px 원본 기준) — 펫 줄과 겹치지 않게 여유 확보
    var scale = clamp(Math.floor((avail - 16) / 129), 1, 2);
    var spriteH = 129 * scale;
    var gy = Math.min(pr.bottom + avail - 4, maxTop + spriteH + 6);
    var cx = Math.round(S.W * 0.5);
    ART.glow(ctx, cx, gy - 70, 100, 'rgba(255,215,140,.22)', 0.9);
    ctx.save();
    ctx.globalAlpha = 0.35;
    px(cx - 36 * scale / 2, gy - 2, 36 * scale, 6, '#000000');
    ctx.restore();
    for (var i = 0; i < 4; i++) {
      var a = S.t * 0.7 + i * 1.7;
      var jx = cx + Math.cos(a) * (70 + i * 10);
      var jy = gy - 92 - Math.sin(a * 1.3) * 22 - i * 9;
      px(jx - 3, jy - 4, 6, 8, 'rgba(255,120,130,.8)');
      px(jx - 2, jy - 3, 2, 2, 'rgba(255,215,215,.9)');
    }
    ART.drawHero(ctx, S.hero, {
      pose: 'run', phase: S.t * 6, blend: 1, sx: 1, sy: 1,
      x: cx, y: gy, scale: scale, alpha: 1
    });
    var pd = petDef(S.pet);
    if (pd.file) {
      ART.drawPet(ctx, IMGS[pd.file], {
        x: cx - 36 * scale, y: gy - 58 * scale + Math.sin(S.t * 2) * 4, scale: 0.45 * scale, t: S.t
      });
    }
  }

  function drawWeather(b) {
    var i, x, y;
    if (b.id === 'snow') {
      for (i = 0; i < 44; i++) {
        x = (i * 97 + S.t * (22 + (i % 4) * 12)) % (S.W + 20) - 10;
        y = (i * 61 + S.t * (44 + (i % 3) * 22)) % (S.H + 20) - 10;
        ctx.globalAlpha = 0.4 + 0.5 * hash(i);
        px(x, y, 2, 2, '#ffffff');
      }
      ctx.globalAlpha = 1;
    } else if (b.id === 'castle') {
      for (i = 0; i < 24; i++) {
        y = (i * 71 + S.t * (16 + (i % 5) * 9)) % S.ground;
        x = (i * 113 + Math.sin(S.t + i) * 18) % S.W;
        ctx.globalAlpha = 0.2 + 0.4 * hash(i);
        px(x, S.ground - y, 2, 2, '#ff9a4a');
      }
      ctx.globalAlpha = 1;
    }
  }

  function render(dt) {
    var b = BIOMES[S.biomeIdx];
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, S.W, S.H);
    ctx.save();
    if (S.shake > 0.01) ctx.translate((Math.random() - 0.5) * S.shake * 8, (Math.random() - 0.5) * S.shake * 8);

    drawBackdrop(b);
    drawGround(b);
    drawPits(b);

    var i, sx;
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.dead) continue;
      sx = it.x - S.runX;
      if (sx < -30 || sx > S.W + 30) continue;
      drawItem(it, sx);
    }
    for (i = 0; i < obs.length; i++) {
      var o = obs[i];
      if (o.dead) continue;
      sx = o.x - S.runX;
      if (sx < -110 || sx > S.W + 110) continue;
      if (o.type === 'puki') drawPuki(o, sx); else drawHappy(o, sx);
    }
    for (i = 0; i < flings.length; i++) drawFling(flings[i]);

    // 파티클 (도트 사각)
    for (i = 0; i < parts.length; i++) {
      var p = parts[i];
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.col;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.max(2, Math.round(p.r)), Math.max(2, Math.round(p.r)));
    }
    ctx.globalAlpha = 1;

    if (S.mode === 'playing' || S.mode === 'paused' || S.mode === 'dying') {
      if (S.mode !== 'dying' || P.dead < 1.2) drawPlayer();
    } else if (S.mode === 'lobby') {
      drawLobbyStage();
    }
    drawWeather(b);

    if (P.feverT > 0) {
      ctx.save();
      for (i = 0; i < 16; i++) {
        var ly = (i * 61 + S.t * 900) % (S.ground + 20);
        var lw = 26 + hash(i) * 60;
        ctx.globalAlpha = 0.12 + 0.2 * hash(i + 3);
        px(S.W - lw, ly, lw, 2, '#fff4d0');
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    ctx.restore();

    // 비네트
    var vg = ctx.createRadialGradient(S.W / 2, S.H * 0.45, S.H * 0.34, S.W / 2, S.H * 0.5, S.H * 0.8);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, S.W, S.H);

    if (S.flash > 0.01) {
      ctx.fillStyle = 'rgba(255,240,210,' + (S.flash * 0.35) + ')';
      ctx.fillRect(0, 0, S.W, S.H);
    }
  }

  /* ---------------- 리사이즈 / 루프 ---------------- */
  function resize() {
    var r = app.getBoundingClientRect();
    S.dpr = Math.min(2, window.devicePixelRatio || 1);
    S.W = Math.round(r.width); S.H = Math.round(r.height);
    cv.width = Math.round(S.W * S.dpr);
    cv.height = Math.round(S.H * S.dpr);
    cv.style.width = S.W + 'px';
    cv.style.height = S.H + 'px';
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    S.u = clamp(S.H / 844, 0.8, 1.2);
    S.ground = Math.round(S.H * 0.72);
    P.x = Math.round(clamp(S.W * 0.28, 90, 132));
    skyCache = {};
  }

  var last = 0;
  function frame(ts) {
    var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;
    if (S.mode !== 'paused') update(dt);
    render(dt);
    requestAnimationFrame(frame);
  }

  /* ---------------- 시작 ---------------- */
  preload();
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 250); });
  buildLobby();
  buildLobbyBest();
  requestAnimationFrame(frame);

  // 자동 검증용
  window.__sena = {
    S: S, P: P, start: startRun, jump: jump, slide: setSlide,
    toLobby: toLobby, imgs: IMGS, ART: ART,
    errors: function () {
      var e = S.imgErrors.slice();
      Object.keys(IMGS).forEach(function (k) {
        var im = IMGS[k];
        if (!im.complete || !im.naturalWidth) e.push(k);
      });
      return e;
    },
    hero: function (id) { S.hero = id; ss(K.char, id); buildLobby(); },
    world: function () { return { obs: obs, items: items, pits: pits, runX: S.runX, ground: S.ground, flings: flings }; },
    pose: function (p) { P.pose = p; },
    addPuki: function (x) { addPuki(x); },
    addHappy: function (x) { addHappy(x); },
    addItem: function (x, k, y) { addItem(x, k, y); }
  };
})();
