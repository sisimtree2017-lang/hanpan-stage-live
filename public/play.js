(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TC = i => `var(--t${(i ?? 0) % 8})`;
const ls = { get(k) { try { return localStorage.getItem('hpp_' + k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('hpp_' + k, v); } catch (e) {} }, del(k) { try { localStorage.removeItem('hpp_' + k); } catch (e) {} } };
const buzz = n => { try { navigator.vibrate && navigator.vibrate(n); } catch (e) {} };
let buzzKey = '', lastRes = null, curG = null; const buzzOnce = (k, n) => { if (buzzKey === k) return; buzzKey = k; buzz(n); };
const OK_B = [30, 50, 30], NO_B = 250, WIN_B = [100, 60, 100, 60, 300];
let tt; const toast = m => { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2200); };
const app = $('#app');
const qs = new URLSearchParams(location.search);
let pin = (qs.get('pin') || ls.get('pin') || '').replace(/\D/g, '').slice(0, 6), token = pin ? ls.get('tok_' + pin) : null;
let P = null, key = '', joined = false;

const sock = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
let bar = null;
const connBar = on => { if (on) { bar?.remove(); bar = null; } else if (!bar) { bar = document.createElement('div'); bar.className = 'conn'; bar.textContent = '연결이 끊겼어요. 다시 연결하는 중…'; document.body.append(bar); } };
sock.on('connect', () => { connBar(true); if (token && pin) doJoin(null); else if (!joined) joinForm(); });
sock.on('disconnect', () => connBar(false));
sock.on('kicked', () => { ls.del('tok_' + pin); token = null; joined = false; P = null; $('#top').hidden = true; app.innerHTML = `<div class="card center"><h1>퇴장되었어요</h1><p class="mute">진행자에게 문의해 주세요.</p></div>`; });
sock.on('replaced', () => { app.innerHTML = `<div class="card center"><h1>다른 창에서 접속했어요</h1><p class="mute">이 창은 더 이상 쓰이지 않아요.</p></div>`; sock.disconnect(); });

function joinForm(err) {
  $('#top').hidden = true; key = '';
  app.innerHTML = `<div class="card center" style="gap:6px"><div style="font:500 11px 'IBM Plex Sans KR';letter-spacing:.32em;color:var(--sun)">WITHARK · LIVE</div><div class="disp" style="font-size:38px">위드아크<br>스마트 팀빌딩</div><p class="mute" style="margin:0">큰 화면의 PIN과 닉네임을 넣고 입장하세요</p></div>
  <form class="card" id="jf"><label class="note" for="jp">PIN</label><input id="jp" class="code" inputmode="numeric" maxlength="6" autocomplete="off" value="${esc(pin)}" placeholder="0000">
  <label class="note" for="jn">닉네임</label><input id="jn" maxlength="12" autocomplete="nickname" value="${esc(ls.get('name') || '')}" placeholder="예: 기획팀 김하늘" style="font-size:20px">
  ${err ? `<p class="no" style="margin:0;font-weight:700">${esc(err)}</p>` : ''}<button class="pri" style="min-height:60px;font-size:22px">입장하기</button></form>`;
  $('#jf').onsubmit = e => { e.preventDefault(); pin = $('#jp').value.replace(/\D/g, ''); const n = $('#jn').value.trim(); if (!pin || !n) return toast('PIN과 닉네임을 입력해 주세요'); ls.set('name', n); doJoin(n); };
  if (!pin) $('#jp').focus(); else $('#jn').focus();
}
function doJoin(name) {
  sock.emit('join', { pin, name, token }, r => {
    if (r.err) { if (token) { ls.del('tok_' + pin); token = null; } return joinForm(r.err); }
    token = r.token; pin = r.pin; joined = true; ls.set('tok_' + pin, token); ls.set('pin', pin);
    if (qs.get('pin')) history.replaceState(null, '', '/');
    app.innerHTML = `<div class="card center"><div class="mid">입장 완료!</div><p class="mute">큰 화면을 봐 주세요</p></div>`;
  });
}

/* ---------- state ---------- */
let offset = 0;
sock.on('p', s => {
  offset = s.now - Date.now(); const prev = P; P = s;
  $('#top').hidden = false; $('#tname').textContent = s.name; $('#tscore').textContent = s.score.toLocaleString() + '점'; $('#trank').textContent = s.score > 0 ? `${s.rank}위 / ${s.total}명` : `${s.on}명 참가 중`;
  $('#tdot').style.setProperty('--c', s.team ? TC(s.team.i) : 'var(--sun)'); $('#tdot').hidden = !s.team;
  const g = s.game;
  const my = g ? JSON.stringify([g.my, g.myVote, g.thrown, g.mine, g.foul, g.won, g.alive, g.place, g.side]) : '';
  const k = g ? [g.id, g.phase, g.i, g.round, my].join('|') : 'lobby' + (s.team ? s.team.i : '');
  if (k !== key) { key = k; render(prev); } else live();
});
const left = () => P?.game?.endsAt ? Math.max(0, Math.ceil((P.game.endsAt - (Date.now() + offset)) / 1000)) : 0;
setInterval(() => { const t = $('#left'); if (t) t.textContent = left() + '초'; }, 250);
const head = (t, sub) => `<div class="card center" style="gap:4px;padding:14px">${sub ? `<div class="note">${sub}</div>` : ''}<div class="mid">${t}</div></div>`;
const timerPill = () => `<span class="pill" id="left">${left()}초</span>`;
const waitCard = (t, sub) => `<div class="card center" style="flex:1"><div class="mid">${t}</div>${sub ? `<p class="mute">${sub}</p>` : ''}</div>`;

function render() {
  const g = P.game; stopLoops();
  if (g && (!curG || curG.id !== g.id)) curG = { id: g.id, n: g.name, s0: P.score };
  if (!g && curG) { const d = P.score - curG.s0; lastRes = { n: curG.n, g: d > 0 ? d : 0 }; curG = null; }
  if (!g) {
    app.innerHTML = `<div class="card hero"><div class="eyebrow">WAITING</div><div class="big holo">${esc(P.name)}</div>${P.team ? `<span class="teamb" style="--c:${TC(P.team.i)}">${esc(P.team.n)} 팀</span>` : ''}<p class="mute" style="margin:6px 0 0">곧 게임이 시작돼요</p></div>
    <div class="stats"><div class="card"><b id="onc">${P.on}</b><small>명 접속 중</small></div><div class="card"><b>${P.score.toLocaleString()}</b><small>내 점수</small></div></div>
    <div class="card steps"><div class="eyebrow" style="letter-spacing:${lastRes ? '.04em' : ''}">${lastRes ? '방금 끝난 게임' : 'NEXT'}</div>${lastRes ? `<p class="mid" style="margin:10px 0 4px">${esc(lastRes.n)} ${lastRes.g ? '+' + lastRes.g.toLocaleString() + '점' : ''}</p><p class="mute" style="margin:0">${lastRes.g ? '좋아요! 다음 게임도 이 기세로' : '다음 게임에서 역전해요!'}</p>` : `<p class="mid" style="margin:10px 0 4px">곧 첫 게임이 시작돼요</p><p class="mute" style="margin:0">화면을 켜 두면 게임이 시작될 때 이 화면이 컨트롤러로 바뀌어요</p>`}</div>`;
    return;
  }
  if (g.phase === 'end') {
    let extra = '';
    if (g.id === 'ox') extra = g.alive ? `<div class="mid ok">최후의 생존자! +500</div>` : '';
    app.innerHTML = `<div class="card center" style="flex:1"><div class="note">${esc(g.name)} 종료</div><div class="big">${g.gain ? '+' + g.gain.toLocaleString() : '0'}<span style="font-size:.4em">점</span></div>${extra}<p class="mid">${P.score > 0 ? `전체 ${P.rank}위 · 누적 ${P.score.toLocaleString()}점` : '다음 게임에서 역전해요!'}</p></div>`; return;
  }
  (R[g.id] || (() => { app.innerHTML = waitCard('큰 화면을 봐 주세요'); }))(g);
}
function live() { // 다시 그리지 않고 바뀌는 값만 갱신
  const g = P.game; if (!g) { const o = $('#onc'); if (o) o.textContent = P.on; return; }
  if (g.id === 'run') { const e = $('#rp'), m = $('#rm'), v = Math.max(g.prog, runLocal); if (e) e.style.width = Math.min(100, v / g.goal * 100) + '%'; if (m) m.textContent = Math.min(100, Math.round(v / g.goal * 100)); }
  if (g.id === 'tug') tugLive(g);
}

const R = {};
const noResp = (sub = '다음 문제에서 만나요') => `<div class="card center" style="flex:1"><div class="mid mute">응답 없음</div><p class="mute">${sub}</p></div>`;
const result = (ok, pts, okText, noText) => `<div class="card center" style="flex:1"><div class="big ${ok ? 'ok' : 'no'}">${ok ? okText : noText}</div>${pts ? `<div class="mid">+${pts}</div>` : ''}</div>`;
R.quiz = g => {
  if (g.phase === 'q') {
    if (g.my) { app.innerHTML = head('제출 완료!', `${g.i + 1}번 문제`) + waitCard(`${g.my.v}번 선택`, '정답 공개를 기다려 주세요'); return; }
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.i + 1} / ${g.n}</span>${timerPill()}</div><div class="qtext">${esc(g.q)}</div>
    <div class="alist">${g.c.map((c, k) => `<button class="pad" data-v="${k + 1}" style="--c:${['var(--t0)', 'var(--t1)', 'var(--t2)', 'var(--t4)'][k]}"><i>${k + 1}</i>${esc(c)}</button>`).join('')}</div>`;
    app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', +b.dataset.v); b.classList.add('sel'); });
    app.querySelector('.alist').classList.toggle('long', g.c.some(c => c.length > 8));
  } else { const ok = g.my && g.my.v === g.a; app.innerHTML = (g.my ? result(ok, g.my?.pts, '정답!', '땡!') : noResp()) + `<div class="card center"><p class="mute" style="margin:0">정답은 ${g.a}번 · ${esc(g.c[g.a - 1])}</p></div>`; if (g.my) buzzOnce('q' + g.i, ok ? OK_B : NO_B); }
};
R.ox = g => {
  if (!g.alive && g.phase === 'q') { app.innerHTML = waitCard('탈락했어요', '관전하며 응원해 주세요!'); return; }
  if (g.phase === 'q') {
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.i + 1} / ${g.n}</span>${timerPill()}</div><div class="qtext">${esc(g.q)}</div>
    <div class="ox2"><button data-v="O" class="${g.my?.v === 'O' ? 'sel' : ''}" style="background:var(--mint);${g.my?.v === 'O' ? 'box-shadow:0 0 0 3px #f3eee4' : ''}">O</button><button data-v="X" style="background:var(--hot);${g.my?.v === 'X' ? 'box-shadow:0 0 0 3px #f3eee4' : ''}">X</button></div><p class="note" style="text-align:center">마감 전까지 바꿀 수 있어요</p>`;
    app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', b.dataset.v); });
  } else { const ok = g.my && g.my.v === g.a; app.innerHTML = g.alive ? result(true, g.my?.pts, '생존!', '') : (g.my ? result(false, 0, '', '탈락!') : noResp('응답이 없어 탈락했어요'));  buzzOnce('ox' + g.i, g.alive ? OK_B : NO_B); }
};
R.bal = g => {
  const tot = g.dist ? (g.dist.A + g.dist.B) || 1 : 0, pct = k => g.dist ? `<span class="pct">${Math.round(g.dist[k] / tot * 100)}%</span>` : '';
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.i + 1} / ${g.n}</span>${g.phase === 'q' ? timerPill() : ''}</div>
  <div class="ox2"><button data-v="A" class="pad" style="background-color:#ff4f7b;color:#fff;font-size:24px;${g.my?.v === 'A' ? 'box-shadow:0 0 0 5px #fff' : ''}" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.A)}${pct('A')}</button><button data-v="B" class="pad" style="background-color:#2f8cff;color:#fff;font-size:24px;${g.my?.v === 'B' ? 'box-shadow:0 0 0 5px #fff' : ''}" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.B)}${pct('B')}</button></div>
  <p class="note" style="text-align:center">${g.phase === 'q' ? '마감 전까지 바꿀 수 있어요' : g.my ? `+${g.my.pts || 0}점` : '투표하지 않았어요'}</p>`;
  app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', b.dataset.v); });
};
R.cho = R.emo = g => {
  const my = g.my || {};
  if (g.phase === 'q' && !my.ok && (my.tries || 0) < 5) {
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.i + 1} / ${g.n}</span>${timerPill()}</div>
    <div class="card center"><div class="${g.id === 'cho' ? 'big' : ''}" style="${g.id === 'emo' ? 'font-size:56px' : 'color:var(--sun)'}">${esc(g.q)}</div>${g.h ? `<p class="mute" style="margin:0">힌트: ${esc(g.h)}</p>` : ''}${g.len ? `<p class="mute" style="margin:0">${g.len}글자</p>` : ''}</div>
    <form class="card" id="af"><input id="ai" maxlength="30" autocomplete="off" placeholder="정답 입력" style="font-size:24px;text-align:center"><button class="pri" style="min-height:56px;font-size:20px">제출</button>
    ${my.tries ? `<p class="no" style="margin:0;text-align:center;font-weight:700">땡! "${esc(my.last)}" · 남은 기회 ${5 - my.tries}번</p>` : '<p class="note" style="margin:0;text-align:center">기회는 5번, 먼저 맞힐수록 고득점</p>'}</form>`;
    const i = $('#ai'); i.focus();
    $('#af').onsubmit = e => { e.preventDefault(); const v = i.value.trim(); if (!v) return; sock.emit('ans', v); i.value = ''; buzz(15); };
  } else if (g.phase === 'q') { if (my.ok) buzzOnce(g.id + g.i, OK_B); app.innerHTML = my.ok ? result(true, my.pts, '정답!', '') + `<p class="note" style="text-align:center">다른 사람을 기다리는 중</p>` : waitCard('기회를 모두 썼어요', '정답 공개를 기다려 주세요'); }
  else app.innerHTML = result(!!my.ok, my.pts, '정답!', my.tries ? '아쉬워요' : '응답 없음') + `<div class="card center"><p class="mid" style="margin:0">정답: ${esc(g.a)}</p></div>`;
};
R.liar = g => {
  if (g.phase === 'setup') { app.innerHTML = waitCard('무대 추첨 중…', '뽑히면 이 화면에 제시어가 떠요'); return; }
  if (g.phase === 'show' || g.phase === 'vote') {
    let top = '';
    if (g.onStage) top = `<div class="secret" id="sec"><div class="note" style="color:#24104f">카테고리: ${esc(g.cat)}</div><div class="mid">눌러서 확인 (다른 사람이 못 보게!)</div></div>`;
    else top = head(`카테고리: ${esc(g.cat)}`, '객석');
    let vote = '';
    if (g.phase === 'vote') vote = `<div class="card"><div class="mid" style="margin-bottom:10px">라이어는 누구? ${timerPill()}</div><div class="votes">${g.stage.map(p => `<button data-id="${esc(p.id)}" class="${g.myVote === p.id ? 'sel' : ''}">${esc(p.n)}</button>`).join('')}</div></div>`;
    else vote = waitCard(g.onStage ? '무대로 나와 주세요!' : '무대 위 설명을 잘 들어 보세요', g.onStage ? '제시어를 한 마디로 설명하세요. 너무 쉽게 말하면 라이어가 눈치챕니다.' : '투표가 열리면 라이어를 고르세요. 맞히면 +300');
    app.innerHTML = top + vote;
    const sec = $('#sec'); if (sec) { let shown = false; sec.onclick = () => { shown = !shown; buzz(15); sec.innerHTML = shown ? (g.word ? `<div class="note" style="color:#24104f">제시어</div><div class="big">${esc(g.word)}</div><div class="note" style="color:#24104f">다시 누르면 가려져요</div>` : `<div class="big" style="color:var(--hot)">당신은 라이어</div><div class="note" style="color:#24104f">카테고리: ${esc(g.cat)} · 들키지 마세요</div>`) : `<div class="note" style="color:#24104f">카테고리: ${esc(g.cat)}</div><div class="mid">눌러서 확인</div>`; }; }
    app.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { buzz(20); sock.emit('vote', b.dataset.id); });
    return;
  }
  app.innerHTML = `<div class="card center" style="flex:1"><div class="note">라이어는</div><div class="big">${esc(g.liar)}</div><div class="note">제시어</div><div class="mid">${esc(g.wordRev)}</div><div class="mid ${g.caught ? 'ok' : 'no'}">${g.caught ? '라이어 검거!' : '라이어 승리!'}</div>${g.iAmLiar ? `<p class="mid">${g.caught ? '들켰어요!' : '완벽한 연기! +1000'}</p>` : ''}</div>`;
};

