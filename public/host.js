(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TC = i => `var(--t${(i ?? 0) % 8})`;
const store = { get(k, d) { try { const v = localStorage.getItem('hpl_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('hpl_' + k, JSON.stringify(v)); } catch (e) {} } };
let S = null, players = [], packs = {}, offset = 0, view = 'main', sound = store.get('sound', true);

const CATS = [
  { k: ['운동회'], n: '운동회 10종목', i: '🏅', d: '휴대폰으로 당기고 던지고 외치는 팀 대항전', t: 0 },
  { k: ['퀴즈'], n: '넌센스 퀴즈', i: '🧠', d: '아재개그·말장난 문제. 문제 편집이나 AI로 바꿀 수 있어요', t: 4 },
  { k: ['투표', '무대'], n: '소통 · 투표', i: '💬', d: '모두의 생각을 모으고 무대를 띄우는 게임', t: 2 },
  { k: ['퍼즐'], n: '두뇌 퍼즐', i: '🧩', d: '같은 문제를 모두 함께, 먼저 푼 순서대로 득점', t: 5 },
  { k: ['액션'], n: '미니 액션', i: '⚡', d: '짧게 분위기를 띄우는 개인전', t: 1 }
];
// tm: [짧게, 보통, 길게] 초. 팀 대항(side): 팀 모드가 꺼져 있으면 청팀·홍팀으로 자동 반반
const GAMES = [
  { id: 'tug', k: '운동회', n: '파워 로프 배틀', d: '두 편으로 나뉘어 연타로 줄을 당기는 단체 줄다리기. 인원 차이는 1인당 연타 수로 보정.', tm: [15, 20, 30], side: 1 },
  { id: 'bak', k: '운동회', n: '하늘 박 터뜨리기', d: '휴대폰을 위로 쓸어 오재미를 던져 팀 게이지를 채워라. 100%가 되면 박이 터진다!', tm: [20, 35, 50], side: 1 },
  { id: 'run', k: '운동회', n: '스피드 터치 릴레이', d: '왼발·오른발을 번갈아 연타하는 100m 레이스. 결승선을 먼저 통과한 순서대로 메달.', tm: [20, 30, 45] },
  { id: 'ten', k: '운동회', n: '골든 타임 10.00', d: '3초 뒤 시계가 사라진다. 감으로 정확히 10.00초에 멈춰라. 3라운드, 팀 평균 오차로 팀전.' },
  { id: 'draw', k: '운동회', n: '럭키 넘버 드럼', d: '접속자 중 무작위 추첨. 드럼이 멈추면 당첨자 휴대폰에 알림이 뜬다.' },
  { id: 'flip', k: '운동회', n: '컬러 판 뒤집기 배틀', d: '큰 화면의 판을 휴대폰에서 눌러 우리 팀 색으로 뒤집기. 끝났을 때 가장 많은 칸을 가진 팀 승리.', tm: [25, 40, 60], side: 1 },
  { id: 'sync', k: '운동회', n: '팀 싱크 밸런스', d: '양자택일 5문제. 우리 팀 다수와 같은 답을 고르면 득점, 마음이 가장 잘 맞는 팀이 승리.', tm: [5, 7, 10], q: 1 },
  { id: 'math', k: '운동회', n: '스피드 암산 배틀', d: '덧셈·뺄셈·곱셈·나눗셈 4지선다 7문제. 빨리 맞힐수록 고득점, 연속 정답 보너스.', tm: [6, 10, 15], q: 1 },
  { id: 'shout', k: '운동회', n: '파워 사운드 함성 대결', d: '휴대폰 마이크에 함성을! 소리가 클수록 팀 에너지가 차오른다. 터치는 무효.', tm: [15, 25, 40], side: 1 },
  { id: 'rps', k: '운동회', n: '단체 가위바위보', d: '팀원 다수가 낸 손 모양이 우리 팀의 손. 모든 팀과 동시에 맞대결, 3라운드.', tm: [5, 7, 10], side: 1 },
  { id: 'quiz', k: '퀴즈', n: '스피드 퀴즈', d: '넌센스 4지선다 7문제. 빨리 맞힐수록 고득점, 연속 정답 보너스.', tm: [10, 15, 20], q: 1 },
  { id: 'ox', k: '퀴즈', n: 'OX 서바이벌', d: '넌센스 OX. 틀리면 탈락, 최후의 생존자를 가립니다. 패자부활 가능.', tm: [7, 10, 15], q: 1 },
  { id: 'cho', k: '퀴즈', n: '초성 퀴즈', d: '넌센스 질문의 답을 초성만 보고 입력. 먼저 맞힌 순서대로 득점.', tm: [15, 25, 35], q: 1 },
  { id: 'emo', k: '퀴즈', n: '이모지 퀴즈', d: '이모지만 보고 단어·속담 맞히기. 입력형.', tm: [15, 25, 35], q: 1 },
  { id: 'bal', k: '투표', n: '밸런스 투표', d: '실시간으로 갈리는 여론. 소수파에게 보너스 점수.', tm: [8, 12, 20], q: 1 },
  { id: 'liar', k: '무대', n: '라이어 찾기', d: '무대에 뽑힌 몇 명 중 한 명만 단어를 모른다. 객석이 투표로 찾기.' },
  { id: 'cube', k: '퍼즐', n: '큐브 맞추기', d: '3×3 판의 가로·세로 줄을 밀어서 큰 화면의 목표 무늬와 똑같이. 3라운드, 점점 어려워져요.', tm: [45, 60, 90] },
  { id: 'match', k: '퍼즐', n: '성냥개비 옮기기', d: '수식: 하나만 옮겨 맞는 식으로. 모양: 정해진 개수만 옮겨 정사각형 만들기. 3라운드, 먼저 푼 순서대로.', tm: [30, 45, 60] },
  { id: 'throw', k: '액션', n: '눈덩이 던지기', d: '휴대폰을 위로 쓸어 던져 과녁 명중. 바람을 읽어라. 3라운드.', tm: [10, 15, 20] },
  { id: 'react', k: '액션', n: '반응속도 대결', d: '초록불이 켜지는 순간 터치. 부정출발은 실격.' },
];
/* 큐브·성냥개비 그림 (참가자 화면과 같은 모양) */
const CUBEC = ['#ff4f7b', '#ffd23f', '#2fe0a8', '#38b6ff'];
const cubeGrid = (b, cls = '') => `<div class="cube ${cls}">${[...b].map(v => `<i style="background:${CUBEC[+v]}"></i>`).join('')}</div>`;
const SEGXY = { a: [10, 0, 50, 0], b: [58, 6, 58, 44], c: [58, 56, 58, 94], d: [10, 100, 50, 100], e: [2, 56, 2, 94], f: [2, 6, 2, 44], g: [10, 50, 50, 50] };
const EQX = [10, 160, 310];
function eqSlots() { const out = []; EQX.forEach((x0, k) => 'abcdefg'.split('').forEach((sg, j) => { const [x1, y1, x2, y2] = SEGXY[sg]; out[(k === 0 ? 0 : k === 1 ? 8 : 15) + j] = [x0 + x1, y1, x0 + x2, y2]; })); out[7] = [115, 30, 115, 70]; return out; }
const SLOTS = eqSlots();
const stick = ([x1, y1, x2, y2], cls = '') => `<g class="mst ${cls}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><circle cx="${x1}" cy="${y1}" r="5.5"/></g>`;
function eqSVG(st, hi) { // hi: 이 위치를 강조(정답 공개 때 옮긴 성냥)
  return `<svg class="eq" viewBox="-12 -14 412 130">${SLOTS.map((xy, i) => st[i] === '1' ? stick(xy, hi && hi[i] ? 'hi' : '') : (hi && hi[i] ? `<line class="ghost" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>` : '')).join('')}
  ${stick([95, 50, 135, 50])}${stick([250, 40, 290, 40])}${stick([250, 60, 290, 60])}</svg>`;
}
// 모양 만들기: 3x3 칸 격자의 성냥 자리 24개
const GRID = (() => { const o = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = [60 * c + 8, 60 * r, 60 * c + 52, 60 * r]; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o[12 + r * 4 + c] = [60 * c, 60 * r + 8, 60 * c, 60 * r + 52]; return o; })();
function gridSVG(st, hi) {
  return `<svg class="eq grid" viewBox="-16 -16 212 212">${GRID.map((xy, i) => st[i] === '1' ? stick(xy, hi && hi[i] ? 'hi' : '') : `<line class="ghost${hi && hi[i] ? '' : ' faint'}" x1="${xy[0]}" y1="${xy[1]}" x2="${xy[2]}" y2="${xy[3]}"/>`).join('')}</svg>`;
}
const matchTask = g => g.kind === 'shape' ? `성냥개비 <b style="color:var(--sun)">${g.mn}개</b>를 옮겨 정사각형 <b style="color:var(--sun)">${g.mk}개</b>를 만드세요` : `성냥개비 <b style="color:var(--sun)">한 개</b>만 옮겨 식을 맞게!`;
const matchPic = (g, st, hi) => g.kind === 'shape' ? gridSVG(st, hi) : eqSVG(st, hi);
const QIDS = ['quiz', 'ox', 'bal', 'cho', 'emo', 'math', 'sync'];
const HANDS = { R: '✊', S: '✌️', P: '🖐️' }, HN = { R: '바위', S: '가위', P: '보' };
const FMT = { quiz: '질문 | 보기1 | 보기2 | 보기3 | 보기4 | 정답번호', ox: '질문 | O 또는 X | 해설', bal: 'A 선택지 | B 선택지', cho: '정답 | 힌트', emo: '이모지 | 정답', liar: '# 카테고리, 다음 줄부터 단어' };

/* ---------- sound (audio.js) ---------- */
const { SFX } = window.AUD;
const sndLbl = () => { $('#bSnd').textContent = AUD.A.sound ? '효과음 켬' : '효과음 끔'; $('#bBgm').textContent = AUD.A.music ? '배경음악 켬' : '배경음악 끔'; };
sndLbl();
$('#bSnd').onclick = () => { AUD.setSound(!AUD.A.sound); sndLbl(); };
$('#bBgm').onclick = () => { AUD.setMusic(!AUD.A.music); sndLbl(); };
const PLAYING = ['go', 'q', 'vote', 'count', 'wait', 'spin'];
const musicFor = s => !s ? 'lobby' : s.game && PLAYING.includes(s.game.phase) ? 'game' : 'lobby';
// 게임 중 실시간 변화에 맞춘 효과음
function liveFx(a, b) {
  const x = a?.game, y = b.game; if (!x || !y || x.id !== y.id || y.phase !== 'go' && y.phase !== 'q') return;
  const sum = v => (v || []).reduce((s, n) => s + (+n || 0), 0);
  if (y.id === 'bak') { if (sum(y.hits) > sum(x.hits)) SFX.pop(); (y.pct || []).forEach((p, i) => { if (p >= 100 && (x.pct?.[i] || 0) < 100) { SFX.boom(); confetti(120); } }); }
  if (y.id === 'flip' && y.board !== x.board) SFX.blip();
  if (y.id === 'tug' && sum(y.pull) > sum(x.pull)) SFX.pull();
  if (y.id === 'run' && (y.finish || []).length > (x.finish || []).length) SFX.ding();
  if ((y.id === 'cube' || y.id === 'match') && (y.solved || 0) > (x.solved || 0)) SFX.ding();
  if ((y.id === 'cho' || y.id === 'emo') && (y.correct || 0) > (x.correct || 0)) SFX.ding();
  if (y.phase === 'q' && (y.answered || 0) > (x.answered || 0) && y.i === x.i) SFX.blip();
  if (y.id === 'rps' && (y.done || 0) > (x.done || 0)) SFX.blip();
  if (y.id === 'throw' && (y.thrown || 0) > (x.thrown || 0)) SFX.whoosh();
}
let tt; const toast = m => { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2400); };

/* ---------- confetti ---------- */
const fx = $('#fx'), fc = fx.getContext('2d'); let parts = [], fxOn = false; const COL = ['#ffd23f', '#ff4f7b', '#36d6ff', '#2fe0a8', '#ffffff', '#ff9a3d'];
function confetti(n) { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; fx.width = innerWidth; fx.height = innerHeight; for (let i = 0; i < n; i++) parts.push({ x: innerWidth / 2 + (Math.random() - .5) * innerWidth * .7, y: innerHeight * .3, vx: (Math.random() - .5) * 16, vy: -Math.random() * 16 - 4, r: Math.random() * 6 + 4, c: COL[i % 6], a: Math.random() * 6, l: 170 }); if (!fxOn) { fxOn = true; requestAnimationFrame(step); } }
function step() { fc.clearRect(0, 0, fx.width, fx.height); parts = parts.filter(p => p.l-- > 0 && p.y < fx.height + 20); for (const p of parts) { p.vy += .45; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += .2; fc.save(); fc.translate(p.x, p.y); fc.rotate(p.a); fc.fillStyle = p.c; fc.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); fc.restore(); } if (parts.length) requestAnimationFrame(step); else { fxOn = false; fc.clearRect(0, 0, fx.width, fx.height); } }

/* ---------- socket ---------- */
const sock = io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
let wakeT = setInterval(() => { const w = $('#wake'); if (w) w.textContent += ' ·'; }, 2000);
const send = (a, m = {}) => new Promise(res => sock.emit('host', { a, ...m }, r => { if (r?.err) toast(r.err); res(r); }));
sock.on('connect', () => {
  clearInterval(wakeT);
  const saved = store.get('host', null);
  if (S && saved) return sock.emit('host:resume', saved, r => { if (!r.ok) { S = null; startScreen(); } });
  startScreen();
});
sock.on('disconnect', () => toast('서버 연결이 끊겼어요. 자동으로 다시 연결합니다…'));
sock.on('h', s => { if (starting) return;
  offset = s.now - Date.now();
  if (s.players) { const before = players.filter(p => p.on).length; players = s.players; const nb = players.filter(p => p.n.startsWith('🤖봇')).length; $('#bBotX').hidden = !nb; $('#bBotX').textContent = `🤖 봇 ${nb}명 내보내기`; if (players.filter(p => p.on).length > before && S && !S.game) SFX.join(); }
  if (s.packs) packs = s.packs;
  const prev = S; S = s; try { sessionStorage.setItem('hpl_live', s.pin); } catch (e) {} onChange(prev, s); liveFx(prev, s); AUD.bgm(view === 'award' ? 'lobby' : musicFor(s)); render();
});
sock.on('ai', r => { stat(r.ok ? `완료! ${r.n}개가 준비됐어요. 아래에서 확인하고 고칠 수 있습니다.` : r.msg, !r.ok); if (r.ok) { packs[r.game] = r.text; if ($('#pGame').value === r.game) $('#pText').value = r.text; } $('#pAI').disabled = $('#pAIadd').disabled = false; });

function onChange(a, b) {
  const pa = a?.game?.phase, pb = b.game?.phase, ka = a?.game && a.game.id + a.game.i + (a.game.round || ''), kb = b.game && b.game.id + b.game.i + (b.game.round || '');
  if (pa === pb && ka === kb) return;
  if (pb === 'rev' || pb === 'end' || pb === 'won') { AUD.duck(pb === 'rev' ? 2 : 3.5); if (b.game.id === 'rps' && pb === 'rev') SFX.drum(); else if (pb === 'won' || pb === 'end') SFX.fan(); else SFX.reveal(); if (pb !== 'rev') confetti(160); }
  if (pb === 'go' || (pb === 'q' && ka !== kb)) SFX.go();
  if (pb === 'spin') slotStart(b.game);
  lastTick = -1;
}

/* ---------- timer ---------- */
let lastTick = -1;
function timerLoop() {
  const el = $('#tm');
  if (el && S?.game?.endsAt) {
    const total = +el.dataset.total || 1, left = Math.max(0, (S.game.endsAt - (Date.now() + offset)) / 1000), sec = Math.ceil(left);
    el.querySelector('span').textContent = sec; el.querySelector('#tmc').setAttribute('stroke-dashoffset', 238.8 * (1 - left / total));
    el.classList.toggle('warn', sec <= 5 && left > 0);
    if (sec !== lastTick) { if (sec <= 5 && sec > 0 && lastTick !== -1) SFX.tick(); if (sec === 0 && lastTick > 0) SFX.end(); lastTick = sec; }
  }
  requestAnimationFrame(timerLoop);
}
requestAnimationFrame(timerLoop);
const timer = total => `<div class="timer" id="tm" data-total="${total}"><svg viewBox="0 0 86 86"><circle cx="43" cy="43" r="38" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="3"/><circle id="tmc" cx="43" cy="43" r="38" fill="none" stroke="var(--sun)" stroke-width="3" stroke-linecap="round" stroke-dasharray="238.8"/></svg><span>-</span></div>`;

/* ---------- render ---------- */
const app = $('#app'); let lastHTML = '';
let starting = false;
function startScreen() {
  starting = true; for (const id of ['#bQR', '#bBoard', '#bAward']) $(id).hidden = true; AUD.bgm('lobby');
  const saved = store.get('host', null);
  // 같은 탭에서 새로고침(F5)했거나 서버가 잠깐 끊겼다 돌아온 경우: 묻지 않고 하던 방으로 바로 복귀
  let live = null; try { live = sessionStorage.getItem('hpl_live'); } catch (e) {}
  if (saved && live && live === String(saved.pin)) { app.innerHTML = `<div class="start"><div class="sbox"><h1>진행하던 방으로 돌아가는 중…</h1></div></div>`; sock.emit('host:resume', saved, x => { if (x?.ok) starting = false; else { try { sessionStorage.removeItem('hpl_live'); } catch (e) {} startScreen(); } }); return; }
  lastHTML = ''; $('#cnt').textContent = '방 없음';
  app.innerHTML = `<div class="start"><div class="sbox"><div class="eb">NEW ROOM</div><h1>방 만들기</h1><p class="mute">행사 이름을 넣고 방을 만들면 참가자용 QR이 생겨요.</p>
  <form id="cf"><input id="ct" maxlength="30" placeholder="행사 이름 (예: 2026 송년회)" autocomplete="off"><button class="pri" id="cGo">방 만들기</button></form></div>
  <div id="resume"></div></div>`;
  $('#ct').focus();
  $('#cf').onsubmit = e => { e.preventDefault(); $('#cGo').disabled = true; sock.emit('host:create', { title: $('#ct').value.trim() }, r => { starting = false; store.set('host', r); }); };
  if (saved) sock.emit('host:peek', saved, r => { if (!r?.ok) return; const box = $('#resume'); if (!box) return;
    box.innerHTML = `<button class="rbox" id="rGo"><span class="eb">이어서 하기</span><b>${esc(r.title || '이름 없는 방')}</b><span class="mute">참가자 ${r.count}명 · ${new Date(r.created).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 생성</span></button>`;
    $('#rGo').onclick = () => sock.emit('host:resume', saved, x => { if (x.ok) starting = false; if (!x.ok) { toast('이 방은 이미 종료되었어요'); box.innerHTML = ''; } }); });
}
const joinURL = () => `${location.origin}/?pin=${S.pin}`;
const mini = () => `<div class="mini" data-qr title="클릭하면 크게 보기"><img src="/qr.svg?pin=${S.pin}" alt="참여 QR"></div>`;
const RUNNERS = ['🏃', '🏃‍♀️', '🐇', '🐎', '🦖', '🐕', '🐆', '🦊', '🐧', '🦄', '🐢', '🦘'];
const hashN = t => [...String(t)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
// 큰 화면 애니메이션(달리기 캐릭터 들썩임, 하늘 박 흔들림)
function anim() {
  const t = Date.now() + offset;
  const bt = document.querySelector('.baktrack'); if (bt) bt.firstElementChild.style.left = (50 + Math.sin(2 * Math.PI * (t - +bt.dataset.t0) / 2600) * 36) + '%';
  document.querySelectorAll('.runner:not(.fin) .rc').forEach(e => { const k = t / 90 + +e.dataset.i * 1.7; e.style.transform = `scaleX(-1) translateY(${-Math.abs(Math.sin(k)) * 14}px) rotate(${Math.sin(k) * 8}deg)`; });
}
setInterval(anim, 30);
function render() {
  if (!S) return;
  for (const id of ['#bQR', '#bBoard', '#bAward']) $(id).hidden = false;
  $('#pinTop').textContent = S.pin; $('#cnt').textContent = `접속 ${S.on}명${S.locked ? ' · 마감' : ''}`;
  let h;
  if (view === 'board') h = board();
  else if (view === 'award') h = awardView();
  else if (!S.game) h = lobby();
  else h = stage(S.game);
  if (h !== lastHTML) { app.innerHTML = h; lastHTML = h; anim(); if (S.game?.id === 'draw' && S.game.phase === 'spin') slotBind(); }
}
function crowd() {
  const on = players.filter(p => p.on);
  if (!on.length) return `<p class="mute" style="font-size:20px">아직 아무도 없어요. 휴대폰 카메라로 QR을 찍으면 바로 들어옵니다.</p>`;
  if (S.teamMode) return `<div style="display:grid;grid-template-columns:repeat(${Math.min(4, S.teamCount)},minmax(0,1fr));gap:12px;width:100%">${S.teamNames.map((n, i) => { const m = on.filter(p => p.t === i); return `<div style="background:rgba(0,0,0,.2);border-radius:18px;padding:12px;border-top:8px solid ${TC(i)}"><h3 style="font-size:24px;color:${TC(i)}">${esc(n)} <small class="mute" style="font:700 15px 'IBM Plex Sans KR'">${m.length}명</small></h3><div class="crowd" style="min-height:0;margin-top:8px">${m.slice(0, 60).map(p => `<span class="chip" style="--c:${TC(i)};--fc:#111">${esc(p.n)}</span>`).join('')}${m.length > 60 ? `<span class="chip">+${m.length - 60}</span>` : ''}</div></div>`; }).join('')}</div>`;
  return `<div class="crowd">${on.slice(-150).map(p => `<span class="chip">${esc(p.n)}</span>`).join('')}${on.length > 150 ? `<span class="chip">외 ${on.length - 150}명</span>` : ''}</div>`;
}
function lobby() {
  return `<div class="lobby"><button class="join" data-qr title="클릭하면 크게 보기"><img src="/qr.svg?pin=${S.pin}" alt="참여용 QR 코드"><span class="zoom">⤢ 크게 보기</span></button>
  <div>${S.title ? `<div class="rtitle">${esc(S.title)}</div>` : ''}<div class="row" style="align-items:baseline;gap:16px"><div class="big-count">${S.on}명</div><h2 style="font-size:clamp(28px,3vw,44px)">입장 완료!</h2></div>${crowd()}</div></div>
  <div class="sect"><h2>게임 고르기</h2><span class="note">휴대폰이 컨트롤러가 됩니다. Space 또는 → 키로 다음 단계 진행.</span></div>
  ${CATS.map((c, ci) => { const gs = GAMES.filter(g => c.k.includes(g.k)); return `<div class="cat"><div class="cath" style="--c:var(--t${c.t})"><span class="ci">${c.i}</span><h3>${c.n}</h3><span class="cd">${c.d}</span><span class="cn">${gs.length}종목</span></div><div class="games">${gs.map(g => { const no = GAMES.indexOf(g) + 1; return `<button class="card" data-start="${g.id}" style="--c:var(--t${c.t})"><span class="k">${String(no).padStart(2, '0')}</span><h3>${g.n}</h3><p>${g.d}</p><span class="go">시작 →</span></button>`; }).join('')}</div></div>`; }).join('')}
  <div class="keys"><span><kbd>Space</kbd>/<kbd>→</kbd> 다음 단계</span><span><kbd>B</kbd> 점수판</span><span><kbd>F</kbd> 전체화면</span><span><kbd>Esc</kbd> 게임 종료</span></div>`;
}
function rankList(arr, fmt = x => x.s + '점') {
  return `<div class="list${(arr || []).length > 5 ? ' two' : ''}">${(arr || []).map((x, i) => `<div class="li" style="--c:${TC(x.team)}"><span class="r">${i + 1}</span>${S.teamMode && x.team != null ? '<span class="dot"></span>' : ''}<span>${esc(x.n)}</span><span class="s">${esc(fmt(x))}</span></div>`).join('') || '<p class="mute">기록이 없어요</p>'}</div>`;
}
function primary(g) {
  const p = g.phase, last = g.i + 1 >= g.n;
  const M = {
    q: { q: g.id === 'bal' || g.id === 'sync' ? '결과 공개' : '정답 공개', rev: last ? '게임 결과' : '다음 문제' },
    rps: { intro: '1라운드 시작', go: '라운드 마감', rev: g.last ? '최종 결과' : `${(g.round || 0) + 1}라운드 시작` },
    bak: { intro: '시작!', go: '경기 종료', rev: '게임 결과' },
    cube: { intro: '1라운드 시작', go: '라운드 마감', rev: g.last ? '최종 결과' : `${(g.round || 0) + 1}라운드 시작` },
    match: { intro: '1라운드 시작', go: '라운드 마감', rev: g.last ? '최종 결과' : `${(g.round || 0) + 1}라운드 시작` }, flip: { intro: '시작!', go: '경기 종료', rev: '게임 결과' }, shout: { intro: '시작!', go: '경기 종료', rev: '게임 결과' },
    liar: { show: '투표 시작', vote: '결과 공개', rev: '한 판 더' },
    run: { intro: '출발!', go: '경기 종료', rev: '게임 결과' }, tug: { intro: '시작!', go: '경기 종료', rev: '게임 결과' },
    throw: { intro: '1라운드 시작', go: '라운드 종료', rev: `${(g.round || 0) + 1}라운드 시작` },
    ten: { intro: '1라운드 시작', go: '라운드 마감', rev: g.last ? '최종 결과' : `${(g.round || 0) + 1}라운드 시작` },
    react: { intro: '1라운드 시작', rev: g.last ? '최종 결과' : `${(g.round || 0) + 1}라운드 시작` }
  };
  if (g.id === 'ox' && p === 'rev' && g.alive <= 1) return '최종 결과';
  if (g.id === 'draw') return p === 'spin' ? '' : '추첨!';
  const t = (QIDS.includes(g.id) ? M.q : M[g.id]) || {};
  return t[p] || '';
}
function stage(g) {
  let body = '', info = '', extra = '';
  const tm = g.endsAt && ['q', 'go', 'vote', 'count'].includes(g.phase) ? timer(g.dur || 15) : '';
  if (QIDS.includes(g.id) && g.phase !== 'end') info = `${g.i + 1} / ${g.n}`;
  const it = g.item || {};
  switch (g.id) {
    case 'quiz': case 'math': {
      const rv = g.phase === 'rev', d = g.dist || [];
      body = `<div class="q" style="font-size:clamp(26px,3.8vw,58px)">${esc(it.q)}</div><div class="choices">${(it.c || []).map((c, k) => `<div class="ch ${rv ? (k + 1 === it.a ? 'ok' : 'dim') : ''}" style="--c:${['var(--t0)', 'var(--t1)', 'var(--t2)', 'var(--t4)'][k]}"><i>${k + 1}</i>${esc(c)}${rv ? `<span class="cnt">${d[k] || 0}</span>` : ''}</div>`).join('')}</div>
      ${rv ? `<div class="row" style="justify-content:center">${(g.top || []).map((x, i) => `<span class="pill">${i + 1}. ${esc(x.n)} +${x.s}</span>`).join('')}</div>` : `<div class="stat"><div><b>${g.answered}</b><small>/ ${S.on}명 응답</small></div></div>`}`; break; }
    case 'ox': {
      const rv = g.phase === 'rev';
      body = `<div class="q">${esc(it.q)}</div><div class="ox"><div class="o ${rv && it.a !== 'O' ? 'dim' : ''}"><b>O</b>${rv ? `<span class="pill">${g.dist?.O || 0}명</span>` : ''}</div><div class="x ${rv && it.a !== 'X' ? 'dim' : ''}"><b>X</b>${rv ? `<span class="pill">${g.dist?.X || 0}명</span>` : ''}</div></div>
      ${rv && it.e ? `<div class="mute" style="font-size:22px">${esc(it.e)}</div>` : ''}<div class="stat"><div><b>${g.alive}</b><small>생존</small></div>${rv ? `<div><b style="color:var(--hot)">${g.out}</b><small>이번 탈락</small></div>` : `<div><b>${g.answered}</b><small>응답</small></div>`}</div>`;
      if (rv && g.canRevive) extra = `<button class="ghost" data-a="revive">패자부활 (방금 탈락자 복귀)</button>`; break; }
    case 'bal': {
      const live = g.phase === 'rev' ? g.dist : g.live || { A: 0, B: 0 }, t = (live.A + live.B) || 1, pa = Math.round(live.A / t * 100), rv = g.phase === 'rev';
      body = `<div class="bal"><div class="a"><div class="t">${esc(it.a)}</div>${rv ? `<div class="pct">${pa}%</div><span class="pill">${live.A}명</span>` : ''}</div><div class="b"><div class="t">${esc(it.b)}</div>${rv ? `<div class="pct">${100 - pa}%</div><span class="pill">${live.B}명</span>` : ''}</div><div class="vs">VS</div></div>
      ${rv ? `<p class="mute" style="font-size:20px;margin:0">${live.A === live.B ? '정확히 반반!' : '소수파에게 +100점 보너스'}</p>` : `<div class="stat"><div><b>${live.A + live.B}</b><small>명 투표 중 · 결과는 공개 때</small></div></div>`}`; break; }
    case 'sync': {
      const rv = g.phase === 'rev', d = g.dist || { A: 0, B: 0 }, t = (d.A + d.B) || 1, pa = Math.round(d.A / t * 100);
      body = `<div class="bal"><div class="a"><div class="t">${esc(it.a)}</div>${rv ? `<div class="pct">${pa}%</div>` : ''}</div><div class="b"><div class="t">${esc(it.b)}</div>${rv ? `<div class="pct">${100 - pa}%</div>` : ''}</div><div class="vs">VS</div></div>`;
      if (!rv) body += `<div class="stat"><div><b>${g.answered}</b><small>/ ${S.on}명 선택 · ${S.teamMode ? '우리 팀 다수와 같은 답을 고르세요' : '다수와 같은 답을 고르세요'}</small></div></div>`;
      else body += `<div class="sync">${(g.sync || []).map(x => `<div class="sy" style="--c:${TC(S.teamMode ? x.i : 1)}"><b>${S.teamMode ? esc(S.teamNames[x.i]) : '전체'}</b><div class="sb"><i style="width:${x.ratio}%"></i></div><span>싱크 ${x.ratio}% · ${x.maj ? (x.maj === 'A' ? 'A' : 'B') + ' 다수' : '반반'}</span></div>`).join('')}</div>`;
      break; }
    case 'rps': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = `<div class="q">단체 가위바위보</div><p class="mute" style="font-size:22px">${sideNote()} 휴대폰에서 가위·바위·보 중 하나를 고르면, 팀원 다수가 낸 손이 우리 팀의 손이 됩니다. 모든 팀과 동시에 붙어 이긴 팀 수만큼 승리! 3라운드.</p>`;
      else if (g.phase === 'go') body = `<div class="huge" style="font-size:clamp(70px,11vw,170px)">✊ ✌️ 🖐️</div><div class="q">가위바위보!</div><div class="stat"><div><b>${g.done}</b><small>/ ${S.on}명 냈어요</small></div></div>`;
      else { const rs = g.res || { hand: [], cnt: [], beat: [] };
        body = `<div class="sides">${g.sideNames.map((n, i) => { const c = rs.cnt[i] || { R: 0, P: 0, S: 0 }, h = rs.hand[i]; return `<div class="sd" style="--c:${TC(g.sideC[i])}"><h3>${esc(n)}</h3><div class="hand">${h ? HANDS[h] : '–'}</div><b>${h ? HN[h] : '안 냄'}</b><small>바위 ${c.R} · 가위 ${c.S} · 보 ${c.P}</small><span class="pill">이번 ${rs.beat[i] || 0}승 · 누적 ${g.wins[i]}승</span></div>`; }).join('')}</div>`; }
      break; }
    case 'bak': {
      if (g.phase === 'intro') body = `<div class="q">하늘 박 터뜨리기</div><p class="mute" style="font-size:22px">${sideNote()} 박이 좌우로 흔들려요. 박이 있는 쪽으로 오재미를 휙 던지세요. 방향이 어긋나거나 너무 약하거나 세면 빗나갑니다. 명중할 때마다 팀 게이지가 차고, 100%가 되면 박이 터져요!</p>`;
      else if (g.phase === 'count') body = countView(g) + sidePills(g);
      else body = (g.phase === 'go' ? `<div class="baktrack" data-t0="${g.t0 || 0}"><span>🎊</span></div>` : '') + `<div class="sides">${g.sideNames.map((n, i) => { const pc = g.pct?.[i] || 0; return `<div class="sd" style="--c:${TC(g.sideC[i])}"><div class="bak ${pc >= 100 ? 'open' : ''}"><i></i><i></i>${pc >= 100 ? '<span>축 승리!</span>' : ''}</div><div class="vg"><i style="height:${pc}%"></i><b>${pc}%</b></div><h3>${esc(n)}</h3><small>${g.sideN[i]}명 · 명중 ${g.hits?.[i] || 0}</small></div>`; }).join('')}</div>${winLine(g)}`;
      break; }
    case 'flip': {
      if (g.phase === 'intro') body = `<div class="q">컬러 판 뒤집기 배틀</div><p class="mute" style="font-size:22px">${sideNote()} 휴대폰에 이 판이 그대로 나옵니다. 다른 팀 색 칸을 눌러 우리 팀 색으로 뒤집으세요. 끝났을 때 칸이 가장 많은 팀 승리!</p>`;
      else if (g.phase === 'count') body = countView(g) + sidePills(g);
      else body = `<div class="fgrid" style="grid-template-columns:repeat(${g.cols},1fr)">${[...(g.board || '')].map(v => `<i style="background:${TC(g.sideC[+v])}"></i>`).join('')}</div><div class="row" style="justify-content:center">${g.sideNames.map((n, i) => `<span class="pill" style="font-size:22px;background:${TC(g.sideC[i])};color:#111">${esc(n)} ${g.cnt?.[i] || 0}칸</span>`).join('')}</div>${winLine(g)}`;
      break; }
    case 'shout': {
      if (g.phase === 'intro') body = `<div class="q">파워 사운드 함성 대결</div><p class="mute" style="font-size:22px">${sideNote()} 휴대폰에서 마이크를 허용하고 함성을 지르세요! 소리가 클수록 팀 에너지가 차오릅니다. 터치는 점수가 없어요. 인원 수로 나눠 공정하게 계산합니다.</p>`;
      else if (g.phase === 'count') body = countView(g) + sidePills(g);
      else { const mx = Math.max(100, ...(g.pow || [0])); body = `<div class="sides">${g.sideNames.map((n, i) => { const v = g.pow?.[i] || 0; return `<div class="sd" style="--c:${TC(g.sideC[i])}"><div class="vg tall"><i style="height:${v / mx * 100}%"></i><b>${v}</b></div><h3>${esc(n)}</h3><small>${g.sideN[i]}명</small></div>`; }).join('')}</div>${g.phase === 'go' ? '<div class="q">더 크게!!</div>' : winLine(g)}`; }
      break; }
    case 'cube': case 'match': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = g.id === 'cube' ? `<div class="q">큐브 맞추기</div><p class="mute" style="font-size:22px">휴대폰의 3×3 판에서 ▶ 버튼은 가로줄을, ▼ 버튼은 세로줄을 한 칸씩 밀어요. 큰 화면의 목표 무늬와 똑같이 만들면 끝! 먼저 맞춘 순서대로 점수, 3라운드.</p>${cubeGrid('012312030', 'mid')}`
        : `<div class="q">성냥개비 옮기기</div><p class="mute" style="font-size:22px">휴대폰에서 성냥개비를 눌러 집고, 빈 자리를 눌러 옮겨 놓으세요. <b>수식</b>: 한 개만 옮겨 맞는 식 만들기. <b>모양</b>: 정해진 개수만 옮겨 정사각형 개수 맞추기. 먼저 푼 순서대로 점수, 3라운드.</p>`;
      else if (g.phase === 'go') body = (g.id === 'cube' ? `<div class="mute" style="font-size:22px">목표 무늬</div>${cubeGrid(g.target || '', 'big')}` : `<div class="mute" style="font-size:26px">${matchTask(g)}</div>${g.kind === 'shape' ? `<p class="mute" style="margin:0;font-size:18px">지금 정사각형 ${g.mk0}개 · 남는 성냥 없이 모두 정사각형의 변이 되어야 해요</p>` : ''}${matchPic(g, g.st || '')}`)
        + `<div class="stat"><div><b>${g.solved}</b><small>/ ${S.on}명 성공</small></div></div><div class="row" style="justify-content:center">${(g.firsts || []).map((n, i) => `<span class="pill" style="${i < 3 ? 'background:var(--sun);color:#111' : ''}">${i + 1}. ${esc(n)}</span>`).join('')}</div>`;
      else { let ans = ''; if (g.id === 'match' && g.sol) { const hi = [...g.sol].map((v, i) => v !== g.st[i]); ans = `<div class="mute" style="font-size:22px">정답 예시 · 노란색이 옮긴 성냥</div>${matchPic(g, g.sol, hi)}`; } else if (g.id === 'cube') ans = cubeGrid(g.target || '', 'mid');
        body = `<div class="q" style="font-size:clamp(26px,3vw,44px)">${g.round}라운드 · ${g.solved}명 성공</div>${ans}${rankList(g.top, x => (x.ms / 1000).toFixed(1) + '초')}`; }
      break; }
    case 'cho': case 'emo': {
      const rv = g.phase === 'rev';
      body = `${g.id === 'cho' ? `<div class="huge">${esc(g.cho)}</div>${it.h ? `<div class="mute" style="font-size:24px">힌트: ${esc(it.h)}</div>` : ''}` : `<div class="emo">${esc(it.e)}</div>`}
      ${rv ? `<div class="ans" style="font-size:clamp(34px,5vw,80px)">${esc(it.a)}</div>` : ''}
      <div class="stat"><div><b>${g.correct}</b><small>명 정답</small></div><div><b>${g.answered}</b><small>명 도전</small></div></div>
      <div class="row" style="justify-content:center">${(g.firsts || []).map((n, i) => `<span class="pill">${i + 1}. ${esc(n)}</span>`).join('')}</div>`; break; }
    case 'liar': {
      if (g.phase === 'setup') body = `<div class="q">무대로 ${g.stageN}명을 무작위로 부릅니다</div><p class="mute" style="font-size:20px">뽑힌 사람의 휴대폰에만 제시어가 뜨고, 한 명은 라이어가 됩니다. 카테고리를 고르세요.</p><div class="row" style="justify-content:center">${g.cats.map((c, i) => `<button class="pri" data-liar="${i}" style="min-height:64px;font-size:22px">${esc(c)}</button>`).join('')}</div>`;
      else {
        const names = `<div class="row" style="justify-content:center">${(g.stage || []).map(p => `<span class="chip" style="font-size:clamp(20px,2.4vw,32px);padding:10px 22px;--c:${g.phase === 'rev' && p.id === g.liarId ? 'var(--hot)' : 'rgba(255,255,255,.14)'}">${esc(p.n)}${g.phase === 'rev' ? ` · ${g.tally?.[p.id] || 0}표` : ''}</span>`).join('')}</div>`;
        if (g.phase === 'show') body = `<div class="mute" style="font-size:22px">카테고리</div><div class="q">${esc(g.cat)}</div>${names}<p class="mute" style="font-size:20px">무대 위 사람들은 한 명씩 제시어를 한 마디로 설명하세요. 객석은 라이어를 찾으세요.</p>`;
        if (g.phase === 'vote') body = `<div class="q">라이어는 누구?</div>${names}<div class="stat"><div><b>${g.votes}</b><small>표 도착</small></div></div>`;
        if (g.phase === 'rev') body = `<div class="mute" style="font-size:22px">라이어는</div><div class="huge" style="font-size:clamp(60px,9vw,140px)">${esc(g.liar)}</div><div class="mute" style="font-size:22px">제시어</div><div class="ans" style="font-size:clamp(30px,4vw,60px)">${esc(g.word)}</div>${names}<div class="q" style="font-size:clamp(26px,3vw,44px)">${g.caught ? '라이어 검거! 시민 승리' : '라이어 승리!'}</div>`;
      } break; }
    case 'run': {
      if (g.phase === 'intro') body = `<div class="q">100m 달리기</div><p class="mute" style="font-size:22px">휴대폰의 왼발, 오른발 버튼을 번갈아 빠르게 누르세요. 같은 발만 누르면 앞으로 안 갑니다. 먼저 100m 결승선을 통과한 순서대로 메달!</p>`;
      else if (g.phase === 'count') body = countView(g);
      else {
        const lanes = S.teamMode && g.tp ? g.tp.map(t => ({ n: S.teamNames[t.i] + ' 팀', v: t.v, team: t.i, tm: 1 })) : [];
        const all = lanes.concat((g.top || []).slice().sort((a, b) => a.n < b.n ? -1 : 1));
        body = `<div class="track">${all.map((x, i) => { const pc = Math.min(100, x.v / g.goal * 100), done = pc >= 100; return `<div class="tl" style="--c:${TC(x.team)}"><span class="ln">${i + 1}</span><div class="runner${done ? ' fin' : ''}" style="left:${(pc * 0.78).toFixed(1)}%"><span class="rc" data-i="${i}">${x.tm ? '🚩' : RUNNERS[hashN(x.n) % RUNNERS.length]}</span><b>${esc(x.n)}</b></div>${done ? '' : `<span class="m">${Math.round(pc)}m</span>`}</div>`; }).join('')}<div class="finish"></div></div>
        <div class="row" style="justify-content:center">${(g.finish || []).map((n, i) => `<span class="pill" style="background:${i < 3 ? 'var(--sun);color:#111' : ''}">${i + 1}등 ${esc(n)}</span>`).join('')}</div>
        ${g.phase === 'rev' && g.winTeam != null && S.teamMode ? `<div class="q">${esc(S.teamNames[g.winTeam])} 팀 승리!</div>` : ''}`;
      } break; }
    case 'tug': {
      if (g.phase === 'intro') body = `<div class="q">단체 줄다리기</div><p class="mute" style="font-size:22px">${S.teamMode && S.teamCount === 2 ? '두 팀이 그대로 맞붙습니다.' : '참가자를 청팀과 홍팀으로 반씩 나눕니다.'} 휴대폰의 당겨! 버튼을 연타하세요. 1인당 연타 수로 계산해 인원 차이는 공정하게 보정합니다.</p>`;
      else if (g.phase === 'count') body = countView(g) + `<div class="row">${(g.sideNames || []).map((n, i) => `<span class="pill" style="font-size:24px;background:${i ? 'var(--hot)' : 'var(--sky)'}">${esc(n)} ${g.sideN?.[i] || 0}명</span>`).join('')}</div>`;
      else { const pos = Math.max(-70, Math.min(70, g.pos || 0)), left = 50 - pos / 70 * 40;
        body = `<div class="row" style="width:100%;max-width:1200px;justify-content:space-between"><span class="disp" style="font-size:clamp(28px,4vw,56px);color:var(--sky)">${esc(g.sideNames[0])}</span><span class="disp" style="font-size:clamp(28px,4vw,56px);color:var(--hot)">${esc(g.sideNames[1])}</span></div>
        <div class="rope"><div class="zone" style="left:10%"></div><div class="zone" style="left:90%"></div><div class="mid"></div><div class="line"></div><div class="flag" style="left:${left}%"></div></div>
        <div class="row" style="width:100%;max-width:1200px;justify-content:space-between"><span class="pill">${g.sideN[0]}명 · ${g.pull?.[0] || 0}회</span><span class="pill">${g.sideN[1]}명 · ${g.pull?.[1] || 0}회</span></div>
        ${g.phase === 'rev' ? `<div class="q">${g.win < 0 ? '무승부!' : esc(g.sideNames[g.win]) + ' 승리!'}</div>` : ''}`; }
      break; }
    case 'throw': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = `<div class="q">눈덩이 던지기</div><p class="mute" style="font-size:22px">휴대폰의 눈덩이를 위로 휙 쓸어 올리세요. 빠르게 쓸수록 멀리 날아가요. 라운드마다 과녁 거리와 바람이 바뀌니 이 화면을 잘 보세요! 라운드마다 한 번, 3라운드.</p>`;
      else { const w = g.wind || 0;
        body = `<div class="row" style="justify-content:center"><span class="pill" style="font-size:20px">바람 ${w === 0 ? '없음' : (w > 0 ? '→ 오른쪽 ' : '← 왼쪽 ') + Math.abs(w * 10).toFixed(0)}</span><span class="pill" style="font-size:20px;background:var(--sun);color:#24104f">과녁 ${g.far || 70}m</span><span class="pill" style="font-size:20px">${g.thrown}명 던짐</span></div>
        <svg class="field" viewBox="-100 -12 200 120" preserveAspectRatio="xMidYMid meet"><g transform="translate(0,105) scale(1,-1)"><line x1="-100" y1="0" x2="100" y2="0" stroke="#24104f" stroke-width=".6" stroke-dasharray="2 2"/>${[22, 16, 10, 4.5].map((r, i) => `<circle cx="0" cy="${g.far || 70}" r="${r}" fill="${['#ffffff', '#c4574a', '#ffffff', '#c4574a'][i]}" stroke="#24104f" stroke-width=".4"/>`).join('')}<circle cx="0" cy="${g.far || 70}" r="1.8" fill="#d9b77e"/>
        ${(g.throws || []).map(t => `<g class="ball"><circle cx="${t.x}" cy="${Math.min(112, t.y)}" r="2.6" fill="#fff" stroke="${S.teamMode ? ['#c4574a', '#e0a800', '#1fae84', '#e04fb4', '#1f8fd6', '#8a5cff', '#e07a1f', '#8aa31a'][t.team % 8] : '#24104f'}" stroke-width=".8"/></g>`).join('')}</g>
        ${(g.throws || []).slice(-8).map(t => `<text x="${t.x + 3}" y="${105 - Math.min(112, t.y) + 1}">${esc(t.n)} ${t.s}</text>`).join('')}</svg>
        ${g.phase !== 'go' ? `<div class="row" style="justify-content:center">${(g.top || []).map((x, i) => `<span class="pill">${i + 1}. ${esc(x.n)} ${x.s}점</span>`).join('')}</div>` : ''}`; }
      break; }
    case 'ten': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = `<div class="q">10초 맞추기</div><p class="mute" style="font-size:22px">시작 신호와 함께 휴대폰 시계가 돌아갑니다. 3초 뒤 시계가 사라지면 속으로 세다가 정확히 10초에 멈춤! 오차 0.05초 이내면 퍼펙트 보너스 +500.${S.teamMode ? ' 팀 평균 오차가 가장 작은 팀이 승리합니다.' : ''}</p>`;
      else if (g.phase === 'go') body = `<div class="huge" id="tenclk">0.00</div><div class="stat"><div><b>${g.done}</b><small>/ ${S.on}명 멈춤</small></div></div>`;
      else body = `<div class="q" style="font-size:clamp(26px,3vw,44px)">${g.round}라운드 · 10초에 가장 가까운 사람${g.perfect ? ` · 퍼펙트 ${g.perfect}명!` : ''}</div>
        ${g.teams ? `<div class="row" style="justify-content:center">${g.teams.map((t, i) => `<span class="pill" style="font-size:20px;background:${TC(t.i)};color:#111">${i + 1}위 ${esc(S.teamNames[t.i])} 평균 오차 ${(t.avg / 1000).toFixed(2)}초</span>`).join('')}</div>` : ''}
        ${rankList(g.top, x => (x.ms / 1000).toFixed(2) + '초')}`;
      break; }
    case 'react': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = `<div class="q">반응속도 대결</div><p class="mute" style="font-size:22px">휴대폰 화면이 빨간색일 때 기다리다가, 초록색으로 바뀌는 순간 터치! 미리 누르면 그 라운드는 실격입니다.</p>`;
      else if (g.phase === 'wait') body = `<div class="react" style="background:var(--hot)">기다려…</div>`;
      else if (g.phase === 'go') body = `<div class="react" style="background:var(--mint);color:#062">지금!</div><div class="stat"><div><b>${g.done}</b><small>명 터치</small></div><div><b style="color:var(--hot)">${g.fouls}</b><small>부정출발</small></div></div>`;
      else body = `<div class="q" style="font-size:clamp(26px,3vw,44px)">${g.round}라운드 기록</div>${rankList(g.top, x => x.ms + 'ms')}`;
      break; }
    case 'draw': {
      if (g.phase === 'ready') body = `<div class="q">경품 추첨</div><div class="stat"><div><b>${g.pool}</b><small>명 대상</small></div></div>`;
      else if (g.phase === 'spin') body = `<div class="mute" style="font-size:24px">두구두구…</div><div class="slot" id="slot">${esc(g.names?.[0] || '')}</div>`;
      else body = `<div class="mute" style="font-size:24px">당첨!</div><div class="slot">${esc(g.wname)}</div><p class="mute" style="font-size:20px">당첨자 휴대폰에 알림이 떴어요. 화면을 보여 주세요!</p>`;
      extra = `<button class="ghost" data-a="drawex">이미 당첨된 사람 제외: ${g.exclude ? '켬' : '끔'}</button>`; break; }
  }
  if (g.phase === 'end' && g.id === 'sync' && g.syncRank) {
    info = '';
    body = `<div class="q">팀 싱크 밸런스 결과</div><div class="sync">${g.syncRank.map((x, k) => `<div class="sy" style="--c:${TC(S.teamMode ? x.i : 1)}"><b>${k + 1}위 ${S.teamMode ? esc(S.teamNames[x.i]) : '전체'}</b><div class="sb"><i style="width:${x.v}%"></i></div><span>평균 싱크 ${x.v}%</span></div>`).join('')}</div>${S.teamMode ? '<p class="mute" style="font-size:20px">1위 팀 전원 +300점</p>' : ''}${rankList(g.rank, x => '+' + x.s)}`;
  } else if (g.phase === 'end') {
    info = '';
    body = `<div class="q">${esc(g.name)} 결과</div>${g.sideRank ? '<p class="mute" style="font-size:20px">팀 순위 · 이긴 팀 전원 +300점</p>' : ''}${g.id === 'ox' ? `<div class="stat"><div><b>${g.alive}</b><small>명 최후 생존 · 각 +500점</small></div></div><div class="row" style="justify-content:center;max-width:1100px">${(g.survivors || []).map(n => `<span class="chip">${esc(n)}</span>`).join('')}</div>` : ''}${rankList(g.rank, x => typeof x.s === 'number' ? '+' + x.s : x.s)}`;
  }
  const pr = primary(g);
  return `<section style="display:flex;flex-direction:column;flex:1"><div class="bar"><button class="ghost" data-a="end">← 게임 목록</button><h2>${esc(g.name)}</h2>${info ? `<span class="pill">${info}</span>` : ''}${tm}</div>
  <div class="screen">${body}${mini()}</div>
  <div class="ctrl">${extra}${pr ? `<button class="pri go" data-a="next">${pr} <small style="opacity:.6">(Space)</small></button>` : ''}${g.phase === 'end' ? `<button class="pri go" data-a="end">게임 목록으로</button><button class="ghost" data-a="board">전체 점수판</button>` : ''}</div></section>`;
}
let tenStart = 0, tenKey = '';
setInterval(() => { const c = $('#tenclk'); if (!c || S?.game?.id !== 'ten') return; const k = S.game.round; if (k !== tenKey) { tenKey = k; tenStart = Date.now(); } const t = (Date.now() - tenStart) / 1000; c.textContent = t < 3 ? t.toFixed(2) : '?.??'; }, 50);
const countView = g => `<div class="huge" id="cd">3</div>`;
const sideNote = () => S.teamMode ? `${S.teamCount}팀이 그대로 겨룹니다.` : '참가자를 청팀과 홍팀으로 반씩 나눕니다.';
const sidePills = g => `<div class="row" style="justify-content:center">${(g.sideNames || []).map((n, i) => `<span class="pill" style="font-size:24px;background:${TC(g.sideC[i])};color:#111">${esc(n)} ${g.sideN?.[i] || 0}명</span>`).join('')}</div>`;
const winLine = g => g.phase === 'rev' && g.win ? `<div class="q">${g.win.length ? g.win.map(i => esc(g.sideNames[i])).join(' · ') + ' 승리!' : '무승부!'}</div>` : '';
let cdLast = 0; setInterval(() => { const c = $('#cd'); if (!(c && S?.game?.endsAt)) { cdLast = 0; return; } const n = Math.max(1, Math.ceil((S.game.endsAt - (Date.now() + offset)) / 1000)); c.textContent = n; if (n !== cdLast) { cdLast = n; SFX.count(n); } }, 100);

