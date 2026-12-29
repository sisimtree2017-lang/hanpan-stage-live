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
const CH = window.CHURCH || { on: false, base: '/' };
if (CH.on) document.title = '위드아크 교회 스마트 게임 LIVE · 참여';
const qs = new URLSearchParams(location.search);
let pin = (qs.get('pin') || ls.get('pin') || '').replace(/\D/g, '').slice(0, 6), token = pin ? ls.get('tok_' + pin) : null;
let P = null, key = '', joined = false, pAt = 0;

const sock = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
let bar = null;
const connBar = on => { if (on) { bar?.remove(); bar = null; } else if (!bar) { bar = document.createElement('div'); bar.className = 'conn'; bar.textContent = '연결이 끊겼어요. 다시 연결하는 중…'; document.body.append(bar); } };
sock.on('connect', () => { connBar(true); if (token && pin) doJoin(null); else if (!joined) askForm(); });
sock.on('disconnect', () => connBar(false));
sock.on('kicked', () => { ls.del('tok_' + pin); token = null; joined = false; P = null; $('#top').hidden = true; app.innerHTML = `<div class="card center"><h1>퇴장되었어요</h1><p class="mute">진행자에게 문의해 주세요.</p></div>`; });
sock.on('replaced', () => { app.innerHTML = `<div class="card center"><h1>다른 창에서 접속했어요</h1><p class="mute">이 창은 더 이상 쓰이지 않아요.</p></div>`; sock.disconnect(); });

let DEPT = false; // 소속부서도 받는 방인지 (테이블 번호를 고르는 방)
const askForm = err => sock.timeout(1500).emit('info', { pin, ed: CH.on ? 'church' : '' }, (e, r) => { if (joined) return; if (!e) DEPT = !!r.dept; joinForm(err); });
function joinForm(err) {
  $('#top').hidden = true; key = '';
  app.innerHTML = `<div class="card center" style="gap:6px"><div style="font:500 11px 'IBM Plex Sans KR';letter-spacing:.32em;color:var(--sun)">${CH.on ? '✝ WITHARK · CHURCH LIVE' : 'WITHARK · LIVE'}</div><div class="disp" style="font-size:38px">위드아크<br>${CH.on ? '교회 스마트 게임' : '스마트 팀빌딩'}</div><p class="mute" style="margin:0">${DEPT ? '소속부서와 이름을 써 주세요' : '닉네임을 넣고 입장하세요'}</p></div>
  <form class="card" id="jf">${DEPT ? `<label class="note" for="jd">소속부서</label><input id="jd" maxlength="12" autocomplete="off" value="${esc(ls.get('dept') || '')}" placeholder="예: 경영지원팀" style="font-size:20px">` : ''}<label class="note" for="jn">${DEPT ? '이름' : '닉네임'}</label><input id="jn" maxlength="12" autocomplete="nickname" value="${esc(ls.get('name') || '')}" placeholder="${DEPT ? '예: 김하늘' : CH.on ? '예: 청년부 김하늘' : '예: 기획팀 김하늘'}" style="font-size:20px">
  ${err ? `<p class="no" style="margin:0;font-weight:700">${esc(err)}</p>` : ''}<button class="pri" style="min-height:60px;font-size:22px">${DEPT ? '다음' : '입장하기'}</button></form>`;
  $('#jf').onsubmit = e => { e.preventDefault(); const n = $('#jn').value.trim(); if (DEPT) { const d = $('#jd').value.trim(); if (!d) return toast('소속부서를 써 주세요'); ls.set('dept', d); } if (!n) return toast(DEPT ? '이름을 써 주세요' : '닉네임을 입력해 주세요'); ls.set('name', n); doJoin(n); };
  $(DEPT ? '#jd' : '#jn').focus();
}
function pickForm(name, names, full = [], msg = '') { // 테이블 번호를 직접 고르는 방: 번호를 누르고 확인해야 입장, 입장 뒤에는 진행자만 바꿀 수 있음
  $('#top').hidden = true; key = '';
  app.innerHTML = `<div class="card center" style="gap:4px"><div class="mid">우리 팀을 고르세요</div><p class="mute" style="margin:0">${msg ? `<b style="color:var(--sun)">${esc(msg)}</b><br>정해진 팀이 맞다면 진행자에게 말씀해 주세요` : '받은 번호나 팀 이름이 있으면 그것을 누르고,<br>없으면 랜덤으로 뽑아 주세요'}</p></div><div class="tpick">${names.map((n, i) => `<button type="button" data-t="${i}" style="--c:${TC(i)}" ${full[i] ? 'disabled' : ''}>${esc(n)}${full[i] ? '<small>마감</small>' : ''}</button>`).join('')}</div><button class="pri" id="pr" style="min-height:60px;font-size:20px" ${names.every((_, i) => full[i]) ? 'disabled' : ''}>🎲 랜덤으로 뽑기</button><button class="ghost" id="pb" style="min-height:52px">소속부서, 이름 다시 쓰기</button>`;
  $('#pr').onclick = () => { $('#pr').disabled = true; doJoin(name, 'rand'); };
  app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => pickSure(name, +b.dataset.t, names[+b.dataset.t]));
  $('#pb').onclick = () => joinForm();
}
function pickSure(name, i, label) {
  app.innerHTML = `<div class="card center" style="gap:8px"><div class="big" style="color:${TC(i)}">${esc(label)}</div><div class="mid">이 팀으로 입장할까요?</div><p class="mute" style="margin:0">입장하면 바꿀 수 없어요</p></div><button class="pri" id="py" style="min-height:64px">네, 입장할게요</button><button class="ghost" id="pb" style="min-height:52px">다시 고르기</button>`;
  $('#py').onclick = () => { $('#py').disabled = true; doJoin(name, i); };
  $('#pb').onclick = () => doJoin(name); // 번호 없이 물어 최신 마감 상태로 다시 표시
}
function doJoin(name, team) {
  sock.emit('join', { pin, name, dept: DEPT ? ls.get('dept') || '' : '', token, team, ed: CH.on ? 'church' : '' }, r => {
    if (r.pick && !DEPT) { DEPT = true; if (name) return joinForm('소속부서도 써 주세요'); } // 입장 화면을 연 뒤에 설정이 켜진 경우
    if (r.pick && name) return pickForm(name, r.pick, r.full, r.was != null ? r.err : '');
    if (r.err) { if (token) { ls.del('tok_' + pin); token = null; } return askForm(r.pick ? '' : r.err); }
    token = r.token; pin = r.pin; joined = true; ls.set('tok_' + pin, token); ls.set('pin', pin);
    if (qs.get('pin')) history.replaceState(null, '', CH.base);
    app.innerHTML = `<div class="card center"><div class="mid">입장 완료!</div><p class="mute">큰 화면을 봐 주세요</p></div>`;
  });
}

/* ---------- state ---------- */
let offset = 0;
sock.on('p', s => {
  offset = s.now - Date.now(); const prev = P; P = s; pAt = Date.now(); document.body.classList.toggle('practice', !!s.game?.practice);
  $('#top').hidden = false; $('#tname').textContent = s.name; $('#tscore').textContent = s.score.toLocaleString() + '점'; $('#trank').textContent = s.score > 0 ? `${s.rank}위 / ${s.total}명` : `${s.on}명 참가 중`;
  $('#tdot').style.setProperty('--c', s.team ? TC(s.team.i) : 'var(--sun)'); $('#tdot').hidden = !s.team;
  const g = s.game;
  const my = g ? JSON.stringify([g.my, g.myVote, g.thrown, LIVE_IDS.includes(g.id) ? 0 : g.mine, g.foul, g.won, g.alive, g.place, g.side, g.hand, g.speaker, g.guessed, g.k, g.hint ? 1 : 0, g.wrong?.t, g.ms, g.mem, g.clues?.join('|')]) : '';
  const k = g ? [g.id, g.phase, g.i, g.round, my].join('|') : 'lobby' + (s.team ? s.team.i + s.team.n : '') + (s.awards || []).map(x => x.id);
  if (k !== key) { key = k; render(prev); } else live();
  awardPop(s.awards || []);
});
let awSeen = null; // 상을 받으면 휴대폰에도 알림. 다시 접속했을 때는 띄우지 않고 대기 화면에만 표시
function awardPop(ls) {
  const nw = awSeen && ls.filter(x => !awSeen.has(x.id)).pop(); awSeen = new Set(ls.map(x => x.id)); const o = $('#awpop');
  if (o && !awSeen.has(o.dataset.id)) o.remove(); if (!nw) return; $('#awpop')?.remove();
  const e = document.createElement('div'); e.id = 'awpop'; e.dataset.id = nw.id; e.innerHTML = `<div class="em">🏆</div><div class="mid">${esc(nw.t)}</div><div class="big">${esc(P.name)}</div><p>축하합니다! 앞으로 나와 주세요</p><button>확인</button>`;
  e.querySelector('button').onclick = () => e.remove(); document.body.append(e); buzz(WIN_B);
}
const left = () => P?.game?.endsAt ? Math.max(0, Math.ceil((P.game.endsAt - (Date.now() + offset)) / 1000)) : 0;
const leftTxt = () => { const l = left(); return l >= 100 ? Math.floor(l / 60) + ':' + String(l % 60).padStart(2, '0') : l + '초'; };
setInterval(() => { const t = $('#left'); if (t) t.textContent = leftTxt(); }, 250);
const head = (t, sub) => `<div class="card center" style="gap:4px;padding:14px">${sub ? `<div class="note">${sub}</div>` : ''}<div class="mid">${t}</div></div>`;
const timerPill = () => `<span class="pill" id="left">${leftTxt()}</span>`;
const waitCard = (t, sub) => `<div class="res wait"><div class="em">📺</div><div class="w">${t}</div>${sub ? `<p>${sub}</p>` : ''}<div class="tag">큰 화면을 함께 봐 주세요</div></div>`;

const LIVE_IDS = ['bak', 'flip', 'kart', 'sky', 'curl', 'arch', 'bowl', 'bat'];
function render() {
  const g = P.game; stopLoops();
  if (g && (!curG || curG.id !== g.id)) curG = { id: g.id, n: g.name, s0: P.score };
  if (!g && curG) { const d = P.score - curG.s0; lastRes = { n: curG.n, g: d > 0 ? d : 0 }; curG = null; }
  if (!g) {
    app.innerHTML = `<div class="card hero"><div class="eyebrow">WAITING</div>${P.dept ? `<div class="mute" style="font-weight:700;font-size:18px">${esc(P.dept)}</div>` : ''}<div class="big holo">${esc(P.name)}</div>${P.team ? `<span class="teamb" style="--c:${TC(P.team.i)}">${esc(P.team.n)} 팀</span>` : ''}${(P.awards || []).map(x => `<span class="teamb" style="--c:var(--sun)">🏆 ${esc(x.t)}</span>`).join('')}<p class="mute" style="margin:6px 0 0">곧 게임이 시작돼요</p></div>
    <div class="stats"><div class="card"><b id="onc">${P.on}</b><small>명 접속 중</small></div><div class="card"><b>${P.score.toLocaleString()}</b><small>내 점수</small></div></div>
    <div class="card steps"><div class="eyebrow" style="letter-spacing:${lastRes ? '.04em' : ''}">${lastRes ? '방금 끝난 게임' : 'NEXT'}</div>${lastRes ? `<p class="mid" style="margin:10px 0 4px">${esc(lastRes.n)} ${lastRes.g ? '+' + lastRes.g.toLocaleString() + '점' : ''}</p><p class="mute" style="margin:0">${lastRes.g ? '좋아요! 다음 게임도 이 기세로' : '다음 게임에서 역전해요!'}</p>` : `<p class="mid" style="margin:10px 0 4px">곧 첫 게임이 시작돼요</p><p class="mute" style="margin:0">화면을 켜 두면 게임이 시작될 때 이 화면이 컨트롤러로 바뀌어요</p>`}</div>`;
    return;
  }
  if (g.phase === 'end') {
    let extra = '';
    if (g.id === 'ox') extra = g.alive ? `<div class="mid ok">최후의 생존자! +500</div>` : '';
    app.innerHTML = `<div class="card center" style="flex:1"><div class="note">${esc(g.name)} 종료</div><div class="big">${g.gain ? '+' + g.gain.toLocaleString() : '0'}<span style="font-size:.4em">점</span></div>${extra}${CH.on && CH.verse ? CH.verse(g.id, 'sm') : ''}<p class="mid">${P.score > 0 ? `전체 ${P.rank}위 · 누적 ${P.score.toLocaleString()}점` : '다음 게임에서 역전해요!'}</p></div>`; return;
  }
  (R[g.id] || (() => { app.innerHTML = waitCard('큰 화면을 봐 주세요'); }))(g);
  app.classList.remove('in'); void app.offsetWidth; app.classList.add('in');
}
function live() { // 다시 그리지 않고 바뀌는 값만 갱신
  const g = P.game; if (!g) { const o = $('#onc'); if (o) o.textContent = P.on; return; }
  if (g.id === 'run') { const e = $('#rp'), m = $('#rm'), v = Math.max(g.prog, runLocal); if (e) e.style.width = Math.min(100, v / g.goal * 100) + '%'; if (m) m.textContent = Math.min(100, Math.round(v / g.goal * 100)); }
  if (g.id === 'tug') tugLive(g);
  if (g.id === 'kart') { const a = $('#ktp'), b = $('#ktr'); if (a) a.textContent = g.tpct; if (b) b.textContent = g.tpos; }
  if (SPORT_IDS.includes(g.id)) { const a = $('#spa'), b = $('#spr'), n = $('#spn'), t = $('#spt'); if (a) a.textContent = g.tavg; if (b) b.textContent = g.tpos; if (n) n.textContent = (g.mine || []).length; if (t) t.textContent = spTot(g); }
  if (g.id === 'bak') { const b = $('#bp'), t = $('#bpt'), m = $('#bm'), k = $('#bk'); if (k) k.style.setProperty('--f', g.pct + '%'); if (b) b.style.width = g.pct + '%'; if (t) t.textContent = g.pct + '%'; if (m) m.textContent = g.mine; }
  if (g.id === 'flip' && g.board) { const tiles = app.querySelectorAll('.ft'); [...g.board].forEach((v, i) => { const e = tiles[i]; if (e && !(e.dataset.t > Date.now() - 400)) e.style.background = TC(g.sideC[+v]); }); const m = $('#fm'); if (m) m.textContent = g.mine; }
}