/* ---------- 액션 게임 ---------- */
let loops = [], runLocal = 0;
const stopLoops = () => { loops.forEach(clearInterval); loops = []; };
R.run = g => {
  if (g.phase === 'intro' || g.phase === 'count') { app.innerHTML = waitCard(g.phase === 'count' ? '준비…' : '100m 달리기', '왼발, 오른발 버튼을 번갈아 빠르게! 같은 발만 누르면 안 가요.') + `<div class="feet" style="opacity:.4;min-height:30vh"><button>왼발</button><button>오른발</button></div>`; return; }
  if (g.phase === 'rev' || g.place) { app.innerHTML = g.place ? result(true, 0, `${g.place}등!`, '') : waitCard('경기 종료', `${Math.round(g.prog / g.goal * 100)}m 달렸어요`); return; }
  runLocal = g.prog; let need = 'L', pend = 0;
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">달려라!</span>${timerPill()}</div><div class="meter2"><b id="rm">${Math.round(g.prog / g.goal * 100)}</b><span>/ 100m</span></div><div class="prog"><i id="rp" style="width:${g.prog / g.goal * 100}%"></i></div>
  <div class="feet"><button id="fL" class="need">왼발<small>지금 탭</small></button><button id="fR">오른발<small>대기</small></button></div><p class="note" style="text-align:center;margin:0">빛나는 발을 번갈아 누르면 최고 속도로 달려요</p>`;
  const hit = f => e => { e.preventDefault(); if (f !== need) { buzz(60); return; } buzz(8); need = f === 'L' ? 'R' : 'L'; pend++; runLocal++; for (const [id, f] of [['#fL', 'L'], ['#fR', 'R']]) { const b = $(id); b.classList.toggle('need', need === f); b.querySelector('small').textContent = need === f ? '지금 탭' : '대기'; } $('#rp').style.width = Math.min(100, runLocal / g.goal * 100) + '%'; $('#rm').textContent = Math.min(100, Math.round(runLocal / g.goal * 100)); };
  $('#fL').addEventListener('pointerdown', hit('L')); $('#fR').addEventListener('pointerdown', hit('R'));
  loops.push(setInterval(() => { if (pend) { sock.emit('step', pend); pend = 0; } }, 120));
};
R.tug = g => {
  const nm = g.sideNames || ['청팀', '홍팀'], col = g.side ? 'var(--hot)' : 'var(--sky)';
  if (g.phase === 'intro') { app.innerHTML = waitCard('줄다리기', '곧 편이 나뉘어요'); return; }
  if (g.phase === 'count') { app.innerHTML = `<div class="card center" style="flex:1;background:${col}"><div class="note" style="color:#fff">우리 편</div><div class="big">${esc(nm[g.side ?? 0])}</div><div class="mid">준비!</div></div>`; return; }
  if (g.phase === 'rev') { app.innerHTML = g.win < 0 ? waitCard('무승부!') : result(g.win === g.side, g.win === g.side ? 300 : 0, '승리!', '패배…'); return; }
  let pend = 0;
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${col}">${esc(nm[g.side ?? 0])}</span>${timerPill()}</div><div class="rope2"><span>${esc(nm[0])}</span><div class="track"><i class="mid"></i><i class="knot" id="rk"></i></div><span>${esc(nm[1])}</span></div><p class="tugst" id="tst">팽팽해요!</p><button class="tap holo-bg" id="tap">당겨!<small>연속 탭</small></button>`;
  tugLive(g);
  $('#tap').addEventListener('pointerdown', e => { e.preventDefault(); pend++; buzz(6); });
  loops.push(setInterval(() => { if (pend) { sock.emit('tap', pend); pend = 0; } }, 150));
};
function tugLive(g) { const k = $('#rk'), t = $('#tst'); if (!k) return; const pos = g.pos || 0; k.style.left = (50 - Math.max(-70, Math.min(70, pos)) / 70 * 50) + '%'; const adv = (g.side ? -pos : pos); t.textContent = Math.abs(pos) < 3 ? '팽팽해요!' : adv > 0 ? '우리 팀이 앞서고 있어요' : '밀리고 있어요, 더 빨리!'; t.className = 'tugst ' + (Math.abs(pos) < 3 ? '' : adv > 0 ? 'ok' : 'no'); }
R.throw = g => {
  if (g.phase === 'intro') { app.innerHTML = waitCard('눈덩이 던지기', '눈덩이를 위로 휙 쓸어 올려 과녁을 맞히세요. 바람을 잘 보세요!'); return; }
  const w = g.wind || 0, windTxt = w === 0 ? '바람 없음' : `바람 ${w > 0 ? '→' : '←'} ${Math.abs(w * 10).toFixed(0)}`;
  if (g.phase !== 'go' || g.thrown) { app.innerHTML = (g.thrown ? result(g.mine > 0, g.mine * 3, `${g.mine}점`, '빗나감!') : waitCard('라운드 종료', '다음 라운드를 기다려 주세요')) + `<div class="card center"><p class="mute" style="margin:0">${g.round} / ${g.rounds} 라운드 · 누적 ${g.total}점</p></div>`; return; }
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.round}/${g.rounds} · ${windTxt}</span>${timerPill()}</div>
  <div class="throwzone" id="tz"><div class="tgt"></div><div class="snow" id="sb"></div><p>눈덩이를 위로 휙!</p></div>`;
  const z = $('#tz'), sb = $('#sb'); let st = null, pts = [];
  z.addEventListener('pointerdown', e => { e.preventDefault(); st = { x: e.clientX, y: e.clientY, t: performance.now() }; pts = [st]; z.setPointerCapture?.(e.pointerId); });
  z.addEventListener('pointermove', e => { if (!st) return; pts.push({ x: e.clientX, y: e.clientY, t: performance.now() }); if (pts.length > 6) pts.shift(); sb.style.transform = `translate(${e.clientX - st.x}px,${Math.min(0, e.clientY - st.y)}px)`; });
  z.addEventListener('pointerup', e => {
    if (!st) return; const a = pts[0], b = { x: e.clientX, y: e.clientY, t: performance.now() }; const dy = a.y - b.y, dx = b.x - a.x, dt = Math.max(16, b.t - a.t); st = null;
    if (dy < 30) { sb.style.transform = ''; toast('위쪽으로 쓸어 올려 주세요'); return; }
    const speed = dy / dt, power = Math.max(0, Math.min(1, speed / 3)), ang = Math.max(-1, Math.min(1, dx / dy * 1.2));
    sb.style.transform = `translate(${ang * 120}px,-${60 + power * 380}px) scale(.3)`; sb.style.opacity = '0'; buzz(30);
    sock.emit('throw', { p: power, a: ang });
  });
};
R.ten = g => {
  if (g.phase === 'intro') { app.innerHTML = waitCard('10초 맞추기', '시작하면 시계가 3초 뒤 사라져요. 속으로 세다가 정확히 10초에 멈춤!'); return; }
  const fmt = ms => (ms / 1000).toFixed(2) + '초';
  if (g.phase === 'go' && !g.mine) {
    const t0 = performance.now(); let done = false;
    app.innerHTML = `<div class="card center"><div class="note">${g.round} / ${g.rounds} 라운드</div><div class="big" id="clk" style="color:var(--sun)">0.00</div></div><button class="tap" id="stop" style="background:var(--hot)">멈춰!</button>`;
    loops.push(setInterval(() => { const t = (performance.now() - t0) / 1000, c = $('#clk'); if (c && !done) c.textContent = t < 3 ? t.toFixed(2) : '?.??'; }, 30));
    $('#stop').addEventListener('pointerdown', e => { e.preventDefault(); if (done) return; done = true; const ms = Math.round(performance.now() - t0); $('#clk').textContent = (ms / 1000).toFixed(2); buzz(40); sock.emit('ten', { ms }); }, { once: true });
    return;
  }
  if (g.phase === 'go') { const err = Math.abs(g.mine - 10000); app.innerHTML = `<div class="card center" style="flex:1"><div class="big ${err <= 50 ? 'ok' : ''}">${fmt(g.mine)}</div><p class="mid">오차 ${(err / 1000).toFixed(2)}초${err <= 50 ? ' · 퍼펙트!' : ''}</p><p class="mute">결과를 기다리는 중</p></div>`; return; }
  app.innerHTML = `<div class="card center" style="flex:1"><div class="note">${g.round}라운드</div><div class="big">${g.mine ? fmt(g.mine) : '기록 없음'}</div>${g.mine ? '' : '<p class="mute">이번 라운드에 멈춤 버튼을 누르지 않았어요</p>'}${g.myRank ? `<p class="mid ok">${g.myRank}위!</p>` : ''}</div>`;
};
R.react = g => {
  if (g.phase === 'intro') { app.innerHTML = waitCard('반응속도 대결', '빨간 화면에서 기다리다 초록으로 바뀌면 바로 터치! 미리 누르면 실격.'); return; }
  if (g.phase === 'wait' || g.phase === 'go') {
    if (g.foul) { app.innerHTML = result(false, 0, '', '부정출발!') + `<p class="note" style="text-align:center">이번 라운드는 실격이에요</p>`; return; }
    if (g.mine) { app.innerHTML = result(true, 0, `${g.mine}ms`, '') + `<p class="note" style="text-align:center">결과를 기다리는 중</p>`; return; }
    const go = g.phase === 'go', t0 = performance.now();
    app.innerHTML = `<button class="reactbox" id="rb" style="background:${go ? 'var(--mint)' : 'var(--hot)'}">${go ? '지금!' : '기다려…'}</button>`;
    if (go) buzz(40);
    $('#rb').addEventListener('pointerdown', e => { e.preventDefault(); if (!go) { sock.emit('react', {}); buzz(200); return; } const ms = Math.round(performance.now() - t0); sock.emit('react', { ms }); $('#rb').textContent = ms + 'ms'; }, { once: true });
    return;
  }
  app.innerHTML = `<div class="card center" style="flex:1"><div class="note">${g.round}라운드</div><div class="big">${g.mine ? g.mine + 'ms' : g.foul ? '실격' : '기록 없음'}</div>${!g.mine && !g.foul ? '<p class="mute">초록 화면에서 터치하지 않았어요</p>' : ''}${g.best ? `<p class="mid">최고 기록 ${g.best}ms</p>` : ''}</div>`;
};
R.draw = g => {
  if (g.phase === 'won' && g.won) { buzzOnce('won' + g.i + (g.won || ''), WIN_B); app.innerHTML = `<div class="card center" style="flex:1;background:var(--gold-grad);color:#14121c"><div class="big">당첨!</div><p class="mid">이 화면을 진행자에게 보여 주세요</p></div>`; buzz([100, 60, 100, 60, 300]); return; }
  app.innerHTML = waitCard(g.phase === 'spin' ? '두근두근…' : g.phase === 'won' ? `당첨: ${esc(g.wname)}` : '경품 추첨', g.phase === 'won' ? '다음 기회를 노려 보세요!' : '내 이름이 불릴까요?');
};

/* 화면 꺼짐 방지(지원 브라우저만) */
let wl = null; const keepAwake = async () => { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wl = await navigator.wakeLock.request('screen'); } catch (e) {} };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); if (!sock.connected) sock.connect(); } });
document.addEventListener('pointerdown', keepAwake, { once: true });
if (!sock.connected) app.innerHTML = `<div class="card center" style="flex:1"><div class="mid">연결 중…</div></div>`;
})();
