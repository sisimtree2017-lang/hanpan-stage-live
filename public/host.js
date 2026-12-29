(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TC = i => `var(--t${(i ?? 0) % 8})`;
const CH = window.CHURCH || { on: false, base: '/' }, EK = CH.on ? 'c_' : '';
const store = { get(k, d) { try { const v = localStorage.getItem('hpl_' + EK + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('hpl_' + EK + k, JSON.stringify(v)); } catch (e) {} } };
let S = null, players = [], packs = {}, offset = 0, view = 'main', sound = store.get('sound', true);

const CATS = [
  { k: ['팀'], n: '운동회 · 팀 대항', i: '🏅', d: '휴대폰으로 당기고 던지고 뒤집는 팀 대결', t: 0 },
  { k: ['모션'], n: '휴대폰 모션 스포츠', i: '🎯', d: '휴대폰을 밀고·기울이고·휘둘러서 하는 스포츠 4종. 센서가 안 되는 폰은 화면 터치로', t: 3 },
  { k: ['퀴즈'], n: '퀴즈', i: '🧠', d: '상식 OX · 초성 · 암산, 넌센스는 한 가지만. 난이도를 고를 수 있어요', t: 4 },
  { k: ['마음'], n: '소통 · 마음 맞추기', i: '💬', d: '모두의 생각을 모으고 무대를 띄우는 게임', t: 2 },
  { k: ['퍼즐'], n: '두뇌 퍼즐', i: '🧩', d: '같은 문제를 모두 함께, 먼저 푼 순서대로 득점', t: 5 },
  { k: ['감각'], n: '감각 · 순발력', i: '⚡', d: '짧게 분위기를 띄우는 개인전', t: 1 },
  { k: ['이벤트'], n: '이벤트', i: '🎁', d: '경품 추첨', t: 6 }
];
// tm: [짧게, 보통, 길게] 초. side: 팀 대항(팀 모드가 꺼져 있으면 청팀·홍팀 반반). lv: 난이도 고르기
const GAMES = [
  { id: 'tug', k: '팀', n: '파워 로프 배틀', d: '두 편으로 나뉘어 연타로 줄을 당기는 단체 줄다리기. 인원 차이는 1인당 연타 수로 보정.', tm: [15, 20, 30], side: 1 },
  { id: 'bak', k: '팀', n: '하늘 박 터뜨리기', d: '휴대폰 화면 위에서 흔들리는 박을 보고, 박이 오는 쪽으로 오재미를 쓸어 던져라. 많이 맞힌 팀의 박이 먼저 터진다!', tm: [20, 35, 50], side: 1 },
  { id: 'flip', k: '팀', n: '컬러 판 뒤집기 배틀', d: '큰 화면의 판을 휴대폰에서 눌러 우리 팀 색으로 뒤집기. 끝났을 때 가장 많은 칸을 가진 팀 승리.', tm: [25, 40, 60], side: 1 },
  { id: 'rps', k: '팀', n: '단체 가위바위보', d: '팀원 다수가 낸 손 모양이 우리 팀의 손. 모든 팀과 동시에 맞대결, 3라운드.', tm: [5, 7, 10], side: 1 },
  { id: 'kart', k: '팀', n: '굽이굽이 카트 레이스', d: '휴대폰 화면 왼쪽·오른쪽을 꾹 눌러 굽은 길을 달린다. 잔디로 나가면 느려지고 콘에 부딪히면 멈칫, 화살표를 밟으면 부스터! 팀원 평균 거리로 겨뤄 인원 차이도 공평.', tm: [45, 60, 90], side: 1 },
  { id: 'sky', k: '팀', n: '낙하산 과녁 착지', d: '라운드마다 팀 대표 한 명이 낙하산을 타고 내려온다. 대표는 바람을 이기며 좌우로 조종하고, 팀원은 방향을 외쳐 준다. 과녁 가운데일수록 고득점, 3라운드 합계로 승부.', tm: [7, 9, 12], side: 1 },
  { id: 'run', k: '팀', n: '스피드 터치 릴레이', d: '왼발·오른발을 번갈아 연타하는 100m 레이스. 결승선을 먼저 통과한 순서대로 메달.', tm: [20, 30, 45] },
  { id: 'curl', k: '모션', n: '모션 컬링', d: '휴대폰을 기울여 방향을 잡고 앞으로 쭉 밀어 스톤을 하우스 가운데로. 얼음이 휘는 쪽을 읽어야 고득점. 1인 3번, 팀원 평균 점수로 승부.', tm: [45, 60, 90], side: 1 },
  { id: 'arch', k: '모션', n: '모션 양궁', d: '화면을 꾹 눌러 활을 당기고 휴대폰을 기울여 조준, 손을 떼면 발사. 손이 흔들리고 바람도 분다! 1인 3발, 팀원 평균 점수로 승부.', tm: [45, 60, 90], side: 1 },
  { id: 'bowl', k: '모션', n: '모션 볼링', d: '자리를 잡고 휴대폰을 쥔 팔을 휘둘러 공을 굴린다. 기울기로 방향, 휘두르는 힘으로 속도. 1인 3번, 스트라이크는 보너스. 팀원 평균 핀으로 승부.', tm: [45, 60, 90], side: 1 },
  { id: 'bat', k: '모션', n: '모션 야구 홈런 더비', d: '날아오는 공이 동그라미에 맞는 순간 휴대폰을 배트처럼 휘두르기. 타이밍이 정확할수록 홈런! 1인 5구, 팀원 평균 점수로 승부.', tm: [60, 75, 100], side: 1 },
  { id: 'ox', k: '퀴즈', n: 'OX 상식 서바이벌', d: '헷갈리는 상식 OX. 틀리면 탈락, 정답 공개 때 짧은 해설. 패자부활 가능.', tm: [8, 12, 16], q: 1, lv: 1 },
  { id: 'cho', k: '퀴즈', n: '초성 퀴즈', d: '분류 힌트와 초성만 보고 단어·속담·사자성어 입력. 오타 조금은 정답 인정.', tm: [20, 30, 40], q: 1, lv: 1 },
  { id: 'quiz', k: '퀴즈', n: '스피드 넌센스 퀴즈', d: '넌센스 문제의 답을 직접 입력(주관식). 먼저 맞힐수록 고득점, 공개 때 왜 그런지 해설.', tm: [15, 25, 35], q: 1, lv: 1 },
  { id: 'math', k: '퀴즈', n: '스피드 암산 배틀', d: '덧셈·뺄셈·곱셈·나눗셈 4지선다 7문제. 빨리 맞힐수록 고득점, 연속 정답 보너스.', tm: [6, 10, 15], q: 1, lv: 1 },
  { id: 'bal', k: '마음', n: '밸런스 투표', d: '실시간으로 갈리는 여론. 소수파에게 보너스 점수.', tm: [8, 12, 20], q: 1 },
  { id: 'sync', k: '마음', n: '팀 싱크 밸런스', d: '양자택일 5문제. 우리 팀 다수와 같은 답을 고르면 득점, 마음이 가장 잘 맞는 팀이 승리.', tm: [5, 7, 10], q: 1 },
  { id: 'escape', k: '마음', n: '방탈출 팀 미션', d: '팀원마다 휴대폰에 다른 쪽지가 뜬다. 서로 말로 알려 주며 단서를 모아 자물쇠 5개를 먼저 여는 팀이 탈출! 막히면 힌트(+30초).', tm: [420, 600, 900], side: 1 },
  { id: 'liar', k: '마음', n: '라이어 찾기', d: '무대에 뽑힌 사람 중 한 명만 제시어를 모른다. 차례대로 한 마디씩 설명하고 객석이 투표. 지목된 라이어는 제시어를 맞히면 역전!' },
  { id: 'cube', k: '퍼즐', n: '큐브 맞추기', d: '3×3 판의 가로·세로 줄을 밀어서 큰 화면의 목표 무늬와 똑같이. 3라운드, 점점 어려워져요.', tm: [45, 60, 90], lv: 1 },
  { id: 'match', k: '퍼즐', n: '성냥개비 옮기기', d: '수식: 성냥 하나만 옮겨 맞는 식으로. 모양: 정해진 개수만 옮겨 정사각형 만들기. 3라운드, 먼저 푼 순서대로.', tm: [30, 45, 60], lv: 1 },
  { id: 'ten', k: '감각', n: '골든 타임 10.00', d: '3초 뒤 시계가 사라진다. 감으로 정확히 10.00초에 멈춰라. 3라운드, 팀 평균 오차로 팀전.' },
  { id: 'react', k: '감각', n: '반응속도 대결', d: '초록불이 켜지는 순간 터치. 부정출발은 실격.' },
  { id: 'draw', k: '이벤트', n: '럭키 드로우', d: '접속자 중 무작위 추첨. 이름이 돌다 멈추면 당첨자 휴대폰에 알림이 뜬다.' },
];
// 교회 에디션: 이름·설명·분류를 성경 테마로 (게임 규칙과 점수는 같음)
if (CH.on) {
  for (const g of GAMES) { if (CH.N[g.id]) g.n = CH.N[g.id]; if (CH.D[g.id]) g.d = CH.D[g.id]; }
  for (const c of CATS) { const o = CH.CATS[c.n]; if (o) { c.n = o[0]; c.d = o[1]; } }
  CATS.find(c => c.k.includes('이벤트')).i = '🕊️';
  document.title = '위드아크 교회 스마트 게임 LIVE · 진행 화면';
  const lg = document.querySelector('.logo'); if (lg) { lg.querySelector('b').textContent = '✝'; lg.querySelector('span').innerHTML = '위드아크 교회 스마트 게임<em>LIVE</em>'; }
}
const CT = s => CH.on ? s.replace(/오재미/g, '물맷돌') : s;
const IT = (g, t) => CH.on ? esc(g.name) : t; // 게임 첫 화면 큰 제목
/* 큐브·성냥개비 그림 (참가자 화면과 같은 모양) */
const CUBEC = ['#ff4f7b', '#ffd23f', '#2fe0a8', '#38b6ff'];
const cubeGrid = (b, cls = '') => `<div class="cube ${cls}">${[...b].map(v => `<i style="background:${CUBEC[+v]}"></i>`).join('')}</div>`;
const SEGXY = { a: [10, 0, 50, 0], b: [58, 6, 58, 44], c: [58, 56, 58, 94], d: [10, 100, 50, 100], e: [2, 56, 2, 94], f: [2, 6, 2, 44], g: [10, 50, 50, 50] };
const EQX = [10, 160, 310];
function eqSlots() { const out = []; EQX.forEach((x0, k) => 'abcdefg'.split('').forEach((sg, j) => { const [x1, y1, x2, y2] = SEGXY[sg]; out[(k === 0 ? 0 : k === 1 ? 8 : 15) + j] = [x0 + x1, y1, x0 + x2, y2]; })); out[7] = [115, 30, 115, 70]; return out; }
const SLOTS = eqSlots();
// 성냥개비: 나무 몸통(어두운 테두리 + 밝은 결) + 한쪽 끝 빨간 머리. 머리는 가로는 오른쪽, 세로는 위쪽
const stick = ([x1, y1, x2, y2], cls = '') => { const h = x1 === x2 ? [x1, Math.min(y1, y2)] : [Math.max(x1, x2), y1]; return `<g class="mst ${cls}"><line class="w0" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><line class="w1" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><ellipse cx="${h[0]}" cy="${h[1]}" rx="${x1 === x2 ? 5.2 : 6.4}" ry="${x1 === x2 ? 6.4 : 5.2}"/></g>`; };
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
const QIDS = ['quiz', 'ox', 'bal', 'cho', 'math', 'sync'];
const SPORTS = ['curl', 'arch', 'bowl', 'bat'];
const LVN = ['섞어서', '쉬움', '보통', '어려움'];
const HANDS = { R: '✊', S: '✌️', P: '🖐️' }, HN = { R: '바위', S: '가위', P: '보' };
const FMT = { quiz: '질문 | 정답(비슷한 답은 /로 추가) | 해설 | 쉬움·보통·어려움', ox: '문장 | O 또는 X | 해설 | 쉬움·보통·어려움', cho: '정답 | 힌트(분류) | 쉬움·보통·어려움', bal: 'A 선택지 | B 선택지', liar: '# 카테고리, 다음 줄부터 단어' };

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
  if (y.id === 'escape' && y.teams && !y.solo) y.teams.forEach((t, i) => { const o = x.teams?.[i]; if (o && t.k > o.k) { if (t.ms != null) { SFX.boom(); confetti(160, TC(t.c)); } else SFX.pop(); } });
  if (y.id === 'bak') { if (sum(y.hits) > sum(x.hits)) SFX.pop(); (y.hits || []).forEach((h, i) => { if (h > (x.hits?.[i] || 0)) bakShake(i); }); (y.pct || []).forEach((p, i) => { if (p >= 100 && (x.pct?.[i] || 0) < 100) { SFX.boom(); confetti(140, TC(y.sideC?.[i])); } }); }
  if (y.id === 'flip' && y.board !== x.board) SFX.blip();
  if (y.id === 'kart' && (y.finish || []).length > (x.finish || []).length) SFX.ding();
  if (SPORTS.includes(y.id) && y.feed) { const k0 = x.feed?.at(-1)?.k || 0, nw = y.feed.filter(f => f.k > k0); if (nw.some(f => f.pts >= (y.id === 'arch' ? 10 : y.id === 'curl' ? 100 : y.id === 'bowl' ? 15 : 4))) { SFX.ding(); if (Date.now() - (liveFx.cf || 0) > 10000) { liveFx.cf = Date.now(); confetti(24); } } else if (nw.length) SFX.pop(); } // 꽃가루는 10초에 한 번만
  if (y.id === 'tug' && sum(y.pull) > sum(x.pull)) SFX.pull();
  if (y.id === 'run' && (y.finish || []).length > (x.finish || []).length) SFX.ding();
  if ((y.id === 'cube' || y.id === 'match') && (y.solved || 0) > (x.solved || 0)) SFX.ding();
  if ((y.id === 'cho' || y.id === 'quiz') && (y.correct || 0) > (x.correct || 0)) SFX.ding();
  if (y.phase === 'q' && (y.answered || 0) > (x.answered || 0) && y.i === x.i) SFX.blip();
  if (y.id === 'rps' && (y.done || 0) > (x.done || 0)) SFX.blip();
}
let tt; const toast = m => { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2400); };

