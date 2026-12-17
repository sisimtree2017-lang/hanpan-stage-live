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
  app.innerHTML = `<div class="card center" style="gap:6px"><div style="font:500 11px 'IBM Plex Sans KR';letter-spacing:.32em;color:var(--sun)">WITHARK · LIVE</div><div class="disp" style="font-size:38px">위드아크<br>스마트 팀빌딩</div><p class="mute" style="margin:0">닉네임을 넣고 입장하세요</p></div>
  <form class="card" id="jf"><label class="note" for="jn">닉네임</label><input id="jn" maxlength="12" autocomplete="nickname" value="${esc(ls.get('name') || '')}" placeholder="예: 기획팀 김하늘" style="font-size:20px">
  ${err ? `<p class="no" style="margin:0;font-weight:700">${esc(err)}</p>` : ''}<button class="pri" style="min-height:60px;font-size:22px">입장하기</button></form>`;
  $('#jf').onsubmit = e => { e.preventDefault(); const n = $('#jn').value.trim(); if (!n) return toast('닉네임을 입력해 주세요'); ls.set('name', n); doJoin(n); };
  $('#jn').focus();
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
  const my = g ? JSON.stringify([g.my, g.myVote, g.thrown, LIVE_IDS.includes(g.id) ? 0 : g.mine, g.foul, g.won, g.alive, g.place, g.side, g.hand]) : '';
  const k = g ? [g.id, g.phase, g.i, g.round, my].join('|') : 'lobby' + (s.team ? s.team.i : '');
  if (k !== key) { key = k; render(prev); } else live();
});
const left = () => P?.game?.endsAt ? Math.max(0, Math.ceil((P.game.endsAt - (Date.now() + offset)) / 1000)) : 0;
setInterval(() => { const t = $('#left'); if (t) t.textContent = left() + '초'; }, 250);
const head = (t, sub) => `<div class="card center" style="gap:4px;padding:14px">${sub ? `<div class="note">${sub}</div>` : ''}<div class="mid">${t}</div></div>`;
const timerPill = () => `<span class="pill" id="left">${left()}초</span>`;
const waitCard = (t, sub) => `<div class="res wait"><div class="em">📺</div><div class="w">${t}</div>${sub ? `<p>${sub}</p>` : ''}<div class="tag">큰 화면을 함께 봐 주세요</div></div>`;

const LIVE_IDS = ['bak', 'flip', 'shout'];
function render() {
  const g = P.game; stopLoops();
  if (mic && !(g && g.id === 'shout' && ['intro', 'count', 'go'].includes(g.phase))) micOff();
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
  if (g.id === 'bak') { const b = $('#bp'), t = $('#bpt'), m = $('#bm'); if (b) b.style.width = g.pct + '%'; if (t) t.textContent = g.pct + '%'; if (m) m.textContent = g.mine; }
  if (g.id === 'flip' && g.board) { const tiles = app.querySelectorAll('.ft'); [...g.board].forEach((v, i) => { const e = tiles[i]; if (e && !(e.dataset.t > Date.now() - 400)) e.style.background = TC(g.sideC[+v]); }); const m = $('#fm'); if (m) m.textContent = g.mine; }
}