const R = {};
const rankLine = () => P.score > 0 ? `지금 전체 ${P.rank}위 · 누적 ${P.score.toLocaleString()}점` : '';
const noResp = (sub = '다음 문제에서 만나요') => `<div class="res none"><div class="em">⏰</div><div class="w">시간 초과</div><p>${sub}</p></div>`;
const result = (ok, pts, okText, noText, ans, sub) => `<div class="res ${ok ? 'good' : 'bad'}"><div class="em">${ok ? '🎉' : '😵'}</div><div class="w">${ok ? okText : noText}</div>${pts ? `<div class="pts">+${pts}점</div>` : ''}${ans ? `<div class="ans">${ans}</div>` : ''}<p>${sub ?? (rankLine() || '다음 문제를 기다려 주세요')}</p></div>`;
const look = t => `<div class="look">👀 ${t || '문제는 큰 화면에서 확인하세요'}</div>`;
const QC = ['var(--t0)', 'var(--t1)', 'var(--t2)', 'var(--t4)'];
const gbar = (g, pill) => `<div class="gbar"><span class="gname">${esc(g.name)}</span>${pill ?? `<span class="pill">${g.i + 1} / ${g.n}</span>`}${timerPill()}</div>`;
const expl = e => e ? `<div class="expl">💡 ${esc(e)}</div>` : '';
// 스피드 암산 배틀: 4지선다
R.math = g => {
  if (g.phase === 'q') {
    if (g.my) { app.innerHTML = `${gbar(g)}<div class="res pick" style="--c:${QC[g.my.v - 1]}"><div class="em">${g.my.v}</div><div class="w">${esc(g.c[g.my.v - 1])}</div><p>제출 완료! 정답은 큰 화면에서 공개돼요</p></div>`; return; }
    app.innerHTML = `${gbar(g)}<div class="card center"><div class="big" style="font-size:clamp(34px,11vw,56px)">${esc(g.q)}</div></div>
    <div class="alist">${g.c.map((c, k) => `<button class="pad" data-v="${k + 1}" style="--c:${QC[k]}"><i>${k + 1}</i>${esc(c)}</button>`).join('')}</div>`;
    app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', +b.dataset.v); b.classList.add('sel'); });
  } else { const ok = g.my && g.my.v === g.a, ans = `정답 ${g.a}번 · ${esc(g.c[g.a - 1])}`; app.innerHTML = g.my ? result(ok, g.my?.pts, '정답!', '땡!', ans) : `<div class="res none"><div class="em">⏰</div><div class="w">시간 초과</div><div class="ans">${ans}</div><p>다음 문제에서 만나요</p></div>`; if (g.my) buzzOnce('q' + g.i, ok ? OK_B : NO_B); }
};
R.ox = g => {
  if (!g.alive && g.phase === 'q') { app.innerHTML = `<div class="res bad"><div class="em">😢</div><div class="w">탈락</div><p>큰 화면에서 생존자를 응원해 주세요!</p></div>`; return; }
  if (g.phase === 'q') {
    app.innerHTML = `${gbar(g)}<div class="card qcard"><div class="qtext">${esc(g.q)}</div></div>
    <div class="ox2"><button data-v="O" class="${g.my?.v === 'O' ? 'sel' : ''}" style="background:var(--mint)">O</button><button data-v="X" class="${g.my?.v === 'X' ? 'sel' : ''}" style="background:var(--hot)">X</button></div><p class="note" style="text-align:center;margin:0">마감 전까지 바꿀 수 있어요</p>`;
    app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', b.dataset.v); });
  } else { app.innerHTML = (g.alive ? result(true, g.my?.pts, '생존!', '', `정답 ${g.a}`, '') : g.my ? result(false, 0, '', '탈락!', `정답 ${g.a}`, '') : noResp('응답이 없어 탈락했어요')) + expl(g.e); buzzOnce('ox' + g.i, g.alive ? OK_B : NO_B); }
};
R.bal = g => {
  const tot = g.dist ? (g.dist.A + g.dist.B) || 1 : 0, pct = k => g.dist ? `<span class="pct">${Math.round(g.dist[k] / tot * 100)}%</span>` : '';
  app.innerHTML = `${gbar(g)}
  <div class="ox2 ab"><button data-v="A" class="pad${g.my?.v === 'A' ? ' sel' : ''}" style="background-color:#ff4f7b" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.A)}${pct('A')}</button><button data-v="B" class="pad${g.my?.v === 'B' ? ' sel' : ''}" style="background-color:#2f8cff" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.B)}${pct('B')}</button></div>
  <p class="note" style="text-align:center;margin:0">${g.phase === 'q' ? '마감 전까지 바꿀 수 있어요' : g.my ? `+${g.my.pts || 0}점` : '투표하지 않았어요'}</p>`;
  app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', b.dataset.v); });
};
R.sync = g => {
  const tot = g.dist ? (g.dist.A + g.dist.B) || 1 : 0, pct = k => g.dist ? `<span class="pct">${Math.round(g.dist[k] / tot * 100)}%</span>` : '';
  app.innerHTML = `${gbar(g)}
  <div class="ox2 ab"><button data-v="A" class="pad${g.my?.v === 'A' ? ' sel' : ''}" style="background-color:#ff4f7b" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.A)}${pct('A')}</button><button data-v="B" class="pad${g.my?.v === 'B' ? ' sel' : ''}" style="background-color:#2f8cff" ${g.phase !== 'q' ? 'disabled' : ''}>${esc(g.B)}${pct('B')}</button></div>
  ${g.phase === 'q' ? `<p class="note" style="text-align:center;margin:0">${P.team ? '우리 팀 다수가 고를 것 같은 답을 고르세요' : '다수가 고를 것 같은 답을 고르세요'} · 바꿀 수 있어요</p>`
    : `<div class="card center"><p class="mid" style="margin:0">${P.team ? '우리 팀' : '전체'} 다수: ${g.maj ? esc(g.maj === 'A' ? g.A : g.B) : '반반'}${g.ratio ? ` · 싱크 ${g.ratio}%` : ''}</p><p class="${g.my?.pts ? 'ok' : 'mute'}" style="margin:4px 0 0;font-weight:700">${g.my ? (g.my.pts ? `통했다! +${g.my.pts}점` : '이번엔 엇갈렸어요') : '선택하지 않았어요'}</p></div>`}`;
  app.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { buzz(20); sock.emit('ans', b.dataset.v); });
  if (g.phase === 'rev' && g.my) buzzOnce('sy' + g.i, g.my.pts ? OK_B : NO_B);
};
// 주관식: 스피드 넌센스 퀴즈 · 초성 퀴즈. 바로 채점, 오타 조금은 인정
R.quiz = R.cho = g => {
  const my = g.my || {}, max = g.max || 3;
  if (g.phase === 'q' && !my.ok && (my.tries || 0) < max) {
    app.innerHTML = `${gbar(g)}
    <div class="card center qcard">${g.id === 'cho' ? `<div class="note">${esc(g.h || '초성 퀴즈')}</div><div class="big chos" style="font-size:${Math.min(64, Math.floor(300 / Math.max(3, [...String(g.q || '')].length)))}px">${esc(g.q)}</div>` : `<div class="qtext">${esc(g.q)}</div><div class="blanks">${'<i></i>'.repeat(Math.min(10, g.len || 0))}<span>${g.len}글자</span></div>`}</div>
    <form class="card" id="af"><input id="ai" maxlength="30" autocomplete="off" autocapitalize="off" enterkeyhint="send" placeholder="정답 입력" style="font-size:24px;text-align:center"><button class="pri" style="min-height:56px;font-size:20px">제출</button>
    ${my.tries ? `<p class="no wob" style="margin:0;text-align:center;font-weight:700">땡! "${esc(my.last)}" · 남은 기회 ${max - my.tries}번</p>` : `<p class="note" style="margin:0;text-align:center">기회 ${max}번 · 먼저 맞힐수록 고득점 · 오타 조금은 인정</p>`}</form>`;
    const i = $('#ai'); i.focus();
    $('#af').onsubmit = e => { e.preventDefault(); const v = i.value.trim(); if (!v) return; sock.emit('ans', v); i.value = ''; buzz(15); };
    if (my.tries) buzzOnce(g.id + g.i + 't' + my.tries, NO_B);
  } else if (g.phase === 'q') { if (my.ok) buzzOnce(g.id + g.i, OK_B); app.innerHTML = my.ok ? result(true, my.pts, my.near ? '정답 인정!' : '정답!', '', my.near ? `"${esc(my.last)}" · 비슷해서 인정했어요` : '', '다른 사람을 기다리는 중 · 큰 화면을 봐 주세요') : `<div class="res bad"><div class="em">🙈</div><div class="w">기회 소진</div><p>정답은 큰 화면에서 공개돼요</p></div>`; }
  else app.innerHTML = result(!!my.ok, my.pts, my.near ? '정답 인정!' : '정답!', my.tries ? '아쉬워요' : '시간 초과', `정답 · ${esc(g.a)}`, '') + expl(g.e);
};
// 라이어 찾기
R.liar = g => {
  if (g.phase === 'setup') { app.innerHTML = waitCard('무대 추첨 중…', '뽑히면 이 화면에 제시어가 떠요'); return; }
  if (g.phase === 'show' || g.phase === 'vote') {
    const top = g.onStage ? `<div class="secret" id="sec"><div class="note dk">카테고리 · ${esc(g.cat)}</div><div class="mid">꾹 누르고 있으면 보여요</div><div class="note dk">손을 떼면 다시 가려져요</div></div>` : head(`카테고리: ${esc(g.cat)}`, '객석');
    let mid;
    if (g.phase === 'vote') mid = `<div class="card"><div class="mid" style="margin-bottom:10px;display:flex;align-items:center;justify-content:space-between">라이어는 누구? ${timerPill()}</div><div class="votes">${g.stage.map(p => `<button data-id="${esc(p.id)}" class="${g.myVote === p.id ? 'sel' : ''}">${esc(p.n)}</button>`).join('')}</div><p class="note" style="margin:8px 0 0">${g.onStage ? '무대 위 사람도 투표할 수 있어요' : '라이어를 맞히면 +300'}</p></div>`;
    else if (g.myTurn) { mid = `<div class="res turn"><div class="em">🎤</div><div class="w">내 차례!</div><p>제시어를 한 마디로 설명하세요 · ${g.lap}/${g.laps}바퀴</p></div>`; buzzOnce('lt' + g.lap + g.speaker, [60, 40, 60]); }
    else if (g.speaker) mid = `<div class="res wait"><div class="em">🎤</div><div class="w">${esc(g.speaker)} 님 차례</div><p>${g.onStage ? '내 차례가 오면 한 마디로! 너무 쉽게 말하면 라이어가 눈치채요' : '잘 듣고 수상한 사람을 찾아보세요'}</p><div class="tag">${g.lap} / ${g.laps}바퀴</div></div>`;
    else mid = waitCard(g.onStage ? '무대로 나와 주세요!' : '무대를 봐 주세요', g.onStage ? '위 카드를 꾹 눌러 제시어를 확인하세요. 다른 사람이 못 보게!' : '곧 무대 위 사람들이 한 명씩 설명해요');
    app.innerHTML = top + mid;
    const sec = $('#sec');
    if (sec) { const hide = () => { sec.classList.remove('open'); sec.innerHTML = `<div class="note dk">카테고리 · ${esc(g.cat)}</div><div class="mid">꾹 누르고 있으면 보여요</div><div class="note dk">손을 떼면 다시 가려져요</div>`; };
      const show = e => { e.preventDefault(); buzz(15); sec.classList.add('open'); sec.innerHTML = g.word ? `<div class="note dk">제시어</div><div class="big">${esc(g.word)}</div>` : `<div class="big" style="color:var(--hot)">당신은 라이어</div><div class="note dk">카테고리 ${esc(g.cat)} · 들키지 마세요</div>`; };
      sec.addEventListener('pointerdown', show); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) sec.addEventListener(ev, hide); sec.addEventListener('contextmenu', e => e.preventDefault()); }
    app.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { buzz(20); sock.emit('vote', b.dataset.id); });
    return;
  }
  if (g.phase === 'guess') {
    if (g.iAmLiar && !g.guessed) {
      buzzOnce('lg', [100, 60, 100]);
      app.innerHTML = `<div class="res bad"><div class="em">🎯</div><div class="w">들켰어요!</div><p>마지막 기회: 제시어를 맞히면 역전 승리</p></div>
      <form class="card" id="gf"><input id="gi" maxlength="20" autocomplete="off" placeholder="제시어는? (카테고리 ${esc(g.cat)})" style="font-size:22px;text-align:center"><button class="pri" style="min-height:56px;font-size:20px">한 번에 제출 ${timerPill()}</button></form>`;
      const i = $('#gi'); i.focus(); $('#gf').onsubmit = e => { e.preventDefault(); const v = i.value.trim(); if (v) sock.emit('guess', v); };
    } else app.innerHTML = waitCard(`${esc(g.liar)} 님이 라이어!`, g.iAmLiar ? '제출했어요. 결과를 기다려 주세요' : '마지막 기회: 라이어가 제시어를 맞히는 중…');
    return;
  }
  const mine = g.iAmLiar ? (g.liarWin ? '완벽한 연기! +1000' : '아쉽게 들켰어요') : g.onStage ? (g.liarWin ? '라이어를 놓쳤어요' : '시민 승리 +500') : g.voteOk ? '라이어 적중! +300' : '';
  app.innerHTML = `<div class="res ${g.liarWin ? 'bad' : 'good'}"><div class="em">${g.liarWin ? '🕵️' : '🎉'}</div><div class="w">${g.liarWin ? '라이어 승리' : '시민 승리'}</div><div class="ans">라이어 ${esc(g.liar)} · 제시어 ${esc(g.wordRev)}${g.fake ? ` · 라이어 단어 ${esc(g.fake)}` : ''}</div>${g.guess ? `<p>라이어의 답: "${esc(g.guess.t)}" ${g.guess.ok ? '정답!' : '틀림'}</p>` : ''}${mine ? `<p style="font-size:20px">${mine}</p>` : ''}</div>`;
};
/* ---------- 액션 게임 ---------- */
let loops = [], runLocal = 0;
const stopLoops = () => { loops.forEach(l => l?.off ? l.off() : clearInterval(l)); loops = []; };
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
  if (g.solo) { if (g.phase === 'intro' || g.phase === 'count') return sideIntro(g, '줄다리기', '가장 많이 당긴 사람이 1등!'); if (g.phase === 'rev') return sideResult(g, `<p style="margin:0">당긴 횟수 ${g.taps}번</p>`);
    let pend = 0; app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">개인전</span>${timerPill()}</div><div class="khud"><div><b id="tgn">${g.taps}</b><small>번 당김</small></div><div><b id="tgp">${g.tpos}</b><small>위</small></div></div><button class="tap holo-bg" id="tap">당겨!<small>연속 탭</small></button>`;
    $('#tap').addEventListener('pointerdown', e => { e.preventDefault(); pend++; buzz(6); }); loops.push(setInterval(() => { if (pend) { sock.emit('tap', pend); pend = 0; } }, 150)); return; }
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
function tugLive(g) { if (g.solo) { const a = $('#tgn'), b = $('#tgp'); if (a) a.textContent = g.taps; if (b) b.textContent = g.tpos; return; } const k = $('#rk'), t = $('#tst'); if (!k) return; const pos = g.pos || 0; k.style.left = (50 - Math.max(-70, Math.min(70, pos)) / 70 * 50) + '%'; const adv = (g.side ? -pos : pos); t.textContent = Math.abs(pos) < 3 ? '팽팽해요!' : adv > 0 ? '우리 팀이 앞서고 있어요' : '밀리고 있어요, 더 빨리!'; t.className = 'tugst ' + (Math.abs(pos) < 3 ? '' : adv > 0 ? 'ok' : 'no'); }
// 손가락을 뗀 직전 0.15초 동안의 속도로 세기 계산 (살짝 튕기면 약하게)
const swipe = (pts, b) => { const a0 = pts[0], dy = a0.y - b.y, dx = b.x - a0.x; let k = pts.length - 1; while (k > 0 && b.t - pts[k - 1].t < 150) k--; const q = pts[k] || a0, vdy = q.y - b.y, dt = Math.max(60, b.t - q.t);
  return { dx, dy, power: Math.max(0, Math.min(1, vdy / dt / 3.5)) }; };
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
const sideResult = (g, extra = '') => { const won = (g.win || []).includes(g.side); if (g.win) buzzOnce(g.id + 'w', won ? WIN_B : NO_B); app.innerHTML = `<div class="card center" style="flex:1;background:${won ? sideCol(g) : ''};${won ? 'color:#24104f' : ''}"><div class="note" style="${won ? 'color:#24104f' : ''}">${sideName(g)}</div><div class="big">${g.solo ? g.tpos + '등' : !g.win?.length ? '무승부' : won ? '승리!' : '패배…'}</div>${won && !g.practice && !g.solo ? '<div class="mid">팀 전원 +300</div>' : ''}${extra}</div>`; };
const sideIntro = (g, t, sub) => { app.innerHTML = `<div class="card center" style="flex:1;background:${g.side != null ? sideCol(g) : ''};${g.side != null ? 'color:#24104f' : ''}">${g.side != null ? `<div class="note" style="color:#24104f">${g.solo ? '개인전' : '우리 팀'}</div><div class="big">${sideName(g)}</div>` : ''}<div class="mid">${g.phase === 'count' ? '준비!' : t}</div><p style="margin:0;opacity:.8">${sub}</p></div>`; };
const RH = { R: '✊', S: '✌️', P: '🖐️' }, RN = { R: '바위', S: '가위', P: '보' };
R.rps = g => {
  if (g.phase === 'intro') return sideIntro(g, '단체 가위바위보', g.solo ? '다른 참가자 모두와 동시에 맞대결! 3라운드' : '팀원이 가장 많이 낸 손이 우리 팀의 손! 3라운드');
  if (g.phase === 'go') {
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)}</span>${timerPill()}</div><div class="mid" style="text-align:center;font-size:22px">${g.round} / ${g.rounds} 라운드 · 무엇을 낼까요?</div>
    <div class="rps">${['S', 'R', 'P'].map(h => `<button data-h="${h}" class="${g.hand === h ? 'sel' : ''}"><span>${RH[h]}</span>${RN[h]}</button>`).join('')}</div><p class="note" style="text-align:center">${g.hand ? '마감 전까지 바꿀 수 있어요' : '하나를 골라 주세요'}</p>`;
    app.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { buzz(20); app.querySelectorAll('[data-h]').forEach(x => x.classList.toggle('sel', x === b)); sock.emit('rps', b.dataset.h); });
    return;
  }
  app.innerHTML = `<div class="card center rpsrev" style="flex:1"><div class="note">${g.round}라운드 · ${g.solo ? '내가 낸 손' : `우리 팀(${sideName(g)})의 손`}</div><div class="rh" id="rh">✊</div><div class="mid" id="rw" style="visibility:hidden">${g.teamHand ? RN[g.teamHand] : g.solo ? '안 냄' : '아무도 안 냄'}</div><div class="mid ${g.beat ? 'ok' : g.lost ? 'no' : ''}" id="rr" style="visibility:hidden;font-size:22px">${g.beat ? `${g.beat}${g.solo ? '명' : '팀'}을 이겼어요! ${g.hand ? '+' + (g.solo ? g.rpts : g.beat * 100) : ''}` : !g.teamHand ? '이번 라운드는 무효예요' : g.lost ? '아쉽게 졌어요' : '비겼어요'}</div><p class="mute" style="margin:0">내 선택 ${g.hand ? RH[g.hand] + ' ' + RN[g.hand] : '없음'} · 누적 ${g.wins || 0}승</p></div>`;
  const rh = $('#rh'), done = () => { rh.textContent = g.teamHand ? RH[g.teamHand] : '🤷'; $('#rw').style.visibility = ''; $('#rr').style.visibility = ''; if (rh.animate) rh.animate([{ transform: 'scale(.55)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 340, easing: 'cubic-bezier(.2,1.4,.4,1)' }); if (g.beat) app.querySelector('.rpsrev').classList.add('win'); buzzOnce('rps' + g.round, g.beat ? OK_B : NO_B); };
  if (!rh.animate) return done();
  rh.animate([{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(-22px) rotate(-14deg)' }, { transform: 'translateY(0) rotate(0)' }], { duration: 240, iterations: 3, easing: 'ease-in-out' }).onfinish = done;
};
let bakShot = null; // 던진 오재미: 날아가는 동안 결과가 와도 착지 후에 보여 줌
R.bak = g => {
  if (g.phase === 'intro' || g.phase === 'count') return sideIntro(g, g.name, (CH.on ? '손가락을 대고 위로 끌면 물맷돌이' : '손가락을 대고 위로 끌면 오재미가') + ' 갈 곳에 빨간 점이 떠요. 흔들리는 박이 점에 오는 순간 휙! 너무 살살 던지면 닿지 않아요');
  if (g.phase === 'rev') return sideResult(g, `<p style="margin:0">내 명중 ${g.mine}번</p>`);
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)}</span>${timerPill()}</div>
  <div class="card" style="padding:12px 14px;gap:6px"><div class="row" style="justify-content:space-between"><span class="note">${g.solo ? '내' : '우리 팀'} 박 게이지</span><b id="bpt">${g.pct}%</b></div><div class="prog"><i id="bp" style="width:${g.pct}%;background:${sideCol(g)}"></i></div></div>
  <div class="bakzone" id="tz"><i class="beam"></i><div class="pend" id="pd"><i class="rope"></i><div class="bakb" id="bk" style="--c:${sideCol(g)};--f:${g.pct}%"></div></div><i class="aim" id="aim"></i><div class="bag" id="sb"></div><p id="bf">위로 끌어 빨간 점을 박에 맞추고 휙! · 내 명중 <b id="bm">${g.mine}</b></p></div>`;
  const z = $('#tz'), sb = $('#sb'), bk = $('#bk'), pd = $('#pd'), aim = $('#aim'); let st = null, pts = [];
  const AMP = 0.36, bx = t => Math.sin(2 * Math.PI * (t - (g.t0 || 0)) / 3400);
  const zw = () => z.clientWidth, L = () => Math.max(150, AMP * zw() * 1.3);
  pd.style.height = L() + 'px';
  const swing = () => { const s = Math.max(-1, Math.min(1, AMP * zw() * bx(Date.now() + offset) / (L() + 38))); pd.style.transform = `rotate(${-Math.asin(s) * 180 / Math.PI}deg)`; };
  swing(); loops.push(setInterval(swing, 30));
  z.addEventListener('pointerdown', e => { if (bakShot) return; e.preventDefault(); st = { x: e.clientX, y: e.clientY, t: performance.now() }; pts = [st]; z.setPointerCapture?.(e.pointerId); });
  z.addEventListener('pointermove', e => { if (!st) return; pts.push({ x: e.clientX, y: e.clientY, t: performance.now() }); const dx = e.clientX - st.x, dy = Math.min(0, e.clientY - st.y);
    sb.style.transform = `translate(${dx}px,${dy}px)`; // 이 방향으로 던지면 박 높이 어디로 가는지 점으로 미리 보여 줌
    const sr = sb.getBoundingClientRect(), kr = bk.getBoundingClientRect(), zr = z.getBoundingClientRect(), up = (sr.top + sr.height / 2) - (kr.top + kr.height / 2);
    if (-dy > 18) { aim.style.opacity = '1'; aim.style.left = (zr.width / 2 + dx / -dy * up) + 'px'; aim.style.top = (kr.top - zr.top + kr.height / 2) + 'px'; } else aim.style.opacity = '0'; });
  const reset = () => { sb.getAnimations?.().forEach(a => a.cancel()); sb.style.transform = ''; sb.style.opacity = '1'; };
  z.addEventListener('pointerup', e => {
    if (!st) return; aim.style.opacity = '0'; const b = { x: e.clientX, y: e.clientY, t: performance.now() }, sw = swipe(pts, b); st = null;
    if (sw.dy < 30 || !sb.animate) { sb.style.transform = ''; if (sw.dy < 30) toast('위쪽으로 휙 쓸어 올려 주세요'); if (sw.dy < 30) return; }
    const sr = sb.getBoundingClientRect(), kr = bk.getBoundingClientRect(), up = (sr.top + sr.height / 2) - (kr.top + kr.height / 2);
    const a = sw.dx / sw.dy * up / (AMP * zw()); // 1 = 박이 오른쪽 끝에 있을 때의 방향
    const k = Math.min(1.3, sw.power / 0.67), tx = sw.dx / sw.dy * up * k, ty = up * k;
    sock.emit('bak', { p: sw.power, a, t: Date.now() + offset }); buzz(20);
    bakShot = { res: null, landed: false, tx, ty };
    if (!sb.animate) { bakShot.landed = true; return; }
    sb.animate([{ transform: `translate(${sw.dx}px,${Math.min(0, -sw.dy)}px) scale(1)` }, { transform: `translate(${tx * .55}px,${-ty * .7 - 30}px) scale(.75) rotate(200deg)` }, { transform: `translate(${tx}px,${-ty}px) scale(.5) rotate(400deg)` }], { duration: 220, easing: 'cubic-bezier(.3,.7,.5,1)', fill: 'forwards' }).onfinish = () => { if (bakShot) { bakShot.landed = true; bakLand(); } };
  });
  bakLand = () => {
    const s = bakShot; if (!s || !s.landed || !s.res) return; bakShot = null; const m = s.res, f = $('#bf');
    if (m.hit) {
      buzz([15, 30, 15]); sb.style.opacity = '0';
      bk.animate?.([{ transform: 'translateX(-50%) rotate(0)' }, { transform: 'translateX(-50%) rotate(-9deg) scale(1.08)' }, { transform: 'translateX(-50%) rotate(7deg)' }, { transform: 'translateX(-50%) rotate(0)' }], { duration: 360 });
      const r = bk.getBoundingClientRect(), zr = z.getBoundingClientRect(), pop = document.createElement('b'); pop.className = 'bakpop'; pop.textContent = '+1'; pop.style.left = (r.left - zr.left + r.width / 2) + 'px'; pop.style.top = (r.top - zr.top) + 'px'; z.append(pop); setTimeout(() => pop.remove(), 800);
      setTimeout(reset, 250);
    } else {
      sb.animate?.([{ transform: `translate(${s.tx}px,${-s.ty}px) scale(.5)`, opacity: 1 }, { transform: `translate(${s.tx * 1.1}px,${-s.ty * .3}px) scale(.5)`, opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' }).finished?.then(reset, reset);
      if (!sb.animate) reset();
    }
    if (f) f.innerHTML = `<b class="${m.hit ? 'ok' : 'no'}">${m.hit ? '명중!' : m.low ? '너무 약해요, 더 세게!' : m.dir > 0 ? '박보다 오른쪽으로 갔어요' : '박보다 왼쪽으로 갔어요'}</b> · 내 명중 <b id="bm">${P?.game?.mine ?? 0}</b>`;
  };
};
let bakLand = () => {};
sock.on('bakr', m => { if (bakShot) { bakShot.res = m; bakLand(); } });
R.flip = g => {
  if (g.phase === 'intro' || g.phase === 'count') return sideIntro(g, '컬러 판 뒤집기', '다른 팀 색 칸을 눌러 우리 팀 색으로!');
  if (g.phase === 'rev') return sideResult(g, `<p style="margin:0">내가 뒤집은 칸 ${g.mine}개</p>`);
  const my = g.side ?? 0;
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)} 색으로!</span>${timerPill()}</div>
  <div class="fboard" style="grid-template-columns:repeat(${g.cols},1fr)">${[...(g.board || '')].map((v, i) => `<button class="ft" data-i="${i}" style="background:${TC(g.sideC[+v])}"></button>`).join('')}</div><p class="note" style="text-align:center;margin:0">뒤집은 칸 <b id="fm">${g.mine}</b>개</p>`;
  app.querySelector('.fboard').addEventListener('pointerdown', e => { const t = e.target.closest('.ft'); if (!t) return; e.preventDefault(); t.style.background = sideCol(g); t.dataset.t = Date.now(); buzz(5); sock.emit('flip', +t.dataset.i); });
};
/* ---------- 굽이굽이 카트 레이스: 휴대폰에서 직접 운전(코스는 seed로 모두 똑같이) ---------- */
const mul32 = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function kartCourse(seed, D) {
  const R = mul32(seed), p1 = R() * 6.28, p2 = R() * 6.28, p3 = R() * 6.28;
  const amp = s => (0.2 + 0.32 * Math.min(1, s / D)) * Math.min(1, Math.max(0, (s - 20) / 80));
  const c = s => amp(s) * (0.62 * Math.sin(2 * Math.PI * s / 240 + p1) + 0.28 * Math.sin(2 * Math.PI * s / 95 + p2) + 0.1 * Math.sin(2 * Math.PI * s / 41 + p3));
  const w = s => 0.42 - 0.12 * Math.min(1, s / D);
  const obs = []; for (let s = 90; s < D - 40; s += 38 + R() * 48) { const boost = R() < 0.22; obs.push({ s, x: c(s) + (R() * 2 - 1) * w(s) * 0.65, b: boost, hit: false }); }
  return { c, w, obs };
}
let KS = null; // 이 판의 내 카트 상태(다시 그려도 유지)
R.kart = g => {
  if (g.phase === 'intro' || g.phase === 'count') return sideIntro(g, '굽이굽이 카트 레이스', '화면 왼쪽·오른쪽을 꾹 눌러 핸들을 돌려요. 잔디는 느려지고 🔶콘에 부딪히면 멈칫, 노란 화살표는 부스터! 우리 팀 평균 거리가 점수예요');
  if (g.phase === 'rev') return sideResult(g, `<p style="margin:0">${g.place ? `완주 ${g.place}등 · ${(g.ms / 1000).toFixed(1)}초` : `내 거리 ${Math.round((KS?.s ?? g.prog) / g.D * 100)}%`}</p>`);
  if (g.place) { app.innerHTML = result(true, 0, `완주 ${g.place}등!`, '', `${(g.ms / 1000).toFixed(1)}초`, g.solo ? '다른 사람이 들어올 때까지 기다려 주세요' : `우리 팀 평균 <b id="ktp">${g.tpct}</b>% · 지금 <b id="ktr">${g.tpos}</b>위 · 팀원을 응원해 주세요`); return; }
  if (!KS || KS.seed !== g.seed) { const co = kartCourse(g.seed, g.D); KS = { seed: g.seed, co, s: g.prog || 0, x: co.c(g.prog || 0), v: 0, spin: 0, boost: 0, sent: 0, fin: false, msg: '', msgT: 0 }; }
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)}</span>${timerPill()}</div>
  <div class="khud"><div><b id="kpc">0</b><small>% 내 거리</small></div><div><b id="kv">0</b><small>km/h</small></div>${g.solo ? `<div><b id="ktr">${g.tpos}</b><small>위</small></div>` : `<div><b id="ktp">${g.tpct}</b><small>% 팀 <span id="ktr">${g.tpos}</span>위</small></div>`}</div>
  <div class="kzone" id="kz"><canvas id="kc"></canvas><p id="kmsg"></p></div>
  <div class="kbtns"><button id="kL" aria-label="왼쪽">◀<small>왼쪽</small></button><button id="kR" aria-label="오른쪽">▶<small>오른쪽</small></button></div>`;
  const cv = $('#kc'), z = $('#kz'), ctx = cv.getContext('2d'), co = KS.co, D = g.D, V = g.V; let held = { L: 0, R: 0 }, last = performance.now();
  const fit = () => { const r = z.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px'; };
  fit();
  const hold = (k, on) => e => { e.preventDefault(); held[k] = on; $(k === 'L' ? '#kL' : '#kR').classList.toggle('on', !!on); if (on) buzz(6); };
  for (const [id, k] of [['#kL', 'L'], ['#kR', 'R']]) { const b = $(id); b.addEventListener('pointerdown', hold(k, 1)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, hold(k, 0)); }
  z.addEventListener('pointerdown', e => { const r = z.getBoundingClientRect(); hold(e.clientX < r.left + r.width / 2 ? 'L' : 'R', 1)(e); z.setPointerCapture?.(e.pointerId); });
  for (const ev of ['pointerup', 'pointercancel']) z.addEventListener(ev, e => { held.L = held.R = 0; $('#kL').classList.remove('on'); $('#kR').classList.remove('on'); });
  const key = on => e => { if (e.key === 'ArrowLeft') held.L = on; if (e.key === 'ArrowRight') held.R = on; };
  const kd = key(1), ku = key(0); addEventListener('keydown', kd); addEventListener('keyup', ku); loops.push({ off: () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); } });
  const say = (m, t = 900) => { KS.msg = m; KS.msgT = performance.now() + t; };
  const frame = () => {
    const T = performance.now(), dt = Math.min(0.08, (T - last) / 1000); last = T; const k = KS;
    if (P?.game?.phase === 'go' && !k.fin) {
      const st = (held.R ? 1 : 0) - (held.L ? 1 : 0); k.x = Math.max(-1.15, Math.min(1.15, k.x + st * 1.25 * dt)); k.st = st;
      const off = Math.abs(k.x - co.c(k.s)) > co.w(k.s); k.spin = Math.max(0, k.spin - dt); k.boost = Math.max(0, k.boost - dt);
      const tgt = k.spin > 0 ? V * 0.25 : k.boost > 0 ? V * 1.28 : off ? V * 0.4 : V; k.v += (tgt - k.v) * Math.min(1, dt * (k.v < tgt ? 0.9 : 2.6));
      if (off && !k.wasOff) say('잔디! 길로 돌아가요', 700); k.wasOff = off;
      const s0 = k.s; k.s = Math.min(D, k.s + k.v * dt);
      for (const o of co.obs) if (!o.hit && o.s > s0 && o.s <= k.s && Math.abs(k.x - o.x) < (o.b ? 0.13 : 0.09)) { o.hit = true; if (o.b) { k.boost = 1.3; say('부스터!'); buzz(20); } else { k.spin = 0.7; k.v = V * 0.3; say('콘에 쾅!'); buzz([40, 30, 40]); } }
      if (k.s >= D) { k.fin = true; sock.emit('kart', { s: D }); say('결승선 통과!', 3000); buzz(WIN_B); }
      else if (T - k.sent > 250) { k.sent = T; sock.emit('kart', { s: k.s }); }
    }
    draw(); const pc = $('#kpc'), kv = $('#kv'), m = $('#kmsg'); if (pc) pc.textContent = Math.floor(k.s / D * 100); if (kv) kv.textContent = Math.round(k.v * 3.6 * 2.4); if (m) { m.textContent = T < k.msgT ? k.msg : ''; m.classList.toggle('on', T < k.msgT); }
  };
  const col = getComputedStyle(document.body).getPropertyValue((sideCol(g).match(/--[\w-]+/) || ['--sun'])[0]).trim() || '#ffd23f';
  const draw = () => {
    const W = cv.width, H = cv.height, k = KS, ky = H * 0.8, ppm = H * 0.8 / 62, sc = W * 0.62, cam = k.x * 0.55 + co.c(k.s) * 0.45, X = u => W / 2 + (u - cam) * sc;
    ctx.fillStyle = '#3f8f4a'; ctx.fillRect(0, 0, W, H);
    const step = Math.max(3, Math.round(H / 140));
    for (let y = 0; y < H; y += step) { const ss = k.s + (ky - y) / ppm; if (ss < -20) continue; const c = co.c(Math.max(0, ss)), w = co.w(Math.max(0, ss)), l = X(c - w), r = X(c + w), band = Math.floor(ss / 6) % 2 === 0;
      ctx.fillStyle = band ? '#468f50' : '#3b8445'; ctx.fillRect(0, y, W, step);
      ctx.fillStyle = band ? '#e8e8ee' : '#e0454a'; ctx.fillRect(l - W * 0.018, y, W * 0.018, step); ctx.fillRect(r, y, W * 0.018, step);
      ctx.fillStyle = '#4a4f63'; ctx.fillRect(l, y, r - l, step);
      if (Math.floor(ss / 4) % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(X(c) - W * 0.006, y, W * 0.012, step); }
      if (ss >= D && ss < D + 6) { const n = 10, cw = (r - l) / n; for (let i = 0; i < n; i++) { ctx.fillStyle = (i + Math.floor((ss - D) / 2)) % 2 ? '#fff' : '#14121c'; ctx.fillRect(l + i * cw, y, cw + 1, step); } } }
    for (const o of co.obs) { const y = ky - (o.s - k.s) * ppm; if (y < -40 || y > H + 40 || o.hit && !o.b) continue; const x = X(o.x), u = W * 0.045;
      if (o.b) { ctx.fillStyle = 'rgba(255,210,63,.9)'; for (let j = 0; j < 2; j++) { ctx.beginPath(); ctx.moveTo(x - u, y + u * 0.6 - j * u * 0.9); ctx.lineTo(x, y - u * 0.4 - j * u * 0.9); ctx.lineTo(x + u, y + u * 0.6 - j * u * 0.9); ctx.lineTo(x + u, y + u * 1.1 - j * u * 0.9); ctx.lineTo(x, y + u * 0.1 - j * u * 0.9); ctx.lineTo(x - u, y + u * 1.1 - j * u * 0.9); ctx.fill(); } }
      else { ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.moveTo(x, y - u * 1.2); ctx.lineTo(x + u * 0.7, y + u * 0.5); ctx.lineTo(x - u * 0.7, y + u * 0.5); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(x - u * 0.38, y - u * 0.25, u * 0.76, u * 0.22); } }
    const cx = X(k.x), cw = W * 0.11, ch = cw * 1.6, tilt = (k.st || 0) * 0.18 + (k.spin > 0 ? Math.sin(k.spin * 30) * 0.5 : 0);
    ctx.save(); ctx.translate(cx, ky); ctx.rotate(tilt); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-cw / 2 + 4, -ch / 2 + 8, cw, ch);
    ctx.fillStyle = '#14121c'; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.fillRect(a * cw * 0.5 - (a > 0 ? 0 : cw * 0.18), b * ch * 0.3 - ch * 0.1, cw * 0.18, ch * 0.22);
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-cw * 0.4, -ch / 2, cw * 0.8, ch, cw * 0.3) : ctx.rect(-cw * 0.4, -ch / 2, cw * 0.8, ch); ctx.fill();
    ctx.fillStyle = 'rgba(20,18,40,.75)'; ctx.fillRect(-cw * 0.26, -ch * 0.22, cw * 0.52, ch * 0.2); if (k.boost > 0) { ctx.fillStyle = 'rgba(255,170,40,.9)'; ctx.beginPath(); ctx.moveTo(-cw * 0.25, ch / 2); ctx.lineTo(0, ch / 2 + ch * (0.35 + Math.random() * 0.3)); ctx.lineTo(cw * 0.25, ch / 2); ctx.fill(); }
    ctx.restore();
  };
  loops.push(setInterval(frame, 16)); addEventListener('resize', fit, { once: true });
};
/* ---------- 낙하산 과녁 착지 ---------- */
const skyPos = (g, at) => { const x = (g.x ?? 0) + (g.vx ?? 0) * Math.min(0.4, (Date.now() - at) / 1000); return Math.max(-1.5, Math.min(1.5, x)); };
const skyL = x => (Math.max(-1.5, Math.min(1.5, x)) + 1.5) / 3 * 100;
const windTxt = w => `${w < 0 ? '← 왼쪽으로' : '오른쪽으로 →'} ${Math.abs(w) < 0.3 ? '약함' : Math.abs(w) < 0.55 ? '보통' : '강함'}`;
R.sky = g => {
  if (g.phase === 'intro') return sideIntro(g, '낙하산 과녁 착지', g.solo ? '모두가 각자 내려와요. ◀ ▶를 꾹 눌러 바람을 이기고 과녁 한가운데로! 3라운드 합계' : '라운드마다 팀 대표 한 명이 내려와요. 대표는 ◀ ▶를 꾹 눌러 바람을 이기고 과녁 한가운데로! 팀원은 큰 소리로 방향을 알려 주세요');
  if (g.phase === 'count') { app.innerHTML = `<div class="card center" style="flex:1;background:${sideCol(g)};color:#24104f"><div class="note" style="color:#24104f">${g.round}라운드 · ${sideName(g)}</div>${g.isRep ? `<div class="big">${g.solo ? '준비!' : '내가 대표!'}</div><p style="margin:0">곧 뛰어내려요. ◀ ▶를 꾹 눌러 바람을 이기고 과녁 가운데로!</p>` : `<div class="mid">우리 팀 대표</div><div class="big">${esc(g.repName || '-')}</div><p style="margin:0">큰 화면을 보며 "왼쪽!", "그대로!" 외쳐 주세요</p>`}</div>`; if (g.isRep) buzzOnce('skyrep' + g.round, [60, 40, 60]); return; }
  if (g.phase === 'rev') { const l = g.land; if (g.isRep && l) buzzOnce('skyl' + g.round, l.pts >= 70 ? WIN_B : l.pts ? OK_B : NO_B);
    app.innerHTML = `<div class="res ${l?.pts >= 50 ? 'good' : l?.pts ? 'pick' : 'bad'}" style="--c:${sideCol(g)}"><div class="em">🪂</div><div class="w">${l ? (l.pts ? `${l.pts}점 착지!` : '과녁 밖에 착지…') : g.solo ? '다음 라운드부터 함께해요' : '이번 라운드 대표 없음'}</div><div class="ans">${esc(g.repName || '')}${g.isRep && l?.pts ? ` · 내 점수 +${l.pts * 3}` : ''}</div><p>${sideName(g)} 누적 ${g.tot}점 · 지금 ${g.tpos}위${g.last ? ' · 곧 최종 결과' : ''}</p></div>`; return; }
  const at = pAt;
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.round} / ${g.rounds}</span>${timerPill()}</div>
  <div class="skyw" id="sw">바람 ${windTxt(g.wind)}</div>
  <div class="skyz" id="sz" style="--c:${sideCol(g)}"><i class="ring"></i><i class="shadow" id="shd" style="left:${skyL(g.x)}%"></i><div class="chute" id="ch" style="left:${skyL(g.x)}%;top:0"><span>🪂</span></div></div>
  ${g.isRep ? `<div class="kbtns"><button id="sL">◀<small>왼쪽으로</small></button><button id="sR">▶<small>오른쪽으로</small></button></div>` : `<p class="note" style="text-align:center;margin:0;font-size:17px">우리 팀 대표 <b>${esc(g.repName || '')}</b> 님에게 방향을 외쳐 주세요!</p>`}`;
  if (g.isRep) { let d = 0; const set = v => e => { e.preventDefault(); if (d === v) return; d = v; sock.emit('sky', { d }); $('#sL').classList.toggle('on', v < 0); $('#sR').classList.toggle('on', v > 0); if (v) buzz(8); };
    for (const [id, v] of [['#sL', -1], ['#sR', 1]]) { const b = $(id); b.addEventListener('pointerdown', set(v)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, set(0)); }
    const kd = e => { if (e.key === 'ArrowLeft') set(-1)(e); if (e.key === 'ArrowRight') set(1)(e); }, ku = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') set(0)(e); };
    addEventListener('keydown', kd); addEventListener('keyup', ku); loops.push({ off: () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); } }); }
  loops.push(setInterval(() => { const G = P?.game, ch = $('#ch'); if (!G || G.id !== 'sky' || !ch) return; const y = Math.max(0, Math.min(1, (Date.now() + offset - G.t0) / (G.fall * 1000)));
    const lx = skyL(skyPos(G, pAt)) + '%', sh = $('#shd'); ch.style.left = lx; ch.style.top = (y * 78) + '%'; if (sh) { sh.style.left = lx; sh.style.opacity = 0.25 + y * 0.6; sh.style.transform = `translate(-50%,-50%) scale(${0.5 + y * 0.6})`; } const w = $('#sw'); if (w) w.textContent = '바람 ' + windTxt(G.wind); }, 30));
};
/* ---------- 휴대폰 모션 스포츠 4종: 컬링·양궁·볼링·야구 ----------
   휴대폰 센서(흔들기·기울기)로 하고, 센서가 없거나 꺼져 있으면 화면 터치로 똑같이 할 수 있음 */
const SPORT_IDS = ['curl', 'arch', 'bowl', 'bat'];
const MO = { on: false, granted: false, seen: 0, a: 0, rot: 0, beta: null, gamma: null, cb: null };
function moStart() { if (MO.on) return; MO.on = true;
  addEventListener('devicemotion', e => { const a = e.acceleration, ag = e.accelerationIncludingGravity, rr = e.rotationRate; let lin = 0;
    if (a && a.x != null) lin = Math.hypot(a.x, a.y, a.z); else if (ag && ag.x != null) lin = Math.abs(Math.hypot(ag.x, ag.y, ag.z) - 9.81);
    const rot = rr && rr.alpha != null ? Math.hypot(rr.alpha, rr.beta, rr.gamma) : 0; if (a?.x == null && ag?.x == null && rr?.alpha == null) return; // 센서 값이 없는 기기(PC)는 무시
    MO.seen = Date.now(); MO.a = lin; MO.rot = rot; MO.cb?.(lin, rot); });
  addEventListener('deviceorientation', e => { if (e.beta == null) return; MO.beta = e.beta; MO.gamma = e.gamma; MO.oseen = Date.now(); }); }
const moNeedAsk = () => typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function' && !MO.granted && !moLive(); // 아이폰: 버튼을 눌러 허락받아야 센서가 켜짐
const moLive = () => Date.now() - MO.seen < 2000;
const tiltLive = () => Date.now() - (MO.oseen || 0) < 2000;
async function moAsk() { try { const r = await DeviceMotionEvent.requestPermission(); try { await DeviceOrientationEvent.requestPermission?.(); } catch (e) {} MO.granted = r === 'granted'; } catch (e) { MO.granted = false; }
  if (MO.granted) { moStart(); toast('휴대폰 움직임이 켜졌어요'); } else toast('움직임을 켜지 못했어요. 화면 터치로 할 수 있어요'); }
moStart(); // 허락이 필요 없는 폰(안드로이드 등)은 바로 켜짐
const useTouch = () => ls.get('sptouch') === '1' || !moLive();
let SPres = null; sock.on('spr', res => { SPres?.(res); });
const spTot = g => (g.mine || []).reduce((a, x) => a + x.pts, 0);
const motionBtn = () => moNeedAsk() ? `<button class="spmode on" id="moask">📳 휴대폰 움직임 켜기</button>` : '';
const spIntro = (g, t, sub) => { sideIntro(g, t, sub); const c = app.querySelector('.card'); if (c && moNeedAsk()) { c.insertAdjacentHTML('beforeend', motionBtn()); $('#moask').onclick = () => moAsk().then(() => { const b = $('#moask'); if (b && MO.granted) b.remove(); }); } };
const SP_TXT = {
  curl: ['모션 컬링', '휴대폰을 기울여 방향을 잡고, 버튼을 꾹 누른 채 앞으로 쭉 밀다가 손을 떼요. 얼음이 휘는 쪽을 보고 반대로 겨누세요'],
  arch: ['모션 양궁', '화면을 꾹 눌러 활을 당기고, 휴대폰을 기울여 조준점을 과녁 가운데로. 손을 떼면 발사! 바람도 계산하세요'],
  bowl: ['모션 볼링', '공을 좌우로 옮겨 자리를 잡고, 버튼을 꾹 누른 채 팔을 앞으로 휘두르다 손을 떼요. 휴대폰 기울기로 방향을 정해요'],
  bat: ['모션 야구 홈런 더비', '공이 날아와 동그라미에 딱 맞는 순간 휴대폰을 배트처럼 휘두르세요. 화면을 눌러도 돼요. 타이밍이 정확할수록 홈런!']
};
function spShell(g, ctl, msg) {
  const touch = useTouch(), can = moLive() || moNeedAsk();
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)}</span>${timerPill()}</div>
  <div class="khud"><div><b id="spn">${(g.mine || []).length}</b><small>/ ${g.n}번</small></div><div><b id="spt">${spTot(g)}</b><small>${g.u} 내 합계</small></div>${g.solo ? `<div><b id="spr">${g.tpos}</b><small>위</small></div>` : `<div><b id="spa">${g.tavg}</b><small>${g.u} 팀 평균 <span id="spr">${g.tpos}</span>위</small></div>`}</div>
  <div class="kzone spz" id="kz"><canvas id="kc"></canvas><p id="kmsg"></p><div class="sptip" id="spm">${msg}</div></div>
  <div class="spctl">${ctl}</div>${can ? `<button class="spmode" id="spmode">${moNeedAsk() ? '📳 휴대폰 움직임 켜기' : touch ? '📳 휴대폰 움직임으로 하기' : '👆 화면 터치로 하기'}</button>` : ''}`;
  const mb = $('#spmode'); if (mb) mb.onclick = async () => { if (moNeedAsk()) await moAsk(); else ls.set('sptouch', useTouch() ? '0' : '1'); render(); };
  const cv = $('#kc'), z = $('#kz'), ctx = cv.getContext('2d');
  const S = { cv, z, ctx, W: 0, H: 0, d: 1, touch, msgT: 0 };
  S.fit = () => { const r = z.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); S.d = d; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px'; S.W = cv.width; S.H = cv.height; };
  S.fit(); const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => S.fit()) : null; ro?.observe(z); addEventListener('resize', S.fit); loops.push({ off: () => { ro?.disconnect(); removeEventListener('resize', S.fit); MO.cb = null; SPres = null; } });
  S.say = (m, t = 1300) => { const e = $('#kmsg'); if (!e) return; e.textContent = m; e.classList.add('on'); S.msgT = performance.now() + t; };
  S.tip = m => { const e = $('#spm'); if (e) e.innerHTML = m; };
  S.hud = () => { const G = P.game, n = $('#spn'), t = $('#spt'); if (n) n.textContent = (G.mine || []).length; if (t) t.textContent = spTot(G); };
  S.left = () => g.n - (P.game?.mine || []).length;
  S.loop = fn => { loops.push(setInterval(() => { const T = performance.now(); if (S.msgT && T > S.msgT) { S.msgT = 0; $('#kmsg')?.classList.remove('on'); } fn(T); }, 16)); };
  S.pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * S.d, y: (e.clientY - r.top) * S.d, t: performance.now() }; };
  return S;
}
// "꾹 누른 채 움직이고 떼기" 버튼: 누르는 동안 센서 최고값을 모음
function holdBtn(S, sel, onStart, onEnd) { const b = $(sel); if (!b) return; let on = false;
  const down = e => { e.preventDefault(); if (on) return; on = true; b.classList.add('on'); buzz(8); onStart(); };
  const up = e => { e.preventDefault(); if (!on) return; on = false; b.classList.remove('on'); onEnd(); };
  b.addEventListener('pointerdown', down); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, up); }