/* ---------- confetti ---------- */
const fx = $('#fx'), fc = fx.getContext('2d'); let parts = [], fxOn = false; const COL = ['#ffd23f', '#ff4f7b', '#36d6ff', '#2fe0a8', '#ffffff', '#ff9a3d'];
// 색종이: 위로 터졌다가 공기 저항을 받으며 천천히 하늘하늘 떨어짐(종이가 뒤집히듯 폭이 바뀜)
function confetti(n, tint) { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; fx.width = innerWidth; fx.height = innerHeight; const tc = tint ? getComputedStyle(document.body).getPropertyValue(tint.replace(/var\((.*)\)/, '$1')).trim() || null : null;
  for (let i = 0; i < n; i++) { const ang = -Math.PI / 2 + (Math.random() - .5) * 1.9, sp = 9 + Math.random() * 13; parts.push({ x: innerWidth / 2 + (Math.random() - .5) * innerWidth * .5, y: innerHeight * .42, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: Math.random() * 5 + 5, c: tc && i % 2 ? tc : COL[i % 6], a: Math.random() * 6, w: Math.random() * .2 + .08, ph: Math.random() * 6, l: 260 }); }
  if (!fxOn) { fxOn = true; requestAnimationFrame(step); } }
function step() { fc.clearRect(0, 0, fx.width, fx.height); parts = parts.filter(p => p.l-- > 0 && p.y < fx.height + 20);
  for (const p of parts) { p.vy = Math.min(p.vy + .32, 3.2); p.vx *= .965; p.ph += p.w; p.x += p.vx + Math.sin(p.ph) * .9; p.y += p.vy; p.a += p.w * .8; const fl = Math.cos(p.ph * 1.7);
    fc.save(); fc.globalAlpha = Math.min(1, p.l / 40); fc.translate(p.x, p.y); fc.rotate(p.a); fc.scale(1, fl); fc.fillStyle = p.c; fc.fillRect(-p.r, -p.r * .45, p.r * 2, p.r * .9); fc.restore(); }
  if (parts.length) requestAnimationFrame(step); else { fxOn = false; fc.clearRect(0, 0, fx.width, fx.height); } }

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
  const prev = S; S = s; try { sessionStorage.setItem('hpl_live' + EK, s.pin); } catch (e) {} onChange(prev, s); liveFx(prev, s); commentary(prev?.game, s.game); if (!s.game || s.game.phase !== 'go') tickQ = []; AUD.bgm(view === 'award' ? 'lobby' : musicFor(s)); render();
});
sock.on('ai', r => { stat(r.ok ? `완료! ${r.n}개가 준비됐어요. 아래에서 확인하고 고칠 수 있습니다.` : r.msg, !r.ok); if (r.ok) { packs[r.game] = r.text; if ($('#pGame').value === r.game) $('#pText').value = r.text; } $('#pAI').disabled = $('#pAIadd').disabled = false; });