/* slot machine for draw */
let slotT = null;
function slotStart() { clearTimeout(slotT); }
function slotBind() {
  const g = S.game, names = g.names?.length ? g.names : ['?']; let i = 0, delay = 40; const end = g.endsAt - offset;
  const tick = () => { const el = $('#slot'); if (!el || S.game?.phase !== 'spin') return; i = (i + 1) % names.length; el.textContent = names[i]; SFX.roll(); const left = end - Date.now(); delay = left < 1500 ? 180 : left < 3000 ? 90 : 45; if (left > 200) slotT = setTimeout(tick, delay); };
  tick();
}

function board() {
  const top = players.slice().sort((a, b) => b.s - a.s).slice(0, 10);
  const teams = S.teams ? S.teams.slice().sort((a, b) => b.s - a.s) : null;
  return `<section style="display:flex;flex-direction:column;flex:1"><div class="bar"><button class="ghost" data-a="back">← 돌아가기</button><h2>점수판</h2><span class="pill">이름을 누르면 내보내기</span></div><div class="screen" style="justify-content:flex-start">
  ${teams ? `<div class="row" style="justify-content:center">${teams.map((t, i) => `<div class="pill" style="font-size:22px;background:${TC(t.i)};color:#111">${i + 1}위 ${esc(t.n)} ${t.s}점 · ${t.m}명</div>`).join('')}</div>` : ''}
  <div class="list">${top.map((p, i) => `<button class="li" data-kick="${esc(p.id)}" data-name="${esc(p.n)}" style="--c:${TC(p.t)};text-align:left"><span class="r">${i + 1}</span>${S.teamMode ? '<span class="dot"></span>' : ''}<span>${esc(p.n)}</span><span class="s">${p.s}점</span></button>`).join('') || '<p class="mute">아직 참가자가 없어요</p>'}</div>
  <p class="note">전체 ${players.length}명 · 접속 중 ${S.on}명</p></div></section>`;
}
function awardView() {
  const r = players.slice().sort((a, b) => b.s - a.s), ord = [r[1], r[0], r[2]].filter(Boolean), h = ['100%', '72%', '52%'];
  const teams = S.teams ? S.teams.slice().sort((a, b) => b.s - a.s) : null;
  return `<section style="display:flex;flex-direction:column;flex:1"><div class="bar"><button class="ghost" data-a="back">← 돌아가기</button><h2>오늘의 시상식</h2></div><div class="screen">
  ${teams ? `<div class="q">우승 ${esc(teams[0].n)} 팀!</div>` : `<div class="q">${r[0] ? esc(r[0].n) + ' 우승!' : ''}</div>`}
  <div class="podium">${ord.map(p => { const k = r.indexOf(p); return `<div class="pd" style="--c:${k === 0 ? 'var(--sun)' : k === 1 ? '#d7d3cc' : 'var(--t6)'}"><div class="tn">${esc(p.n)}</div><div class="ts">${p.s}점</div><div class="blk" style="height:${h[k]};animation-delay:${(2 - k) * .5}s">${k + 1}</div></div>`; }).join('')}</div>
  ${teams ? `<div class="row" style="justify-content:center">${teams.map((t, i) => `<span class="pill" style="font-size:20px">${i + 1}위 ${esc(t.n)} ${t.s}점</span>`).join('')}</div>` : ''}
  </div><div class="ctrl"><button class="pri" data-a="cele">축하 한 번 더</button></div></section>`;
}