const spDone = (S, g) => { if (S.left() > 0) return false; S.tip(`다 했어요! 내 합계 <b>${spTot(P.game)}${g.u}</b> · 큰 화면에서 팀원을 응원해 주세요`); return true; };
const ease = t => 1 - (1 - t) ** 3;
const css = v => getComputedStyle(document.body).getPropertyValue(v).trim();
const myCol = g => css((sideCol(g).match(/--[\w-]+/) || ['--sun'])[0]) || '#ffd23f';
const sideRev = g => sideResult(g, `<p style="margin:0">내 합계 ${spTot(g)}${g.u}${g.solo ? '' : ` · 우리 팀 평균 ${g.tavg}${g.u}`}</p>`);

R.curl = g => {
  if (g.phase === 'intro' || g.phase === 'count') return spIntro(g, ...SP_TXT.curl);
  if (g.phase === 'rev') return sideRev(g);
  const S = spShell(g, `<div class="kbtns one"><button id="go">🥌<small>꾹 누른 채 앞으로 쭉 밀고 떼기</small></button></div>`, '');
  let ax = 0, pw = 0, peak = 0, hold = false, anim = null, drag = null; const col = myCol(g);
  const drift = () => P.game.cond || 0, driftTxt = () => { const d = drift(); return `얼음이 <b>${d < 0 ? '← 왼쪽' : '오른쪽 →'}</b>으로 ${Math.abs(d) < 0.3 ? '살짝' : '많이'} 휘어요`; };
  const setTip = () => { if (!spDone(S, g)) S.tip(driftTxt() + (S.touch ? ' · 돌을 아래로 당겼다 놓아요' : ' · 휴대폰 기울기로 방향')); }; setTip();
  if (S.touch) $('.spctl').hidden = true;
  const throwIt = () => { if (S.left() <= 0 || anim) return; sock.emit('sp', { pw, ax }); anim = { t0: performance.now(), res: null, pw, ax }; buzz(20); };
  SPres = res => { if (anim) anim.res = res; else anim = { t0: performance.now() - 300, res };
    setTimeout(() => { S.hud(); buzz(res.pts >= 60 ? WIN_B : res.pts ? OK_B : NO_B); S.say(res.pts ? `${res.pts}점!` : '하우스 밖…', 1600); setTip(); if (res.hint) setTimeout(() => S.left() > 0 && S.say(res.hint === 'far' ? '조금 약하게!' : '조금 더 세게!', 1300), 1700); }, 1500); };
  holdBtn(S, '#go', () => { if (S.left() <= 0 || anim) return; hold = true; peak = 0; MO.cb = a => { if (hold) peak = Math.max(peak, a); }; },
    () => { if (!hold) return; hold = false; MO.cb = null; if (peak < 4) return S.say('휴대폰을 앞으로 쭉 밀어 주세요'); pw = Math.min(1, Math.max(0, (peak - 3) / 25)); throwIt(); });
  const geo = () => { const W = S.W, H = S.H, R = Math.min(W * 0.34, H * 0.2); return { W, H, R, cx: W / 2, hy: H * 0.3, sy: H * 0.86 }; };
  S.cv.addEventListener('pointerdown', e => { if (!S.touch || S.left() <= 0 || anim) return; drag = { a: S.pos(e) }; S.cv.setPointerCapture?.(e.pointerId); });
  S.cv.addEventListener('pointermove', e => { if (!drag) return; const b = S.pos(e), { H, R } = geo(); pw = Math.min(1, Math.max(0, (b.y - drag.a.y) / (H * 0.4))); ax = Math.max(-1, Math.min(1, -(b.x - drag.a.x) / (R * 2.2))); drag.on = pw > 0.05; });
  S.cv.addEventListener('pointerup', () => { if (!drag) return; const d = drag; drag = null; if (d.on) throwIt(); else pw = 0; });
  S.loop(T => {
    if (!S.touch && tiltLive() && !hold && !anim) ax += ((Math.max(-1, Math.min(1, (MO.gamma || 0) / 25))) - ax) * 0.25;
    if (hold) pw = Math.min(1, Math.max(0, (peak - 3) / 25));
    const { W, H, R, cx, hy, sy } = geo(), c = S.ctx; c.fillStyle = '#eef6ff'; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(60,90,140,.25)'; c.lineWidth = 2 * S.d; c.beginPath(); c.moveTo(cx, 0); c.lineTo(cx, H); c.moveTo(0, hy); c.lineTo(W, hy); c.moveTo(0, H * 0.7); c.lineTo(W, H * 0.7); c.stroke();
    for (const [r, f] of [[1, '#2f6fe0'], [0.7, '#fff'], [0.4, '#e0454a'], [0.15, '#fff']]) { c.fillStyle = f; c.beginPath(); c.arc(cx, hy, r * R, 0, 7); c.fill(); }
    const stone = (x, y, a = 1) => { c.globalAlpha = a; c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.arc(x + 3 * S.d, y + 4 * S.d, R * 0.14, 0, 7); c.fill(); c.fillStyle = '#9aa0ad'; c.beginPath(); c.arc(x, y, R * 0.14, 0, 7); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(x, y, R * 0.09, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillRect(x - R * 0.02, y - R * 0.06, R * 0.04, R * 0.12); c.globalAlpha = 1; };
    for (const m of (P.game.mine || [])) if (!(anim?.res && anim.res.k === m.k)) stone(cx + m.x * R, hy - m.y * R, 0.55);
    if (anim) { const u = Math.min(1, (T - anim.t0) / 1500), r = anim.res, fx = r ? cx + r.x * R : cx + (anim.ax || 0) * R * 0.9, fy = r ? hy - r.y * R : hy, k = ease(u);
      const x = cx + (fx - cx) * k ** 1.6, y = sy + (fy - sy) * k; stone(x, y); if (u >= 1 && r && T - anim.t0 > 2600) anim = null; }
    else if (S.left() > 0) { const tx = cx + ax * 0.9 * R; c.setLineDash([8 * S.d, 8 * S.d]); c.strokeStyle = col; c.lineWidth = 4 * S.d; c.beginPath(); c.moveTo(cx, sy); c.lineTo(tx, hy); c.stroke(); c.setLineDash([]);
      const dx = drift() * R * 0.9; c.strokeStyle = 'rgba(47,111,224,.6)'; c.lineWidth = 3 * S.d; c.beginPath(); c.moveTo(tx, hy - R * 1.15); c.lineTo(tx + dx, hy - R * 1.15); c.stroke(); c.fillStyle = 'rgba(47,111,224,.8)'; c.beginPath(); c.arc(tx + dx, hy - R * 1.15, 5 * S.d, 0, 7); c.fill();
      stone(cx, sy); const bh = H * 0.5, bx = W - 22 * S.d, by = H * 0.92; c.fillStyle = 'rgba(20,18,40,.15)'; c.fillRect(bx, by - bh, 12 * S.d, bh); c.fillStyle = pw > 0.7 ? '#e0454a' : pw > 0.5 ? '#2fe0a8' : '#38b6ff'; c.fillRect(bx, by - bh * pw, 12 * S.d, bh * pw); c.fillStyle = '#24104f'; c.fillRect(bx - 4 * S.d, by - bh * 0.6, 20 * S.d, 2 * S.d); }
  });
};

R.arch = g => {
  if (g.phase === 'intro' || g.phase === 'count') return spIntro(g, ...SP_TXT.arch);
  if (g.phase === 'rev') return sideRev(g);
  const S = spShell(g, '', '');
  let st = null, aim = { x: 0, y: 0 }, fly = null;
  const windTxt2 = () => { const w = P.game.cond || 0; return `바람 <b>${w < 0 ? '← 왼쪽' : '오른쪽 →'}</b> ${Math.abs(w) < 0.12 ? '약함' : Math.abs(w) < 0.22 ? '보통' : '강함'}`; };
  const setTip = () => { if (!spDone(S, g)) S.tip(windTxt2() + (S.touch ? ' · 꾹 누른 채 손가락으로 조준, 떼면 발사' : ' · 꾹 누른 채 휴대폰을 기울여 조준, 떼면 발사')); }; setTip();
  const geo = () => { const W = S.W, H = S.H, R = Math.min(W * 0.42, H * 0.36); return { W, H, R, cx: W / 2, cy: H * 0.46 }; };
  SPres = res => { fly = { t0: performance.now(), res }; buzz(res.pts >= 9 ? WIN_B : res.pts ? OK_B : NO_B); S.hud(); S.say(res.pts === 10 ? '10점 명중!' : res.pts ? res.pts + '점' : '과녁 밖…', 1500); setTimeout(setTip, 1500); };
  S.cv.addEventListener('pointerdown', e => { if (S.left() <= 0 || st) return; e.preventDefault(); S.cv.setPointerCapture?.(e.pointerId);
    st = { t0: performance.now(), p: S.pos(e), g0: MO.gamma || 0, b0: MO.beta || 0, o: { x: (Math.random() - 0.5) * 1, y: (Math.random() - 0.5) * 1 }, ph: Math.random() * 6 }; buzz(10); });
  S.cv.addEventListener('pointermove', e => { if (st) st.q = S.pos(e); });
  const shoot = () => { if (!st) return; const dr = (performance.now() - st.t0) / 1000; st = null; if (dr < 0.25) return S.say('꾹 눌러 활을 당겨 주세요');
    sock.emit('sp', { x: aim.x, y: aim.y, dr }); buzz(25); };
  S.cv.addEventListener('pointerup', shoot); S.cv.addEventListener('pointercancel', shoot);
  S.loop(T => {
    const { W, H, R, cx, cy } = geo(), c = S.ctx;
    if (st) { const t = (T - st.t0) / 1000, amp = 0.05 + Math.min(0.25, Math.max(0, t - 2.5) * 0.08), sx = amp * (Math.sin(t * 1.7 + st.ph) + 0.5 * Math.sin(t * 3.1)), sy = amp * (Math.cos(t * 1.3 + st.ph) + 0.5 * Math.sin(t * 2.3));
      let ux = 0, uy = 0; if (!S.touch && tiltLive()) { ux = ((MO.gamma || 0) - st.g0) / 12; uy = (st.b0 - (MO.beta || 0)) / 12; } else if (st.q) { ux = (st.q.x - st.p.x) / (R * 1.1); uy = -(st.q.y - st.p.y) / (R * 1.1); }
      aim = { x: Math.max(-1.6, Math.min(1.6, st.o.x + ux + sx)), y: Math.max(-1.6, Math.min(1.6, st.o.y + uy + sy)) }; }
    const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#9fd3ff'); gr.addColorStop(0.62, '#d8efff'); gr.addColorStop(0.62, '#6cc26a'); gr.addColorStop(1, '#4f9f4d'); c.fillStyle = gr; c.fillRect(0, 0, W, H);
    const ring = ['#fff', '#fff', '#222', '#222', '#2f8fe0', '#2f8fe0', '#e0454a', '#e0454a', '#ffd23f', '#ffd23f'];
    c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.arc(cx + 6 * S.d, cy + 8 * S.d, R, 0, 7); c.fill();
    for (let i = 0; i < 10; i++) { c.fillStyle = ring[i]; c.beginPath(); c.arc(cx, cy, R * (1 - i / 10), 0, 7); c.fill(); c.strokeStyle = i === 2 || i === 3 ? 'rgba(255,255,255,.4)' : 'rgba(0,0,0,.25)'; c.lineWidth = 1 * S.d; c.stroke(); }
    const arrow = (x, y, a = 1) => { c.globalAlpha = a; c.fillStyle = '#24104f'; c.beginPath(); c.arc(cx + x * R, cy - y * R, 5 * S.d, 0, 7); c.fill(); c.fillStyle = myCol(g); c.beginPath(); c.arc(cx + x * R, cy - y * R, 3 * S.d, 0, 7); c.fill(); c.globalAlpha = 1; };
    for (const m of (P.game.mine || [])) if (!(fly && fly.res.k === m.k && T - fly.t0 < 400)) arrow(m.x, m.y);
    if (fly) { const u = Math.min(1, (T - fly.t0) / 400); if (u < 1) { const s = 1 + (1 - u) * 6; c.globalAlpha = u; c.fillStyle = '#24104f'; c.beginPath(); c.arc(cx + fly.res.x * R, cy - fly.res.y * R, 5 * S.d * s, 0, 7); c.fill(); c.globalAlpha = 1; } }
    if (S.left() > 0) { const x = cx + aim.x * R, y = cy - aim.y * R, k = st ? Math.min(1, (T - st.t0) / 700) : 0, r = (st ? 26 - k * 12 : 26) * S.d;
      c.strokeStyle = st ? '#e0454a' : 'rgba(36,16,79,.55)'; c.lineWidth = 3 * S.d; c.beginPath(); c.arc(x, y, r, 0, 7); c.moveTo(x - r * 1.5, y); c.lineTo(x - r * 0.4, y); c.moveTo(x + r * 0.4, y); c.lineTo(x + r * 1.5, y); c.moveTo(x, y - r * 1.5); c.lineTo(x, y - r * 0.4); c.moveTo(x, y + r * 0.4); c.lineTo(x, y + r * 1.5); c.stroke();
      const bw = W * 0.6, bx = (W - bw) / 2, by = H - 26 * S.d; c.fillStyle = 'rgba(20,18,40,.25)'; c.fillRect(bx, by, bw, 10 * S.d); c.fillStyle = k >= 1 ? '#2fe0a8' : '#ffd23f'; c.fillRect(bx, by, bw * k, 10 * S.d);
      if (!st) { c.fillStyle = '#24104f'; c.font = `800 ${16 * S.d}px sans-serif`; c.textAlign = 'center'; c.fillText('화면을 꾹 눌러 활 당기기', W / 2, 26 * S.d); } }
  });
};

R.bowl = g => {
  if (g.phase === 'intro' || g.phase === 'count') return spIntro(g, ...SP_TXT.bowl);
  if (g.phase === 'rev') return sideRev(g);
  const S = spShell(g, `<div class="kbtns one"><button id="go">🎳<small>꾹 누른 채 팔을 앞으로 휘두르고 떼기</small></button></div>`, '');
  let x0 = 0, a = 0, peak = 0, hold = false, roll = null, sw = null; const col = myCol(g);
  const setTip = () => { if (!spDone(S, g)) S.tip(S.touch ? '공을 좌우로 끌어 자리 잡고, 위로 휙 밀어 굴려요' : '공을 끌어 자리 잡고 · 휴대폰 기울기로 방향 · 버튼 꾹 누르고 팔 휘두르기'); }; setTip();
  if (S.touch) $('.spctl').hidden = true;
  const throwIt = v => { if (S.left() <= 0 || roll) return; sock.emit('sp', { x: x0, a, v }); roll = { t0: performance.now(), res: null, x0, a }; buzz(20); };
  SPres = res => { if (roll) roll.res = res; else roll = { t0: performance.now(), res, x0: res.x0, a: 0 };
    setTimeout(() => { S.hud(); buzz(res.pins === 10 ? WIN_B : res.pins >= 7 ? OK_B : NO_B); S.say(res.gut ? '거터…' : res.pins === 10 ? '스트라이크!' : res.pins + '핀', 1700); setTip(); }, 1500); };
  holdBtn(S, '#go', () => { if (S.left() <= 0 || roll) return; hold = true; peak = 0; MO.cb = (ac, rot) => { if (hold) peak = Math.max(peak, rot); }; },
    () => { if (!hold) return; hold = false; MO.cb = null; if (peak < 150) return S.say('팔을 앞으로 휘둘러 주세요'); throwIt(Math.min(1, Math.max(0, (peak - 100) / 600))); });
  const geo = () => { const W = S.W, H = S.H, L = Math.min(W * 0.62, H * 0.5), k = L / 1.2; return { W, H, L, k, cx: W / 2, py: H * 0.14, by: H * 0.84 }; };
  const PIN = [[0, 0], [-0.12, 1], [0.12, 1], [-0.24, 2], [0, 2], [0.24, 2], [-0.36, 3], [-0.12, 3], [0.12, 3], [0.36, 3]];
  S.cv.addEventListener('pointerdown', e => { if (S.left() <= 0 || roll) return; const p = S.pos(e); sw = { pts: [p], a: p, mode: null }; S.cv.setPointerCapture?.(e.pointerId); });
  S.cv.addEventListener('pointermove', e => { if (!sw) return; const p = S.pos(e), { k, cx } = geo(); sw.pts.push(p); if (sw.pts.length > 30) sw.pts.shift(); const dx = p.x - sw.a.x, dy = sw.a.y - p.y;
    if (!sw.mode && Math.hypot(dx, dy) > 12 * S.d) sw.mode = S.touch && dy > Math.abs(dx) * 1.2 ? 'throw' : 'move';
    if (sw.mode === 'move') x0 = Math.max(-0.55, Math.min(0.55, (p.x - cx) / k)); });
  S.cv.addEventListener('pointerup', e => { if (!sw) return; const s0 = sw; sw = null; if (s0.mode !== 'throw') return; const b = S.pos(e), r = swipe(s0.pts, b), dy = Math.max(1, s0.a.y - b.y);
    a = Math.max(-1, Math.min(1, (b.x - s0.a.x) / dy * 1.6)); if (r.power < 0.08) return S.say('위로 휙 밀어 주세요'); throwIt(Math.min(1, r.power * 1.3)); });
  S.loop(T => {
    if (!S.touch && tiltLive() && !hold && !roll) a += ((Math.max(-1, Math.min(1, (MO.gamma || 0) / 30))) - a) * 0.2;
    const { W, H, L, k, cx, py, by } = geo(), c = S.ctx; c.fillStyle = '#2a2140'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#5d5577'; c.fillRect(cx - L / 2 - 22 * S.d, 0, L + 44 * S.d, H); const gr = c.createLinearGradient(cx - L / 2, 0, cx + L / 2, 0); gr.addColorStop(0, '#d9a56a'); gr.addColorStop(0.5, '#f0c98f'); gr.addColorStop(1, '#d9a56a'); c.fillStyle = gr; c.fillRect(cx - L / 2, 0, L, H);
    c.fillStyle = 'rgba(120,70,30,.35)'; for (let i = 0; i < 7; i++) { const ax = cx + (i - 3) * L / 8, ay = H * 0.55 + Math.abs(i - 3) * 10 * S.d; c.beginPath(); c.moveTo(ax, ay - 12 * S.d); c.lineTo(ax - 6 * S.d, ay + 4 * S.d); c.lineTo(ax + 6 * S.d, ay + 4 * S.d); c.fill(); }
    const res = roll?.res, u = roll ? Math.min(1, (T - roll.t0) / 1400) : 0, fall = res && u >= 1 ? Math.min(1, (T - roll.t0 - 1400) / 400) : 0;
    PIN.forEach(([px, row], i) => { const down = res && (res.mask >> i) & 1, x = cx + px * k, y = py + row * 20 * S.d; if (down && fall >= 1) return; c.globalAlpha = down ? 1 - fall : 1; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(x + (down ? fall * 8 * S.d * Math.sign(px - (res.ix || 0) || 1) : 0), y, 7 * S.d, 9 * S.d, down ? fall * 1.2 : 0, 0, 7); c.fill(); c.fillStyle = '#e0454a'; c.fillRect(x - 6 * S.d, y - 2 * S.d, 12 * S.d, 3 * S.d); c.globalAlpha = 1; });
    let bx = cx + x0 * k, byy = by; if (roll) { const fx = cx + (res ? res.ix : roll.x0 + roll.a * 0.8) * k, sx = cx + (res ? res.x0 : roll.x0) * k, e2 = u * u; bx = sx + (fx - sx) * e2; byy = by + (py + 30 * S.d - by) * u; if (T - roll.t0 > 3200 && res) roll = null; }
    else if (S.left() > 0) { const tx = cx + Math.max(-0.75, Math.min(0.75, x0 + a * 0.8)) * k; c.setLineDash([8 * S.d, 8 * S.d]); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 3 * S.d; c.beginPath(); c.moveTo(bx, by); c.lineTo(tx, py + 40 * S.d); c.stroke(); c.setLineDash([]); }
    if (roll || S.left() > 0) { c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.arc(bx + 3 * S.d, byy + 4 * S.d, 15 * S.d, 0, 7); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(bx, byy, 15 * S.d, 0, 7); c.fill(); c.fillStyle = 'rgba(20,18,40,.6)'; for (const [dx, dy] of [[-4, -5], [3, -6], [0, 1]]) { c.beginPath(); c.arc(bx + dx * S.d, byy + dy * S.d, 2.2 * S.d, 0, 7); c.fill(); } }
  });
};

R.bat = g => {
  if (g.phase === 'intro' || g.phase === 'count') return spIntro(g, ...SP_TXT.bat);
  if (g.phase === 'rev') return sideRev(g);
  const S = spShell(g, `<div class="kbtns one"><button id="go">⚾<small>${moLive() && !useTouch() ? '휴대폰을 휘둘러도, 눌러도 돼요' : '공이 동그라미에 오면 누르기'}</small></button></div>`, '');
  let pk = null, swung = null, shown = null, asked = 0, hit = null;
  const tipTxt = () => `공이 동그라미에 딱 맞는 순간 ${S.touch ? '버튼(또는 화면)을 누르세요' : '휴대폰을 휘두르세요'}`;
  if (!spDone(S, g)) S.tip(tipTxt());
  const swing = () => { const G = P.game, p = G?.pitch; if (!p || p.k === swung || S.left() <= 0) return; const st = Date.now() + offset; if (st < p.at) return; swung = p.k; sock.emit('sp', { e: st - (p.at + p.fl) }); buzz(15); hit = { t0: performance.now(), res: null }; };
  SPres = res => { hit = { t0: hit?.t0 || performance.now(), res }; shown = performance.now(); S.hud(); const L = { hr: '홈런!!', '2b': '2루타!', '1b': '안타!', foul: '파울', k: '헛스윙…' }[res.res];
    buzz(res.res === 'hr' ? WIN_B : res.pts ? OK_B : NO_B); S.say(res.e == null ? '스트라이크! 휘두르지 않았어요' : L + (res.res !== 'hr' ? (res.e < 0 ? ' · 조금 빨랐어요' : ' · 조금 늦었어요') : ''), 1800); if (spDone(S, g)) return; };
  $('#go').addEventListener('pointerdown', e => { e.preventDefault(); swing(); }); S.cv.addEventListener('pointerdown', e => { e.preventDefault(); swing(); });
  MO.cb = (ac, rot) => { if (!S.touch && (rot > 320 || ac > 22)) swing(); };
  S.loop(T => {
    const G = P.game, p = G?.pitch, now2 = Date.now() + offset;
    if (S.left() > 0 && (!p || p.k === swung && shown && T - shown > 1700) && T - asked > 1500 && (!p || now2 > p.at + p.fl + 500)) { asked = T; sock.emit('pitch', {}); }
    if (p && p.k !== swung && now2 > p.at + p.fl + 450) { swung = p.k; sock.emit('sp', { e: null }); hit = { t0: performance.now(), res: null }; }
    const W = S.W, H = S.H, c = S.ctx, cx = W / 2, my = H * 0.3, hy = H * 0.8;
    const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#7cc6ff'); gr.addColorStop(0.22, '#bfe5ff'); gr.addColorStop(0.22, '#4fae55'); gr.addColorStop(1, '#3f8f47'); c.fillStyle = gr; c.fillRect(0, 0, W, H);
    c.fillStyle = '#c98b52'; c.beginPath(); c.ellipse(cx, my + 14 * S.d, W * 0.12, 10 * S.d, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(cx - W * 0.05, my); c.lineTo(cx - W * 0.38, hy + 30 * S.d); c.lineTo(cx + W * 0.38, hy + 30 * S.d); c.lineTo(cx + W * 0.05, my); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx - 22 * S.d, hy); c.lineTo(cx + 22 * S.d, hy); c.lineTo(cx + 22 * S.d, hy + 10 * S.d); c.lineTo(cx, hy + 22 * S.d); c.lineTo(cx - 22 * S.d, hy + 10 * S.d); c.fill();
    const live = p && p.k !== swung, u = live ? (now2 - p.at) / p.fl : -1, wind = live && u < 0;
    c.fillStyle = '#e8e8f0'; c.fillRect(cx - 7 * S.d, my - 34 * S.d, 14 * S.d, 26 * S.d); c.fillStyle = '#ffe0c2'; c.beginPath(); c.arc(cx, my - 42 * S.d, 8 * S.d, 0, 7); c.fill(); c.fillStyle = '#24104f'; c.fillRect(cx - 9 * S.d, my - 52 * S.d, 18 * S.d, 6 * S.d);
    if (wind) { const k = Math.max(0, Math.min(1, 1 + u * p.fl / 1400)); c.strokeStyle = '#e8e8f0'; c.lineWidth = 5 * S.d; c.beginPath(); c.moveTo(cx + 6 * S.d, my - 30 * S.d); c.lineTo(cx + 6 * S.d + Math.cos(-k * 3) * 16 * S.d, my - 30 * S.d + Math.sin(-k * 3) * 16 * S.d); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3 * S.d; c.beginPath(); c.arc(cx, hy - 14 * S.d, 20 * S.d, 0, 7); c.stroke();
    if (live && u >= 0 && u < 1.25) { const q = Math.min(1.25, u), y = my - 30 * S.d + (hy - 14 * S.d - (my - 30 * S.d)) * q ** 1.5, r = (3 + 17 * q ** 1.8) * S.d; c.fillStyle = '#fff'; c.beginPath(); c.arc(cx, y, r, 0, 7); c.fill(); c.strokeStyle = '#e0454a'; c.lineWidth = 1.5 * S.d; c.beginPath(); c.arc(cx - r * 0.5, y, r * 0.7, -0.9, 0.9); c.stroke();
      c.strokeStyle = 'rgba(255,210,63,.95)'; c.lineWidth = 4 * S.d; c.beginPath(); c.arc(cx, hy - 14 * S.d, 20 * S.d + Math.max(0, 1 - u) * 110 * S.d, 0, 7); c.stroke(); }
    if (hit?.res && hit.res.res !== 'k') { const t = (T - hit.t0) / 1000; if (t < 1.6) { const ang = (hit.res.ang || 0) * Math.PI / 180, d = Math.min(1, t / 1.4), far = hit.res.res === 'hr' ? 1.1 : hit.res.res === 'foul' ? 0.6 : 0.8;
      const x = cx + Math.sin(ang) * W * 0.6 * d * far, y = hy - 14 * S.d - (hy - H * 0.05) * d * far - Math.sin(d * Math.PI) * H * 0.15; c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, Math.max(2, 14 * (1 - d)) * S.d, 0, 7); c.fill(); } }
    if (!live && S.left() > 0 && !(hit && T - hit.t0 < 1500)) { c.fillStyle = '#fff'; c.font = `800 ${18 * S.d}px sans-serif`; c.textAlign = 'center'; c.fillText('투수가 준비 중…', cx, H * 0.55); }
    if (swung && hit && T - hit.t0 < 400) { const k2 = (T - hit.t0) / 400; c.strokeStyle = '#8b5a2b'; c.lineWidth = 9 * S.d; c.lineCap = 'round'; c.beginPath(); const a2 = -2.2 + k2 * 2.6; c.moveTo(cx + 40 * S.d, hy); c.lineTo(cx + 40 * S.d + Math.cos(a2) * 90 * S.d, hy + Math.sin(a2) * 90 * S.d); c.stroke(); c.lineCap = 'butt'; }
  });
};

// 방탈출: 내 쪽지 + 자물쇠 입력
R.escape = g => {
  if (g.phase === 'intro' || g.phase === 'count') return sideIntro(g, '방탈출 · ' + g.sc, g.phase === 'count' ? '곧 첫 번째 방이 열려요' : g.solo ? '쪽지를 모두 읽고 단서를 모아 자물쇠를 여세요!' : '팀원마다 휴대폰에 다른 쪽지가 떠요. 내 쪽지를 소리 내어 알려 주고, 모은 단서로 자물쇠를 여세요!');
  const sec = ms => `${Math.floor(ms / 60000)}분 ${String(Math.round(ms / 1000) % 60).padStart(2, '0')}초`;
  if (g.phase === 'rev') { const won = (g.win || []).includes(g.side); buzzOnce('escw', won ? WIN_B : OK_B);
    app.innerHTML = `<div class="res ${g.ms != null ? 'good' : 'none'}"><div class="em">${g.ms != null ? (won ? '🏆' : '🚪') : '🔒'}</div><div class="w">${g.ms != null ? `${g.place}등 탈출` : '탈출 실패'}</div><div class="ans">${sideName(g)} · ${g.ms != null ? sec(g.ms) : `자물쇠 ${g.k} / ${g.nl}개`}</div><p>${g.ms != null ? (won ? '가장 먼저 탈출했어요!' : g.solo ? '탈출 성공!' : '팀워크로 탈출 성공!') : '다음엔 꼭 탈출해요!'}</p></div>`; return; }
  if (g.ms != null) { buzzOnce('escf', WIN_B); app.innerHTML = `<div class="res good"><div class="em">🎉</div><div class="w">탈출 성공!</div><div class="ans">${sideName(g)} · ${g.rank}등 · ${sec(g.ms)}${g.pen ? ` (힌트 +${g.pen / 1000}초 포함)` : ''}</div><p>다른 ${g.solo ? '사람을' : '팀을'} 기다리는 중 · 큰 화면을 봐 주세요</p></div>`; return; }
  const old = $('#ei'), keep = old ? old.value : '', foc = document.activeElement === old;
  const fresh = g.wrong && Date.now() + offset - g.wrong.t < 6000;
  app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.sc)}</span><span class="pill" style="background:${sideCol(g)};color:#111">${sideName(g)} · 🔒 ${g.k + 1}/${g.nl}</span>${timerPill()}</div>
  <div class="card escroom"><div class="note">${g.k + 1}번째 방${g.last ? ` · 방금 ${esc(g.last.by || '')} 님이 "${esc(g.last.room)}" 열었어요` : ''}</div><div class="mid">${esc(g.room)}</div><p>${esc(g.story)}</p></div>
  <div class="clues">${(g.clues || []).map(c => `<div class="clue">📝 ${esc(c)}</div>`).join('')}</div>
  <p class="note" style="text-align:center;margin:0">${g.mem > 1 ? `우리 팀 ${g.mem}명이 쪽지를 나눠 가졌어요. 내 쪽지를 소리 내어 알려 주세요!` : '내 휴대폰에 쪽지가 모두 있어요'}</p>
  <form class="card" id="ef"><input id="ei" maxlength="20" autocomplete="off" autocapitalize="off" enterkeyhint="go" ${g.type === 'num' ? 'inputmode="numeric" pattern="[0-9]*"' : ''} placeholder="${g.type === 'num' ? '숫자 입력' : esc(g.fmt || '정답 입력')}" style="font-size:26px;text-align:center;letter-spacing:.12em"><button class="pri" style="min-height:56px;font-size:21px">🔓 자물쇠 열기</button>
  ${fresh ? `<p class="no wob" style="margin:0;text-align:center;font-weight:700">땡! ${esc(g.wrong.n)} 님이 "${esc(g.wrong.v)}" 입력</p>` : ''}</form>
  ${g.hint ? `<div class="expl">💡 힌트 · ${esc(g.hint)}</div>` : `<button class="ghost" id="eh" style="min-height:48px">💡 힌트 보기 (${g.solo ? '내' : '우리 팀'} 기록 +30초)</button>`}`;
  const i = $('#ei'); i.value = keep; if (foc) i.focus();
  $('#ef').onsubmit = e => { e.preventDefault(); const v = i.value.trim(); if (!v) return; buzz(15); sock.emit('esc', { k: g.k, v }); i.value = ''; };
  const h = $('#eh'); if (h) h.onclick = () => { if (h.dataset.sure) { sock.emit('esc', { hint: true }); h.disabled = true; } else { h.dataset.sure = 1; h.textContent = '한 번 더 누르면 힌트 공개 (+30초)'; } };
  if (fresh) buzzOnce('escw' + g.wrong.t, NO_B);
};
sock.on('escr', m => { if (m.ok) buzz(OK_B); else if (m.wait) toast('잠깐만요, 방금 틀려서 2초 뒤에 다시 입력할 수 있어요'); });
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
const stickS = ([x1, y1, x2, y2], cls = '') => { const h = x1 === x2 ? [x1, Math.min(y1, y2)] : [Math.max(x1, x2), y1]; return `<g class="mst ${cls}"><line class="w0" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><line class="w1" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><ellipse cx="${h[0]}" cy="${h[1]}" rx="${x1 === x2 ? 5.2 : 6.4}" ry="${x1 === x2 ? 6.4 : 5.2}"/></g>`; };
function eqPhone(st, sel, play, hi) {
  return `<svg class="eq" viewBox="-12 -14 412 130">${SLOTS.map((xy, i) => (st[i] === '1' ? stickS(xy, (sel === i ? 'sel' : '') + (hi && hi[i] ? ' hi' : '')) : play && sel >= 0 ? `<line class="slot" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>` : '')
    + (play ? `<line class="hit" data-s="${i}" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>` : '')).join('')}${stickS([95, 50, 135, 50])}${stickS([250, 40, 290, 40])}${stickS([250, 60, 290, 60])}</svg>`;
}
const GRID = (() => { const o = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = [60 * c + 8, 60 * r, 60 * c + 52, 60 * r]; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[12 + r * 4 + c] = [60 * c, 60 * r + 8, 60 * c, 60 * r + 52]; return o; })();
function gridPhone(st, sel, play, hi) {
  return `<svg class="eq grid" viewBox="-16 -16 212 212">${GRID.map((xy, i) => (st[i] === '1' ? stickS(xy, (sel === i ? 'sel' : '') + (hi && hi[i] ? ' hi' : '')) : `<line class="slot${play && sel >= 0 ? '' : ' faint'}" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>`)
    + (play ? `<line class="hit" data-s="${i}" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>` : '')).join('')}</svg>`;
}
R.match = g => {
  const shape = g.kind === 'shape', need = shape ? g.mn : 1, pic = (st, sel, play, hi) => shape ? gridPhone(st, sel, play, hi) : eqPhone(st, sel, play, hi);
  if (g.phase === 'intro') { app.innerHTML = waitCard('성냥개비 옮기기', '성냥개비를 눌러 집고, 빈 자리를 눌러 놓으세요. 정해진 개수만 옮겨요!'); return; }
  if (g.phase === 'rev') { const hi = g.sol ? [...g.sol].map((v, i) => v !== g.st[i]) : null; return puzRev(g, g.sol ? `<div class="note" style="margin-top:8px">정답 예시 · 노란색이 옮긴 성냥</div>${pic(g.sol, -1, false, hi)}` : ''); }
  if (g.place) { buzzOnce('match' + g.round, OK_B); app.innerHTML = puzDone(g, '정답!'); return; }
  let st = g.st, sel = -1, moved = false, cnt = 0;
  const draw = msg => {
    app.innerHTML = `<div class="gbar"><span class="gname">${esc(g.name)}</span><span class="pill">${g.round}/${g.rounds} · ${['', '쉬움', '보통', '어려움'][g.plv] || '보통'}</span>${timerPill()}</div>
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
  if (g.phase === 'won' && g.won) {
    buzzOnce('won' + g.di, WIN_B);
    app.innerHTML = `<div class="card center drawwin" style="flex:1"><div class="em">🎉</div><div class="big">당첨!</div><p class="mid">이 화면을 진행자에게 보여 주세요</p></div>`;
    const c = app.querySelector('.drawwin'); if (c.animate) for (let k = 0; k < 26; k++) { const i = document.createElement('i'); i.className = 'cf'; i.style.background = ['#ffd23f', '#ff4f7b', '#2fe0a8', '#38b6ff', '#fff'][k % 5]; c.append(i); const ang = Math.random() * Math.PI * 2, d = 120 + Math.random() * 160;
      i.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${Math.cos(ang) * d}px,${Math.sin(ang) * d + 80}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }], { duration: 1400 + Math.random() * 700, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' }); }
    return;
  }
  if (g.phase === 'spin') { app.innerHTML = `<div class="card center drawspin" style="flex:1"><div class="drum"><i></i><i></i><i></i></div><div class="mid">두근두근…</div><p class="mute" style="margin:0">내 이름이 불릴까요? 큰 화면을 봐 주세요</p></div>`; return; }
  if (g.phase === 'won') { app.innerHTML = `<div class="card center drawother" style="flex:1"><div class="note">이번 당첨자</div><div class="big">${esc(g.wname)}</div><p class="mid" style="font-size:22px">축하해 주세요! 👏</p><p class="mute" style="margin:0">다음 추첨을 기다려 주세요</p></div>`; return; }
  app.innerHTML = waitCard('경품 추첨', '진행자가 추첨을 시작하면 이 화면에서도 결과를 알려 드려요');
};
/* 화면 꺼짐 방지(지원 브라우저만) */
let wl = null; const keepAwake = async () => { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wl = await navigator.wakeLock.request('screen'); } catch (e) {} };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); if (!sock.connected) sock.connect(); } });
document.addEventListener('pointerdown', keepAwake, { once: true });
if (!sock.connected) app.innerHTML = `<div class="card center" style="flex:1"><div class="mid">연결 중…</div></div>`;
})();