const R = {};
const rankLine = () => P.score > 0 ? `지금 전체 ${P.rank}위 · 누적 ${P.score.toLocaleString()}점` : '';
const noResp = (sub = '다음 문제에서 만나요') => `<div class="res none"><div class="em">⏰</div><div class="w">시간 초과</div><p>${sub}</p></div>`;
const result = (ok, pts, okText, noText, ans, sub) => `<div class="res ${ok ? 'good' : 'bad'}"><div class="em">${ok ? '🎉' : '😵'}</div><div class="w">${ok ? okText : noText}</div>${pts ? `<div class="pts">+${pts}점</div>` : ''}${ans ? `<div class="ans">${ans}</div>` : ''}<p>${sub ?? (rankLine() || '다음 문제를 기다려 주세요')}</p></div>`;
const look = t => `<div class="look">👀 ${t || '문제는 큰 화면에서 확인하세요'}</div>`;
const QC = ['var(--t0)', 'var(--t1)', 'var(--t2)', 'var(--t4)'];
R.quiz = g => {
  if (g.phase === 'q') {
    if (g.my) { app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.i + 1} / ${g.n}</span>${timerPill()}</div><div class="res pick" style="--c:${QC[g.my.v - 1]}"><div class="em">${g.my.v}</div><div class="w">${esc(g.c[g.my.v - 1])}</div><p>제출 완료! 정답은 큰 화면에서 공개돼요</p></div>`; return; }
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.i + 1} / ${g.n}</span>${timerPill()}</div>${look()}
    <div class="alist">${g.c.map((c, k) => `<button class="pad" data-v="${k + 1}" style="--c:${QC[k]}"><i>${k + 1}</i>${esc(c)}</button>`).join('')}</div>`;
    app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', +b.dataset.v); b.classList.add('sel'); });
    app.querySelector('.alist').classList.toggle('long', g.c.some(c => c.length > 8));
  } else { const ok = g.my && g.my.v === g.a, ans = `정답 ${g.a}번 · ${esc(g.c[g.a - 1])}`; app.innerHTML = g.my ? result(ok, g.my?.pts, '정답!', '땡!', ans) : `<div class="res none"><div class="em">⏰</div><div class="w">시간 초과</div><div class="ans">${ans}</div><p>다음 문제에서 만나요</p></div>`; if (g.my) buzzOnce('q' + g.i, ok ? OK_B : NO_B); }
};
R.ox = g => {
  if (!g.alive && g.phase === 'q') { app.innerHTML = `<div class="res bad"><div class="em">😢</div><div class="w">탈락</div><p>큰 화면에서 생존자를 응원해 주세요!</p></div>`; return; }
  if (g.phase === 'q') {
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.i + 1} / ${g.n}</span>${timerPill()}</div>${look()}
    <div class="ox2"><button data-v="O" class="${g.my?.v === 'O' ? 'sel' : ''}" style="background:var(--mint);${g.my?.v === 'O' ? 'box-shadow:0 0 0 3px #f3eee4' : ''}">O</button><button data-v="X" style="background:var(--hot);${g.my?.v === 'X' ? 'box-shadow:0 0 0 3px #f3eee4' : ''}">X</button></div><p class="note" style="text-align:center">마감 전까지 바꿀 수 있어요</p>`;
    app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', b.dataset.v); });
  } else { const ok = g.my && g.my.v === g.a; app.innerHTML = g.alive ? result(true, g.my?.pts, '생존!', '', `정답 ${g.a}`) : (g.my ? result(false, 0, '', '탈락!', `정답 ${g.a}`, '큰 화면에서 생존자를 응원해 주세요') : noResp('응답이 없어 탈락했어요'));  buzzOnce('ox' + g.i, g.alive ? OK_B : NO_B); }
};
R.bal = g => {
  const tot = g.dist ? (g.dist.A + g.dist.B) || 1 : 0, pct = k => g.dist ? `<span class="pct">${Math.round(g.dist[k] / tot * 100)}%</span>` : '';
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.i + 1} / ${g.n}</span>${g.phase === 'q' ? timerPill() : ''}</div>
  <div class="ox2"><button data-v="A" class="pad" style="background-color:#ff4f7b;color:#fff;font-size:24px;${g.my?.v === 'A' ? 'box-shadow:0 0 0 5px #fff' : ''}" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.A)}${pct('A')}</button><button data-v="B" class="pad" style="background-color:#2f8cff;color:#fff;font-size:24px;${g.my?.v === 'B' ? 'box-shadow:0 0 0 5px #fff' : ''}" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.B)}${pct('B')}</button></div>
  <p class="note" style="text-align:center">${g.phase === 'q' ? '마감 전까지 바꿀 수 있어요' : g.my ? `+${g.my.pts || 0}점` : '투표하지 않았어요'}</p>`;
  app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', b.dataset.v); });
};
R.math = g => R.quiz(g);
R.sync = g => {
  const tot = g.dist ? (g.dist.A + g.dist.B) || 1 : 0, pct = k => g.dist ? `<span class="pct">${Math.round(g.dist[k] / tot * 100)}%</span>` : '';
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.i + 1} / ${g.n}</span>${g.phase === 'q' ? timerPill() : ''}</div>
  <div class="ox2"><button data-v="A" class="pad" style="background-color:#ff4f7b;color:#fff;font-size:24px;${g.my?.v === 'A' ? 'box-shadow:0 0 0 5px #fff' : ''}" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.A)}${pct('A')}</button><button data-v="B" class="pad" style="background-color:#2f8cff;color:#fff;font-size:24px;${g.my?.v === 'B' ? 'box-shadow:0 0 0 5px #fff' : ''}" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.B)}${pct('B')}</button></div>
  ${g.phase === 'q' ? `<p class="note" style="text-align:center">${P.team ? '우리 팀 다수가 고를 것 같은 답을 고르세요' : '다수가 고를 것 같은 답을 고르세요'} · 바꿀 수 있어요</p>`
    : `<div class="card center"><p class="mid" style="margin:0">${P.team ? '우리 팀' : '전체'} 다수: ${g.maj ? esc(g.maj === 'A' ? g.A : g.B) : '반반'}${g.ratio ? ` · 싱크 ${g.ratio}%` : ''}</p><p class="${g.my?.pts ? 'ok' : 'mute'}" style="margin:4px 0 0;font-weight:700">${g.my ? (g.my.pts ? `통했다! +${g.my.pts}점` : '이번엔 엇갈렸어요') : '선택하지 않았어요'}</p></div>`}`;
  app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', b.dataset.v); });
  if (g.phase === 'rev' && g.my) buzzOnce('sy' + g.i, g.my.pts ? OK_B : NO_B);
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
  } else if (g.phase === 'q') { if (my.ok) buzzOnce(g.id + g.i, OK_B); app.innerHTML = my.ok ? result(true, my.pts, '정답!', '', '', '다른 사람을 기다리는 중 · 큰 화면을 봐 주세요') : `<div class="res bad"><div class="em">🙈</div><div class="w">기회 소진</div><p>정답은 큰 화면에서 공개돼요</p></div>`; }
  else app.innerHTML = result(!!my.ok, my.pts, '정답!', my.tries ? '아쉬워요' : '시간 초과', `정답 · ${esc(g.a)}`);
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
const RUNNERS = ['🏃', '🏃‍♀️', '🐇', '🐎', '🦖', '🐕', '🐆', '🦊', '🐧', '🦄', '🐢', '🦘'], myRunner = () => RUNNERS[[...String(P.name)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % RUNNERS.length];
R.run = g => {
  if (g.phase === 'intro' || g.phase === 'count') { app.innerHTML = waitCard(g.phase === 'count' ? '준비…' : `내 캐릭터 ${myRunner()}`, '큰 화면 트랙에서 내 캐릭터가 달려요! 왼발, 오른발 버튼을 번갈아 빠르게.') + `<div class="feet" style="opacity:.4;min-height:30vh"><button>왼발</button><button>오른발</button></div>`; return; }
  if (g.phase === 'rev' || g.place) { app.innerHTML = g.place ? result(true, 0, `${g.place}등!`, '', `${myRunner()} 결승선 통과`) : waitCard('경기 종료', `${Math.round(g.prog / g.goal * 100)}m 달렸어요`); return; }
  runLocal = g.prog; let need = 'L', pend = 0;
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${myRunner()} 달려라!</span>${timerPill()}</div><div class="meter2"><b id="rm">${Math.round(g.prog / g.goal * 100)}</b><span>/ 100m</span></div><div class="prog"><i id="rp" style="width:${g.prog / g.goal * 100}%"></i></div>
  <div class="feet"><button id="fL" class="need">왼발<small>지금 탭</small></button><button id="fR">오른발<small>대기</small></button></div><p class="note" style="text-align:center;margin:0">빛나는 발을 번갈아! 큰 화면에서 ${myRunner()} 응원하기</p>`;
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
// 손가락을 뗀 직전 0.15초 동안의 속도로 세기 계산 (살짝 튕기면 약하게)
const swipe = (pts, b) => { const a0 = pts[0], dy = a0.y - b.y, dx = b.x - a0.x; let k = pts.length - 1; while (k > 0 && b.t - pts[k - 1].t < 150) k--; const q = pts[k] || a0, vdy = q.y - b.y, dt = Math.max(60, b.t - q.t);
  return { dx, dy, power: Math.max(0, Math.min(1, vdy / dt / 3.5)) }; };
