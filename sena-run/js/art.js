/* 세나 러너 — 고퀄 SD 도트 스프라이트 렌더러
   assets/sprites/{id}_{0..3}.png : 0·1 달리기 / 2 점프 / 3 슬라이드
   이미지는 모두 픽셀아트 원본. imageSmoothingEnabled=false 로 확대한다. */
var ART = (function () {
  var POSES = { run: [0, 1], jump: [2], fall: [2], slide: [3] };
  var IMGC = {};
  function imgOf(src) {
    if (!src) return null;
    var im = IMGC[src];
    if (!im) { im = new Image(); im.src = src; IMGC[src] = im; }
    return im;
  }
  var CYCLE = 0.17;                    // 달리기 프레임 1장 노출 시간(초)

  function ease(t) { return t * t * (3 - 2 * t); }

  function framesOf(id, pose) {
    var c = null;
    for (var i = 0; i < CHARS.length; i++) if (CHARS[i].id === id) c = CHARS[i];
    if (!c) c = CHARS[0];
    var f = POSES[pose] || POSES.run;
    return f.map(function (k) { return imgOf(c.frames[k]); });
  }

  /* 달리기 위상 → [프레임 인덱스, 다음 프레임, 보간계수] */
  function runPhase(phase) {
    var p = phase / CYCLE;
    var i = Math.floor(p) % 2;
    if (i < 0) i += 2;
    return [i, (i + 1) % 2, ease(p - Math.floor(p))];
  }

  var _t = { a: 0, b: 0 };

  /* opt: {pose, phase, prevPose, prevPhase, blend, sx, sy, x, y, scale, alpha, glowCol} */
  function drawHero(ctx, id, opt) {
    opt = opt || {};
    var pose = opt.pose || 'run';
    var phase = opt.phase || 0;
    var scale = opt.scale || 1;
    var sx = opt.sx == null ? 1 : opt.sx;
    var sy = opt.sy == null ? 1 : opt.sy;
    var x = opt.x || 0, y = opt.y || 0;
    var alpha = opt.alpha == null ? 1 : opt.alpha;
    var blend = opt.blend == null ? 1 : opt.blend;   // 자세 전환 정도
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));

    var drawOne = function (img, a, sxv, syv, dy) {
      if (!img || !img.complete || !img.naturalWidth || a <= 0.004) return;
      var w = img.naturalWidth * scale, h = img.naturalHeight * scale;
      ctx.globalAlpha = a * alpha;
      ctx.drawImage(img, Math.round(-w * sxv / 2), Math.round(-h * syv + dy), Math.round(w * sxv), Math.round(h * syv));
    };

    if (pose === 'run') {
      var f = framesOf(id, 'run');
      // 여유롭고 자연스러운 2보폭 달리기 애니메이션 (초당 약 3.2스텝)
      var stepProg = phase / 3.2;
      var fIdx = Math.floor(stepProg) % 2;
      if (fIdx < 0) fIdx += 2;
      var img = f[fIdx] || f[0];
      // 부드럽고 가벼운 1.5px 수직 바운스 (회전 없이 픽셀 정렬 유지)
      var bob = Math.sin((stepProg % 1) * Math.PI) * 1.5;
      drawOne(img, 1, sx, sy, bob);
    } else {
      var cf2 = framesOf(id, pose);
      drawOne(cf2[0], 1, sx, sy, 0);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawPet(ctx, img, o) {
    var bob = Math.round(Math.sin(o.t * 2.6) * 3);
    var x = Math.round(o.x), y = Math.round(o.y) + bob;
    var s = o.scale || 1;
    ctx.imageSmoothingEnabled = false;
    if (img && img.complete && img.naturalWidth) {
      var w = img.naturalWidth * s, h = img.naturalHeight * s;
      ctx.drawImage(img, x - Math.round(w / 2), y - Math.round(h / 2), Math.round(w), Math.round(h));
    }
  }

  var CHARS = [
    { id: 'rudy', name: '루디', file: 'assets/px/av_rudy.png', epi: '황금 성기사',
      ability: '체력 5 · 돌격', accent: '#f4cd74',
      frames: ['assets/sprites/rudy_0.png', 'assets/sprites/rudy_1.png', 'assets/sprites/rudy_2.png', 'assets/sprites/rudy_3.png'],
      cast: '루디 · 돌격!', fever: '방어 준비!',
      desc: '[돌격] 출발하면 3초 동안 무적 돌진으로 장애물을 부숩니다. 체력 5칸, [견고한 방패]로 버팁니다.' },
    { id: 'rachel', name: '레이첼', file: 'assets/px/av_rachel.png', epi: '불꽃 기사',
      ability: '점수 ×1.3 · 불새', accent: '#ff7a52',
      frames: ['assets/sprites/rachel_0.png', 'assets/sprites/rachel_1.png', 'assets/sprites/rachel_2.png', 'assets/sprites/rachel_3.png'],
      cast: '레이첼 · 불새!', fever: '염화!',
      desc: '[불새] 젤리를 먹으면 불꽃으로 터지며 점수를 2배로 챙깁니다. [화염의 힘]으로 모든 점수 30% 추가.' },
    { id: 'eileen', name: '아일린', file: 'assets/px/av_eileen.png', epi: '푸른 여제',
      ability: '자석 범위 2배 · 청천벽력', accent: '#6fe2ff',
      frames: ['assets/sprites/eileen_0.png', 'assets/sprites/eileen_1.png', 'assets/sprites/eileen_2.png', 'assets/sprites/eileen_3.png'],
      cast: '아일린 · 청천벽력!', fever: '뇌제의 분노!',
      desc: '[청천벽력] 자석 범위가 기본 2배. 자석을 먹으면 더 넓어져 젤리가 빨려옵니다.' },
    { id: 'delonze', name: '델론즈', file: 'assets/px/av_delonze.png', epi: '사신 기사',
      ability: '3단 점프 · 사신강림', accent: '#b8489c',
      frames: ['assets/sprites/delonze_0.png', 'assets/sprites/delonze_1.png', 'assets/sprites/delonze_2.png', 'assets/sprites/delonze_3.png'],
      cast: '델론즈 · 사신강림!', fever: '죽음의 일격!',
      desc: '[사신강림] 공중에서 두 번 더 발을 구릅니다. [죽음의 경계]로 넓은 구멍도 여유 있게 넘습니다.' },
    { id: 'gideon', name: '기드온', file: 'assets/px/av_gideon.png', epi: '암흑 기사',
      ability: '속도 +12% · 악의 집행', accent: '#9a6cff',
      frames: ['assets/sprites/gideon_0.png', 'assets/sprites/gideon_1.png', 'assets/sprites/gideon_2.png', 'assets/sprites/gideon_3.png'],
      cast: '기드온 · 악의 집행!', fever: '연옥 개전!',
      desc: '[악의 집행] 달리는 속도 12% 빠르고 거리 보너스 1.5배. [심연의 부름] 대신 피할 시간이 짧습니다.' },
    { id: 'karma', name: '카르마', file: 'assets/px/av_karma.png', epi: '청룡 장군',
      ability: '1회 방어막 · 타락한 신선', accent: '#7ce0b0',
      frames: ['assets/sprites/karma_0.png', 'assets/sprites/karma_1.png', 'assets/sprites/karma_2.png', 'assets/sprites/karma_3.png'],
      cast: '카르마 · 타락한 신선!', fever: '과오의 화옥!',
      desc: '[타락한 신선] 한 번의 충돌을 방어막으로 막아냅니다. [과오의 화옥] 게임마다 한 번 다시 채워집니다.' }
  ];

  var PETS = [
    { id: 'none', name: '없음', file: '', perk: '' },
    { id: 'irin', name: '이린', file: 'assets/px/pet_irin.png', perk: '자석 지속 +25%' },
    { id: 'lu', name: '루', file: 'assets/px/pet_lu.png', perk: '젤리 점수 +10%' },
    { id: 'pike', name: '파이크', file: 'assets/px/pet_pike.png', perk: '속도 +4%' },
    { id: 'yeonji', name: '연지', file: 'assets/px/pet_yeonji.png', perk: '물약 등장 ↑' }
  ];

  var glowCache = {};
  function glow(ctx, x, y, r, col, a) {
    if (!glowCache[col]) {
      var c = document.createElement('canvas');
      c.width = c.height = 64;
      var g = c.getContext('2d');
      var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      rg.addColorStop(0, col); rg.addColorStop(0.5, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(32, 32, 32, 0, Math.PI * 2); g.fill();
      glowCache[col] = c;
    }
    ctx.save();
    ctx.globalAlpha = a == null ? 1 : a;
    ctx.drawImage(glowCache[col], x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }

  function charOf(id) {
    for (var i = 0; i < CHARS.length; i++) if (CHARS[i].id === id) return CHARS[i];
    return CHARS[0];
  }

  return {
    CHARS: CHARS, PETS: PETS, drawHero: drawHero, drawPet: drawPet, glow: glow,
    charOf: charOf, CYCLE: CYCLE, ease: ease, imgOf: imgOf
  };
})();
