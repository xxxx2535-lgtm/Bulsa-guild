/* 세나런 길드 랭킹 — 불사 공략실 Supabase(`sena_run_scores`) 연동
   · 공략실과 같은 도메인·같은 세션(localStorage)을 그대로 씁니다.
   · 로그인 전에는 연습 플레이만, 로그인 후에는 최고 기록이 자동 등록됩니다. */
var SenaRank = (function () {
  'use strict';
  var URL_BASE = 'https://ltvpxypdxtaxfnivmgni.supabase.co';
  var KEY = 'sb_publishable_AKTOoPDYpcvX2qUfiYoH0Q_dNS4t9Sc';
  var HERO_IDS = ['rudy', 'rachel', 'eileen', 'delonze', 'gideon', 'karma'];
  var sb = null;
  var ST = { ready: false, guest: true, reason: '', meId: '', nickname: '', rows: [], myRow: null, myRank: 0, error: '' };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m];
    });
  }
  function num(n) { return (Math.round(Number(n) || 0)).toLocaleString('ko-KR'); }
  function heroFile(id) { return 'assets/px/av_' + (HERO_IDS.indexOf(id) >= 0 ? id : 'rudy') + '.png'; }

  function client() {
    if (sb) return sb;
    if (!window.supabase || !window.supabase.createClient) return null;
    sb = window.supabase.createClient(URL_BASE, KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: window.localStorage }
    });
    return sb;
  }

  /* ---------------- 랭킹 그리기 ---------------- */
  function render() {
    var list = $('rankList'), meEl = $('rankMe'), legend = $('rankLegend');
    if (!list || !meEl) return;
    var showLegend = false;

    if (ST.guest) {
      list.innerHTML = '<div class="rank-empty">🔒 <b>공략실 로그인 후 랭킹 등록 가능</b><br>' +
        (ST.reason ? esc(ST.reason) : '지금은 연습 플레이로 즐길 수 있어요') + '</div>';
      meEl.innerHTML = '<span>내 기록</span><span class="rm-val">로그인하면 자동으로 올라가요</span>';
      if (legend) legend.style.display = 'none';
      return;
    }
    if (ST.error) {
      list.innerHTML = '<div class="rank-empty">랭킹을 불러오지 못했어요<br><span class="rm-sub">' + esc(ST.error) + '</span></div>';
    } else if (!ST.ready) {
      list.innerHTML = '<div class="rank-empty">랭킹 불러오는 중…</div>';
    } else if (!ST.rows.length) {
      list.innerHTML = '<div class="rank-empty">아직 등록된 기록이 없어요<br><b>첫 기록의 주인공이 되어 보세요!</b></div>';
    } else {
      showLegend = true;
      list.innerHTML = ST.rows.map(function (r, i) {
        var rank = i + 1;
        var mine = String(r.user_id) === String(ST.meId);
        return '<div class="rank-row' + (rank <= 3 ? ' top' + rank : '') + (mine ? ' mine' : '') + '">' +
          '<span class="rk">' + rank + '</span>' +
          '<img src="' + heroFile(r.hero) + '" alt="" loading="lazy">' +
          '<span class="rn">' + esc(r.nickname || '길드원') + '</span>' +
          '<span class="rd">' + num(r.best_distance) + 'm</span>' +
          '<span class="rs">' + num(r.best_score) + '</span>' +
          '</div>';
      }).join('');
    }

    var mineText;
    if (ST.myRow) {
      mineText = '<b>' + (ST.myRank ? ST.myRank + '위' : '순위 집계 중') + '</b> · 최고 ' + num(ST.myRow.best_score) + '점';
    } else {
      mineText = '<b>기록 없음</b> · 한 판 달려 보세요';
    }
    meEl.innerHTML = '<span>내 순위 <b class="rm-name">' + esc(ST.nickname) + '</b></span><span class="rm-val">' + mineText + '</span>';
    if (legend) legend.style.display = showLegend ? '' : 'none';
  }

  function note(msg) {
    var el = $('rankSave');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('on', !!msg);
  }

  /* ---------------- 데이터 ---------------- */
  async function load() {
    if (!sb || ST.guest) { render(); return; }
    var res = await sb.from('sena_run_scores')
      .select('user_id,nickname,best_score,best_distance,hero,pet,updated_at')
      .order('best_score', { ascending: false })
      .order('best_distance', { ascending: false })
      .order('updated_at', { ascending: true })
      .limit(10);
    if (res.error) { ST.error = res.error.message; ST.ready = true; render(); return; }
    ST.rows = res.data || [];
    ST.error = '';

    var mine = await sb.from('sena_run_scores').select('user_id,nickname,best_score,best_distance,hero,pet')
      .eq('user_id', ST.meId).maybeSingle();
    ST.myRow = (!mine.error && mine.data) ? mine.data : null;
    ST.myRank = 0;
    if (ST.myRow) {
      var above = await sb.from('sena_run_scores').select('user_id', { count: 'exact', head: true })
        .gt('best_score', ST.myRow.best_score);
      if (!above.error) ST.myRank = (above.count || 0) + 1;
    }
    ST.ready = true;
    render();
  }

  async function init() {
    var c = client();
    if (!c) { ST.guest = true; ST.reason = '랭킹 서버에 연결하지 못했어요'; ST.ready = true; render(); return; }
    var s = null;
    try { s = await c.auth.getSession(); } catch (e) { s = null; }
    var session = s && s.data ? s.data.session : null;
    if (!session || !session.user) {
      ST.guest = true; ST.ready = true; render(); return;
    }
    ST.meId = session.user.id;
    var m = await c.from('members').select('nickname,approved').eq('id', ST.meId).maybeSingle();
    if (m.error || !m.data) {
      ST.guest = true; ST.reason = '공략실 회원 정보를 확인할 수 없어요'; ST.ready = true; render(); return;
    }
    if (!m.data.approved) {
      ST.guest = true; ST.reason = '관리자 승인 후 랭킹에 참여할 수 있어요'; ST.ready = true; render(); return;
    }
    ST.nickname = m.data.nickname || (session.user.user_metadata && session.user.user_metadata.nickname) || '길드원';
    ST.guest = false;
    await load();
  }

  /* 게임 종료 시 호출 (game.js → SenaRank.submit) */
  var submitting = false;
  async function submit(game) {
    if (!sb || ST.guest || !ST.meId || submitting) return;
    var score = Math.round(Number(game.score) || 0);
    var dist = Math.round(Number(game.distance) || 0);
    var prev = ST.myRow ? Number(ST.myRow.best_score) || 0 : -1;
    if (prev >= 0 && score <= prev) { note('최고 기록을 넘으면 랭킹이 올라가요'); return; }
    submitting = true;
    note('⏳ 길드 랭킹 저장 중…');
    var row = {
      user_id: ST.meId, nickname: ST.nickname,
      best_score: score, best_distance: dist,
      hero: game.hero || 'rudy', pet: game.pet || 'none',
      updated_at: new Date().toISOString()
    };
    var res = await sb.from('sena_run_scores').upsert(row, { onConflict: 'user_id' });
    submitting = false;
    if (res.error) { note('랭킹 저장 실패: ' + res.error.message); return; }
    await load();
    note(ST.myRank ? '🏆 길드 랭킹 ' + ST.myRank + '위 · ' + num(score) + '점 기록!' : '🏆 최고 기록 ' + num(score) + '점 등록!');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  return { init: init, load: load, submit: submit, render: render, state: ST };
})();