/* ---------- 게임 시작 전 설정: 규칙 + 시간 고르기 ---------- */
const dS = document.createElement('dialog'); dS.id = 'dSetup'; document.body.append(dS);
function setup(id) {
  const g = GAMES.find(x => x.id === id), no = GAMES.indexOf(g) + 1, c = CATS.find(c => c.k.includes(g.k)); let pick = 1;
  const tmTxt = g.q ? '문제당' : (['rps', 'cube', 'match', 'throw'].includes(id) ? '라운드당' : '경기 시간');
  dS.innerHTML = `<form method="dialog" class="setup" style="--c:var(--t${c.t})"><div class="sh"><span class="k">${String(no).padStart(2, '0')}</span><span class="mute">${c.n}</span></div><h2>${esc(g.n)}</h2><p class="rule">${esc(g.d)}</p>
  ${g.side ? `<p class="note">${S?.teamMode && (id !== 'tug' || S.teamCount === 2) ? `팀 모드 켜짐: ${S.teamCount}팀 대항전` : '팀 모드 꺼짐: 청팀·홍팀으로 자동 반반 (설정 > 팀 설정에서 바꿀 수 있어요)'}</p>` : ''}
  ${g.q && id !== 'sync' ? '<p class="note">한 판 7문제 · 문제 목록에서 매번 무작위로 뽑아요</p>' : ''}
  ${id === 'match' ? `<div class="tmsel kind"><span class="mute">문제 종류</span>${[['mix', '섞어서', '수식+모양'], ['eq', '수식', '식 맞추기'], ['shape', '모양', '정사각형 만들기']].map(([k, t, d], i) => `<button type="button" data-kind="${k}" class="${i ? '' : 'on'}">${t}<small>${d}</small></button>`).join('')}</div>` : ''}
  ${g.tm ? `<div class="tmsel"><span class="mute">${tmTxt}</span>${['짧게', '보통', '길게'].map((t, k) => `<button type="button" data-tm="${k}" class="${k === 1 ? 'on' : ''}">${t}<small>${g.tm[k]}초</small></button>`).join('')}</div>` : ''}
  <div class="row" style="justify-content:flex-end;gap:10px;margin-top:6px"><button type="button" class="ghost" data-x>취소</button><button class="pri" value="go" style="min-height:58px;font-size:22px;padding:0 34px">게임 시작</button></div></form>`;
  let kind = 'mix'; dS.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { kind = b.dataset.kind; dS.querySelectorAll('[data-kind]').forEach(x => x.classList.toggle('on', x === b)); });
  dS.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { pick = +b.dataset.tm; dS.querySelectorAll('[data-tm]').forEach(x => x.classList.toggle('on', x === b)); });
  dS.querySelector('[data-x]').onclick = () => dS.close();
  dS.querySelector('form').onsubmit = async e => { e.preventDefault(); dS.close(); await send('start', { game: id, opt: { ...(g.tm ? { sec: g.tm[pick] } : {}), ...(id === 'match' ? { kind } : {}) } }); view = 'main'; };
  dS.showModal(); dS.querySelector('.pri').focus();
}