R.throw = g => {
  if (g.phase === 'intro') { app.innerHTML = waitCard('눈덩이 던지기', '라운드마다 과녁 거리와 바람이 바뀌어요. 큰 화면에서 과녁 위치를 확인하고, 세기를 조절해 휙!'); return; }
  const w = g.wind || 0, windTxt = w === 0 ? '바람 없음' : `바람 ${w > 0 ? '→' : '←'} ${Math.abs(w * 10).toFixed(0)}`;
  if (g.phase !== 'go' || g.thrown) { app.innerHTML = g.thrown ? result(g.mine > 0, g.mine * 3, `${g.mine}점`, '빗나감!', `${g.round} / ${g.rounds} 라운드 · 누적 ${g.total}점`, '내 눈덩이가 어디 떨어졌는지 큰 화면에서 확인!') : waitCard('라운드 종료', `누적 ${g.total}점 · 다음 라운드를 기다려 주세요`); return; }
  const far = g.far || 70;
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.round}/${g.rounds} · ${windTxt}</span>${timerPill()}</div>
  <div class="throwzone" id="tz"><div class="tgt" id="tg" style="top:${Math.round((100 - far) * 0.9)}%"></div><div class="farlbl" style="top:${Math.round((100 - far) * 0.9)}%">${far}m</div><div class="snow" id="sb"></div><p>너무 약하면 못 미치고, 너무 세면 넘어가요</p></div>`;
  const z = $('#tz'), sb = $('#sb'), tg = $('#tg'); let st = null, pts = [];
  z.addEventListener('pointerdown', e => { e.preventDefault(); st = { x: e.clientX, y: e.clientY, t: performance.now() }; pts = [st]; z.setPointerCapture?.(e.pointerId); });
  z.addEventListener('pointermove', e => { if (!st) return; pts.push({ x: e.clientX, y: e.clientY, t: performance.now() }); sb.style.transform = `translate(${e.clientX - st.x}px,${Math.min(0, e.clientY - st.y)}px)`; });
  z.addEventListener('pointerup', e => {
    if (!st) return; const b = { x: e.clientX, y: e.clientY, t: performance.now() }, sw = swipe(pts, b); st = null;
    if (sw.dy < 30) { sb.style.transform = ''; toast('위쪽으로 쓸어 올려 주세요'); return; }
    const power = sw.power, ang = Math.max(-1, Math.min(1, sw.dx / sw.dy * 1.2));
    const sr = sb.getBoundingClientRect(), tr = tg.getBoundingClientRect(), zr = z.getBoundingClientRect(), ty = (sr.top + sr.height / 2) - (tr.top + tr.height / 2);
    const hx = ang * 40 + w * 18 * power, fy = power * 100 / far * ty;
    sb.style.transform = `translate(${hx / 100 * zr.width / 2}px,-${fy}px) scale(.45)`; buzz(30);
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
/* ---------- 운동회 팀 대항 ---------- */
const sideCol = g => TC(g.sideC?.[g.side ?? 0]);
const sideName = g => esc(g.sideNames?.[g.side ?? 0] || '');
const sideResult = (g, extra = '') => { const won = (g.win || []).includes(g.side); if (g.win) buzzOnce(g.id + 'w', won ? WIN_B : NO_B); app.innerHTML = `<div class="card center" style="flex:1;background:${won ? sideCol(g) : ''};${won ? 'color:#24104f' : ''}"><div class="note" style="${won ? 'color:#24104f' : ''}">${sideName(g)}</div><div class="big">${!g.win?.length ? '무승부' : won ? '승리!' : '패배…'}</div>${won ? '<div class="mid">팀 전원 +300</div>' : ''}${extra}</div>`; };
const sideIntro = (g, t, sub) => { app.innerHTML = `<div class="card center" style="flex:1;background:${g.side != null ? sideCol(g) : ''};${g.side != null ? 'color:#24104f' : ''}">${g.side != null ? `<div class="note" style="color:#24104f">우리 팀</div><div class="big">${sideName(g)}</div>` : ''}<div class="mid">${g.phase === 'count' ? '준비!' : t}</div><p style="margin:0;opacity:.8">${sub}</p></div>`; };
R.rps = g => {
  if (g.phase === 'intro') return sideIntro(g, '단체 가위바위보', '팀원 다수가 낸 손이 우리 팀의 손! 3라운드');
  if (g.phase === 'go') {
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)}</span>${timerPill()}</div><div class="mid" style="text-align:center;font-size:22px">${g.round} / ${g.rounds} 라운드 · 무엇을 낼까요?</div>
    <div class="rps">${['S', 'R', 'P'].map(h => `<button data-h="${h}" class="${g.hand === h ? 'sel' : ''}"><span>${{ R: '✊', S: '✌️', P: '🖐️' }[h]}</span>${{ R: '바위', S: '가위', P: '보' }[h]}</button>`).join('')}</div><p class="note" style="text-align:center">${g.hand ? '마감 전까지 바꿀 수 있어요' : '하나를 골라 주세요'}</p>`;
    app.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { buzz(20); sock.emit('rps', b.dataset.h); });
    return;
  }
  const H = { R: '✊ 바위', S: '✌️ 가위', P: '🖐️ 보' };
  app.innerHTML = `<div class="card center" style="flex:1"><div class="note">${g.round}라운드 · 우리 팀(${sideName(g)})의 손</div><div class="big">${g.teamHand ? H[g.teamHand] : '안 냄'}</div><div class="mid ${g.beat ? 'ok' : ''}">${g.beat ? `${g.beat}팀을 이겼어요! ${g.hand ? '+' + g.beat * 100 : ''}` : '이긴 팀이 없어요'}</div><p class="mute">내 선택: ${g.hand ? H[g.hand] : '없음'} · 누적 ${g.wins || 0}승</p></div>`;
  buzzOnce('rps' + g.round, g.beat ? OK_B : NO_B);
};
R.bak = g => {
  if (g.phase === 'intro' || g.phase === 'count') return sideIntro(g, '하늘 박 터뜨리기', '박이 좌우로 흔들려요! 박이 있는 쪽으로, 적당히 세게 휙 던져야 명중');
  if (g.phase === 'rev') return sideResult(g, `<p style="margin:0">내 명중 ${g.mine}번</p>`);
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)}</span>${timerPill()}</div>
  <div class="card" style="padding:12px 14px;gap:6px"><div class="row" style="justify-content:space-between"><span class="note">우리 팀 게이지</span><b id="bpt">${g.pct}%</b></div><div class="prog"><i id="bp" style="width:${g.pct}%;background:${sideCol(g)}"></i></div></div>
  <div class="throwzone" id="tz"><div class="bakt" id="bk">🎊</div><div class="snow bag" id="sb"></div><p id="bf">흔들리는 박을 노려 휙! · 내 명중 <b id="bm">${g.mine}</b></p></div>`;
  const z = $('#tz'), sb = $('#sb'), bk = $('#bk'); let st = null, pts = [];
  const AMP = 0.36, bx = t => Math.sin(2 * Math.PI * (t - (g.t0 || 0)) / 2600);
  loops.push(setInterval(() => { bk.style.left = (50 + bx(Date.now() + offset) * AMP * 100) + '%'; }, 30));
  z.addEventListener('pointerdown', e => { e.preventDefault(); st = { x: e.clientX, y: e.clientY, t: performance.now() }; pts = [st]; sb.style.transition = 'none'; sb.style.opacity = '1'; z.setPointerCapture?.(e.pointerId); });
  z.addEventListener('pointermove', e => { if (!st) return; pts.push({ x: e.clientX, y: e.clientY, t: performance.now() }); sb.style.transform = `translate(${e.clientX - st.x}px,${Math.min(0, e.clientY - st.y)}px)`; });
  z.addEventListener('pointerup', e => {
    if (!st) return; const b = { x: e.clientX, y: e.clientY, t: performance.now() }, sw = swipe(pts, b); st = null;
    if (sw.dy < 30) { sb.style.transform = ''; return; }
    const zr = z.getBoundingClientRect(), sr = sb.getBoundingClientRect(), kr = bk.getBoundingClientRect(), up = (sr.top + sr.height / 2) - (kr.top + kr.height / 2);
    const a = sw.dx / sw.dy * up / (AMP * zr.width); // 1 = 박이 오른쪽 끝에 있을 때의 방향
    sb.style.transition = ''; sb.style.transform = `translate(${sw.dx / sw.dy * up * Math.min(1.3, sw.power / 0.67)}px,-${up * Math.min(1.3, sw.power / 0.67)}px) scale(.4)`; sb.style.opacity = '0'; buzz(20);
    sock.emit('bak', { p: sw.power, a, t: Date.now() + offset });
    setTimeout(() => { sb.style.transition = 'none'; sb.style.transform = ''; sb.style.opacity = '1'; }, 420);
  });
};
sock.on('bakr', m => { const f = $('#bf'); if (!f) return; f.innerHTML = `<b class="${m.hit ? 'ok' : 'no'}">${m.hit ? '명중!' : m.low ? '너무 약해요' : m.high ? '너무 세요' : m.dir > 0 ? '오른쪽으로 빗나감' : '왼쪽으로 빗나감'}</b> · 내 명중 <b id="bm">${P?.game?.mine ?? 0}</b>`; if (m.hit) buzz([15, 30, 15]); });
R.flip = g => {
  if (g.phase === 'intro' || g.phase === 'count') return sideIntro(g, '컬러 판 뒤집기', '다른 팀 색 칸을 눌러 우리 팀 색으로!');
  if (g.phase === 'rev') return sideResult(g, `<p style="margin:0">내가 뒤집은 칸 ${g.mine}개</p>`);
  const my = g.side ?? 0;
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)} 색으로!</span>${timerPill()}</div>
  <div class="fboard" style="grid-template-columns:repeat(${g.cols},1fr)">${[...(g.board || '')].map((v, i) => `<button class="ft" data-i="${i}" style="background:${TC(g.sideC[+v])}"></button>`).join('')}</div><p class="note" style="text-align:center;margin:0">뒤집은 칸 <b id="fm">${g.mine}</b>개</p>`;
  app.querySelector('.fboard').addEventListener('pointerdown', e => { const t = e.target.closest('.ft'); if (!t) return; e.preventDefault(); t.style.background = sideCol(g); t.dataset.t = Date.now(); buzz(5); sock.emit('flip', +t.dataset.i); });
};
let mic = null;
async function micOn() {
  if (mic) return true;
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const ctx = new (window.AudioContext || window.webkitAudioContext)(); await ctx.resume?.();
    const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(st).connect(an);
    mic = { st, ctx, an, buf: new Float32Array(1024) }; return true;
  } catch (e) { toast('마이크를 쓸 수 없어요. 브라우저에서 마이크를 허용해 주세요'); return false; }
}
function micOff() { if (!mic) return; try { mic.st.getTracks().forEach(t => t.stop()); mic.ctx.close(); } catch (e) {} mic = null; }
const micLvl = () => { mic.an.getFloatTimeDomainData(mic.buf); let s = 0; for (const v of mic.buf) s += v * v; return Math.min(1, Math.sqrt(s / mic.buf.length) * 5); };
R.shout = g => {
  if (g.phase === 'rev') return sideResult(g, `<p style="margin:0">내 에너지 ${g.mine}</p>`);
  const micBtn = `<button class="pri" id="mOn" style="min-height:64px;font-size:22px">🎤 마이크 켜기</button>`;
  if (g.phase === 'intro' || g.phase === 'count') {
    sideIntro(g, '파워 사운드 함성 대결', mic ? '마이크 준비 완료! 시작하면 크게 외치세요' : '아래 버튼으로 마이크를 먼저 켜 주세요');
    if (!mic) { app.insertAdjacentHTML('beforeend', micBtn); $('#mOn').onclick = async () => { if (await micOn()) render(); }; }
    return;
  }
  if (!mic) { app.innerHTML = `<div class="card center" style="flex:1"><div class="mid">마이크를 켜야 참여할 수 있어요</div><p class="mute">터치는 점수가 없어요. 함성만 인정!</p></div>` + micBtn; $('#mOn').onclick = async () => { if (await micOn()) render(); }; return; }
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)}</span>${timerPill()}</div>
  <div class="card center" style="flex:1;gap:10px"><div class="big" id="sv" style="color:${sideCol(g)}">0</div><div class="vmeter"><i id="sl" style="background:${sideCol(g)}"></i></div><div class="mid">소리 질러!!</div><p class="note" style="margin:0">내 에너지 <b id="sm">${g.mine || 0}</b></p></div>`;
  let acc = 0, n = 0, tot = g.mine || 0;
  loops.push(setInterval(() => { if (!mic) return; const v = micLvl(); acc += v; n++; const l = $('#sl'), sv = $('#sv'); if (l) l.style.height = Math.round(v * 100) + '%'; if (sv) sv.textContent = Math.round(v * 100); }, 60));
  loops.push(setInterval(() => { if (!n) return; const avg = acc / n; acc = 0; n = 0; sock.emit('shout', avg); tot += avg * 4; const m = $('#sm'); if (m) m.textContent = Math.round(tot); if (avg > .5) buzz(10); }, 200));
};
/* ---------- 두뇌 퍼즐 ---------- */
const CUBEC = ['#ff4f7b', '#ffd23f', '#2fe0a8', '#38b6ff'];
const cubeHTML = (b, cls = '') => `<div class="cube ${cls}">${[...b].map(v => `<i style="background:${CUBEC[+v]}"></i>`).join('')}</div>`;
function cubeMove(b, m) { const k = +m[1], a = b.slice(), ix = m[0] === 'r' ? [k * 3, k * 3 + 1, k * 3 + 2] : [k, 3 + k, 6 + k], v = ix.map(i => b[i]); a[ix[0]] = v[2]; a[ix[1]] = v[0]; a[ix[2]] = v[1]; return a; }
const puzDone = (g, what) => `<div class="card center" style="flex:1"><div class="note">${g.round} / ${g.rounds} 라운드</div><div class="big ok">${g.place}등!</div><p class="mid">${(g.mine / 1000).toFixed(1)}초 만에 ${what}</p><p class="mute">다른 사람을 기다리는 중</p></div>`;
const puzRev = (g, extra = '') => { app.innerHTML = `<div class="card center" style="flex:1"><div class="note">${g.round}라운드 결과</div><div class="big ${g.place ? 'ok' : ''}">${g.place ? g.place + '등' : '아쉬워요'}</div>${g.place ? `<p class="mid">${(g.mine / 1000).toFixed(1)}초</p>` : '<p class="mute">이번 라운드는 시간 안에 못 풀었어요</p>'}${extra}</div>`; if (g.place) buzzOnce(g.id + g.round, OK_B); };
R.cube = g => {
  if (g.phase === 'intro') { app.innerHTML = waitCard('큐브 맞추기', '▶는 가로줄, ▼는 세로줄을 한 칸씩 밀어요. 목표 무늬와 똑같이!'); return; }
  if (g.phase === 'rev') return puzRev(g, cubeHTML(g.target, 'sm'));
  if (g.place) { buzzOnce('cube' + g.round, OK_B); app.innerHTML = puzDone(g, '완성!'); return; }
  let b = [...g.start].map(Number), mv = [];
  const draw = () => {
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.round}/${g.rounds}</span>${timerPill()}</div>
    <div class="cubetop"><span class="note">목표</span>${cubeHTML(g.target, 'sm')}<span class="note">${mv.length}번 움직임</span><button class="ghost" id="cr">처음부터</button></div>
    <div class="cubeplay">${b.map((v, i) => `<i style="background:${CUBEC[v]}"></i>${i % 3 === 2 ? `<button data-m="r${(i - 2) / 3}">▶</button>` : ''}`).join('')}${[0, 1, 2].map(k => `<button data-m="c${k}">▼</button>`).join('')}</div>`;
    app.querySelectorAll('[data-m]').forEach(x => x.addEventListener('pointerdown', e => { e.preventDefault(); buzz(8); b = cubeMove(b, x.dataset.m); mv.push(x.dataset.m); if (b.join('') === g.target) { buzz(OK_B); sock.emit('cube', mv); } draw(); }));
    $('#cr').onclick = () => { b = [...g.start].map(Number); mv = []; draw(); };
  };
  draw();
};
const SEGXY = { a: [10, 0, 50, 0], b: [58, 6, 58, 44], c: [58, 56, 58, 94], d: [10, 100, 50, 100], e: [2, 56, 2, 94], f: [2, 6, 2, 44], g: [10, 50, 50, 50] };
const SLOTS = (() => { const out = []; [10, 160, 310].forEach((x0, k) => 'abcdefg'.split('').forEach((sg, j) => { const [x1, y1, x2, y2] = SEGXY[sg]; out[(k === 0 ? 0 : k === 1 ? 8 : 15) + j] = [x0 + x1, y1, x0 + x2, y2]; })); out[7] = [115, 30, 115, 70]; return out; })();
const stickS = ([x1, y1, x2, y2], cls = '') => `<g class="mst ${cls}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><circle cx="${x1}" cy="${y1}" r="5.5"/></g>`;
function eqPhone(st, sel, play, hi) {
  return `<svg class="eq" viewBox="-12 -14 412 130">${SLOTS.map((xy, i) => (st[i] === '1' ? stickS(xy, (sel === i ? 'sel' : '') + (hi && hi[i] ? ' hi' : '')) : play ? `<line class="slot" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>` : '')
    + (play ? `<line class="hit" data-s="${i}" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>` : '')).join('')}${stickS([95, 50, 135, 50])}${stickS([250, 40, 290, 40])}${stickS([250, 60, 290, 60])}</svg>`;
}
const GRID = (() => { const o = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = [60 * c + 8, 60 * r, 60 * c + 52, 60 * r]; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[12 + r * 4 + c] = [60 * c, 60 * r + 8, 60 * c, 60 * r + 52]; return o; })();
function gridPhone(st, sel, play, hi) {
  return `<svg class="eq grid" viewBox="-16 -16 212 212">${GRID.map((xy, i) => (st[i] === '1' ? stickS(xy, (sel === i ? 'sel' : '') + (hi && hi[i] ? ' hi' : '')) : `<line class="slot" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>`)
    + (play ? `<line class="hit" data-s="${i}" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>` : '')).join('')}</svg>`;
}
R.match = g => {
  const shape = g.kind === 'shape', need = shape ? g.mn : 1, pic = (st, sel, play, hi) => shape ? gridPhone(st, sel, play, hi) : eqPhone(st, sel, play, hi);
  if (g.phase === 'intro') { app.innerHTML = waitCard('성냥개비 옮기기', '성냥개비를 눌러 집고, 빈 자리를 눌러 놓으세요. 정해진 개수만 옮겨요!'); return; }
  if (g.phase === 'rev') { const hi = g.sol ? [...g.sol].map((v, i) => v !== g.st[i]) : null; return puzRev(g, g.sol ? `<div class="note" style="margin-top:8px">정답 예시 · 노란색이 옮긴 성냥</div>${pic(g.sol, -1, false, hi)}` : ''); }
  if (g.place) { buzzOnce('match' + g.round, OK_B); app.innerHTML = puzDone(g, '정답!'); return; }
  let st = g.st, sel = -1, moved = false, cnt = 0;
  const draw = msg => {
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.round}/${g.rounds}</span>${timerPill()}</div>
    <div class="card center" style="gap:6px"><div class="note">${shape ? `성냥 <b>${need}개</b>를 옮겨 정사각형 <b>${g.mk}개</b> 만들기` : '딱 한 개만 옮겨 맞는 식으로!'}</div><div class="mid">${moved ? '' : sel < 0 ? '옮길 성냥개비를 누르세요' : '놓을 빈 자리를 누르세요'}</div><p class="note" style="margin:0">옮긴 성냥 ${cnt} / ${need}${g.tries ? ` · 시도 ${g.tries}번` : ''}</p></div>
    <div class="eqbox">${pic(st, sel, !moved)}</div>${msg ? `<p class="${msg[0]}" style="text-align:center;font-weight:900;font-size:22px;margin:0">${msg[1]}</p>` : ''}<button class="ghost" id="mr" style="min-height:52px">되돌리기</button>`;
    app.querySelectorAll('.hit').forEach(h => h.addEventListener('pointerdown', e => { e.preventDefault(); if (moved) return; const i = +h.dataset.s;
      if (st[i] === '1') { sel = sel === i ? -1 : i; buzz(10); return draw(); }
      if (sel < 0) return; const a = st.split(''); a[sel] = '0'; a[i] = '1'; st = a.join(''); sel = -1; cnt++; buzz(20);
      if (cnt >= need) { moved = true; sock.emit('match', st); return draw(['note', '확인 중…']); } draw(); }));
    $('#mr').onclick = () => { st = g.st; sel = -1; moved = false; cnt = 0; draw(); };
  };
  matchUndo = () => { st = g.st; sel = -1; moved = false; cnt = 0; draw(['no', '땡! 다시 해 보세요']); };
  draw();
};
let matchUndo = null;
sock.on('matchr', m => { if (!m.ok && matchUndo) { buzz(NO_B); setTimeout(() => matchUndo && matchUndo(), 700); } });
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