function onChange(a, b) {
  const cur = s => (s?.awards || []).find(x => x.id === s.aw), wa = cur(a), wb = cur(b); // 상 발표
  if (wb && view === 'award') { if (!wb.w && wa?.id !== wb.id) { SFX.drum(); AUD.duck(4); } else if (wb.w && wa?.id === wb.id && !wa.w) { SFX.fan(); confetti(240); } }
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
    el.querySelector('span').textContent = sec >= 100 ? Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') : sec; el.classList.toggle('long', sec >= 100); el.querySelector('#tmc').setAttribute('stroke-dashoffset', 238.8 * (1 - left / total));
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
  let live = null; try { live = sessionStorage.getItem('hpl_live' + EK); } catch (e) {}
  if (saved && live && live === String(saved.pin)) { app.innerHTML = `<div class="start"><div class="sbox"><h1>진행하던 방으로 돌아가는 중…</h1></div></div>`; sock.emit('host:resume', saved, x => { if (x?.ok) starting = false; else { try { sessionStorage.removeItem('hpl_live' + EK); } catch (e) {} startScreen(); } }); return; }
  lastHTML = ''; $('#cnt').textContent = '방 없음';
  app.innerHTML = `<div class="start"><div class="sbox"><div class="eb">NEW ROOM</div><h1>방 만들기</h1><p class="mute">행사 이름을 넣고 방을 만들면 참가자용 QR이 생겨요.</p>
  <form id="cf"><input id="ct" maxlength="30" placeholder="${CH.on ? '행사 이름 (예: 2027 교회 체육대회)' : '행사 이름 (예: 2026 송년회)'}" autocomplete="off">
  <div class="cteam"><label>팀 나누기<select id="cMode"><option value="">나중에 정하기</option><option value="pick">참가자가 직접 고르기</option><option value="auto">자동으로 나누기</option></select></label><label id="cNL" hidden>전체 팀 수<select id="cN">${[2, 3, 4, 5, 6, 7, 8].map(n => `<option ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label id="cML" hidden>팀당 인원<input type="number" id="cM" min="1" max="100" value="6"></label></div>
  <button class="pri" id="cGo">방 만들기</button></form></div>
  <div id="resume"></div></div>`;
  $('#ct').focus();
  $('#cMode').onchange = () => { $('#cNL').hidden = !$('#cMode').value; $('#cML').hidden = $('#cMode').value !== 'pick'; };
  $('#cf').onsubmit = e => { e.preventDefault(); $('#cGo').disabled = true; const team = { mode: $('#cMode').value, n: +$('#cN').value, max: $('#cMode').value === 'pick' ? +$('#cM').value || 0 : undefined }; // QR이 뜨기 전에 팀 수부터 정함
    sock.emit('host:create', { title: $('#ct').value.trim(), ed: CH.on ? 'church' : '' }, r => {
    starting = false; store.set('host', r);
    const mode = team.mode, n = team.n; if (mode) send('teams', { on: true, pick: mode === 'pick', max: team.max, count: n, names: mode === 'pick' ? Array.from({ length: n }, (_, i) => (i + 1) + '번') : undefined });
  }); };
  if (saved) sock.emit('host:peek', saved, r => { if (!r?.ok) return; const box = $('#resume'); if (!box) return;
    box.innerHTML = `<button class="rbox" id="rGo"><span class="eb">이어서 하기</span><b>${esc(r.title || '이름 없는 방')}</b><span class="mute">참가자 ${r.count}명 · ${new Date(r.created).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 생성</span></button>`;
    $('#rGo').onclick = () => sock.emit('host:resume', saved, x => { if (x.ok) starting = false; if (!x.ok) { toast('이 방은 이미 종료되었어요'); box.innerHTML = ''; } }); });
}
const joinURL = () => `${location.origin}${CH.base}?pin=${S.pin}`;
const mini = () => `<div class="mini" data-qr title="클릭하면 크게 보기"><img src="/qr.svg?pin=${S.pin}" alt="참여 QR"></div>`;
const RUNNERS = ['🏃', '🏃‍♀️', '🐇', '🐎', '🦖', '🐕', '🐆', '🦊', '🐧', '🦄', '🐢', '🦘'];
const hashN = t => [...String(t)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
// 큰 화면 애니메이션(달리기 캐릭터 들썩임, 하늘 박 흔들림)
function anim() {
  const t = Date.now() + offset;
  document.querySelectorAll('.chute[data-x]').forEach(e => { const d = e.dataset, x = +d.x + +d.vx * Math.min(0.4, (Date.now() - +d.at) / 1000), y = Math.max(0, Math.min(1, (t - +d.t0) / (+d.fall * 1000))); e.style.left = skyL(x) + '%'; e.style.top = (y * 78).toFixed(2) + '%'; const sh = e.previousElementSibling; if (sh?.classList.contains('shadow')) { sh.style.left = skyL(x) + '%'; sh.style.opacity = (0.25 + y * 0.6).toFixed(2); sh.style.transform = `translate(-50%,-50%) scale(${(0.5 + y * 0.6).toFixed(2)})`; } });
  document.querySelectorAll('.bakw.sw').forEach(e => { e.style.transform = `rotate(${(-bakSwing(+e.dataset.t0) * 22).toFixed(2)}deg)`; });
  document.querySelectorAll('.runner:not(.fin) .rc').forEach(e => { const k = t / 90 + +e.dataset.i * 1.7; e.style.transform = `scaleX(-1) translateY(${-Math.abs(Math.sin(k)) * 14}px) rotate(${Math.sin(k) * 8}deg)`; });
}
setInterval(anim, 30);
let lastView = '';
function render() {
  if (!S) return;
  for (const id of ['#bQR', '#bBoard', '#bAward']) $(id).hidden = false;
  $('#pinTop').textContent = S.pin; $('#cnt').textContent = `접속 ${S.on}명${S.locked ? ' · 마감' : ''}`;
  let h;
  if (view === 'board') h = board();
  else if (view === 'award') h = awardView();
  else if (!S.game) h = lobby();
  else h = stage(S.game);
  const vk = view + (S.game ? S.game.id : ''); if (vk !== lastView) { lastView = vk; scrollTo(0, 0); } // 목록 ↔ 게임 넘어갈 때 맨 위로(휴대폰)
  if (h !== lastHTML) { morph(app, h); lastHTML = h; anim(); if (S.game?.id === 'draw' && S.game.phase === 'spin') slotBind(); }
  if (window.H3D && S.game && view === 'main') H3D.update(S.game, offset, { teamMode: S.teamMode, teamNames: S.teamNames });
}
/* 화면을 통째로 갈아엎지 않고 바뀐 부분만 고침 → 막대·깃발·게이지가 끊기지 않고 부드럽게 움직임.
   data-k가 바뀌면(게임 단계가 바뀌면) 새로 그려서 등장 애니메이션이 한 번 나옴. data-live는 스크립트가 직접 움직이는 요소라 건드리지 않음 */
function morph(el, html) { const t = document.createElement(el.tagName); t.innerHTML = html; kids(el, t); }
function kids(a, b) { const an = [...a.childNodes], bn = [...b.childNodes]; bn.forEach((y, i) => { const x = an[i]; if (!x) a.appendChild(y); else patch(x, y); }); for (let i = an.length - 1; i >= bn.length; i--) an[i].remove(); }
function patch(x, y) {
  if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) return x.replaceWith(y);
  if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
  if (x.id !== y.id || x.getAttribute('data-k') !== y.getAttribute('data-k')) return x.replaceWith(y);
  if (x.hasAttribute('data-live') && x.getAttribute('data-live') === y.getAttribute('data-live')) return;
  const keepStyle = x.hasAttribute('data-anim');
  for (const { name, value } of [...y.attributes]) if (!(keepStyle && name === 'style') && x.getAttribute(name) !== value) x.setAttribute(name, value);
  for (const { name } of [...x.attributes]) if (!y.hasAttribute(name) && !(keepStyle && name === 'style')) x.removeAttribute(name);
  kids(x, y);
}
function crowd() {
  const on = players.filter(p => p.on);
  if (!on.length) return `<p class="mute" style="font-size:20px">아직 아무도 없어요. 휴대폰 카메라로 QR을 찍으면 바로 들어옵니다.</p>`;
  if (S.teamMode) return `<div style="display:grid;grid-template-columns:repeat(${Math.min(4, S.teamCount)},minmax(0,1fr));gap:12px;width:100%">${S.teamNames.map((n, i) => { const m = (S.pickTeam ? players : on).filter(p => p.t === i); return `<div style="background:rgba(0,0,0,.2);border-radius:18px;padding:12px;border-top:8px solid ${TC(i)}"><h3 style="font-size:24px;color:${TC(i)}">${esc(n)} <small class="mute" style="font:700 15px 'IBM Plex Sans KR'">${m.length}${S.pickTeam && S.pickMax ? '/' + S.pickMax : ''}명</small></h3><div class="crowd" style="min-height:0;margin-top:8px">${m.slice(0, 60).map(p => S.pickTeam ? `<button class="chip${p.on ? '' : ' off'}" data-move="${esc(p.id)}" title="눌러서 팀 바꾸기" style="--c:${TC(i)};--fc:#111">${p.d ? `<small style="font-size:.78em;opacity:.75">${esc(p.d)}</small> ` : ''}${esc(p.n)}</button>` : `<span class="chip" style="--c:${TC(i)};--fc:#111">${esc(p.n)}</span>`).join('')}${m.length > 60 ? `<span class="chip">+${m.length - 60}</span>` : ''}</div></div>`; }).join('')}</div>`;
  return `<div class="crowd">${on.slice(-150).map(p => `<span class="chip">${esc(p.n)}</span>`).join('')}${on.length > 150 ? `<span class="chip">외 ${on.length - 150}명</span>` : ''}</div>`;
}
function lobby() {
  return `<div class="lobby"><button class="join" data-qr title="클릭하면 크게 보기"><img src="/qr.svg?pin=${S.pin}" alt="참여용 QR 코드"><span class="zoom">⤢ 크게 보기</span></button>
  <div>${S.title ? `<div class="rtitle">${esc(S.title)}</div>` : ''}<div class="row" style="align-items:baseline;gap:16px"><div class="big-count">${S.on}명</div><h2 style="font-size:clamp(28px,3vw,44px)">입장 완료!</h2></div>${crowd()}<a class="selfjoin" href="${CH.base}?pin=${S.pin}" target="_blank" rel="noopener">📱 이 기기에서 참가자로도 들어가 보기 (새 탭)</a></div></div>
  <div class="sect"><h2>게임 고르기</h2><span class="note">휴대폰이 컨트롤러가 됩니다. Space 또는 → 키로 다음 단계 진행.</span></div>
  ${CATS.map((c, ci) => { const gs = GAMES.filter(g => c.k.includes(g.k)); return `<div class="cat"><div class="cath" style="--c:var(--t${c.t})"><span class="ci">${c.i}</span><h3>${c.n}</h3><span class="cd">${c.d}</span><span class="cn">${gs.length}종목</span></div><div class="games">${gs.map(g => { const no = GAMES.indexOf(g) + 1; return `<button class="card" data-start="${g.id}" style="--c:var(--t${c.t})"><span class="k">${String(no).padStart(2, '0')}</span><h3>${g.n}</h3><p>${g.d}</p><span class="go">시작 →</span></button>`; }).join('')}</div></div>`; }).join('')}
  <div class="keys"><span><kbd>Space</kbd>/<kbd>→</kbd> 다음 단계</span><span><kbd>B</kbd> 점수판</span><span><kbd>F</kbd> 전체화면</span><span><kbd>Esc</kbd> 게임 종료</span></div>`;
}
function rankList(arr, fmt = x => x.s + '점') {
  return `<div class="list${(arr || []).length > 5 ? ' two' : ''}">${(arr || []).map((x, i) => `<div class="li" style="--c:${TC(x.team)}"><span class="r">${i + 1}</span>${S.teamMode && x.team != null ? '<span class="dot"></span>' : ''}<span>${esc(x.n)}</span><span class="s">${esc(fmt(x))}</span></div>`).join('') || '<p class="mute">기록이 없어요</p>'}</div>`;
}
function primary(g) {
  const p = g.phase, last = g.i + 1 >= g.n, nextR = g.last ? '최종 결과' : `${(g.round || 0) + 1}라운드 시작`;
  const M = {
    q: { q: g.id === 'bal' || g.id === 'sync' ? '결과 공개' : '정답 공개', rev: last ? '게임 결과' : '다음 문제' },
    rps: { intro: '1라운드 시작', go: '라운드 마감', rev: nextR },
    bak: { intro: '시작!', go: '경기 종료', rev: '게임 결과' }, escape: { intro: '탈출 시작!', go: '여기서 끝내기', rev: '최종 결과' },
    cube: { intro: '1라운드 시작', go: '라운드 마감', rev: nextR },
    match: { intro: '1라운드 시작', go: '라운드 마감', rev: nextR }, flip: { intro: '시작!', go: '경기 종료', rev: '게임 결과' },
    liar: { show: g.turn < 0 ? '설명 시작' : g.turn + 1 >= g.turns ? '투표 시작' : '다음 사람', vote: '투표 마감', guess: '결과 공개', rev: '한 판 더' },
    curl: { intro: '시작!', go: '경기 종료', rev: '게임 결과' }, arch: { intro: '시작!', go: '경기 종료', rev: '게임 결과' }, bowl: { intro: '시작!', go: '경기 종료', rev: '게임 결과' }, bat: { intro: '플레이 볼!', go: '경기 종료', rev: '게임 결과' },
    run: { intro: '출발!', go: '경기 종료', rev: '게임 결과' }, kart: { intro: '출발!', go: '경기 종료', rev: '게임 결과' },
    sky: { intro: '1라운드 시작', go: '', rev: nextR }, tug: { intro: '시작!', go: '경기 종료', rev: '게임 결과' },
    ten: { intro: '1라운드 시작', go: '라운드 마감', rev: nextR },
    react: { intro: '1라운드 시작', rev: nextR }
  };
  if (g.practice && p === 'rev') return '연습 끝, 본 게임 시작';
  if (g.id === 'ox' && p === 'rev' && g.alive <= 1) return '최종 결과';
  if (g.id === 'draw') return p === 'spin' ? '' : p === 'won' ? '한 명 더 추첨' : '추첨!';
  const t = (QIDS.includes(g.id) ? M.q : M[g.id]) || {};
  return t[p] || '';
}
const rule = t => `<p class="rule2">${CT(t)}</p>`;
/* ---------- 시작 전 규칙 화면: 큰 제목 + 번호 규칙 + "폰에서는 이렇게" 미리보기 ---------- */
const INTRO = {
  tug: ['파워 로프 배틀', ['참가자가 두 편으로 나뉘어요', '휴대폰의 <b>당겨!</b> 버튼을 빠르게 연타', '1인당 연타 수로 계산해 인원 차이도 공평']],
  bak: ['하늘 박 터뜨리기', ['휴대폰 위쪽에서 박이 좌우로 흔들려요', '박이 올 쪽으로 오재미를 <b>위로 휙</b> 쓸어 올리기', '먼저 게이지 100%를 채운 팀의 박이 터져요']],
  flip: ['컬러 판 뒤집기 배틀', ['휴대폰에 큰 화면과 같은 판이 나와요', '다른 팀 색 칸을 눌러 <b>우리 팀 색</b>으로', '끝났을 때 칸이 가장 많은 팀 승리']],
  rps: ['단체 가위바위보', ['가위·바위·보 중 하나를 고르기', '팀원이 <b>가장 많이 낸 손</b>이 우리 팀의 손', '모든 팀과 동시에 맞대결, 3라운드']],
  kart: ['굽이굽이 카트 레이스', ['화면 <b>왼쪽·오른쪽을 꾹</b> 눌러 운전', '잔디는 느려지고 콘은 멈칫, 노란 화살표는 부스터', '<b>팀원 평균 거리</b>로 겨뤄서 인원이 달라도 공평']],
  sky: ['낙하산 과녁 착지', ['라운드마다 팀 <b>대표 한 명</b>이 뛰어내려요', '대표는 ◀ ▶를 꾹 눌러 그림자를 과녁 가운데로', '팀원은 "왼쪽!" "그대로!" 외쳐 주기 · 3라운드 합계']],
  run: ['스피드 터치 릴레이', ['<b>왼발·오른발</b> 버튼을 번갈아 빠르게', '같은 발만 누르면 앞으로 안 가요', '100m 결승선을 먼저 통과한 순서대로 메달']],
  cube: ['큐브 맞추기', ['▶는 가로줄, ▼는 세로줄을 한 칸씩 밀기', '큰 화면의 <b>목표 무늬</b>와 똑같이 만들기', '먼저 맞춘 순서대로 점수 · 3라운드']],
  match: ['성냥개비 옮기기', ['성냥개비를 눌러 집고, 놓을 자리를 누르기', '<b>수식</b>은 한 개만 옮겨 맞는 식으로', '<b>모양</b>은 정해진 개수만 옮겨 정사각형 맞추기']],
  ten: ['골든 타임 10.00', ['시작을 누르면 시계가 돌다가 <b>3초 뒤 사라져요</b>', '감으로 정확히 <b>10.00초</b>에 멈추기', '오차가 적을수록 고득점 · 3라운드']],
  curl: ['모션 컬링', ['휴대폰을 <b>기울여</b> 방향 잡기', '버튼을 꾹 누른 채 <b>앞으로 쭉 밀고</b> 떼면 스톤 출발', '얼음이 휘는 쪽을 보고 반대로 · 1인 3번, <b>팀원 평균 점수</b>']],
  arch: ['모션 양궁', ['화면을 <b>꾹 눌러</b> 활 당기기', '휴대폰을 <b>기울여</b> 조준점을 과녁 가운데로, 떼면 발사', '손 떨림과 바람까지 계산 · 1인 3발, <b>팀원 평균 점수</b>']],
  bowl: ['모션 볼링', ['공을 좌우로 끌어 <b>자리 잡기</b>, 기울여 방향', '버튼을 꾹 누른 채 <b>팔을 휘두르고</b> 떼기', '스트라이크는 보너스 · 1인 3번, <b>팀원 평균 핀</b>']],
  bat: ['모션 야구 홈런 더비', ['투수가 던진 공이 휴대폰 속으로 날아와요', '공이 <b>동그라미에 맞는 순간</b> 휴대폰을 휘두르기', '타이밍이 딱 맞으면 홈런 · 1인 5구, <b>팀원 평균 점수</b>']],
  react: ['반응속도 대결', ['휴대폰 화면이 <b>빨간색</b>이면 기다리기', '<b>초록색</b>으로 바뀌는 순간 터치!', '미리 누르면 그 라운드 실격 · 3라운드']]
};
const PRACTICE = ['tug', 'bak', 'flip', 'rps', 'kart', 'sky', 'run', 'cube', 'match', 'ten', 'react', 'curl', 'arch', 'bowl', 'bat'];
const phBtns = (a, b, on = 0) => `<div class="pbtn2"><i class="${on === 0 ? 'tapme' : ''}">${a}</i><i class="${on === 1 ? 'tapme' : ''}">${b}</i></div>`;
function phonePrev(id) {
  const P = {
    tug: `<div class="pgrow"></div><i class="pbig tapme">당겨!</i><div class="pgrow"></div>`,
    bak: `<div class="psky"><i class="pbak">🎃</i><i class="pbag">●</i><b class="parr">↑</b></div>`,
    flip: `<div class="pflip">${Array.from({ length: 30 }, (_, i) => `<i style="background:${TC([4, 0, 4, 4, 0][(i * 7) % 5])}"></i>`).join('')}</div>`,
    rps: `<div class="pgrow"></div><div class="prps"><i>✌️</i><i class="tapme">✊</i><i>🖐️</i></div><div class="pgrow"></div>`,
    kart: `<div class="proad"><i class="pcar"></i><i class="pcone"></i></div>${phBtns('◀', '▶', 1)}`,
    sky: `<div class="psky2"><span>🪂</span><i class="pring"></i></div>${phBtns('◀', '▶', 0)}`,
    run: `<div class="pmeter"><b>42</b>m</div>${phBtns('왼발', '오른발', 0)}`,
    cube: `<div class="pcube">${'012312030'.split('').map(v => `<i style="background:${CUBEC[+v]}"></i>`).join('')}</div><div class="pgrow"></div>`,
    match: `<div class="pmatch">${eqSVG('0110000011111101101101'.padEnd(22, '0'))}</div><div class="pgrow"></div>`,
    ten: `<div class="pclock">?.??</div><i class="pbig tapme">멈춰!</i>`,
    react: `<i class="preact tapme">지금!</i>`,
    curl: `<div class="psport pcurl"><i class="phouse"></i><i class="pstone"></i></div><i class="pbig tapme">🥌 쭉 밀기</i>`,
    arch: `<div class="psport parch"><i class="ptarget"></i><i class="pcross"></i></div><div class="pgrow" style="text-align:center;font-size:11px">꾹 눌러 당기고 떼면 발사</div>`,
    bowl: `<div class="psport pbowl"><i class="ppins">▲▲▲▲</i><i class="pball"></i></div><i class="pbig tapme">🎳 휘두르기</i>`,
    bat: `<div class="psport pbat"><i class="pzone"></i><i class="pbb"></i></div><i class="pbig tapme">⚾ 스윙!</i>`
  };
  return P[id] ? `<div class="phwrap"><span class="phcap">폰에서는 이렇게</span><div class="ph"><div class="phtop"><i></i></div><div class="phs">${P[id]}</div></div></div>` : '';
}
function introView(g) {
  const [t, rs] = INTRO[g.id], side = GAMES.find(x => x.id === g.id)?.side, sec = g.dur, secTxt = sec >= 120 ? Math.round(sec / 60) + '분' : sec + '초';
  return `<div class="intro2"><div class="i2l"><span class="i2tag">${SPORTS.includes(g.id) ? '경기 ' + secTxt + ' · 1인 ' + (g.id === 'bat' ? '5구' : '3번') : g.id === 'sky' ? '낙하 ' + secTxt + ' · 3라운드' : ['rps', 'cube', 'match'].includes(g.id) ? '라운드당 ' + secTxt : ['ten', 'react'].includes(g.id) ? '3라운드' : '경기 ' + secTxt}</span><div class="i2t">${IT(g, t)}</div>
  <ol class="i2r">${(g.solo ? soloRules(g.id) : rs).map(x => `<li>${CT(x)}</li>`).join('')}</ol>${side || g.id === 'tug' ? `<p class="i2n">👥 ${!g.solo && g.id === 'tug' && !(S.teamMode && S.teamCount === 2) ? '참가자를 청팀과 홍팀으로 반씩 나눕니다.' : sideNote()}</p>` : ''}</div>${phonePrev(g.id)}</div>`;
}
/* ---------- 게임 중 실시간 팀 순위판 + 한 줄 중계 ---------- */
function standings(g) {
  if (!['go', 'rev'].includes(g.phase) || !g.sideNames && !g.solo) return null;
  if (g.solo) { if (g.id === 'escape') return null; const pc = ['kart', 'bak'].includes(g.id), m = pc ? 100 : Math.max(1, ...g.solo.map(x => x.v)); return g.solo.map(x => ({ ...x, v: pc ? parseFloat(x.l) : x.v, m })); }
  const rows = (val, lbl, max) => g.sideNames.map((n, i) => ({ n, c: g.sideC?.[i] ?? i, v: val(i), l: lbl(i), m: max })).filter((_, i) => g.sideN?.[i]).sort((a, b) => b.v - a.v);
  if (g.id === 'kart' && g.pct) return rows(i => g.pct[i] || 0, i => (g.pct[i] || 0) + '%', 100);
  if (g.id === 'bak' && g.pct) return rows(i => g.pct[i] || 0, i => (g.pct[i] || 0) + '%', 100);
  if (g.id === 'flip' && g.cnt) { const tot = g.cnt.reduce((a, b) => a + b, 0) || 1; return rows(i => g.cnt[i] || 0, i => (g.cnt[i] || 0) + '칸', tot); }
  if (g.id === 'sky' && g.tot) { const mx = Math.max(100, ...g.tot); return rows(i => g.tot[i] || 0, i => (g.tot[i] || 0) + '점', mx); }
  if (SPORTS.includes(g.id) && g.avg) { const mx = Math.max(1, ...g.avg); return rows(i => g.avg[i] || 0, i => (g.avg[i] || 0) + g.u, mx); }
  if (g.id === 'rps' && g.wins) { const mx = Math.max(1, ...g.wins); return rows(i => g.wins[i] || 0, i => (g.wins[i] || 0) + '승', mx); }
  return null;
}
const rankBoard = st => `<aside class="lrank"><div class="lrh">실시간 순위</div>${st.map((x, k) => `<div class="lr" style="--c:${TC(x.c)}"><span class="no">${k + 1}</span><span class="nm">${esc(x.n)}</span><b>${esc(x.l)}</b><i style="width:${Math.min(100, x.v / (x.m || 1) * 100).toFixed(1)}%"></i></div>`).join('')}</aside>`;
let tickQ = [], tickT = 0;
const josa = (w, a, b) => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 ? ((c - 0xAC00) % 28 ? a : b) : a + '(' + b + ')'; };
const say = t => { tickQ.push(t); if (tickQ.length > 2) tickQ.shift(); };
setInterval(() => { const e = $('#tick'); if (!e || !tickQ.length || Date.now() - tickT < 1700) return; tickT = Date.now(); e.innerHTML = `<span>🎙️ ${esc(tickQ.shift())}</span>`; e.firstChild.animate?.([{ transform: 'translateY(100%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }); }, 200);
function commentary(x, y) { // 이전 상태 x → 지금 y 를 보고 중계 한 줄
  if (!x || !y || x.id !== y.id || y.phase !== 'go') return;
  const nm = i => y.sideNames?.[i] || '';
  const lead = st => st && st[0] && (!st[1] || st[0].v > st[1].v) ? st[0].n : null;
  const a = standings(x), b = standings(y), la = lead(a), lb = lead(b);
  if (lb && la && la !== lb) say(`${lb}, 선두로 치고 나가요!`); else if (lb && !la && b[0].v > 0) say(`${lb}${josa(lb, '이', '가')} 먼저 앞서 나가요`);
  if (y.id === 'kart' && y.pct) { y.pct.forEach((p, i) => { if (x.sideNames?.[i] !== y.sideNames?.[i]) return; const o = x.pct?.[i] || 0; for (const m of [25, 50, 75]) if (o < m && p >= m) say(`${nm(i)} ${m}% 돌파!`); }); if ((y.finish || []).length > (x.finish || []).length) say(`${y.finish[y.finish.length - 1]} 님, 결승선 통과!`); }
  if (y.id === 'bak' && y.pct) y.pct.forEach((p, i) => { if (x.sideNames?.[i] !== y.sideNames?.[i]) return; const o = x.pct?.[i] || 0; if (o < 100 && p >= 100) say(`${nm(i)} 박이 터졌어요! 🎉`); else if (o < 50 && p >= 50) say(`${nm(i)} 박에 금이 가기 시작해요`); });
  if (y.id === 'escape' && y.teams && !y.solo) y.teams.forEach((t, i) => { const o = x.teams?.[i]; if (o && t.k > o.k) say(t.ms != null ? `${t.n} 탈출 성공!` : `${t.n}, ${t.k}번째 자물쇠를 열었어요`); });
  if (SPORTS.includes(y.id) && y.feed) { const k0 = x.feed?.at(-1)?.k || 0; for (const f of y.feed) if (f.k > k0) { const n = f.n;
    if (y.id === 'curl' && f.pts >= 100) say(`${n} 님, 버튼 정중앙! 100점`); if (y.id === 'arch' && f.pts === 10) say(`${n} 님, 10점 명중!`);
    if (y.id === 'bowl' && f.pins === 10) say(`${n} 님 스트라이크!`); if (y.id === 'bat' && f.res === 'hr') say(`${n} 님 홈런!! ⚾`); } }
  if (y.id === 'run' && (y.finish || []).length > (x.finish || []).length && y.finish.length <= 3) say(`${y.finish[y.finish.length - 1]} 님 ${y.finish.length}등으로 골인!`);
}
const podium = (rank, fmt) => { const r = rank || []; if (r.length < 2) return rankList(r, fmt); const top = [r[1], r[0], r[2]].map((x, k) => x ? `<div class="pd p${[2, 1, 3][k]}" style="--c:${TC(x.team)}"><span class="pn">${esc(x.n)}</span><span class="ps">${esc(fmt(x))}</span><div class="pb">${[2, 1, 3][k]}</div></div>` : '<div class="pd"></div>').join('');
  return `<div class="podium">${top}</div>${r.length > 3 ? rankList(r.slice(3).map(x => x), fmt).replace(/<span class="r">(\d+)<\/span>/g, (_, n) => `<span class="r">${+n + 3}</span>`) : ''}`; };

const lvPill = g => g.lv != null && ['quiz', 'ox', 'cho', 'math', 'cube', 'match'].includes(g.id) ? `<span class="pill">${LVN[g.lv] || '보통'}</span>` : '';
function stage(g) {
  let body = '', info = '', extra = '';
  const tm = g.endsAt && ['q', 'go', 'vote', 'count', 'guess'].includes(g.phase) && g.id !== 'ten' ? timer(g.dur || 15) : '';
  if (QIDS.includes(g.id) && g.phase !== 'end') info = `${g.i + 1} / ${g.n}`;
  const it = g.item || {};
  switch (g.id) {
    case 'math': {
      const rv = g.phase === 'rev', d = g.dist || [];
      body = `<div class="q" style="font-size:clamp(34px,5vw,80px)">${esc(it.q)}</div><div class="choices">${(it.c || []).map((c, k) => `<div class="ch ${rv ? (k + 1 === it.a ? 'ok' : 'dim') : ''}" style="--c:${['var(--t0)', 'var(--t1)', 'var(--t2)', 'var(--t4)'][k]}"><i>${k + 1}</i>${esc(c)}${rv ? `<span class="cnt">${d[k] || 0}</span>` : ''}</div>`).join('')}</div>
      ${rv ? `<div class="row" style="justify-content:center">${(g.top || []).map((x, i) => `<span class="pill">${i + 1}. ${esc(x.n)} +${x.s}</span>`).join('')}</div>` : `<div class="stat"><div><b>${g.answered}</b><small>/ ${S.on}명 응답</small></div></div>`}`; break; }
    case 'quiz': case 'cho': {
      const rv = g.phase === 'rev';
      const top = g.id === 'cho' ? `<div class="hint">${esc(it.h || '초성')}</div><div class="huge cho" style="font-size:min(${(68 / Math.max(4, [...String(g.cho || '')].length)).toFixed(1)}vw,24vh,190px)">${esc(g.cho)}</div>`
        : `<div class="q">${esc(it.q)}</div>${rv ? '' : `<div class="blanks">${'<i></i>'.repeat(Math.min(12, g.alen || 0))}<span>${g.alen}글자</span></div>`}`;
      body = `${top}${rv ? `<div class="ans big">${esc(it.a)}</div>${it.e ? `<div class="expl">💡 ${esc(it.e)}</div>` : ''}` : ''}
      <div class="stat"><div><b>${g.correct}</b><small>명 정답</small></div><div><b>${g.answered}</b><small>명 도전</small></div></div>
      <div class="row firsts">${(g.firsts || []).map((n, i) => `<span class="pill${i < 3 ? ' gold' : ''}">${i + 1}. ${esc(n)}</span>`).join('')}</div>`; break; }
    case 'ox': {
      const rv = g.phase === 'rev';
      body = `<div class="q">${esc(it.q)}</div><div class="ox"><div class="o ${rv && it.a !== 'O' ? 'dim' : rv ? 'win' : ''}"><b>O</b>${rv ? `<span class="pill">${g.dist?.O || 0}명</span>` : ''}</div><div class="x ${rv && it.a !== 'X' ? 'dim' : rv ? 'win' : ''}"><b>X</b>${rv ? `<span class="pill">${g.dist?.X || 0}명</span>` : ''}</div></div>
      ${rv && it.e ? `<div class="expl">💡 ${esc(it.e)}</div>` : ''}<div class="stat"><div><b>${g.alive}</b><small>생존</small></div>${rv ? `<div><b style="color:var(--hot)">${g.out}</b><small>이번 탈락</small></div>` : `<div><b>${g.answered}</b><small>응답</small></div>`}</div>`;
      if (rv && g.canRevive) extra = `<button class="ghost" data-a="revive">패자부활 (방금 탈락자 복귀)</button>`; break; }
    case 'bal': {
      const live = g.phase === 'rev' ? g.dist : g.live || { A: 0, B: 0 }, t = (live.A + live.B) || 1, pa = Math.round(live.A / t * 100), rv = g.phase === 'rev';
      body = `<div class="bal${rv ? ' rv' : ''}" style="--pa:${rv ? pa : 50}"><div class="a"><div class="t">${esc(it.a)}</div>${rv ? `<div class="pct">${pa}%</div><span class="pill">${live.A}명</span>` : ''}</div><div class="b"><div class="t">${esc(it.b)}</div>${rv ? `<div class="pct">${100 - pa}%</div><span class="pill">${live.B}명</span>` : ''}</div><div class="vs">VS</div></div>
      ${rv ? `<p class="mute" style="font-size:20px;margin:0">${live.A === live.B ? '정확히 반반!' : '소수파에게 +100점 보너스'}</p>` : `<div class="stat"><div><b>${live.A + live.B}</b><small>명 투표 중 · 결과는 공개 때</small></div></div>`}`; break; }
    case 'sync': {
      const rv = g.phase === 'rev', d = g.dist || { A: 0, B: 0 }, t = (d.A + d.B) || 1, pa = Math.round(d.A / t * 100);
      body = `<div class="bal${rv ? ' rv' : ''}" style="--pa:${rv ? pa : 50}"><div class="a"><div class="t">${esc(it.a)}</div>${rv ? `<div class="pct">${pa}%</div>` : ''}</div><div class="b"><div class="t">${esc(it.b)}</div>${rv ? `<div class="pct">${100 - pa}%</div>` : ''}</div><div class="vs">VS</div></div>`;
      if (!rv) body += `<div class="stat"><div><b>${g.answered}</b><small>/ ${S.on}명 선택 · ${S.teamMode ? '우리 팀 다수와 같은 답을 고르세요' : '다수와 같은 답을 고르세요'}</small></div></div>`;
      else body += `<div class="sync">${(g.sync || []).map(x => `<div class="sy" style="--c:${TC(S.teamMode ? x.i : 1)}"><b>${S.teamMode ? esc(S.teamNames[x.i]) : '전체'}</b><div class="sb"><i style="width:${x.ratio}%"></i></div><span>싱크 ${x.ratio}% · ${x.maj ? (x.maj === 'A' ? 'A' : 'B') + ' 다수' : '반반'}</span></div>`).join('')}</div>`;
      break; }
    case 'rps': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = `<div class="q">${IT(g, '단체 가위바위보')}</div>${rule(`${sideNote()} 휴대폰에서 가위·바위·보 중 하나를 고르면, 팀원 다수가 낸 손이 우리 팀의 손이 됩니다. 모든 팀과 동시에 붙어 이긴 팀 수만큼 승리! 3라운드.`)}<div class="hands idle"><span>✌️</span><span>✊</span><span>🖐️</span></div>`;
      else if (g.phase === 'go') body = `<div class="hands bob"><span>✌️</span><span>✊</span><span>🖐️</span></div><div class="q">무엇을 낼까요?</div><div class="stat"><div><b>${g.done}</b><small>/ ${S.on}명 냈어요</small></div></div>${sidePills(g)}`;
      else if (g.solo) { const rs = g.res || {}, a = rs.all || {};
        body = `<div class="callout">가위! 바위! 보!</div><div class="sides rpsrev">${['S', 'R', 'P'].map((h, i) => `<div class="sd" style="--c:${TC(i)}"><h3>${HN[h]}</h3><div class="hand"><span class="fist">✊</span><span class="real">${HANDS[h]}</span></div><b class="late">${a[h] || 0}명</b></div>`).join('')}</div><div class="row firsts late">${(rs.best || []).map(x => `<span class="pill gold">${esc(x.n)} ${HANDS[x.h]} ${x.w}명 이김</span>`).join('')}</div>`; }
      else { const rs = g.res || { hand: [], cnt: [], beat: [] }, mx = Math.max(...(rs.beat || [0]));
        body = `<div class="callout">가위! 바위! 보!</div><div class="sides rpsrev">${g.sideNames.map((n, i) => { const c = rs.cnt[i] || { R: 0, P: 0, S: 0 }, h = rs.hand[i], w = mx > 0 && rs.beat[i] === mx; return `<div class="sd${w ? ' win' : ''}" style="--c:${TC(g.sideC[i])}"><h3>${esc(n)}</h3><div class="hand"><span class="fist">✊</span><span class="real">${h ? HANDS[h] : '–'}</span></div><b class="late">${h ? HN[h] : '안 냄'}</b><small class="late">바위 ${c.R} · 가위 ${c.S} · 보 ${c.P}</small><span class="pill late">이번 ${rs.beat[i] || 0}승 · 누적 ${g.wins[i]}승</span></div>`; }).join('')}</div>`; }
      break; }
    case 'escape': {
      const L = g.nl || 5, doors = (k, done, c) => `<div class="doors" style="--c:${c}">${Array.from({ length: L }, (_, i) => `<i class="${i < k ? 'open' : i === k && !done ? 'now' : ''}">${i < k ? '🔓' : '🔒'}</i>`).join('')}</div>`;
      if (g.phase === 'intro') body = `<div class="hint">방탈출 · ${esc(g.sc)}</div><div class="q" style="font-size:clamp(28px,3.4vw,52px)">${esc(g.intro)}</div>${rule(g.solo ? `개인전: ${soloRules('escape').join('. ')}.` : `${sideNote()} 팀원마다 휴대폰에 <b>서로 다른 쪽지</b>가 떠요. 내 쪽지를 소리 내어 알려 주고, 단서를 모아 자물쇠 번호를 찾으면 아무나 입력! 자물쇠 ${L}개를 먼저 다 연 팀이 탈출합니다. 막히면 휴대폰의 힌트 버튼(+30초).`)}<div class="roomline">${(g.rooms || []).map((n, i) => `<span><b>${i + 1}</b>${esc(n)}</span>`).join('<i>›</i>')}</div>`;
      else if (g.phase === 'count') body = countView(g) + sidePills(g);
      else { const ts = (g.teams || []).slice(); if (g.phase === 'rev' && g.order) ts.sort((a, b) => g.order.indexOf(a.n) - g.order.indexOf(b.n));
        body = `${g.phase === 'rev' ? `<div class="q">${ts[0] && ts[0].ms != null ? esc(ts[0].n) + ' 탈출 1등!' : '아무도 탈출하지 못했어요'}</div>` : `<div class="hint">방탈출 · ${esc(g.sc)}</div>`}<div class="escb">${ts.map(t => { const c = TC(t.c), done = t.ms != null;
          return `<div class="escrow${done ? ' done' : ''}" style="--c:${c}"><span class="tn">${esc(t.n)}${g.solo ? '' : `<small>${t.cnt}명</small>`}</span>${doors(t.k, done, c)}<span class="st">${done ? `<span style="white-space:nowrap">탈출! <b>${(t.ms / 60000 | 0)}분 ${String(Math.round(t.ms / 1000) % 60).padStart(2, '0')}초</b>${t.rank ? ` · ${t.rank}등` : ''}</span>` : t.k < L ? `${t.k + 1}. ${esc(g.rooms?.[t.k] || '')}` : ''}${t.hints ? `<small>힌트 ${t.hints}번 (+${t.hints * 30}초)</small>` : ''}</span></div>`; }).join('')}</div>`; }
      break; }
    case 'bak': {
      if (g.phase === 'intro') body = `<div class="q">${IT(g, '하늘 박 터뜨리기')}</div>${rule(`${sideNote()} 휴대폰 위쪽에서 박이 좌우로 흔들려요. 박이 <b>날아갈 쪽</b>을 보고 아래 오재미를 위로 휙 쓸어 올리세요. 맞힐 때마다 우리 팀 박에 금이 가고, 가장 먼저 100%를 채운 팀의 박이 터집니다!`)}<div class="bakrow${g.sideNames.length > 4 ? ' many' : ''}">${[0, 1].map(i => bakHTML(i, 0, i ? 'var(--hot)' : 'var(--sky)')).join('')}</div>`;
      else if (g.phase === 'count') body = countView(g) + sidePills(g);
      else body = `<div class="bakrow${g.sideNames.length > 4 ? ' many' : ''}">${g.sideNames.map((n, i) => { const pc = g.pct?.[i] || 0; return `<div class="bkcol" style="--c:${TC(g.sideC[i])}">${bakHTML(i, pc, TC(g.sideC[i]), g.phase === 'go' ? g.t0 : 0)}<div class="hbar"><i style="width:${pc}%"></i><b>${pc}%</b></div><h3>${esc(n)}</h3><small>${g.solo ? '' : g.sideN[i] + '명 · '}명중 ${g.hits?.[i] || 0}</small></div>`; }).join('')}</div>${winLine(g)}`;
      break; }
    case 'flip': {
      if (g.phase === 'intro') body = `<div class="q">${IT(g, '컬러 판 뒤집기 배틀')}</div>${rule(`${sideNote()} 휴대폰에 이 판이 그대로 나옵니다. 다른 팀 색 칸을 눌러 우리 팀 색으로 뒤집으세요. 끝났을 때 칸이 가장 많은 팀 승리!`)}`;
      else if (g.phase === 'count') body = countView(g) + sidePills(g);
      else body = `<div class="fgrid" style="grid-template-columns:repeat(${g.cols},1fr)">${[...(g.board || '')].map(v => `<i style="background:${TC(g.sideC[+v])}"></i>`).join('')}</div><div class="row" style="justify-content:center">${(g.solo ? [] : g.sideNames).map((n, i) => `<span class="pill" style="font-size:22px;background:${TC(g.sideC[i])};color:#111">${esc(n)} ${g.cnt?.[i] || 0}칸</span>`).join('')}</div>${winLine(g)}`;
      break; }
    case 'cube': case 'match': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = g.id === 'cube' ? `<div class="q">${IT(g, '큐브 맞추기')}</div>${rule('휴대폰의 3×3 판에서 ▶ 버튼은 가로줄을, ▼ 버튼은 세로줄을 한 칸씩 밀어요. 큰 화면의 목표 무늬와 똑같이 만들면 끝! 먼저 맞춘 순서대로 점수, 3라운드.')}${cubeGrid('012312030', 'mid')}`
        : `<div class="q">${IT(g, '성냥개비 옮기기')}</div>${rule('휴대폰에서 성냥개비를 눌러 집고, 놓을 자리를 누르세요. <b>수식</b>: 한 개만 옮겨 맞는 식 만들기. <b>모양</b>: 정해진 개수만 옮겨 정사각형 개수 맞추기. 라운드마다 조금씩 어려워져요.')}${eqSVG('0110000011111101101101'.padEnd(22, '0'))}`;
      else if (g.phase === 'go') body = (g.id === 'cube' ? `<div class="mute" style="font-size:22px">목표 무늬</div>${cubeGrid(g.target || '', 'big')}` : `<div class="task">${matchTask(g)}${g.hint ? ' <span class="pill gold">💡 깜빡이는 성냥을 옮겨 보세요</span>' : ''} <span class="pill">${['', '쉬움', '보통', '어려움'][g.plv] || ''}</span></div>${g.kind === 'shape' ? `<p class="mute" style="margin:0;font-size:18px">지금 정사각형 ${g.mk0}개 · 남는 성냥 없이 모두 정사각형의 변이 되어야 해요</p>` : ''}${g.hint ? matchPic(g, g.st || '', [...g.hint].map(v => v === '1')).replace(/mst hi/g, 'mst hint') : matchPic(g, g.st || '')}`)
        + `<div class="stat"><div><b>${g.solved}</b><small>/ ${S.on}명 성공</small></div></div><div class="row firsts">${(g.firsts || []).map((n, i) => `<span class="pill${i < 3 ? ' gold' : ''}">${i + 1}. ${esc(n)}</span>`).join('')}</div>`;
      if (g.id === 'match' && g.phase === 'go' && !g.hint) extra = `<button class="ghost" data-a="hint">💡 힌트 보여 주기</button>`;
      if (g.phase !== 'intro' && g.phase !== 'go') { let ans = ''; if (g.id === 'match' && g.sol) { const hi = [...g.sol].map((v, i) => v !== g.st[i]); ans = `<div class="mute" style="font-size:22px">정답 예시 · 빛나는 성냥이 옮긴 자리</div>${matchPic(g, g.sol, hi, g.st)}`; } else if (g.id === 'cube') ans = cubeGrid(g.target || '', 'mid');
        body = `<div class="q" style="font-size:clamp(26px,3vw,44px)">${g.round}라운드 · ${g.solved}명 성공</div>${ans}${rankList(g.top, x => (x.ms / 1000).toFixed(1) + '초')}`; }
      break; }
    case 'liar': {
      const order = (cur, rv) => `<div class="stagerow">${(g.stage || []).map((p, i) => `<div class="sp${cur === i ? ' now' : ''}${rv && p.id === g.liarId ? ' liar' : ''}${!rv && g.phase === 'guess' && p.id === g.liarId ? ' liar' : ''}"><span class="no">${i + 1}</span><b>${esc(p.n)}</b>${(rv || g.phase === 'guess') ? `<small>${g.tally?.[p.id] || 0}표</small>` : ''}</div>`).join('')}</div>`;
      if (g.phase === 'setup') body = `<div class="q">${IT(g, '라이어 찾기')}</div>${rule(`무대로 <b>${g.stageN}명</b>을 무작위로 부릅니다. 한 명만 제시어를 모르는 라이어! ${g.fool ? '<b>바보 라이어 모드</b>: 라이어도 비슷한 다른 단어를 받아서 자기가 라이어인지 몰라요.' : '라이어로 지목되면 제시어를 맞혀 역전할 기회가 있어요.'} 차례대로 한 마디씩 ${g.laps}바퀴 설명한 뒤 객석이 투표합니다.`)}<div class="mute" style="font-size:20px">카테고리를 고르면 바로 시작해요</div><div class="row" style="justify-content:center">${g.cats.map((c, i) => `<button class="pri" data-liar="${i}" style="min-height:64px;font-size:22px">${esc(c)}</button>`).join('')}<button class="ghost" data-liar="${Math.floor(Math.random() * g.cats.length)}" style="min-height:64px;font-size:22px">🎲 아무거나</button></div>`;
      else if (g.phase === 'show') {
        const n = (g.stage || []).length, cur = g.turn >= 0 ? g.turn % n : -1, lap = g.turn >= 0 ? Math.floor(g.turn / n) + 1 : 0;
        body = `<div class="hint">카테고리</div><div class="q">${esc(g.cat)}</div>${order(cur)}`
          + (g.turn < 0 ? `<p class="rule2">무대 위 사람은 휴대폰을 <b>꾹 눌러</b> 제시어를 확인하세요. 다른 사람이 못 보게!</p>`
            : `<div class="speaker" data-k="sp${g.turn}"><span>🎤 ${lap} / ${g.laps}바퀴</span><b>${esc(g.stage[cur]?.n)}</b><small>님, 제시어를 한 마디로 설명해 주세요</small></div>`);
        if (g.turn >= 0) extra = `<button class="ghost" data-a="liarVote">설명 그만, 바로 투표</button>`;
      }
      else if (g.phase === 'vote') body = `<div class="q">라이어는 누구?</div>${order(-1)}<div class="stat"><div><b>${g.votes}</b><small>표 도착 · 휴대폰에서 투표</small></div></div>`;
      else if (g.phase === 'guess') body = `<div class="hint">가장 많이 지목된 사람</div><div class="huge" style="font-size:clamp(48px,6vw,96px);background:none;-webkit-text-fill-color:currentColor;color:var(--sun)">${esc(g.liar)}</div><div class="q" style="font-size:clamp(26px,2.8vw,44px)">라이어가 맞습니다! 🎯</div><p class="rule2">하지만 마지막 기회! 라이어가 제시어를 맞히면 <b>라이어 승리</b>예요. 휴대폰으로 입력 중…</p>${order(-1)}`;
      else if (g.phase === 'rev') {
        const why = !g.caught ? (g.topId ? '엉뚱한 사람이 지목됐어요' : '표가 갈려 아무도 지목되지 않았어요') : g.liarWin ? `제시어를 맞혔어요: "${esc(g.guess?.t)}"` : g.guess ? `"${esc(g.guess.t)}"… 아쉽게 틀렸어요` : g.fool ? '바보 라이어 검거!' : '제시어를 맞히지 못했어요';
        body = `<div class="verdict ${g.liarWin ? 'lw' : 'cw'}">${g.liarWin ? '라이어 승리!' : '시민 승리!'}</div><div class="mute" style="font-size:22px">${why}</div>
        <div class="reveal2"><div><small>라이어</small><b>${esc(g.liar)}</b></div><div><small>제시어</small><b class="gold">${esc(g.word)}</b></div>${g.fool ? `<div><small>라이어가 받은 단어</small><b>${esc(g.fake)}</b></div>` : ''}</div>${order(-1, true)}`;
      } break; }
    case 'curl': case 'arch': case 'bowl': case 'bat': {
      if (g.phase === 'count') body = countView(g) + sidePills(g);
      else if (g.phase === 'go' || g.phase === 'rev') { const f = (g.feed || []).slice(-6).reverse(), nm = s => g.sideNames?.[s] || '';
        const lbl = x => g.id === 'bat' ? { hr: '홈런!', '2b': '2루타', '1b': '안타', foul: '파울', k: '헛스윙' }[x.res] : g.id === 'bowl' ? (x.pins === 10 ? '스트라이크!' : x.gut ? '거터' : x.pins + '핀') : x.pts + '점';
        body = `${use3d(g) ? g3d(g) : `<div class="spfeed2d">${f.map(x => `<div class="sf" style="--c:${TC(g.sideC[x.s])}"><b>${esc(x.n)}</b><span>${lbl(x)}</span></div>`).join('') || '<p class="mute">휴대폰에서 첫 기록을 기다리는 중…</p>'}</div>`}
        <div class="row" style="justify-content:center">${g.sideNames.map((n, i) => !g.solo && g.sideN?.[i] ? `<span class="pill" style="font-size:22px;background:${TC(g.sideC[i])};color:#111">${esc(n)} 평균 ${g.avg?.[i] ?? 0}${g.u} · ${g.done?.[i] || 0}/${g.sideN[i] * (g.nshot || 3)}</span>` : '').join('')}</div>
        ${g.phase === 'go' && !g.solo && g.top?.length ? `<div class="row firsts">${g.top.map((x, i) => `<span class="pill" style="border-color:${TC(x.c)}">${i + 1}. ${esc(x.n)} ${x.v}${g.u}</span>`).join('')}</div>` : ''}${winLine(g)}`; }
      break; }
    case 'kart': {
      if (g.phase === 'intro') body = `<div class="q">${IT(g, '굽이굽이 카트 레이스')}</div>${rule(`${sideNote()} 각자 휴대폰에서 카트를 몰아요. 화면 <b>왼쪽·오른쪽을 꾹</b> 눌러 굽은 길을 따라가세요. 잔디로 나가면 느려지고, 콘에 부딪히면 멈칫, 노란 화살표를 밟으면 부스터! <b>팀원 평균 거리</b>로 겨뤄서 인원이 달라도 공평해요.`)}${kartMap(g, true)}`;
      else if (g.phase === 'count') body = countView(g) + sidePills(g);
      else body = `${use3d(g) ? g3d(g) : kartMap(g)}<div class="row" style="justify-content:center">${(g.solo ? [] : g.sideNames).map((n, i) => `<span class="pill" style="font-size:22px;background:${TC(g.sideC[i])};color:#111">${esc(n)} ${g.pct?.[i] ?? 0}%${g.fn?.[i] ? ` · 완주 ${g.fn[i]}명` : ''}</span>`).join('')}</div>
        ${g.phase === 'go' && !g.solo ? `<div class="row firsts">${(g.top || []).map((x, i) => `<span class="pill" style="border-color:${TC(x.c)}">${i + 1}. ${esc(x.n)} ${x.v}%</span>`).join('')}</div>` : ''}<div class="row firsts">${(g.finish || []).map((n, i) => `<span class="pill${i < 3 ? ' gold' : ''}">완주 ${i + 1}등 ${esc(n)}</span>`).join('')}</div>${winLine(g)}`;
      break; }
    case 'sky': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = `<div class="q">${IT(g, '낙하산 과녁 착지')}</div>${rule(`${sideNote()} 라운드마다 팀마다 <b>대표 한 명</b>이 뽑혀 낙하산을 타고 내려와요. 대표는 휴대폰의 ◀ ▶를 꾹 눌러 바람을 이기며 과녁 가운데로! 팀원은 큰 화면을 보고 "왼쪽!", "그대로!" 외쳐 주세요. 가운데 100점, 3라운드 합계로 승부.`)}<div class="skyhero"><span>🪂</span><i class="ring"></i></div>`;
      else if (g.phase === 'count') body = `<div class="hint">${g.round}라운드${g.solo ? (g.nAll > 8 ? ` · 큰 화면에는 ${g.nAll}명 중 8명이 나와요` : '') : ' 대표'}</div><div class="reps">${g.sideNames.map((n, i) => g.reps?.[i] ? `<div class="rp" style="--c:${TC(g.sideC[i])}">${g.solo ? '' : `<small>${esc(n)}</small>`}<b>${esc(g.reps[i])}</b></div>` : '').join('')}</div>${windTag(g.wind ?? g.w0)}${countView(g)}`;
      else if (use3d(g)) { const rv = g.phase === 'rev';
        body = `${rv ? '' : windTag(g.wind)}${g3d(g)}<div class="row" style="justify-content:center">${g.sideNames.map((n, i) => g.reps?.[i] ? `<span class="pill" style="font-size:22px;background:${TC(g.sideC[i])};color:#111">${esc(n)}${g.solo ? '' : ` · ${esc(g.reps[i])}`}${rv && g.land?.[i] ? ` · ${g.land[i].pts}점` : ''} · 누적 ${g.tot?.[i] || 0}점</span>` : '').join('')}</div>`; }
      else { const rv = g.phase === 'rev';
        body = `${rv ? '' : windTag(g.wind)}<div class="skyrow">${g.sideNames.map((n, i) => { if (!g.reps?.[i]) return ''; const l = g.land?.[i], c = TC(g.sideC[i]);
          const ch = rv && l ? `<i class="shadow" style="left:${skyL(l.x)}%"></i><div class="chute landed" style="left:${skyL(l.x)}%;top:78%"><span>🪂</span><b class="lp">${l.pts}점</b></div>` : `<i class="shadow" data-anim style="left:${skyL(g.x[i])}%"></i><div class="chute" data-anim data-x="${g.x[i]}" data-vx="${g.vx[i]}" data-at="${Date.now()}" data-t0="${g.t0}" data-fall="${g.fall}" style="left:${skyL(g.x[i])}%;top:0%"><span>🪂</span></div>`;
          return `<div class="skycol" data-k="sk${g.phase}${g.round}" style="--c:${c}"><div class="skyz"><i class="ring"></i>${ch}</div><h3>${esc(n)}</h3>${g.solo ? '' : `<small>대표 ${esc(g.reps[i])}</small>`}<span class="pill" style="background:${c};color:#111">누적 ${g.tot?.[i] || 0}점</span></div>`; }).join('')}</div>`; }
      break; }
    case 'run': {
      if (g.phase === 'intro') body = `<div class="q">${IT(g, '100m 달리기')}</div>${rule('휴대폰의 왼발, 오른발 버튼을 번갈아 빠르게 누르세요. 같은 발만 누르면 앞으로 안 갑니다. 먼저 100m 결승선을 통과한 순서대로 메달!')}`;
      else if (g.phase === 'count') body = countView(g);
      else {
        const lanes = S.teamMode && g.tp ? g.tp.map(t => ({ n: S.teamNames[t.i] + ' 팀', v: t.v, team: t.i, tm: 1 })) : [];
        const all = lanes.concat((g.top || []).slice().sort((a, b) => a.n < b.n ? -1 : 1));
        body = use3d(g) ? g3d(g) : `<div class="track">${all.map((x, i) => { const pc = Math.min(100, x.v / g.goal * 100), done = pc >= 100; return `<div class="tl" style="--c:${TC(x.team)}"><span class="ln">${i + 1}</span><div class="runner${done ? ' fin' : ''}" style="left:${(pc * 0.78).toFixed(1)}%"><span class="rc" data-anim data-i="${i}">${x.tm ? '🚩' : RUNNERS[hashN(x.n) % RUNNERS.length]}</span><b>${esc(x.n)}</b></div>${done ? '' : `<span class="m">${Math.round(pc)}m</span>`}</div>`; }).join('')}<div class="finish"></div></div>`;
        body += `<div class="row firsts">${(g.finish || []).map((n, i) => `<span class="pill${i < 3 ? ' gold' : ''}">${i + 1}등 ${esc(n)}</span>`).join('')}</div>
        ${g.phase === 'rev' && g.winTeam != null && S.teamMode ? `<div class="q">${esc(S.teamNames[g.winTeam])} 팀 승리!</div>` : ''}`;
      } break; }
    case 'tug': {
      if (g.phase === 'intro') body = `<div class="q">${IT(g, '단체 줄다리기')}</div>${rule(`${S.teamMode && S.teamCount === 2 ? '두 팀이 그대로 맞붙습니다.' : '참가자를 청팀과 홍팀으로 반씩 나눕니다.'} 휴대폰의 당겨! 버튼을 연타하세요. 1인당 연타 수로 계산해 인원 차이는 공정하게 보정합니다.`)}`;
      else if (g.phase === 'count' && g.solo) body = countView(g) + sidePills(g);
      else if (g.solo) body = `<div class="callout">${g.phase === 'go' ? '당겨!' : '그만!'}</div><div class="tugsolo">${g.solo.slice(0, 3).map((x, i) => `<div style="--c:${TC(x.c)}"><small>${i + 1}위</small><b>${esc(x.n)}</b><span>${x.l}</span></div>`).join('')}</div>${winLine(g)}`;
      else if (g.phase === 'count') body = countView(g) + `<div class="row">${(g.sideNames || []).map((n, i) => `<span class="pill" style="font-size:24px;background:${i ? 'var(--hot)' : 'var(--sky)'}">${esc(n)} ${g.sideN?.[i] || 0}명</span>`).join('')}</div>`;
      else { const pos = Math.max(-70, Math.min(70, g.pos || 0)), left = 50 - pos / 70 * 40;
        body = `<div class="row" style="width:100%;max-width:1200px;justify-content:space-between"><span class="disp" style="font-size:clamp(28px,4vw,56px);color:var(--sky)">${esc(g.sideNames[0])}</span><span class="disp" style="font-size:clamp(28px,4vw,56px);color:var(--hot)">${esc(g.sideNames[1])}</span></div>
        <div class="rope"><div class="zone" style="left:10%"></div><div class="zone" style="left:90%"></div><div class="mid"></div><div class="line" style="transform:translateX(${(left - 50) * 0.4}%)"></div><div class="flag" style="left:${left}%"></div></div>
        <div class="row" style="width:100%;max-width:1200px;justify-content:space-between"><span class="pill">${g.sideN[0]}명 · ${g.pull?.[0] || 0}회</span><span class="pill">${g.sideN[1]}명 · ${g.pull?.[1] || 0}회</span></div>
        ${g.phase === 'rev' ? `<div class="q">${g.win < 0 ? '무승부!' : esc(g.sideNames[g.win]) + ' 승리!'}</div>` : ''}`; }
      break; }
    case 'ten': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = `<div class="q">${IT(g, '10초 맞추기')}</div>${rule(`시작 신호와 함께 휴대폰 시계가 돌아갑니다. 3초 뒤 시계가 사라지면 속으로 세다가 정확히 10초에 멈춤! 오차 0.05초 이내면 퍼펙트 보너스 +500.${S.teamMode ? ' 팀 평균 오차가 가장 작은 팀이 승리합니다.' : ''}`)}`;
      else if (g.phase === 'go') body = `<div class="huge" id="tenclk" data-live="ten${g.round}">0.00</div><div class="stat"><div><b>${g.done}</b><small>/ ${S.on}명 멈춤</small></div></div>`;
      else body = `<div class="q" style="font-size:clamp(26px,3vw,44px)">${g.round}라운드 · 10초에 가장 가까운 사람${g.perfect ? ` · 퍼펙트 ${g.perfect}명!` : ''}</div>
        ${g.teams ? `<div class="row" style="justify-content:center">${g.teams.map((t, i) => `<span class="pill" style="font-size:20px;background:${TC(t.i)};color:#111">${i + 1}위 ${esc(S.teamNames[t.i])} 평균 오차 ${(t.avg / 1000).toFixed(2)}초</span>`).join('')}</div>` : ''}
        ${rankList(g.top, x => (x.ms / 1000).toFixed(2) + '초')}`;
      break; }
    case 'react': {
      info = g.round ? `${g.round} / ${g.rounds} 라운드` : '';
      if (g.phase === 'intro') body = `<div class="q">${IT(g, '반응속도 대결')}</div>${rule('휴대폰 화면이 빨간색일 때 기다리다가, 초록색으로 바뀌는 순간 터치! 미리 누르면 그 라운드는 실격입니다.')}`;
      else if (g.phase === 'wait') body = `<div class="react wait">기다려…</div>`;
      else if (g.phase === 'go') body = `<div class="react go">지금!</div><div class="stat"><div><b>${g.done}</b><small>명 터치</small></div><div><b style="color:var(--hot)">${g.fouls}</b><small>부정출발</small></div></div>`;
      else body = `<div class="q" style="font-size:clamp(26px,3vw,44px)">${g.round}라운드 기록</div>${rankList(g.top, x => x.ms + 'ms')}`;
      break; }
    case 'draw': {
      if (g.phase === 'ready') body = `<div class="drum idle">🎁</div><div class="q">${IT(g, '경품 추첨')}</div><div class="stat"><div><b>${g.pool}</b><small>명 중 한 명</small></div></div>`;
      else if (g.phase === 'spin') body = `<div class="hint">두구두구…</div><div class="reel" id="reel" data-live="reel${g.di}"><div class="strip" id="strip"></div><i class="shade"></i></div>`;
      else body = `<div class="hint">${CH.on ? '축복합니다!' : '축하합니다!'}</div><div class="winner"><span class="wring"></span><b style="${fitName(g.wname, 9, 'clamp(60px,10vw,160px)')}">${esc(g.wname)}</b></div><p class="mute" style="font-size:20px">당첨자 휴대폰에 알림이 떴어요. 화면을 보여 주세요!</p>`;
      extra = `<button class="ghost" data-a="drawex">이미 당첨된 사람 제외: ${g.exclude ? '켬' : '끔'}</button>`; break; }
  }
  if (g.phase === 'intro' && INTRO[g.id]) { body = introView(g); if (PRACTICE.includes(g.id)) extra = `<button class="ghost" data-a="practice">🔁 연습하기 (점수 없음)</button>`; }
  const st = standings(g); if (st && st.length > 1) body = `<div class="withrank">${rankBoard(st)}<div class="wrm">${body}</div></div>`;
  if (g.phase === 'go' && (st || ['escape', 'run', 'tug'].includes(g.id))) body += `<div class="tick" id="tick" data-live="tick${g.id}"></div>`;
  if (g.practice) info = '🔁 연습 중 · 점수 없음';
  if (g.phase === 'end' && g.id === 'sync' && g.syncRank) {
    info = '';
    body = `<div class="q">${IT(g, '팀 싱크 밸런스')} 결과</div><div class="sync">${g.syncRank.map((x, k) => `<div class="sy" style="--c:${TC(S.teamMode ? x.i : 1)}"><b>${k + 1}위 ${S.teamMode ? esc(S.teamNames[x.i]) : '전체'}</b><div class="sb"><i style="width:${x.v}%"></i></div><span>평균 싱크 ${x.v}%</span></div>`).join('')}</div>${S.teamMode ? '<p class="mute" style="font-size:20px">1위 팀 전원 +300점</p>' : ''}${rankList(g.rank, x => '+' + x.s)}`;
  } else if (g.phase === 'end') {
    info = '';
    body = `<div class="q">${esc(g.name)} 결과</div>${g.sideRank ? `<p class="mute" style="font-size:20px">${g.id === 'escape' ? '탈출 순위 · 자물쇠 하나에 팀 전원 +100, 탈출 1등 팀 +1000점' : '팀 순위 · 이긴 팀 전원 +300점'}</p>` : ''}${g.id === 'ox' ? `<div class="stat"><div><b>${g.alive}</b><small>명 최후 생존 · 각 +500점</small></div></div><div class="row" style="justify-content:center;max-width:1100px">${(g.survivors || []).map(n => `<span class="chip">${esc(n)}</span>`).join('')}</div>` : ''}${g.teamRank?.length ? `<div class="row" style="justify-content:center">${g.teamRank.map((t, i) => `<span class="pill" style="font-size:${i ? 20 : 28}px;background:${TC(t.i)};color:#111">${i + 1}위 ${esc(S.teamNames[t.i])}${i ? '' : ' 팀'} · 1인 평균 ${t.v}점</span>`).join('')}</div>` : ''}${podium(g.rank, x => typeof x.s === 'number' ? '+' + x.s : x.s)}`;
  }
  if (CH.on && (g.phase === 'intro' || g.phase === 'end' || (g.id === 'draw' && g.phase === 'ready') || (g.id === 'liar' && g.phase === 'setup'))) body += CH.verse(g.id, g.phase === 'end' ? 'sm' : '');
  const pr = primary(g), k = [g.id, g.phase, g.i, g.round || 0].join('-');
  return `<section class="stg" data-k="${k}"><div class="bar"><button class="ghost" data-a="end">← 게임 목록</button><h2>${esc(g.name)}</h2>${g.mode == null || g.id === 'draw' ? '' : `<span class="pill">${g.mode ? '팀전' : '개인전'}</span>`}${lvPill(g)}${info ? `<span class="pill">${info}</span>` : ''}${tm}</div>
  <div class="screen">${body}${mini()}</div>
  <div class="ctrl">${extra}${pr ? `<button class="pri go" data-a="next">${pr} <small style="opacity:.6">(Space)</small></button>` : ''}${g.phase === 'end' ? `<button class="pri go" data-a="end">게임 목록으로</button><button class="ghost" data-a="board">전체 점수판</button>` : ''}</div></section>`;
}
let tenStart = 0, tenKey = '';
setInterval(() => { const c = $('#tenclk'); if (!c || S?.game?.id !== 'ten') return; const k = S.game.round; if (k !== tenKey) { tenKey = k; tenStart = Date.now(); } const t = (Date.now() - tenStart) / 1000; c.textContent = t < 3 ? t.toFixed(2) : '?.??'; }, 50);
// 카트 레이스 큰 화면: 타원 경주로 위에 팀 카트(팀원 평균 거리만큼 한 바퀴)
const KT = { cx: 500, cy: 215, a: 290, R: 150 };
function kartXY(u, off) { const { cx, cy, a } = KT, r = KT.R + off, L = [a, Math.PI * r, 2 * a, Math.PI * r, a], T = L.reduce((x, y) => x + y, 0); let d = Math.max(0, Math.min(1, u)) * T;
  if (d <= L[0]) return [cx + d, cy + r, 0]; d -= L[0];
  if (d <= L[1]) { const t = d / r; return [cx + a + r * Math.sin(t), cy + r * Math.cos(t), -t * 180 / Math.PI]; } d -= L[1];
  if (d <= L[2]) return [cx + a - d, cy - r, -180]; d -= L[2];
  if (d <= L[3]) { const t = d / r; return [cx - a - r * Math.sin(t), cy - r * Math.cos(t), -180 - t * 180 / Math.PI]; } d -= L[3];
  return [cx - a + d, cy + r, -360]; }
function kartMap(g, demo) {
  const { cx, cy, a, R } = KT, path = `M${cx},${cy + R} H${cx + a} A${R},${R} 0 0 0 ${cx + a},${cy - R} H${cx - a} A${R},${R} 0 0 0 ${cx - a},${cy + R} Z`;
  const n = (g.sideNames || ['청팀', '홍팀']).length, cars = (g.sideNames || ['청팀', '홍팀']).map((nm, i) => { if (!demo && !g.sideN?.[i]) return ''; const u = demo ? 0.08 + i * 0.05 : (g.pct?.[i] || 0) / 100, [x, y, ang] = kartXY(u, (i - (n - 1) / 2) * Math.min(26, 90 / n));
    return `<div class="kcar" style="--c:${demo ? (i ? 'var(--hot)' : 'var(--sky)') : TC(g.sideC[i])};left:${(x / 10).toFixed(2)}%;top:${(y / 4.3).toFixed(2)}%"><i style="transform:translate(-50%,-50%) rotate(${ang.toFixed(1)}deg)"></i><b class="${i % 2 ? 'dn' : ''}">${esc(nm)}${demo ? '' : ` ${g.pct?.[i] ?? 0}%`}</b></div>`; }).join('');
  return `<div class="kmap"><svg viewBox="0 0 1000 430" aria-hidden="true"><path d="${path}" class="kedge"/><path d="${path}" class="kroad"/><path d="${path}" class="kmid"/><line x1="${cx}" y1="${cy + R - 46}" x2="${cx}" y2="${cy + R + 46}" class="kline"/><text x="${cx}" y="${cy + 18}" class="ktxt">🏁 출발 · 결승</text></svg>${cars}</div>`;
}
const skyL = x => ((Math.max(-1.5, Math.min(1.5, x)) + 1.5) / 3 * 100).toFixed(2);
const windTag = w => { w = +w || 0; const m = Math.abs(w), lv = m < 0.3 ? '약함' : m < 0.55 ? '보통' : '강함'; return `<div class="wind">바람 <b>${w < 0 ? '← 왼쪽으로' : '오른쪽으로 →'}</b> <span class="pill">${lv}</span></div>`; };
const countView = g => `<div class="huge cnt" id="cd" data-live="cd">3</div>`;
/* 큰 화면 3D(카트·낙하산·달리기). WebGL이 안 되거나 주소에 ?2d 가 붙으면 예전 2D 그대로 */
const NO3D = /[?&]2d\b/.test(location.search);
const use3d = g => !NO3D && window.H3D?.ok && H3D.ids.includes(g.id) && (g.phase === 'go' || g.phase === 'rev');
const g3d = g => `<div class="g3d" id="g3d" data-live="g3d${g.id}"></div>`;
window.addEventListener('h3d', () => { lastHTML = ''; render(); });
const sideNote = () => S.game?.solo ? '개인전: 각자 기록으로 겨룹니다.' : S.teamMode ? `${S.teamCount}팀이 그대로 겨룹니다.` : '참가자를 청팀과 홍팀으로 반씩 나눕니다.';
const SOLOR = { // 개인전 규칙 (모션 4종은 '팀원 평균'만 '개인 합계'로 바꿈)
  tug: ['편을 나누지 않고 각자 당겨요', '휴대폰의 <b>당겨!</b> 버튼을 빠르게 연타', '가장 많이 당긴 사람이 1등'],
  bak: ['휴대폰 위쪽에서 내 박이 좌우로 흔들려요', '박이 올 쪽으로 오재미를 <b>위로 휙</b> 쓸어 올리기', '먼저 게이지 100%를 채운 사람이 1등'],
  flip: ['휴대폰에 큰 화면과 같은 판이 나와요', '색이 다른 칸을 눌러 <b>내 색</b>으로 뒤집기', '가장 많이 뒤집은 사람이 1등'],
  rps: ['가위·바위·보 중 하나를 고르기', '다른 참가자 <b>모두와 동시에</b> 맞대결', '많이 이길수록 고득점 · 3라운드'],
  kart: ['화면 <b>왼쪽·오른쪽을 꾹</b> 눌러 운전', '잔디는 느려지고 콘은 멈칫, 노란 화살표는 부스터', '<b>가장 멀리 간 사람</b>이 1등'],
  sky: ['모두가 각자 낙하산을 타고 내려와요', '◀ ▶를 꾹 눌러 바람을 이기고 과녁 가운데로', '가운데 100점 · 3라운드 합계로 순위'],
  escape: ['쪽지를 혼자서 모두 보고 풀어요', '단서로 자물쇠 번호를 찾아 입력', '자물쇠를 먼저 다 연 사람이 1등 · 힌트는 +30초']
};
const soloRules = id => SOLOR[id] || (INTRO[id]?.[1] || []).map(x => x.replace(/<b>팀원 평균 \S+<\/b>/, '<b>개인 합계</b>'));
const sidePills = g => g.solo ? `<p class="mute" style="font-size:22px">개인전 · ${g.nAll}명이 겨룹니다</p>` : `<div class="row" style="justify-content:center">${(g.sideNames || []).map((n, i) => `<span class="pill" style="font-size:24px;background:${TC(g.sideC[i])};color:#111">${esc(n)} ${g.sideN?.[i] || 0}명</span>`).join('')}</div>`;
const winLine = g => g.solo ? (g.phase === 'rev' && g.winN ? `<div class="q">${g.winN.length ? g.winN.map(esc).join(' · ') + ' 1등!' : '기록이 없어요'}</div>` : '') : g.phase === 'rev' && g.win ? `<div class="q">${g.win.length ? g.win.map(i => esc(g.sideNames[i])).join(' · ') + ' 승리!' : '무승부!'}</div>` : '';
let cdLast = 0; setInterval(() => { const c = $('#cd'); if (!(c && S?.game?.endsAt)) { cdLast = 0; return; } const n = Math.max(1, Math.ceil((S.game.endsAt - (Date.now() + offset)) / 1000)); if (n !== cdLast) { cdLast = n; c.textContent = n; c.animate?.([{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,1.4,.4,1)' }); SFX.count(n); } }, 100);

/* 경품 추첨 릴: 이름이 세로로 빠르게 돌다가 서서히 느려지며 당첨자에서 멈춤 */
let reelRAF = 0;
function slotStart() { cancelAnimationFrame(reelRAF); }
// 소속부서까지 붙어 긴 이름은 한 줄에 들어가게 글자를 줄임
const fitName = (n, max, size) => { const l = String(n || '').length; return l > max ? `white-space:nowrap;font-size:calc(${size} * ${(max / l).toFixed(2)})` : ''; };
function slotBind() {
  const g = S.game, strip = $('#strip'), reel = $('#reel'); if (!strip || !reel || strip.dataset.on) return; strip.dataset.on = 1;
  const base = g.names?.length ? g.names : [g.wname], list = []; while (list.length < 46) list.push(...base); list.length = 46; list.push(g.wname, ...base.slice(0, 2));
  strip.innerHTML = list.map(n => `<div style="${fitName(n, 11, 'clamp(36px,5vw,76px)')}">${esc(n)}</div>`).join('');
  const H = reel.clientHeight / 3, last = 46, t0 = performance.now(), dur = Math.max(1500, g.endsAt - offset - Date.now() - 150); let prev = -1;
  const ease = x => 1 - Math.pow(1 - x, 4);
  const step = now => { if (!strip.isConnected) return; const x = Math.min(1, (now - t0) / dur), pos = ease(x) * last; strip.style.transform = `translateY(${-(pos - 1) * H}px)`;
    const k = Math.round(pos); if (k !== prev) { prev = k; [...strip.children].forEach((e, i) => e.classList.toggle('on', i === k)); if (x < 1) SFX.roll(); }
    if (x < 1) reelRAF = requestAnimationFrame(step); };
  reelRAF = requestAnimationFrame(step);
}
/* 하늘 박: 팀마다 하나씩 매달려 같은 박자로 흔들림. 명중하면 흔들리고 금이 감 */
const bakSwing = t0 => Math.sin(2 * Math.PI * ((Date.now() + offset) - t0) / 3400);
function bakHTML(i, pc, col, t0 = 0) {
  const crack = `<svg class="crk" viewBox="0 0 100 100"><path d="M50 4 L44 26 L54 40 L46 58" style="opacity:${pc >= 25 ? 1 : 0}"/><path d="M54 40 L68 50 L64 66" style="opacity:${pc >= 50 ? 1 : 0}"/><path d="M46 58 L32 70 L38 88" style="opacity:${pc >= 75 ? 1 : 0}"/></svg>`;
  return `<div class="bakw${t0 ? ' sw' : ''}" data-anim data-t0="${t0}" data-bi="${i}" style="--c:${col}"><i class="rp"></i><div class="bk${pc >= 100 ? ' open' : ''}"><i class="h1"></i><i class="h2"></i>${crack}<span class="ban">축 승리!</span></div></div>`;
}
function bakShake(i) { const e = document.querySelector(`.bakw[data-bi="${i}"] .bk`); e?.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.12) rotate(-6deg)' }, { transform: 'scale(.96) rotate(4deg)' }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' }); }

function board() {
  const top = players.slice().sort((a, b) => b.s - a.s).slice(0, 10);
  const teams = S.teams ? S.teams.slice().sort((a, b) => b.s - a.s) : null;
  return `<section style="display:flex;flex-direction:column;flex:1"><div class="bar"><button class="ghost" data-a="back">← 돌아가기</button><h2>점수판</h2><span class="pill">이름을 누르면 내보내기</span></div><div class="screen" style="justify-content:flex-start">
  ${teams ? `<div class="row" style="justify-content:center">${teams.map((t, i) => `<div class="pill" style="font-size:22px;background:${TC(t.i)};color:#111">${i + 1}위 ${esc(t.n)} ${t.s}점 · ${t.m}명</div>`).join('')}</div>` : ''}
  <div class="list">${top.map((p, i) => `<button class="li" data-kick="${esc(p.id)}" data-name="${esc(p.n)}" style="--c:${TC(p.t)};text-align:left"><span class="r">${i + 1}</span>${S.teamMode ? '<span class="dot"></span>' : ''}<span>${p.d ? `<small class="mute" style="font-size:.7em">${esc(p.d)}</small> ` : ''}${esc(p.n)}</span><span class="s">${p.s}점</span></button>`).join('') || '<p class="mute">아직 참가자가 없어요</p>'}</div>
  <p class="note">전체 ${players.length}명 · 접속 중 ${S.on}명</p></div></section>`;
}
function awardView() {
  const aw = S.aw && (S.awards || []).find(x => x.id === S.aw);
  if (aw) { const one = aw.w && aw.w.length === 1, nm = w => (w.d ? w.d + ' ' : '') + w.n;
    return `<section style="display:flex;flex-direction:column;flex:1"><div class="bar"><button class="ghost" data-a="awList">← 시상식으로</button><h2>오늘의 시상식</h2></div><div class="screen">
  <div class="q awt">${esc(aw.t)}</div>${aw.w ? `<div class="awws${aw.w.length > 2 ? ' many' : ''}">${aw.w.map(w => `<div class="winner"><span class="wring"></span><b style="font-size:${one ? 'clamp(60px,10vw,160px)' : 'clamp(36px,5vw,76px)'};${fitName(nm(w), one ? 9 : 14, one ? 'clamp(60px,10vw,160px)' : 'clamp(36px,5vw,76px)')}">${esc(nm(w))}</b></div>`).join('')}</div><div class="hint">${CH.on ? '축복합니다!' : '축하합니다!'}</div>` : `<div class="awwait"><i></i><i></i><i></i></div><div class="hint">과연 누구일까요?</div>`}
  </div><div class="ctrl">${aw.w ? `<button class="pri" data-a="awNew">다른 상 주기</button><button data-a="cele">축하 한 번 더</button><button data-awdel="${aw.id}">이 상 취소</button>` : ''}</div></section>`; }
  const r = players.slice().sort((a, b) => b.s - a.s), ord = [r[1], r[0], r[2]].filter(Boolean), cp = (S.teams && S.teams.length > 4) || (S.awards || []).length, h = cp ? ['60%', '48%', '36%'] : ['100%', '72%', '52%'];
  const teams = S.teams ? S.teams.slice().sort((a, b) => b.s - a.s) : null;
  return `<section style="display:flex;flex-direction:column;flex:1"><div class="bar"><button class="ghost" data-a="back">← 돌아가기</button><h2>${CH.on ? '오늘의 축복 시상식' : '오늘의 시상식'}</h2><button class="pri" data-a="awNew" style="margin-left:auto">상 주기</button></div><div class="screen">
  ${teams ? `<div class="q">우승 ${esc(teams[0].n)} 팀!</div>` : `<div class="q">${r[0] ? esc(r[0].n) + ' 우승!' : ''}</div>`}
  <div class="podium"${cp ? ' style="height:30vh"' : ''}>${ord.map(p => { const k = r.indexOf(p); return `<div class="pd" style="--c:${k === 0 ? 'var(--sun)' : k === 1 ? '#d7d3cc' : 'var(--t6)'}"><div class="tn">${esc(p.n)}</div><div class="ts">${p.s}점</div><div class="blk" style="height:${h[k]};${cp ? 'font-size:clamp(28px,3.6vw,52px);' : ''}animation-delay:${(2 - k) * .5}s">${k + 1}</div></div>`; }).join('')}</div>
  ${teams ? `<div class="row" style="justify-content:center">${teams.map((t, i) => `<span class="pill" style="font-size:20px">${i + 1}위 ${esc(t.n)} ${t.s}점</span>`).join('')}</div>` : ''}${CH.on ? CH.verse('award', 'sm') : ''}
  ${(S.awards || []).length ? `<div class="row awls">${S.awards.map(x => `<button data-awshow="${x.id}"><small>${esc(x.t)}</small>${x.w ? esc(x.w.map(w => w.n).join(', ')) : ''}</button>`).join('')}</div>` : ''}
  </div><div class="ctrl"><button class="pri" data-a="cele">축하 한 번 더</button></div></section>`;
}
/* 상 주기: 상 이름과 정하는 방법을 고르고 발표 */
const AW = [['게임 1등', 'top'], ['최고의 열정상', 'pick'], ['최고의 응원상', 'pick'], ['행운상', 'rand']]; let awHow = 'top', awId = '';
function awUI() {
  document.querySelectorAll('#awHow button').forEach(b => b.classList.toggle('sel', b.dataset.h === awHow));
  document.querySelectorAll('#awC button').forEach(b => b.classList.toggle('sel', b.dataset.t === $('#awT').value));
  $('#awTop').hidden = awHow !== 'top'; $('#awPick').hidden = awHow !== 'pick'; $('#awRand').hidden = awHow !== 'rand';
  const q = $('#awQ').value.trim(), ls = players.filter(p => !q || ((p.d || '') + ' ' + p.n).includes(q)).sort((a, b) => a.n.localeCompare(b.n, 'ko'));
  $('#awP').innerHTML = ls.map(p => `<button data-p="${p.id}" class="${p.id === awId ? 'sel' : ''}">${p.d ? `<small>${esc(p.d)}</small> ` : ''}${esc(p.n)}</button>`).join('') || '<span class="mute">맞는 이름이 없어요</span>';
}
function awOpen() {
  awHow = 'top'; awId = ''; $('#awT').value = '게임 1등'; $('#awQ').value = '';
  $('#awC').innerHTML = AW.map(([t, h]) => `<button data-t="${t}" data-h="${h}">${t}</button>`).join('');
  $('#awG').innerHTML = '<option value="">오늘 전체 점수</option>' + (S.log || []).map(l => `<option>${esc(l.n)}</option>`).join('');
  $('#awE').textContent = ''; awUI(); $('#dAward').showModal();
}
$('#awC').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('#awT').value = b.dataset.t; awHow = b.dataset.h; awUI(); };
$('#awHow').onclick = e => { const b = e.target.closest('button'); if (b) { awHow = b.dataset.h; awUI(); } };
$('#awP').onclick = e => { const b = e.target.closest('button'); if (b) { awId = b.dataset.p; awUI(); } };
$('#awQ').oninput = $('#awT').oninput = awUI;
$('#awGo').onclick = async () => { const r = await send('award', { title: $('#awT').value, how: awHow, game: $('#awG').value, id: awId }); if (r?.err) { $('#awE').textContent = r.err; return; } $('#dAward').close(); };

/* ---------- 게임 시작 전 설정: 규칙 + 시간 고르기 ---------- */
const dS = document.createElement('dialog'); dS.id = 'dSetup'; document.body.append(dS);
const g0 = id => GAMES.find(x => x.id === id) || {};
function setup(id) {
  const md = id !== 'draw';
  let team = S.teamMode || !!g0(id).side, tn = S.teamMode ? S.teamCount : 2; // 팀전·개인전은 게임을 고를 때 바로 정함
  const g = GAMES.find(x => x.id === id), no = GAMES.indexOf(g) + 1, c = CATS.find(c => c.k.includes(g.k)); let pick = 1;
  const tmTxt = g.q ? '문제당' : id === 'sky' ? '낙하 시간' : (['rps', 'cube', 'match'].includes(id) ? '라운드당' : '경기 시간');
  const qLv = ['quiz', 'ox', 'cho'].includes(id), lvOpts = qLv ? [[1, '쉬움'], [2, '보통'], [3, '어려움'], [0, '섞어서']] : [[1, '쉬움'], [2, '보통'], [3, '어려움']];
  let lvSub = { quiz: ['쉬운 문제', '기본', '꼬아 낸 문제', '보통·어려움 위주'], ox: ['누구나 아는 상식', '헷갈리는 상식', '알쏭달쏭 상식', '보통·어려움 위주'], cho: ['단어', '속담·사자성어', '긴 속담·고사성어', '보통·어려움 위주'], math: ['두 자리 덧셈·뺄셈', '사칙연산', '큰 수 곱셈·혼합'], cube: ['2~4번 밀기', '3~5번 밀기', '4~6번 밀기'], match: ['답이 여러 개', '라운드마다 한 단계씩', '답이 하나뿐'] }[id] || [];
  if (CH.on && CH.LVSUB[id]) lvSub = CH.LVSUB[id];
  dS.innerHTML = `<form method="dialog" class="setup" style="--c:var(--t${c.t})"><div class="sh"><span class="k">${String(no).padStart(2, '0')}</span><span class="mute">${c.n}</span></div><h2>${esc(g.n)}</h2><p class="rule" id="suR">${esc(g.d)}</p>${CH.on ? CH.verse(id, 'sm') : ''}
  ${md ? `<div class="tmsel"><span class="mute">방식</span><button type="button" data-md="1">팀전<small>팀끼리 겨뤄요</small></button><button type="button" data-md="0">개인전<small>한 사람씩 겨뤄요</small></button></div>
  <div class="tmsel" id="suN"><span class="mute">팀 수</span>${[2, 3, 4, 5, 6, 7, 8].map(n => `<button type="button" data-tn="${n}" class="${n === tn ? 'on' : ''}">${n}팀</button>`).join('')}</div><p class="note" id="suT"></p>` : ''}
  ${g.q && id !== 'sync' ? '<p class="note">한 판 7문제 · 문제 목록에서 매번 무작위로 뽑아요</p>' : ''}
  ${g.lv ? `<div class="tmsel"><span class="mute">난이도</span>${lvOpts.map(([v, t], k) => `<button type="button" data-lv="${v}" class="${v === 2 ? 'on' : ''}">${t}<small>${lvSub[k] || ''}</small></button>`).join('')}</div>` : ''}
  ${id === 'liar' ? `<div class="tmsel"><span class="mute">방식</span><button type="button" data-lm="basic" class="on">기본<small>라이어는 단어 모름</small></button><button type="button" data-lm="fool">바보 라이어<small>라이어도 비슷한 단어 받음</small></button></div>
  <div class="tmsel"><span class="mute">무대 인원</span>${[3, 4, 5, 6].map(n => `<button type="button" data-ls="${n}" class="${n === 4 ? 'on' : ''}">${n}명</button>`).join('')}</div>
  <div class="tmsel"><span class="mute">설명</span>${[1, 2, 3].map(n => `<button type="button" data-ll="${n}" class="${n === 2 ? 'on' : ''}">${n}바퀴</button>`).join('')}</div>` : ''}
  ${id === 'escape' ? `<div class="tmsel"><span class="mute">이야기</span>${(CH.on ? CH.SC : [['office', '사라진 퇴근 시간', '사무실에 갇힌 야근 팀'], ['lab', '수상한 연구소', '정전된 연구소 탈출']]).map(([k, t, d], i) => `<button type="button" data-sc="${k}" class="${i ? '' : 'on'}">${t}<small>${d}</small></button>`).join('')}</div>` : ''}
  ${id === 'match' ? `<div class="tmsel kind"><span class="mute">문제 종류</span>${[['mix', '섞어서', '수식+모양'], ['eq', '수식', '식 맞추기'], ['shape', '모양', '정사각형 만들기']].map(([k, t, d], i) => `<button type="button" data-kind="${k}" class="${i ? '' : 'on'}">${t}<small>${d}</small></button>`).join('')}</div>` : ''}
  ${g.tm ? `<div class="tmsel"><span class="mute">${tmTxt}</span>${['짧게', '보통', '길게'].map((t, k) => `<button type="button" data-tm="${k}" class="${k === 1 ? 'on' : ''}">${t}<small>${g.tm[k] >= 120 ? g.tm[k] / 60 + '분' : g.tm[k] + '초'}</small></button>`).join('')}</div>` : ''}
  <div class="row" style="justify-content:flex-end;gap:10px;margin-top:6px"><button type="button" class="ghost" data-x>취소</button><button class="pri" value="go" style="min-height:58px;font-size:22px;padding:0 34px">게임 시작</button></div></form>`;
  const mdUI = () => { if (!md) return; dS.querySelectorAll('[data-md]').forEach(b => b.classList.toggle('on', (b.dataset.md === '1') === team)); $('#suN').hidden = !team || S.pickTeam || id === 'tug';
    $('#suR').textContent = team || !g.side ? g.d : CT(soloRules(id).join('. ')).replace(/<[^>]+>/g, '') + '.';
    $('#suT').textContent = !team ? '개인 점수만 쌓이고 팀 점수에는 들어가지 않아요.' + (S.teamMode ? ' 지금 팀은 그대로 남아 있어요.' : '')
      : id === 'tug' ? (S.teamMode && S.teamCount === 2 ? '지금 두 팀이 그대로 맞붙어요.' : '참가자를 청팀과 홍팀으로 반씩 나눠요.')
      : S.pickTeam ? `참가자가 고른 ${S.teamCount}팀 그대로 겨뤄요.` : S.teamMode && tn === S.teamCount ? `지금 ${tn}팀 그대로 겨뤄요.` : S.teamMode ? `팀을 ${tn}팀으로 다시 섞어요.` : `참가자를 ${tn}팀으로 나눠요.`; };
  let kind = 'mix', lv = 2, lm = 'basic', ls = 4, ll = 2, sc = CH.on ? 'ark' : 'office'; const sel = (attr, set) => dS.querySelectorAll(`[${attr}]`).forEach(b => b.onclick = () => { set(b.getAttribute(attr)); dS.querySelectorAll(`[${attr}]`).forEach(x => x.classList.toggle('on', x === b)); });
  sel('data-md', v => { team = v === '1'; mdUI(); }); sel('data-tn', v => { tn = +v; mdUI(); }); mdUI(); sel('data-kind', v => kind = v); sel('data-lv', v => lv = +v); sel('data-lm', v => lm = v); sel('data-ls', v => ls = +v); sel('data-ll', v => ll = +v); sel('data-sc', v => sc = v);
  dS.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { pick = +b.dataset.tm; dS.querySelectorAll('[data-tm]').forEach(x => x.classList.toggle('on', x === b)); });
  dS.querySelector('[data-x]').onclick = () => dS.close();
  dS.querySelector('form').onsubmit = async e => { e.preventDefault(); dS.close(); await send('start', { game: id, opt: { ...(md ? { team, n: tn } : {}), ...(g.tm ? { sec: g.tm[pick] } : {}), ...(id === 'match' ? { kind } : {}), ...(g.lv ? { lv } : {}), ...(id === 'liar' ? { mode: lm, stage: ls, laps: ll } : {}), ...(id === 'escape' ? { sc } : {}) } }); view = 'main'; };
  dS.showModal(); dS.querySelector('.pri').focus();
}

/* ---------- interactions ---------- */
app.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.start) return setup(d.start);
  if (d.move) return moveUI(d.move);
  if (d.awshow) return send('awardShow', { id: d.awshow });
  if (d.awdel) { if (d.arm) send('awardDel', { id: d.awdel }); else { b.dataset.arm = 1; b.textContent = '정말 취소할까요? 한 번 더'; } return; }
  if (d.liar != null) return send('liar', { cat: +d.liar });
  if (d.kick) { if (b.dataset.arm === '1') { send('kick', { id: d.kick }); toast(`${d.name} 님을 내보냈어요`); } else { b.dataset.arm = '1'; b.querySelector('.s').textContent = '한 번 더 누르면 내보내기'; setTimeout(() => { b.dataset.arm = ''; render(); }, 3000); } return; }
  const a = d.a; if (!a) return;
  if (a === 'board') { view = 'board'; lastHTML = ''; return render(); }
  if (a === 'back') { view = 'main'; lastHTML = ''; return render(); }
  if (a === 'awNew') return awOpen();
  if (a === 'awList') return send('awardShow');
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
$('#bNew').onclick = () => { if (!confirm('새 방을 만들까요?\n지금 방은 \'이어서 하기\'로 다시 열 수 있어요.')) return; S = null; view = 'main'; try { sessionStorage.removeItem('hpl_live' + EK); } catch (e) {} startScreen(); };
$('#bMenu').onclick = e => { e.stopPropagation(); $('#menu').hidden = !$('#menu').hidden; };
document.addEventListener('click', e => { if (!e.target.closest('#bMenu')) $('#menu').hidden = true; });
$('#bBoard').onclick = () => { view = 'board'; lastHTML = ''; render(); };
$('#bAward').onclick = () => { if (S.aw) { S.aw = 0; send('awardShow'); } view = 'award'; lastHTML = ''; render(); SFX.drum(); AUD.duck(4); setTimeout(() => { SFX.fan(); confetti(240); }, 1500); };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());

/* team dialog */
$('#bTeams').onclick = () => { if (!S) return; $('#tOn').checked = S.teamMode; $('#tPick').checked = !!S.pickTeam; $('#tMax').value = S.pickMax || ''; pickUI(); $('#tCount').innerHTML = [2, 3, 4, 5, 6, 7, 8].map(n => `<option ${n === S.teamCount ? 'selected' : ''}>${n}</option>`).join(''); drawNames(); $('#tLock').textContent = S.locked ? '입장 다시 열기' : '입장 마감'; $('#dTeams').showModal(); };
const NAMES = CH.on ? CH.TEAMS : ['레드', '옐로', '민트', '핑크', '스카이', '퍼플', '오렌지', '라임'];
function drawNames() { const n = +$('#tCount').value, cur = [...document.querySelectorAll('#tNames input')].map(i => i.value); $('#tNames').innerHTML = Array.from({ length: n }, (_, i) => `<label style="color:${TC(i)}">${i + 1}팀 이름<input maxlength="10" value="${esc(cur[i] ?? S.teamNames[i] ?? NAMES[i])}"></label>`).join(''); }
$('#tCount').onchange = () => { drawNames(); if ($('#tPick').checked) numNames(true); };
// 번호 고르기를 켜면 팀 이름을 1번·2번…으로 채우고(직접 쓴 이름은 그대로), 끄면 원래 이름으로
const pickUI = () => { $('#tMaxL').hidden = !$('#tPick').checked; $('#tSave').textContent = $('#tPick').checked ? '저장하기' : '저장하고 팀 다시 섞기'; };
function numNames(on) { document.querySelectorAll('#tNames input').forEach((e, i) => { const num = (i + 1) + '번'; if (on && NAMES.includes(e.value)) e.value = num; else if (!on && e.value === num) e.value = NAMES[i]; }); }
function moveUI(id) { // 대기 화면에서 이름을 누르면 진행자가 번호를 바꿔 줌
  const p = players.find(x => x.id === id); if (!p) return;
  $('#mvN').textContent = `${p.d ? p.d + ' ' : ''}${p.n} 님의 팀 바꾸기`;
  $('#mvB').innerHTML = S.teamNames.map((n, i) => `<button data-n="${i}" ${i === p.t ? 'disabled' : ''} style="background:${TC(i)};color:#111;font-size:22px;min-width:96px">${esc(n)}</button>`).join('');
  $('#mvB').querySelectorAll('button').forEach(b => b.onclick = () => { send('move', { id, team: +b.dataset.n }); $('#dMove').close(); toast(`${p.n} 님을 ${S.teamNames[+b.dataset.n]} 팀으로 옮겼어요`); });
  $('#dMove').showModal();
}
$('#tPick').onchange = () => { const on = $('#tPick').checked; if (on) $('#tOn').checked = true; numNames(on); pickUI(); };
$('#tOn').onchange = () => { if (!$('#tOn').checked && $('#tPick').checked) { $('#tPick').checked = false; numNames(false); pickUI(); } };
$('#tSave').onclick = () => { send('teams', { on: $('#tOn').checked, pick: $('#tPick').checked, max: +$('#tMax').value || 0, count: +$('#tCount').value, names: [...document.querySelectorAll('#tNames input')].map(i => i.value) }); $('#dTeams').close(); toast($('#tPick').checked ? '이제 참가자가 입장할 때 팀을 골라요' : '팀을 다시 배정했어요'); };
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