/* ---------- interactions ---------- */
app.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.start) return setup(d.start);
  if (d.liar != null) return send('liar', { cat: +d.liar });
  if (d.kick) { if (b.dataset.arm === '1') { send('kick', { id: d.kick }); toast(`${d.name} 님을 내보냈어요`); } else { b.dataset.arm = '1'; b.querySelector('.s').textContent = '한 번 더 누르면 내보내기'; setTimeout(() => { b.dataset.arm = ''; render(); }, 3000); } return; }
  const a = d.a; if (!a) return;
  if (a === 'board') { view = 'board'; lastHTML = ''; return render(); }
  if (a === 'back') { view = 'main'; lastHTML = ''; return render(); }
  if (a === 'cele') { SFX.fan(); confetti(220); return; }
  if (a === 'draw' || (a === 'next' && S.game?.id === 'draw')) return send('draw');
  send(a);
});
const qrOv = $('#qrOv');
function showQR(on) { if (!S) return; if (on) { $('#qrImg').src = `/qr.svg?pin=${S.pin}`; } qrOv.hidden = !on; }
$('#bQR').onclick = () => showQR(qrOv.hidden);
qrOv.onclick = () => showQR(false);
document.addEventListener('click', e => { if (e.target.closest('[data-qr]')) showQR(true); });
addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select') || document.querySelector('dialog[open]')) return;
  if (!qrOv.hidden && (e.key === 'Escape' || e.key === 'q' || e.key === 'Q' || e.key === ' ')) { e.preventDefault(); return showQR(false); }
  if (e.key === 'q' || e.key === 'Q') return showQR(true);
  if (e.key === 'f' || e.key === 'F') return full();
  if (e.key === 'b' || e.key === 'B') { view = view === 'board' ? 'main' : 'board'; lastHTML = ''; return render(); }
  if (e.key === 'Escape') { if (view !== 'main') { view = 'main'; lastHTML = ''; return render(); } if (S?.game) send('end'); return; }
  if ((e.key === ' ' || e.key === 'ArrowRight') && S?.game && view === 'main') { e.preventDefault(); const b = document.querySelector('[data-a="next"]'); if (b) b.click(); }
});
function full() { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch (e) {} }
$('#bFull').onclick = full;
$('#bBot').onclick = () => { send('bots', { n: 5 }); toast('테스트 봇 5명이 들어왔어요. 게임을 시작하면 봇이 같이 플레이해요'); };
$('#bBotX').onclick = () => { send('bots', { n: 0 }); toast('테스트 봇을 모두 내보냈어요'); };
$('#bNew').onclick = () => { if (!confirm('새 방을 만들까요?\n지금 방은 \'이어서 하기\'로 다시 열 수 있어요.')) return; S = null; view = 'main'; try { sessionStorage.removeItem('hpl_live'); } catch (e) {} startScreen(); };
$('#bMenu').onclick = e => { e.stopPropagation(); $('#menu').hidden = !$('#menu').hidden; };
document.addEventListener('click', e => { if (!e.target.closest('#bMenu')) $('#menu').hidden = true; });
$('#bBoard').onclick = () => { view = 'board'; lastHTML = ''; render(); };
$('#bAward').onclick = () => { view = 'award'; lastHTML = ''; render(); SFX.drum(); AUD.duck(4); setTimeout(() => { SFX.fan(); confetti(240); }, 1500); };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

/* team dialog */
$('#bTeams').onclick = () => { if (!S) return; $('#tOn').checked = S.teamMode; $('#tCount').innerHTML = [2, 3, 4, 5, 6, 7, 8].map(n => `<option ${n === S.teamCount ? 'selected' : ''}>${n}</option>`).join(''); drawNames(); $('#tLock').textContent = S.locked ? '입장 다시 열기' : '입장 마감'; $('#dTeams').showModal(); };
const NAMES = ['레드', '옐로', '민트', '핑크', '스카이', '퍼플', '오렌지', '라임'];
function drawNames() { const n = +$('#tCount').value, cur = [...document.querySelectorAll('#tNames input')].map(i => i.value); $('#tNames').innerHTML = Array.from({ length: n }, (_, i) => `<label style="color:${TC(i)}">${i + 1}팀 이름<input maxlength="10" value="${esc(cur[i] ?? S.teamNames[i] ?? NAMES[i])}"></label>`).join(''); }
$('#tCount').onchange = drawNames;
$('#tSave').onclick = () => { send('teams', { on: $('#tOn').checked, count: +$('#tCount').value, names: [...document.querySelectorAll('#tNames input')].map(i => i.value) }); $('#dTeams').close(); toast('팀을 다시 배정했어요'); };
$('#tLock').onclick = () => { send('lock'); $('#dTeams').close(); };
$('#tReset').onclick = () => { if ($('#tReset').dataset.arm) { send('resetScores'); $('#dTeams').close(); toast('점수를 초기화했어요'); $('#tReset').dataset.arm = ''; $('#tReset').textContent = '전체 점수 초기화'; } else { $('#tReset').dataset.arm = 1; $('#tReset').textContent = '정말 초기화할까요? 한 번 더'; } };

/* packs dialog */
$('#pGame').innerHTML = Object.keys(FMT).map(k => `<option value="${k}">${GAMES.find(g => g.id === k).n}</option>`).join('');
const fillPack = () => { const k = $('#pGame').value; $('#pText').value = packs[k] || ''; $('#pFmt').textContent = '· 한 줄에 하나: ' + FMT[k]; };
$('#pGame').onchange = fillPack;
$('#bPacks').onclick = () => { fillPack(); $('#pStat').hidden = true; $('#dPacks').showModal(); };
const stat = (m, err) => { const s = $('#pStat'); s.hidden = false; s.textContent = m; s.classList.toggle('err', !!err); };
$('#pSave').onclick = async () => { const k = $('#pGame').value; await send('pack', { game: k, text: $('#pText').value }); packs[k] = $('#pText').value; stat('저장했어요. 다음 게임부터 적용됩니다.'); };
$('#pReset').onclick = async () => { const k = $('#pGame').value; await send('packReset', { game: k }); setTimeout(fillPack, 300); stat('기본 문제로 되돌렸어요.'); };
const ai = mode => { if (!S?.ai) return stat('서버에 ANTHROPIC_API_KEY가 설정되어 있지 않아 AI 생성을 쓸 수 없어요. 직접 편집은 가능합니다.', true); $('#pAI').disabled = $('#pAIadd').disabled = true; stat('AI가 문제를 만드는 중이에요… (10~40초)'); send('ai', { game: $('#pGame').value, topic: $('#pTopic').value, level: $('#pLv').value, num: +$('#pNum').value, mode }); };
$('#pAI').onclick = () => ai('replace'); $('#pAIadd').onclick = () => ai('add');

})();

