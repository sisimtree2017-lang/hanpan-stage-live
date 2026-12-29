'use strict';
// 위드아크 스마트 팀빌딩 LIVE: 대형 화면(호스트) + 참가자 휴대폰 실시간 파티게임 서버
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { DEF, PACK_VER, parse, toText, AI, chosung, norm, judge } = require('./lib/packs');
const { SCENARIOS } = require('./lib/escape');
const { CHURCH_DEF, CHURCH_TEAMS, CHURCH_NAMES, CHURCH_SCENARIOS } = require('./lib/church');
// 에디션: 기본(위드아크 스마트 팀빌딩) / church(교회 에디션, /church/host). 방마다 정해지고 기본 문제·팀 이름·게임 이름·방탈출 이야기가 달라짐
const isCh = r => r && r.ed === 'church';
const defOf = r => isCh(r) ? { ...DEF, ...CHURCH_DEF } : DEF;
const gName = (r, id) => (isCh(r) && CHURCH_NAMES[id]) || GAMES[id].name;
const scenOf = r => isCh(r) ? CHURCH_SCENARIOS : SCENARIOS;
const base = r => isCh(r) ? '/church/' : '/';

const PORT = +process.env.PORT || 3000;
const MAX_PLAYERS = +process.env.MAX_PLAYERS || 300;
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const ROOM_TTL = 8 * 3600e3;

const app = express();
app.disable('x-powered-by');
const srv = http.createServer(app);
const io = new Server(srv, { pingInterval: 10000, pingTimeout: 20000, maxHttpBufferSize: 2e5, cors: { origin: false } });

app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0 }));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules/three/build'), { maxAge: '7d' })); // 큰 화면 3D(카트·낙하산·달리기)
app.get('/host', (q, r) => r.sendFile(path.join(__dirname, 'public', 'host.html')));
// 교회 에디션: 같은 화면 파일을 쓰고, 주소(/church)로 에디션을 알아봄
app.get('/church/host', (q, r) => r.sendFile(path.join(__dirname, 'public', 'host.html')));
app.get(['/church', '/church/'], (q, r) => r.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/health', (q, r) => r.json({ ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((s, x) => s + x.players.size, 0), up: Math.round(process.uptime()) }));
app.get('/qr.svg', async (q, r) => {
  const pin = String(q.query.pin || '').replace(/\D/g, '').slice(0, 6);
  const proto = (q.headers['x-forwarded-proto'] || q.protocol || 'http').split(',')[0];
  const url = `${proto}://${q.headers.host}${base(rooms.get(pin))}?pin=${pin}`;
  try { r.type('image/svg+xml').send(await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1b1822', light: '#00000000' } })); }
  catch (e) { r.status(500).end(); }
});

/* ---------------- utils ---------------- */
const now = () => Date.now();
const rid = (n = 8) => crypto.randomBytes(n).toString('base64url').slice(0, n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[crypto.randomInt(a.length)];
const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

/* ---------------- rooms ---------------- */
const rooms = new Map();
function newPin() { let p; do { p = String(1000 + crypto.randomInt(9000)); } while (rooms.has(p)); return p; }
function makeRoom(title, ed) {
  const ch = ed === 'church';
  const r = { title: clip(title, 30) || '', pin: newPin(), hostToken: rid(16), created: now(), last: now(), locked: false, teamMode: false, pickTeam: false, pickMax: 6, teamCount: 4, ed: ch ? 'church' : '',
    teamNames: ch ? CHURCH_TEAMS.slice() : ['레드', '옐로', '민트', '핑크', '스카이', '퍼플', '오렌지', '라임'], players: new Map(), packs: { ...(ch ? { ...DEF, ...CHURCH_DEF } : DEF) }, packVer: PACK_VER, game: null, winners: new Set(), awards: [], log: [], aw: 0, plVer: 1, sent: {} };
  rooms.set(r.pin, r); return r;
}
const connected = r => [...r.players.values()].filter(p => p.sid);
function assignTeam(r) {
  const c = Array(r.teamCount).fill(0); for (const p of r.players.values()) if (p.team < r.teamCount) c[p.team]++;
  return c.indexOf(Math.min(...c));
}
function rebalance(r) { let i = 0; for (const p of shuffle([...r.players.values()])) p.team = i++ % r.teamCount; r.plVer++; }
const pickOn = r => !!(r.teamMode && r.pickTeam); // 참가자가 테이블(팀) 번호를 직접 고르는 방
const pickNo = (r, v) => { const n = v == null || v === '' ? NaN : +v; return Number.isInteger(n) && n >= 0 && n < r.teamCount ? n : -1; };
const pickFull = r => { const c = Array(r.teamCount).fill(0); if (r.pickMax) for (const p of r.players.values()) if (p.team < r.teamCount) c[p.team]++; return c.map(n => !!r.pickMax && n >= r.pickMax); }; // 자리가 찬 번호
function pickRandom(r) { // 랜덤으로 뽑기: 자리가 남은 팀 중 인원이 가장 적은 팀들에서 하나 (모두 찼으면 -1)
  const c = Array(r.teamCount).fill(0), full = pickFull(r); for (const p of r.players.values()) if (p.team < r.teamCount) c[p.team]++;
  const open = c.map((_, i) => i).filter(i => !full[i]); if (!open.length) return -1;
  const min = Math.min(...open.map(i => c[i])); return pick(open.filter(i => c[i] === min));
}
function teamScores(r) {
  const t = Array.from({ length: r.teamCount }, (_, i) => ({ i, n: r.teamNames[i], s: 0, m: 0 }));
  for (const p of r.players.values()) if (t[p.team]) { t[p.team].s += p.score - (p.solo || 0); t[p.team].m++; }
  return t;
}
function award(r, p, pts) { if (!p || !pts || r.game?.practice) return; // 연습 판은 점수 없음
  p.score += pts; if (r.game?.team === false) p.solo = (p.solo || 0) + pts; // 개인전 점수는 개인 순위에만, 팀 점수에는 안 들어감
  if (r.game) r.game.gain.set(p.token, (r.game.gain.get(p.token) || 0) + pts); r.plVer++; }
const touch = r => { r.last = now(); r.dirtyH = true; r.dirtyP = true; saveSoon(); };

/* ---------------- games ---------------- */
const SEC = { quiz: 25, ox: 12, bal: 12, cho: 30, liarVote: 25, liarGuess: 20, run: 30, tug: 20, math: 10, sync: 7, rps: 7, bak: 35, flip: 40, cube: 60, match: 45, escape: 600, kart: 60, sky: 9, curl: 60, arch: 60, bowl: 60, bat: 75 };
const GAMES = {
  quiz: { name: '스피드 넌센스 퀴즈', type: 'q' }, ox: { name: 'OX 상식 서바이벌', type: 'q' }, bal: { name: '밸런스 투표', type: 'q' },
  cho: { name: '초성 퀴즈', type: 'q' }, liar: { name: '라이어 찾기' },
  run: { name: '스피드 터치 릴레이' }, ten: { name: '골든 타임 10.00' }, tug: { name: '파워 로프 배틀' }, react: { name: '반응속도 대결' }, draw: { name: '럭키 드로우' },
  math: { name: '스피드 암산 배틀', type: 'q' }, sync: { name: '팀 싱크 밸런스', type: 'q' }, rps: { name: '단체 가위바위보' },
  bak: { name: '하늘 박 터뜨리기' }, flip: { name: '컬러 판 뒤집기 배틀' },
  cube: { name: '큐브 맞추기' }, match: { name: '성냥개비 옮기기' }, escape: { name: '방탈출 팀 미션' },
  kart: { name: '굽이굽이 카트 레이스' }, sky: { name: '낙하산 과녁 착지' },
  curl: { name: '모션 컬링' }, arch: { name: '모션 양궁' }, bowl: { name: '모션 볼링' }, bat: { name: '모션 야구 홈런 더비' }
};
/* ---- 큐브 맞추기: 3x3 판의 줄을 밀어 목표 무늬와 똑같이 ---- */
function cubeMove(b, m) {
  const k = +m[1], a = b.slice(); if (!(k >= 0 && k <= 2)) return a;
  const ix = m[0] === 'r' ? [k * 3, k * 3 + 1, k * 3 + 2] : m[0] === 'c' ? [k, 3 + k, 6 + k] : null; if (!ix) return a;
  const v = ix.map(i => b[i]); a[ix[0]] = v[2]; a[ix[1]] = v[0]; a[ix[2]] = v[1]; return a;
}
function cubeMake(n) {
  let t; do { t = Array.from({ length: 9 }, () => crypto.randomInt(4)); } while (new Set(t).size < 3);
  let sc; do { sc = t; let last = ''; for (let k = 0; k < n; k++) { let m; do { m = pick(['r', 'c']) + crypto.randomInt(3); } while (m === last); last = m; sc = cubeMove(sc, m); } } while (sc.join('') === t.join(''));
  return { t, sc };
}
/* ---- 성냥개비 옮기기: 한 개만 옮겨 식을 맞게. 7세그먼트 숫자 3개 + 연산자(+의 세로 막대만 움직임) ---- */
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
const SEGMASK = Object.fromEntries(Object.entries(SEG).map(([d, s]) => [[...'abcdefg'].map(c => s.includes(c) ? 1 : 0).join(''), +d]));
const eqBits = (a, op, b, c) => [a, null, b, c].map((d, i) => i === 1 ? (op === '+' ? '1' : '0') : [...'abcdefg'].map(x => SEG[d].includes(x) ? 1 : 0).join('')).join('');
function eqRead(st) { if (!/^[01]{22}$/.test(st)) return null; const a = SEGMASK[st.slice(0, 7)], b = SEGMASK[st.slice(8, 15)], c = SEGMASK[st.slice(15, 22)]; if (a === undefined || b === undefined || c === undefined) return null; return { a, op: st[7] === '1' ? '+' : '-', b, c }; }
const eqTrue = e => e && (e.op === '+' ? e.a + e.b : e.a - e.b) === e.c;
const oneMove = (x, y) => { let rem = 0, add = 0; for (let i = 0; i < 22; i++) { if (x[i] === '1' && y[i] === '0') rem++; if (x[i] === '0' && y[i] === '1') add++; } return rem === 1 && add === 1; };
const MATCH = (() => { const out = new Map();
  for (let a = 0; a <= 9; a++) for (let b = 0; b <= 9; b++) for (const op of ['+', '-']) { const c = op === '+' ? a + b : a - b; if (c < 0 || c > 9) continue;
    const t = eqBits(a, op, b, c);
    for (let i = 0; i < 22; i++) if (t[i] === '1') for (let j = 0; j < 22; j++) if (t[j] === '0') {
      const s = t.split(''); s[i] = '0'; s[j] = '1'; const st = s.join(''), e = eqRead(st);
      if (e && !eqTrue(e) && !out.has(st)) out.set(st, t);
    } }
  // 난이도: 답이 여러 개거나 한 글자 안에서 옮기면 쉬움, 답이 하나뿐이고 다른 숫자로 건너가야 하면 어려움
  const blk = i => i < 7 ? 0 : i === 7 ? 1 : i < 15 ? 2 : 3;
  return [...out].map(([st, sol]) => {
    let sols = 0; for (let i = 0; i < 22; i++) if (st[i] === '1') for (let j = 0; j < 22; j++) if (st[j] === '0') { const s = st.split(''); s[i] = '0'; s[j] = '1'; if (eqTrue(eqRead(s.join('')))) sols++; }
    let from = -1, to = -1; for (let i = 0; i < 22; i++) { if (st[i] === '1' && sol[i] === '0') from = i; if (st[i] === '0' && sol[i] === '1') to = i; }
    const same = blk(from) === blk(to), op = blk(from) === 1 || blk(to) === 1;
    return { st, sol, sols, lv: sols >= 2 || same ? 1 : sols === 1 && !op ? 3 : 2 };
  }).filter(x => x.sols <= 2); })(); // 아무거나 옮겨도 맞는 싱거운 문제(답 3개 이상)는 뺌
/* ---- 성냥개비 모양 만들기: 3x3 칸 격자(성냥 자리 24개). 성냥 N개를 옮겨 작은 정사각형 K개 ---- */
const cellE = (r, c) => [r * 3 + c, (r + 1) * 3 + c, 12 + r * 4 + c, 12 + r * 4 + c + 1];
function sqCount(st) { // 모든 성냥이 정사각형의 변이면 정사각형 수, 아니면 -1
  if (!/^[01]{24}$/.test(st)) return -1; const used = Array(24).fill(0); let k = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { const e = cellE(r, c); if (e.every(i => st[i] === '1')) { k++; e.forEach(i => used[i] = 1); } }
  for (let i = 0; i < 24; i++) if (st[i] === '1' && !used[i]) return -1; return k;
}
const moveCount = (x, y) => { let rem = 0, add = 0; for (let i = 0; i < x.length; i++) { if (x[i] === '1' && y[i] === '0') rem++; if (x[i] === '0' && y[i] === '1') add++; } return rem === add ? rem : -1; };
const SHAPE = (() => {
  const conn = m => { const cells = []; for (let i = 0; i < 9; i++) if (m >> i & 1) cells.push(i); const seen = new Set([cells[0]]), q = [cells[0]];
    while (q.length) { const x = q.pop(), r = x / 3 | 0, c = x % 3; for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { const rr = r + dr, cc = c + dc, y = rr * 3 + cc; if (rr >= 0 && rr < 3 && cc >= 0 && cc < 3 && (m >> y & 1) && !seen.has(y)) { seen.add(y); q.push(y); } } }
    return seen.size === cells.length; };
  const shapes = new Map();
  for (let m = 1; m < 512; m++) { let n = 0; for (let i = 0; i < 9; i++) n += m >> i & 1; if (n < 2 || n > 6) continue;
    const a = Array(24).fill('0'); for (let i = 0; i < 9; i++) if (m >> i & 1) cellE(i / 3 | 0, i % 3).forEach(e => a[e] = '1');
    const st = a.join(''), k = sqCount(st); if (k > 0 && !shapes.has(st)) shapes.set(st, { k, n: a.filter(x => x === '1').length }); }
  const list = [...shapes], out = new Map();
  for (const [A, a] of list) for (const [B, b] of list) { if (a.n !== b.n || a.k === b.k || a.k < 2) continue; const d = moveCount(A, B); if (d >= 1 && d <= 3) { const key = A + d + b.k; if (!out.has(key)) out.set(key, { st: A, sol: B, n: d, k: b.k, k0: a.k, lv: d - 1 }); } }
  return [...out.values()];
})();
const Q_PER = 7;
const isQuiz = g => g.id === 'math';               // 4지선다
const isType = g => g.id === 'quiz' || g.id === 'cho'; // 주관식(입력)
const isVote = g => g.id === 'bal' || g.id === 'sync';
const TRIES = { quiz: 3, cho: 5 };
// 난이도별로 뽑기. lv: 1 쉬움, 2 보통, 3 어려움, 0 섞어서(쉬운 문제는 최대 1개). 모자라면 가까운 난이도에서 채움
function pickLv(items, lv, n) {
  const by = k => shuffle(items.filter(x => (x.lv || 2) === k));
  let out;
  if (!lv) { const e = by(1), rest = shuffle(by(2).concat(by(3))); out = rest.slice(0, n - 1).concat(e.slice(0, 1)); if (out.length < n) out = out.concat(rest.slice(n - 1), e.slice(1)).slice(0, n); out = shuffle(out); }
  else { const near = lv === 2 ? [2, 3, 1] : lv === 1 ? [1, 2, 3] : [3, 2, 1]; out = near.flatMap(by).slice(0, n); if (lv !== 2) out = shuffle(out); }
  return out.slice(0, n);
}
// 암산 문제 자동 생성: 4지선다, 오답은 정답 근처 숫자. 난이도에 따라 수 크기·연산이 달라짐
function mathItems(n, lv = 2) {
  const R = (a, b) => a + crypto.randomInt(b - a + 1), out = [];
  for (let k = 0; k < n; k++) {
    const t = lv === 1 ? R(0, 2) : lv === 3 ? R(2, 5) : k < 3 ? R(0, 1) : R(0, 4); let q, a;
    if (t === 0) { const x = lv === 1 ? R(11, 49) : R(12, 89), y = lv === 1 ? R(5, 39) : R(11, 89); q = `${x} + ${y}`; a = x + y; }
    else if (t === 1) { const x = lv === 1 ? R(20, 60) : R(40, 99), y = R(lv === 1 ? 3 : 11, x - 5); q = `${x} − ${y}`; a = x - y; }
    else if (t === 2) { const x = lv === 1 ? R(2, 9) : R(6, 19), y = R(3, 9); q = `${x} × ${y}`; a = x * y; }
    else if (t === 3) { const y = R(3, 9), a0 = R(4, 15); q = `${a0 * y} ÷ ${y}`; a = a0; }
    else if (t === 4) { const x = R(3, 9), y = R(2, 9), z = R(5, 30); q = `${x} × ${y} + ${z}`; a = x * y + z; }
    else { const x = R(12, 25), y = R(3, 9), z = R(11, 60); q = `${x} × ${y} − ${z}`; a = x * y - z; }
    const set = new Set([a]); const near = [1, 2, 10, -1, -2, -10, 3, -3, 11, -9];
    for (const d of shuffle(near)) { if (set.size >= 4) break; if (a + d > 0) set.add(a + d); }
    const c = shuffle([...set]); out.push({ q: q + ' = ?', c: c.map(String), a: c.indexOf(a) + 1 });
  }
  return out;
}
// 팀(또는 팀 모드가 아니면 청·홍 두 편)으로 나누기
function makeSides(r, g) {
  const on = connected(r); g.side = new Map();
  if (g.solo) { g.solo = []; g.sideNames = []; g.sideC = []; g.sideN = []; on.forEach(p => soloAdd(g, p)); return; }
  if (r.teamMode) { g.sideNames = r.teamNames.slice(0, r.teamCount); g.sideC = g.sideNames.map((_, i) => i); g.sideN = Array(r.teamCount).fill(0); for (const p of on) { const s = p.team % r.teamCount; g.side.set(p.token, s); g.sideN[s]++; } }
  else { g.sideNames = ['청팀', '홍팀']; g.sideC = [4, 0]; g.sideN = [0, 0]; shuffle(on).forEach((p, i) => { g.side.set(p.token, i % 2); g.sideN[i % 2]++; }); }
}
const SOLO = ['tug', 'bak', 'flip', 'rps', 'sky', 'escape', 'kart', 'curl', 'arch', 'bowl', 'bat']; // 팀 대항 게임의 개인전: 한 사람이 한 편
function soloAdd(g, p) { const s = g.solo.length; g.solo.push(p.token); g.sideNames.push(p.name); g.sideC.push(s % 8); g.sideN.push(1); g.side.set(p.token, s); // 늦게 온 사람 자리도 같이 늘림
  if (g.hits) g.hits.push(0); if (g.wins) g.wins.push(0); if (g.tot) g.tot.push(0);
  if (g.rep) { g.rep.push(p.token); g.x.push(g.sx); g.vx.push(0); g.steer.push(0); if (g.land) g.land.push(null); }
  if (g.id === 'escape' && g.prog) { g.prog.push(0); g.pen.push(0); g.hints.push(new Set()); g.wrong.push(null); g.cool.push(0); }
  return s; }
const rpsPts = (g, w) => w ? Math.max(10, Math.round(300 * w / Math.max(1, g.sideN.length - 1))) : 0;
function soloVal(g, s) { const t = g.solo[s], o = g.opened ? g.opened.indexOf(s) : -1; // 개인전 순위를 매기는 값
  switch (g.id) { case 'tug': return g.taps?.get(t) || 0; case 'bak': return g.hits ? bakPct(g, s) + (o >= 0 ? 1000 - o : 0) : 0; case 'flip': return g.fl?.get(t) || 0; case 'rps': return g.wins?.[s] || 0; case 'sky': return g.tot?.[s] || 0;
    case 'escape': { if (!g.prog) return 0; const ms = escTime(g, s); return ms != null ? 1e8 - ms : g.prog[s]; } case 'kart': { const f = g.fin ? g.fin.findIndex(x => x.t === t) : -1; return (g.prog?.get(t) || 0) + (f >= 0 ? 1000 - f : 0); } default: return spTot(g, t); } }
const soloLab = (g, s) => ({ tug: () => soloVal(g, s) + '번', bak: () => (g.hits ? bakPct(g, s) : 0) + '%', flip: () => soloVal(g, s) + '칸', rps: () => soloVal(g, s) + '승', sky: () => soloVal(g, s) + '점', kart: () => kartPct(g, s) + '%',
  escape: () => escTime(g, s) != null ? mmss(escTime(g, s)) : `자물쇠 ${g.prog?.[s] || 0}/${g.sc.locks.length}` }[g.id] || (() => soloVal(g, s) + SPORT[g.id].u))();
const soloRank = g => g.solo.map((_, s) => ({ s, v: soloVal(g, s) })).sort((a, b) => b.v - a.v);
function soloWin(r, g) { const rk = soloRank(g); g.win = rk.filter(x => x.v > 0 && x.v === rk[0].v).map(x => x.s); for (const x of rk) { const k = rk.filter(y => y.v > x.v).length; if (x.v > 0 && k < 3) award(r, r.players.get(g.solo[x.s]), [300, 200, 100][k]); } } // 1~3등 보너스
function sideOf(r, g, p) {
  let s = g.side.get(p.token);
  if (s === undefined && g.solo) return soloAdd(g, p);
  if (s === undefined) { // 늦게 들어온 사람: 팀이 맞으면 자기 팀, 아니면 인원이 적은 편으로
    const n = g.sideN.length; s = r.teamMode && n === r.teamCount ? p.team % n : g.sideN.indexOf(Math.min(...g.sideN)); if (!(s >= 0 && s < n)) s = 0;
    g.side.set(p.token, s); g.sideN[s]++; }
  return s;
}
const sideAward = (r, g, s, pts) => { for (const [tok, x] of g.side) if (x === s) award(r, r.players.get(tok), pts); };
function setTimer(r, ms, fn) { clearTimeout(r.timer); r.timer = setTimeout(() => { try { fn(); touch(r); } catch (e) { console.error(e); } }, ms); }

function startGame(r, id, opt = {}) {
  clearTimeout(r.timer);
  let team = r.teamMode; if (opt.team === false) team = false; // 게임을 고를 때 정한 팀전·개인전
  if (opt.team === true && !(id === 'tug' && !r.teamMode)) { const n = Math.floor(+opt.n); // 팀이 없으면 여기서 바로 나눔. 있던 팀은 팀 수를 바꿀 때만 다시 섞음
    if (!r.teamMode || (!r.pickTeam && n >= 2 && n <= 8 && n !== r.teamCount)) { r.pickTeam = false; if (n >= 2 && n <= 8) r.teamCount = n; r.teamMode = true; rebalance(r); } team = true; }
  const lv = [0, 1, 2, 3].includes(+opt.lv) ? +opt.lv : 2;
  const g = r.game = { opt, team, solo: !team && opt.team === false && SOLO.includes(id) ? [] : null, id, name: gName(r, id), phase: 'intro', i: -1, gain: new Map(), answers: new Map(), lv, sec: Math.min(id === 'escape' ? 1200 : 120, Math.max(5, +opt.sec || SEC[id] || 15)) };
  if (GAMES[id].type === 'q') {
    // 한 판은 7문제(팀 싱크는 5문제). 난이도에 맞춰 문제 목록에서 매번 무작위로 뽑음
    // 같은 행사(방)에서 이미 낸 문제는 다 쓸 때까지 다시 안 냄
    const fresh = (pk, list, need) => { r.usedQ = r.usedQ || {}; const u = r.usedQ[pk] = r.usedQ[pk] || new Set(), key = x => x.q || x.a + '|' + x.b; let f = list.filter(x => !u.has(key(x))); if (f.length < need) { u.clear(); f = list; } return { f, mark: xs => xs.forEach(x => u.add(key(x))) }; };
    let items;
    if (id === 'math') items = mathItems(Q_PER, lv || 2);
    else { const pk = id === 'sync' ? 'bal' : id, need = id === 'sync' ? 5 : Q_PER, { f, mark } = fresh(pk, parse[pk](r.packs[pk]), need); items = id === 'sync' || id === 'bal' ? shuffle(f).slice(0, need) : pickLv(f, lv, need); mark(items); }
    if (opt.count) items = items.slice(0, Math.max(1, +opt.count));
    if (!items.length) { r.game = null; return '문제가 없습니다. 문제 편집에서 입력해 주세요.'; }
    g.items = items; g.n = items.length;
    if (id === 'ox') g.alive = new Set(connected(r).map(p => p.token));
  }
  if (id === 'liar') { g.cats = parse.liar(r.packs.liar); g.phase = 'setup'; g.stageN = Math.min(6, Math.max(3, +opt.stage || 5)); g.fool = opt.mode === 'fool'; g.laps = Math.min(3, Math.max(1, +opt.laps || 2)); if (!g.cats.length) { r.game = null; return '라이어 단어가 없습니다.'; } }
  if (id === 'react') { g.round = 0; g.rounds = 3; g.best = new Map(); }
  if (id === 'ten') { g.round = 0; g.rounds = 3; g.sum = new Map(); }
  if (id === 'draw') { g.phase = 'ready'; g.exclude = opt.exclude !== false; }
  if (id === 'sync') { g.syncSum = new Map(); g.syncN = new Map(); }
  if (id === 'rps') { g.round = 0; g.rounds = 3; makeSides(r, g); g.wins = Array(g.sideN.length).fill(0); }
  if (id === 'bak' || id === 'flip' || id === 'kart' || SPORT[id]) makeSides(r, g);
  if (id === 'sky') { makeSides(r, g); g.round = 0; g.rounds = 3; g.tot = Array(g.sideN.length).fill(0); g.rk = new Map(); g.sec = Math.min(15, Math.max(5, g.sec)); }
  if (id === 'escape') { const L = scenOf(r); g.sc = L.find(x => x.id === opt.sc) || L[0]; g.name = (isCh(r) ? '성경 방탈출 · ' : '방탈출 · ') + g.sc.name; }
  if (id === 'cube' || id === 'match') { g.round = 0; g.rounds = 3; g.sum = new Map(); g.kind = ['eq', 'shape', 'mix'].includes(opt.kind) ? opt.kind : 'mix'; g.used = new Set(); }
  return null;
}

/* ---- question games ---- */
function openQ(r) {
  const g = r.game; g.i++; g.answers = new Map();
  if (g.i >= g.n) return endGame(r);
  g.phase = 'q'; g.t0 = now(); g.endsAt = now() + g.sec * 1000;
  setTimer(r, g.sec * 1000 + 300, () => reveal(r));
}
function reveal(r) {
  const g = r.game; if (!g || g.phase !== 'q') return; clearTimeout(r.timer);
  const it = g.items[g.i]; g.phase = 'rev';
  if (isQuiz(g)) {
    g.dist = [0, 0, 0, 0];
    for (const [tok, a] of g.answers) {
      g.dist[a.v - 1]++; const p = r.players.get(tok); if (!p) continue;
      if (a.v === it.a) { p.streak = (p.streak || 0) + 1; a.pts = Math.round(500 + 500 * Math.max(0, (g.endsAt - a.t) / (g.sec * 1000))) + Math.min(300, (p.streak - 1) * 100); award(r, p, a.pts); }
      else p.streak = 0;
    }
    for (const p of r.players.values()) if (!g.answers.has(p.token)) p.streak = 0;
  } else if (g.id === 'ox') {
    g.dist = { O: 0, X: 0 }; const before = g.alive.size; const out = [];
    for (const tok of [...g.alive]) {
      const a = g.answers.get(tok); if (a) g.dist[a.v]++;
      if (!a || a.v !== it.a) { g.alive.delete(tok); out.push(tok); } else { a.pts = 100; award(r, r.players.get(tok), 100); }
    }
    g.lastOut = out; g.out = before - g.alive.size;
  } else if (g.id === 'bal') {
    let A = 0, B = 0; for (const a of g.answers.values()) a.v === 'A' ? A++ : B++;
    g.dist = { A, B }; const minor = A === B ? null : (A < B ? 'A' : 'B');
    for (const [tok, a] of g.answers) { a.pts = 50 + (a.v === minor ? 100 : 0); award(r, r.players.get(tok), a.pts); }
  } else if (g.id === 'sync') {
    // 팀별 다수 선택과 같으면 +100. 팀 싱크율 = 다수 선택 인원 / 응답 인원
    const grp = new Map(); let A = 0, B = 0;
    for (const [tok, a] of g.answers) { const p = r.players.get(tok); if (!p) continue; const k = g.team ? p.team : 0; const x = grp.get(k) || { A: 0, B: 0 }; x[a.v]++; grp.set(k, x); a.v === 'A' ? A++ : B++; }
    g.dist = { A, B }; g.sync = [];
    for (const [k, x] of grp) {
      const tot = x.A + x.B, maj = x.A === x.B ? null : (x.A > x.B ? 'A' : 'B'), ratio = Math.max(x.A, x.B) / tot;
      g.syncSum.set(k, (g.syncSum.get(k) || 0) + ratio); g.syncN.set(k, (g.syncN.get(k) || 0) + 1);
      g.sync.push({ i: k, A: x.A, B: x.B, maj, ratio: Math.round(ratio * 100) });
    }
    g.sync.sort((a, b) => b.ratio - a.ratio);
    for (const [tok, a] of g.answers) { const p = r.players.get(tok); if (!p) continue; const s = g.sync.find(x => x.i === (g.team ? p.team : 0)); a.pts = !s ? 0 : s.maj === null ? 50 : a.v === s.maj ? 100 : 0; award(r, p, a.pts); }
  }
}
function qAnswer(r, p, v) {
  const g = r.game, it = g.items[g.i]; if (g.phase !== 'q' || now() > g.endsAt + 500) return;
  if (isQuiz(g)) { v = +v; if (!(v >= 1 && v <= 4) || g.answers.has(p.token)) return; g.answers.set(p.token, { v, t: now() }); }
  else if (g.id === 'ox') { if (!g.alive.has(p.token) || (v !== 'O' && v !== 'X')) return; g.answers.set(p.token, { v, t: now() }); }
  else if (isVote(g)) { if (v !== 'A' && v !== 'B') return; g.answers.set(p.token, { v, t: now() }); }
  else { // quiz, cho: 주관식. 바로 채점, 기회 3~5번. 오타 한두 개는 정답 인정
    const max = TRIES[g.id] || 3, a = g.answers.get(p.token) || { tries: 0, ok: false, guesses: [] };
    if (a.ok || a.tries >= max) return; const txt = clip(v, 40); if (!norm(txt)) return; a.tries++; a.guesses.push(txt);
    const j = judge(txt, it.a);
    if (j) {
      a.ok = true; a.near = j === 1; a.t = now(); g.order = (g.order || 0) + 1; if (!g.firsts) g.firsts = [];
      if (g.firsts.length < 8) g.firsts.push(p.name);
      a.pts = Math.max(300, 1000 - (g.order - 1) * 100); award(r, p, a.pts);
    }
    g.answers.set(p.token, a);
    const on = connected(r); if (on.length && on.every(x => g.answers.get(x.token)?.ok || g.answers.get(x.token)?.tries >= max)) setTimer(r, 1200, () => reveal(r));
  }
  if (isQuiz(g) || g.id === 'ox') {
    const pool = g.id === 'ox' ? g.alive.size : connected(r).length;
    if (g.answers.size >= pool && pool > 0) setTimer(r, 800, () => reveal(r));
  }
}
function endGame(r) {
  const g = r.game; clearTimeout(r.timer);
  if (g.id === 'ox' && g.alive) { g.survivors = [...g.alive].map(t => r.players.get(t)).filter(Boolean); for (const p of g.survivors) award(r, p, 500); }
  if (g.id === 'sync' && g.syncN) {
    g.syncRank = [...g.syncN].map(([k, n]) => ({ i: k, v: Math.round(g.syncSum.get(k) / n * 100) })).sort((a, b) => b.v - a.v);
    if (g.team && g.syncRank[0]) for (const p of r.players.values()) if (p.team === g.syncRank[0].i && g.gain.has(p.token)) award(r, p, 300);
  }
  g.phase = 'end';
  if (!g.practice && g.gain.size) { const top = Math.max(...g.gain.values()); // 게임별 1등 기록 (시상식의 '게임 1등'에 씀)
    r.log = r.log.filter(x => x.n !== g.name).concat({ n: g.name, s: top, w: [...g.gain].filter(x => x[1] === top).map(([t]) => r.players.get(t)?.id).filter(Boolean) }); }
  if (g.team && !g.side && !['sync', 'draw'].includes(g.id)) { const t = Array.from({ length: r.teamCount }, (_, i) => ({ i, s: 0, m: 0 })); // 팀전: 이번 게임에서 1인당 얻은 점수로 팀 순위
    for (const p of r.players.values()) if (t[p.team] && (p.sid || g.gain.has(p.token))) { t[p.team].s += g.gain.get(p.token) || 0; t[p.team].m++; }
    g.teamRank = t.filter(x => x.m).map(x => ({ i: x.i, v: Math.round(x.s / x.m) })).sort((a, b) => b.v - a.v); }
  g.rank = [...g.gain].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, s]) => ({ n: r.players.get(t)?.name || '?', s, team: r.players.get(t)?.team }));
}

/* ---- liar ---- */
// 라이어 찾기: 무대 N명 중 한 명만 제시어를 모름(바보 라이어 모드: 비슷한 다른 단어를 받아 자기가 라이어인지도 모름)
// 순서: 제시어 확인 → 한 명씩 돌아가며 한 마디 설명(기본 2바퀴) → 객석 투표 → 지목되면 라이어의 마지막 기회(제시어 맞히기) → 결과
function liarStart(r, cat) {
  const g = r.game, c = g.cats[+cat] || g.cats[0], on = shuffle(connected(r));
  if (on.length < 3) return '라이어 게임은 3명 이상 접속해야 합니다.';
  if (c.words.length < 2) return '이 카테고리에는 단어가 2개 이상 있어야 해요.';
  g.stage = on.slice(0, Math.min(g.stageN, on.length)).map(p => p.token);
  g.cat = c.cat; const ws = shuffle(c.words); g.word = ws[0]; g.fake = g.fool ? ws[1] : null; g.liar = pick(g.stage);
  g.votes = new Map(); g.turn = -1; g.guess = null; g.tally = null; g.caught = false; g.liarWin = false; g.phase = 'show'; return null;
}
const liarTurns = g => g.stage.length * g.laps;
function liarVote(r) { const g = r.game; g.phase = 'vote'; g.turn = liarTurns(g); g.endsAt = now() + SEC.liarVote * 1000; setTimer(r, SEC.liarVote * 1000, () => liarTally(r)); }
function liarTally(r) {
  const g = r.game; if (g.phase !== 'vote') return; clearTimeout(r.timer);
  const tally = {}; for (const v of g.votes.values()) tally[v] = (tally[v] || 0) + 1; g.tally = tally;
  const max = Math.max(0, ...Object.values(tally)); const tops = Object.keys(tally).filter(k => tally[k] === max);
  g.caught = max > 0 && tops.length === 1 && tops[0] === g.liar; g.top = max > 0 && tops.length === 1 ? tops[0] : null;
  if (g.caught && !g.fool && r.players.get(g.liar)?.sid) { g.phase = 'guess'; g.endsAt = now() + SEC.liarGuess * 1000; setTimer(r, SEC.liarGuess * 1000 + 300, () => liarEnd(r)); }
  else liarEnd(r);
}
function liarEnd(r) {
  const g = r.game; if (!g || g.id !== 'liar' || (g.phase !== 'vote' && g.phase !== 'guess')) return; clearTimeout(r.timer);
  g.liarWin = !g.caught || !!(g.guess && g.guess.ok);
  if (g.liarWin) award(r, r.players.get(g.liar), 1000);
  else for (const t of g.stage) if (t !== g.liar) award(r, r.players.get(t), 500);
  for (const [t, v] of g.votes) if (v === g.liar && !g.stage.includes(t)) award(r, r.players.get(t), 300);
  g.phase = 'rev';
}

/* ---- action games ---- */
const GOAL = 60; // 달리기 결승선까지 걸음 수
function countdown(r, then) { const g = r.game; g.phase = 'count'; g.endsAt = now() + 3000; setTimer(r, 3000, then); }
function runGo(r) {
  const g = r.game; g.phase = 'go'; g.endsAt = now() + g.sec * 1000; g.prog = new Map(); g.finish = []; g.rate = new Map();
  for (const p of connected(r)) g.prog.set(p.token, 0);
  setTimer(r, g.sec * 1000, () => runEnd(r));
}
function runEnd(r) {
  const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); g.phase = 'rev';
  const pts = [1000, 800, 650, 500, 400, 300, 250, 200, 150, 100];
  g.finish.forEach((t, i) => award(r, r.players.get(t), pts[i] || 80));
  if (g.team) { const tp = teamProg(r, g.prog); const best = tp.slice().sort((a, b) => b.v - a.v)[0]; g.winTeam = best?.i; if (best) for (const p of r.players.values()) if (p.team === best.i && g.prog.has(p.token)) award(r, p, 200); }
}
function teamProg(r, m) { const t = Array.from({ length: r.teamCount }, (_, i) => ({ i, sum: 0, m: 0, v: 0 })); for (const [tok, v] of m) { const p = r.players.get(tok); if (p && t[p.team]) { t[p.team].sum += v; t[p.team].m++; } } for (const x of t) x.v = x.m ? x.sum / x.m : 0; return t; }
// 서버 측 속도 제한: 초당 최대 rate 회
function limit(g, tok, n, rate) {
  const t = now(), last = g.rate.get(tok) || { t: t - 300, c: 0 };
  const allow = Math.ceil((t - last.t) / 1000 * rate) + 1; n = Math.max(0, Math.min(+n || 0, allow, 30));
  g.rate.set(tok, { t, c: last.c + n }); return n;
}
function tugGo(r) {
  const g = r.game; g.phase = 'go'; g.endsAt = now() + g.sec * 1000; g.pull = [0, 0]; g.rate = new Map(); g.pos = 0;
  setTimer(r, g.sec * 1000, () => tugEnd(r));
}
function tugCalc(r) { const g = r.game; const n = [Math.max(1, g.sideN[0]), Math.max(1, g.sideN[1])]; g.pos = g.pull[0] / n[0] - g.pull[1] / n[1]; return g.pos; }
function tugEnd(r) {
  const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); if (g.solo) { g.phase = 'rev'; for (const [t, n] of g.taps) award(r, r.players.get(t), Math.min(300, n)); return soloWin(r, g); } tugCalc(r); g.phase = 'rev';
  g.win = Math.abs(g.pos) < 1 ? -1 : (g.pos > 0 ? 0 : 1);
  if (g.win >= 0) for (const [tok, s] of g.side) if (s === g.win) award(r, r.players.get(tok), 300);
}
function reactRound(r) {
  const g = r.game; g.round++; g.phase = 'wait'; g.res = new Map(); g.fouls = new Set();
  const wait = 2000 + crypto.randomInt(3000);
  setTimer(r, wait, () => { g.phase = 'go'; g.goAt = now(); setTimer(r, 3000, () => reactEnd(r)); });
}
// 10초 맞추기: 휴대폰이 신호를 받은 순간부터 직접 잰 시간을 보냄(네트워크 지연과 무관)
function tenRound(r) {
  const g = r.game; g.round++; g.res = new Map(); g.phase = 'go'; g.endsAt = now() + 20000;
  setTimer(r, 20000, () => tenEnd(r));
}
function tenEnd(r) {
  const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); g.phase = 'rev';
  const rk = [...g.res].sort((a, b) => Math.abs(a[1] - 10000) - Math.abs(b[1] - 10000)); const pts = [500, 400, 300, 250, 200, 150, 120, 100, 80, 60];
  rk.forEach(([t, ms], i) => { const err = Math.abs(ms - 10000); award(r, r.players.get(t), (pts[i] || 30) + (err <= 50 ? 500 : 0)); g.sum.set(t, (g.sum.get(t) || 0) + err); });
  g.top = rk.slice(0, 10).map(([t, ms]) => ({ n: r.players.get(t)?.name || '?', ms, team: r.players.get(t)?.team }));
  g.perfect = rk.filter(([, ms]) => Math.abs(ms - 10000) <= 50).length;
  if (g.team) {
    const tm = Array.from({ length: r.teamCount }, (_, i) => ({ i, e: 0, m: 0 }));
    for (const [t, ms] of g.res) { const p = r.players.get(t); if (p && tm[p.team]) { tm[p.team].e += Math.abs(ms - 10000); tm[p.team].m++; } }
    g.teams = tm.filter(x => x.m).map(x => ({ i: x.i, avg: Math.round(x.e / x.m) })).sort((a, b) => a.avg - b.avg);
    if (g.teams[0]) for (const p of r.players.values()) if (p.team === g.teams[0].i && g.res.has(p.token)) award(r, p, 200);
  }
  if (g.round >= g.rounds) g.last = true;
}
function reactEnd(r) {
  const g = r.game; if (g.phase !== 'go') return; g.phase = 'rev';
  const rk = [...g.res].sort((a, b) => a[1] - b[1]); const pts = [500, 400, 300, 200, 100];
  rk.forEach(([t, ms], i) => { if (pts[i]) award(r, r.players.get(t), pts[i]); const b = g.best.get(t); if (!b || ms < b) g.best.set(t, ms); });
  g.top = rk.slice(0, 10).map(([t, ms]) => ({ n: r.players.get(t)?.name || '?', ms, team: r.players.get(t)?.team }));
  if (g.round >= g.rounds) g.last = true;
}

/* ---- 단체 가위바위보: 팀 다수 손 모양으로 모든 팀과 맞대결 ---- */
const BEATS = { R: 'S', S: 'P', P: 'R' };
function rpsRound(r) { const g = r.game; g.round++; g.hands = new Map(); g.phase = 'go'; g.endsAt = now() + g.sec * 1000; g.res = null; setTimer(r, g.sec * 1000, () => rpsEnd(r)); }
function rpsEnd(r) {
  const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); g.phase = 'rev';
  const n = g.sideN.length, cnt = Array.from({ length: n }, () => ({ R: 0, P: 0, S: 0 }));
  for (const [tok, h] of g.hands) { const s = g.side.get(tok); if (s !== undefined) cnt[s][h]++; }
  const hand = cnt.map(c => { const m = Math.max(c.R, c.P, c.S); if (!m) return null; return pick(['R', 'P', 'S'].filter(k => c[k] === m)); });
  const beat = Array(n).fill(0);
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { if (!hand[a] || !hand[b] || hand[a] === hand[b]) continue; if (BEATS[hand[a]] === hand[b]) beat[a]++; else beat[b]++; }
  beat.forEach((w, s) => { g.wins[s] += w; if (w) for (const [tok, x] of g.side) if (x === s && g.hands.has(tok)) award(r, r.players.get(tok), g.solo ? rpsPts(g, w) : 100 * w); });
  g.res = { cnt, hand, beat };
  if (g.round >= g.rounds) g.last = true;
}
/* ---- 큐브·성냥개비: 라운드마다 같은 문제, 먼저 푼 순서대로 ---- */
function puzRound(r) {
  const g = r.game; g.round++; g.done = new Map(); g.order = []; g.tries = new Map(); g.phase = 'go'; g.endsAt = now() + g.sec * 1000; g.t0 = now(); g.hint = false;
  if (g.id === 'cube') { const c = cubeMake((g.lv === 1 ? 1 : g.lv === 3 ? 3 : 2) + g.round); g.cubeT = c.t; g.cubeS = c.sc; }
  else { const k = g.kind === 'mix' ? (g.round === 2 ? 'shape' : 'eq') : g.kind;
    // 라운드마다 한 단계씩 어려워짐(쉬움 고르면 1→1→2, 보통 1→2→3, 어려움 2→3→3). 같은 판에서 같은 문제는 안 나옴
    const base = g.lv === 1 ? [1, 1, 2] : g.lv === 3 ? [2, 3, 3] : [1, 2, 3], want = base[g.round - 1] || 2, src = k === 'eq' ? MATCH : SHAPE;
    const free = src.filter(x => !g.used.has(x.st)), dmin = Math.min(...free.map(x => Math.abs(x.lv - want))), pool = free.filter(x => Math.abs(x.lv - want) === dmin);
    const pz = pick(pool); g.used.add(pz.st); g.puz = { kind: k, ...pz }; }
  setTimer(r, g.sec * 1000, () => puzEnd(r));
}
function puzEnd(r) {
  const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); g.phase = 'rev';
  const pts = [1000, 800, 650, 500, 400, 350, 300, 250];
  g.order.forEach((t, i) => { const p = pts[i] || 200; award(r, r.players.get(t), p); g.sum.set(t, (g.sum.get(t) || 0) + p); });
  g.top = g.order.slice(0, 10).map(t => ({ n: r.players.get(t)?.name || '?', ms: g.done.get(t), team: r.players.get(t)?.team }));
  if (g.round >= g.rounds) g.last = true;
}
function puzSolved(r, p) { const g = r.game; g.done.set(p.token, now() - g.t0); g.order.push(p.token); markMe(r, p); r.dirtyLive = true; if (g.order.length >= connected(r).length) setTimer(r, 1500, () => puzEnd(r)); }

/* ---- 하늘 박 터뜨리기: 오재미를 던져 팀 게이지 100%면 박이 열림 ---- */
const BAK_K = 8, BAK_FLY = 220, BAK_TOL = 0.4; // 1인당 명중 8번이면 게이지 100%. 오재미 비행 시간(ms), 명중 허용 폭(휴대폰 화면에서 박과 오재미가 겹쳐 보이는 폭)
const BAK_P = 3400, bakX = (g, t) => Math.sin(2 * Math.PI * (t - g.t0) / BAK_P); // 박이 좌우로 흔들림(-1~1)
const bakPct = (g, s) => Math.min(100, Math.round(g.hits[s] / (Math.max(1, g.sideN[s]) * BAK_K) * 100));
function bakGo(r) { const g = r.game; g.phase = 'go'; g.t0 = now(); g.endsAt = now() + g.sec * 1000; g.hits = Array(g.sideN.length).fill(0); g.ind = new Map(); g.opened = []; g.rate = new Map(); setTimer(r, g.sec * 1000, () => bakEnd(r)); }
function bakEnd(r) {
  const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); g.phase = 'rev';
  if (g.solo) soloWin(r, g); else {
  const pc = g.sideN.map((_, s) => bakPct(g, s)), best = Math.max(...pc); g.win = pc.map((v, s) => v === best && best > 0 ? s : -1).filter(s => s >= 0);
  for (const s of g.win) sideAward(r, g, s, 300); }
  for (const [tok, h] of g.ind) award(r, r.players.get(tok), Math.min(400, h * 10));
}
/* ---- 컬러 판 뒤집기: 판을 눌러 우리 팀 색으로 ---- */
function flipGo(r) {
  const g = r.game, on = connected(r).length; g.cols = on > 24 ? 10 : 8; g.rows = on > 24 ? 8 : 6;
  const n = g.cols * g.rows, k = g.k = g.solo ? Math.min(8, Math.max(2, g.solo.length)) : g.sideN.length; g.board = shuffle(Array.from({ length: n }, (_, i) => i % k)); g.fl = new Map(); g.rate = new Map();
  g.phase = 'go'; g.endsAt = now() + g.sec * 1000; setTimer(r, g.sec * 1000, () => flipEnd(r));
}
const flipCount = g => { const c = Array(g.k || g.sideN.length).fill(0); for (const v of g.board) c[v]++; return c; };
function flipEnd(r) {
  const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); g.phase = 'rev';
  if (g.solo) soloWin(r, g); else {
  const c = flipCount(g), best = Math.max(...c); g.win = c.map((v, s) => v === best ? s : -1).filter(s => s >= 0);
  for (const s of g.win) sideAward(r, g, s, 300); }
  for (const [tok, f] of g.fl) award(r, r.players.get(tok), Math.min(300, f * 5));
}
/* ---- 방탈출: 팀원마다 다른 쪽지, 자물쇠를 차례로 풀기 ---- */
const ESC_PEN = 30000; // 힌트 한 번에 +30초
function escGo(r) { const g = r.game; makeSides(r, g); const n = g.sideN.length; g.phase = 'go'; g.t0 = now(); g.endsAt = now() + g.sec * 1000;
  g.prog = Array(n).fill(0); g.pen = Array(n).fill(0); g.hints = Array.from({ length: n }, () => new Set()); g.wrong = Array(n).fill(null); g.cool = Array(n).fill(0); g.fin = []; g.solver = new Map(); g.rate = new Map();
  setTimer(r, g.sec * 1000, () => escEnd(r)); }
const escMem = (r, g, s) => [...g.side].filter(([t, x]) => { const p = r.players.get(t); return x === s && p?.sid && !p.bot; }).map(([t]) => t); // 봇은 말을 못 하니 쪽지를 안 줌
const escClues = (clues, j, m) => m <= 0 || j < 0 ? clues : m >= clues.length ? [clues[j % clues.length]] : clues.filter((_, i) => i % m === j);
function escEnd(r) { const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); g.phase = 'rev'; g.endsAt = undefined;
  g.order = g.sideN.map((_, s) => s).filter(s => g.sideN[s]).sort((a, b) => { const fa = g.fin.find(x => x.s === a), fb = g.fin.find(x => x.s === b); if (fa && fb) return fa.ms - fb.ms; if (fa || fb) return fa ? -1 : 1; return g.prog[b] - g.prog[a]; });
  g.win = g.fin.length ? [g.fin[0].s] : []; g.order.forEach((s, i) => { if (escTime(g, s) != null) sideAward(r, g, s, [1000, 700, 500, 400, 300][i] || 300); }); }
const escTime = (g, s) => { const f = g.fin.find(x => x.s === s); return f ? f.ms : null; };
const mmss = ms => { const t = Math.round(ms / 1000); return Math.floor(t / 60) + '분 ' + String(t % 60).padStart(2, '0') + '초'; };
function sideEndRank(r, g, val) { endGame(r); if (g.solo) { g.rank = soloRank(g).slice(0, 10).map(x => ({ n: g.sideNames[x.s], s: soloLab(g, x.s), team: g.sideC[x.s] })); return; } g.rank = g.sideNames.map((n, s) => ({ n: n + ` (${g.sideN[s]}명)`, s: val(s), team: g.sideC[s] })).sort((a, b) => parseFloat(b.s) - parseFloat(a.s)); g.sideRank = true; }

/* ---- 굽이굽이 카트 레이스: 휴대폰에서 각자 운전, 팀원 평균 거리로 승부 ---- */
// 코스(굽은 길·콘·부스터)는 seed로 휴대폰이 똑같이 그림. 서버는 속도 상한만 확인
const KART_D = 1200, KART_V = 30; // 결승까지 m, 최고 속도 m/s(부스터는 1.3배)
function kartGo(r) { const g = r.game; g.phase = 'go'; g.t0 = now(); g.endsAt = now() + g.sec * 1000; g.seed = crypto.randomInt(1e9); g.prog = new Map(); g.kt = new Map(); g.fin = [];
  for (const [t] of g.side) g.prog.set(t, 0); setTimer(r, g.sec * 1000, () => kartEnd(r)); }
const kartAvg = (g, s) => { if (g.solo) return g.prog?.get(g.solo[s]) || 0; let sum = 0, n = 0; for (const [t, x] of g.side) if (x === s) { sum += g.prog?.get(t) || 0; n++; } return n ? sum / n : 0; };
const kartPct = (g, s) => Math.round(kartAvg(g, s) / KART_D * 1000) / 10;
function kartEnd(r) {
  const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); g.phase = 'rev';
  if (g.solo) soloWin(r, g); else {
  const pc = g.sideN.map((_, s) => kartPct(g, s)), best = Math.max(...pc); g.win = pc.map((v, s) => v === best && best > 0 ? s : -1).filter(s => s >= 0);
  for (const s of g.win) sideAward(r, g, s, 300); }
  g.fin.forEach((f, i) => award(r, r.players.get(f.t), [500, 400, 300, 250, 200, 150, 100][i] || 50));
}
/* ---- 낙하산 과녁 착지: 라운드마다 팀 대표가 바람을 이기며 과녁 가운데로 ---- */
const SKY_W = 1.5, SKY_RING = [[0.08, 100], [0.2, 70], [0.35, 50], [0.55, 30], [0.8, 10]];
const skyPts = x => (SKY_RING.find(([d]) => Math.abs(x) <= d) || [0, 0])[1];
const skyWind = (g, t) => g.w0 * (1 + 0.45 * Math.sin(2 * Math.PI * (t - g.t0) / 2600 + g.wph));
function skyRound(r) {
  const g = r.game; g.round++; g.slots = null; const R = Math.random;
  g.rep = g.sideN.map((_, s) => { // 사람 먼저, 매 라운드 다른 사람이 대표
    const mem = [...g.side].filter(([t, x]) => x === s && r.players.get(t)?.sid).map(([t]) => t);
    for (const t of mem) if (!g.rk.has(t)) g.rk.set(t, R());
    mem.sort((a, b) => (r.players.get(a).bot ? 1 : 0) - (r.players.get(b).bot ? 1 : 0) || g.rk.get(a) - g.rk.get(b));
    const hum = mem.filter(t => !r.players.get(t).bot), list = hum.length ? hum : mem; return list.length ? list[(g.round - 1) % list.length] : null; });
  g.sx = (R() < 0.5 ? -1 : 1) * (0.7 + R() * 0.5); g.w0 = (R() < 0.5 ? -1 : 1) * (0.15 + R() * 0.4); g.wph = R() * 6.28;
  const n = g.sideN.length; g.x = Array(n).fill(g.sx); g.vx = Array(n).fill(0); g.steer = Array(n).fill(0); g.land = null; g.t0 = now();
  countdown(r, () => skyGo(r));
}
function skyGo(r) { const g = r.game; g.phase = 'go'; g.t0 = g.lt = now(); g.endsAt = now() + g.sec * 1000; g.stepN = 0; setTimer(r, g.sec * 1000, () => skyLand(r)); }
function skyStep(r) {
  const g = r.game, T = now(), dt = Math.min(0.1, (T - g.lt) / 1000); g.lt = T; const w = skyWind(g, T);
  for (let s = 0; s < g.x.length; s++) { if (!g.rep[s]) continue; const tgt = g.steer[s] * 0.95 + w; g.vx[s] += (tgt - g.vx[s]) * Math.min(1, dt * 2.5); g.x[s] = Math.max(-SKY_W, Math.min(SKY_W, g.x[s] + g.vx[s] * dt)); }
  r.dirtyLive = true; for (const t of g.rep) if (t) (r.dirtyMe ||= new Set()).add(t); if (++g.stepN % 9 === 0) r.dirtyP = true; // 대표는 바로바로, 팀원 화면은 0.45초마다
}
function skyLand(r) {
  const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); skyStep(r); g.phase = 'rev'; g.endsAt = undefined;
  g.land = g.x.map((x, s) => g.rep[s] ? { x, pts: skyPts(x) } : null);
  g.land.forEach((l, s) => { if (l) { g.tot[s] += l.pts; award(r, r.players.get(g.rep[s]), l.pts * 3); } });
  g.last = g.round >= g.rounds;
}
setInterval(() => { for (const r of rooms.values()) if (r.game?.id === 'sky' && r.game.phase === 'go') try { skyStep(r); } catch (e) { console.error('sky', e); } }, 50);

/* ---- 휴대폰 모션 스포츠 4종(컬링·양궁·볼링·야구): 휴대폰을 밀고·기울이고·휘둘러서. 각자 정해진 횟수만큼, 팀원 평균 점수로 승부 ----
   휴대폰은 힘·방향·타이밍만 보내고, 결과(점수·공이 간 자리)는 서버가 계산. 화면이 없는 사람도 0점으로 평균에 들어가 인원 차이가 공평 */
const SPORT = { curl: { n: 3, u: '점', x: 2 }, arch: { n: 3, u: '점', x: 15 }, bowl: { n: 3, u: '핀', x: 12 }, bat: { n: 5, u: '점', x: 25 } };
const gau = () => { let u = 0; for (let i = 0; i < 6; i++) u += Math.random(); return (u - 3) / 1.22; }; // 대략 표준정규
const clamp = (v, a, b) => Math.max(a, Math.min(b, +v || 0));
const r2 = v => Math.round(v * 1000) / 1000;
const PINS = [[0, 0], [-0.12, 1], [0.12, 1], [-0.24, 2], [0, 2], [0.24, 2], [-0.36, 3], [-0.12, 3], [0.12, 3], [0.36, 3]]; // 볼링 핀 좌우 위치·줄
function spNext(g, t) { // 다음 한 번의 조건(컬링: 얼음 휨, 양궁: 바람)을 미리 정해 휴대폰에 보여 줌
  const R = Math.random, sg = () => (R() < 0.5 ? -1 : 1);
  if (g.id === 'curl') g.cond.set(t, r2(sg() * (0.15 + R() * 0.4)));
  if (g.id === 'arch') g.cond.set(t, r2(sg() * (0.05 + R() * 0.25)));
}
function spGo(r) { const g = r.game; g.phase = 'go'; g.t0 = now(); g.endsAt = now() + g.sec * 1000; g.sh = new Map(); g.feed = []; g.seq = 0; g.cond = new Map(); g.pitch = new Map(); g.lt = new Map();
  for (const [t] of g.side) spNext(g, t); setTimer(r, g.sec * 1000, () => spEnd(r)); }
const spMine = (g, t) => g.sh?.get(t) || [];
const spTot = (g, t) => spMine(g, t).reduce((a, x) => a + x.pts, 0);
const spAvg = (g, s) => { if (g.solo) return spTot(g, g.solo[s]); let sum = 0; for (const [t, x] of g.side) if (x === s) sum += spTot(g, t); return g.sideN[s] ? Math.round(sum / g.sideN[s] * 10) / 10 : 0; };
function spEnd(r) { const g = r.game; if (g.phase !== 'go') return; clearTimeout(r.timer); g.phase = 'rev'; g.endsAt = undefined;
  if (g.solo) return soloWin(r, g);
  const av = g.sideN.map((_, s) => spAvg(g, s)), best = Math.max(...av); g.win = av.map((v, s) => v === best && best > 0 ? s : -1).filter(s => s >= 0);
  for (const s of g.win) sideAward(r, g, s, 300); }
function spShot(g, t, m) { // 한 번 던진(쏜·친) 결과
  const id = g.id;
  if (id === 'curl') { // pw: 미는 힘 0~1(0.6이 하우스 가운데), ax: 휴대폰 기울기로 정한 방향 -1~1. 얼음 휨(d)만큼 옆으로 흘러감
    const d = g.cond.get(t) || 0, pw = clamp(m.pw, 0, 1), ax = clamp(m.ax, -1, 1);
    const x = ax * 0.9 + d + gau() * 0.06, y = (pw - 0.6) * 4 + gau() * 0.06, dist = Math.hypot(x, y);
    const pts = dist <= 0.15 ? 100 : dist <= 0.4 ? 60 : dist <= 0.7 ? 30 : dist <= 1 ? 10 : 0;
    return { x: r2(x), y: r2(y), d, pts, hint: y > 0.4 ? 'far' : y < -0.4 ? 'short' : '' }; }
  if (id === 'arch') { // x·y: 조준점(과녁 반지름 1), dr: 활을 당긴 시간(초). 덜 당기면 화살이 처짐. 바람(w)만큼 옆으로
    const w = g.cond.get(t) || 0, dr = clamp(m.dr, 0, 10), drop = dr < 0.7 ? (0.7 - dr) * 0.9 : 0;
    const x = clamp(m.x, -1.6, 1.6) + w + gau() * 0.05, y = clamp(m.y, -1.6, 1.6) - drop + gau() * 0.05, dist = Math.hypot(x, y);
    return { x: r2(x), y: r2(y), w, pts: dist < 1 ? 10 - Math.floor(dist * 10) : 0 }; }
  if (id === 'bowl') { // x: 놓는 자리 -1~1, a: 굴리는 방향, v: 속도 0~1
    const x0 = clamp(m.x, -0.9, 0.9), a = clamp(m.a, -1, 1), v = clamp(m.v, 0, 1), ix = x0 + a * 0.8 + gau() * 0.05;
    if (Math.abs(ix) > 0.6) return { x0: r2(x0), ix: r2(Math.sign(ix) * 0.75), v: r2(v), pins: 0, mask: 0, pts: 0, gut: 1 };
    const q = Math.exp(-(((Math.abs(ix) - 0.17) / 0.15) ** 2)) * (v < 0.2 ? 0.75 : 1); // 한가운데(1번 핀 정면)보다 살짝 옆(포켓)이 스트라이크 자리
    let pins = Math.round(clamp(10 * q + 0.6 + gau() * 1.4, 0, 10)); if (pins >= 9 && Math.random() < q * q * 0.75) pins = 10;
    const order = PINS.map((p, i) => ({ i, d: Math.abs(p[0] - ix) - (3 - p[1]) * 0.02 + Math.random() * 0.12 })).sort((a, b) => a.d - b.d);
    let mask = 0; order.slice(0, pins).forEach(o => mask |= 1 << o.i);
    return { x0: r2(x0), ix: r2(ix), v: r2(v), pins, mask, pts: pins + (pins === 10 ? 5 : 0) }; }
  if (id === 'bat') { // e: 공이 홈에 온 순간과 휘두른 순간의 차이(ms, -면 빨리 휘두름). null이면 헛스윙·안 휘두름
    const e = m.e == null ? null : clamp(m.e, -2000, 2000), ae = e == null ? 1e9 : Math.abs(e);
    const res = ae <= 40 ? 'hr' : ae <= 80 ? '2b' : ae <= 130 ? '1b' : ae <= 190 ? 'foul' : 'k';
    const pts = { hr: 4, '2b': 2, '1b': 1, foul: 0, k: 0 }[res], ang = res === 'k' ? 0 : clamp(-(e || 0) / 3, -60, 60) + gau() * 8;
    const dist = { hr: 125 + Math.random() * 35, '2b': 80 + Math.random() * 20, '1b': 45 + Math.random() * 25, foul: 40 + Math.random() * 40, k: 0 }[res];
    return { res, e: e == null ? null : Math.round(e), ang: r2(res === 'foul' ? Math.sign(ang || 1) * (52 + Math.random() * 20) : clamp(ang, -42, 42)), dist: Math.round(dist), pts }; }
}

/* ---------------- host actions ---------------- */
function hostAction(r, m, sock) {
  const g = r.game, a = m.a;
  switch (a) {
    case 'start': { const e = startGame(r, m.game, m.opt || {}); if (e) return e; const ng = r.game; if (GAMES[ng.id].type === 'q') openQ(r); break; }
    case 'practice': { const PR = ['tug', 'bak', 'flip', 'rps', 'kart', 'sky', 'run', 'cube', 'match', 'ten', 'react', 'curl', 'arch', 'bowl', 'bat']; if (g && g.phase === 'intro' && PR.includes(g.id)) { g.practice = true; return hostAction(r, { a: 'next' }, sock); } break; }
    case 'next':
      if (!g) break;
      if (g.practice && (g.phase === 'rev' || g.phase === 'end')) { const e = startGame(r, g.id, g.opt || {}); if (e) return e; break; } // 연습 끝 → 같은 설정으로 본 게임 첫 화면
      if (GAMES[g.id].type === 'q') { if (g.phase === 'q') reveal(r); else if (g.id === 'ox' && g.alive.size <= 1 && g.phase === 'rev') endGame(r); else openQ(r); }
      else if (g.id === 'liar') {
        if (g.phase === 'show') { g.turn++; if (g.turn >= liarTurns(g)) liarVote(r); }
        else if (g.phase === 'vote') liarTally(r); else if (g.phase === 'guess') liarEnd(r); else if (g.phase === 'rev') g.phase = 'setup'; }
      else if (g.id === 'run') { if (g.phase === 'intro') countdown(r, () => runGo(r)); else if (g.phase === 'go') runEnd(r); else if (g.phase === 'rev') endGame(r); }
      else if (g.id === 'tug') {
        if (g.phase === 'intro') {
          if (g.solo) { makeSides(r, g); g.taps = new Map(); countdown(r, () => tugGo(r)); break; }
          const on = connected(r); g.side = new Map(); g.sideN = [0, 0];
          const two = g.team && r.teamCount === 2;
          shuffle(on).forEach((p, i) => { const s = two ? p.team : i % 2; g.side.set(p.token, s); g.sideN[s]++; });
          g.sideNames = two ? [r.teamNames[0], r.teamNames[1]] : ['청팀', '홍팀'];
          countdown(r, () => tugGo(r));
        } else if (g.phase === 'go') tugEnd(r); else if (g.phase === 'rev') endGame(r);
      }
      else if (g.id === 'ten') { if (g.phase === 'intro' || (g.phase === 'rev' && !g.last)) tenRound(r); else if (g.phase === 'go') tenEnd(r); else if (g.phase === 'rev') { endGame(r); g.rank = [...g.sum].sort((a, b) => a[1] - b[1]).slice(0, 10).map(([t, e]) => ({ n: r.players.get(t)?.name || '?', s: '오차 합 ' + (e / 1000).toFixed(2) + '초', team: r.players.get(t)?.team })); } }
      else if (g.id === 'rps') { if (g.phase === 'intro' || (g.phase === 'rev' && !g.last)) rpsRound(r); else if (g.phase === 'go') rpsEnd(r); else if (g.phase === 'rev') sideEndRank(r, g, s => g.wins[s] + '승'); }
      else if (g.id === 'escape') { if (g.phase === 'intro') countdown(r, () => escGo(r)); else if (g.phase === 'go') escEnd(r); else if (g.phase === 'rev' && g.solo) sideEndRank(r, g); else if (g.phase === 'rev') { endGame(r); g.rank = g.order.map((s, i) => ({ n: g.sideNames[s] + ` (${g.sideN[s]}명)`, s: escTime(g, s) != null ? mmss(escTime(g, s)) : `자물쇠 ${g.prog[s]}/${g.sc.locks.length}`, team: g.sideC[s] })); g.sideRank = true; } }
      else if (g.id === 'bak') { if (g.phase === 'intro') countdown(r, () => bakGo(r)); else if (g.phase === 'go') bakEnd(r); else if (g.phase === 'rev') sideEndRank(r, g, s => bakPct(g, s) + '%'); }
      else if (SPORT[g.id]) { if (g.phase === 'intro') countdown(r, () => spGo(r)); else if (g.phase === 'go') spEnd(r); else if (g.phase === 'rev') sideEndRank(r, g, s => spAvg(g, s) + SPORT[g.id].u); }
      else if (g.id === 'kart') { if (g.phase === 'intro') countdown(r, () => kartGo(r)); else if (g.phase === 'go') kartEnd(r); else if (g.phase === 'rev') sideEndRank(r, g, s => kartPct(g, s) + '%'); }
      else if (g.id === 'sky') { if (g.phase === 'intro' || (g.phase === 'rev' && !g.last)) skyRound(r); else if (g.phase === 'rev' && g.solo) { soloWin(r, g); sideEndRank(r, g); } else if (g.phase === 'rev') { const best = Math.max(...g.tot); g.win = g.tot.map((v, s) => v === best && best > 0 ? s : -1).filter(s => s >= 0); for (const s of g.win) sideAward(r, g, s, 300); sideEndRank(r, g, s => g.tot[s] + '점'); } }
      else if (g.id === 'flip') { if (g.phase === 'intro') countdown(r, () => flipGo(r)); else if (g.phase === 'go') flipEnd(r); else if (g.phase === 'rev') { const c = flipCount(g); sideEndRank(r, g, s => c[s] + '칸'); } }
      else if (g.id === 'cube' || g.id === 'match') { if (g.phase === 'intro' || (g.phase === 'rev' && !g.last)) puzRound(r); else if (g.phase === 'go') puzEnd(r); else if (g.phase === 'rev') { endGame(r); g.rank = [...g.sum].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, s]) => ({ n: r.players.get(t)?.name || '?', s, team: r.players.get(t)?.team })); } }
      else if (g.id === 'react') { if (g.phase === 'intro' || (g.phase === 'rev' && !g.last)) reactRound(r); else if (g.phase === 'rev') { endGame(r); g.rank = [...g.best].sort((a, b) => a[1] - b[1]).slice(0, 10).map(([t, ms]) => ({ n: r.players.get(t)?.name || '?', s: ms + 'ms', team: r.players.get(t)?.team })); } }
      break;
    case 'reveal': if (g && GAMES[g.id].type === 'q') reveal(r); break;
    case 'hint': if (g && g.id === 'match' && g.phase === 'go') g.hint = true; break;
    case 'revive': if (g && g.id === 'ox' && g.lastOut) { for (const t of g.lastOut) g.alive.add(t); g.lastOut = []; } break;
    case 'liar': if (g && g.id === 'liar') { if (m.mode) g.fool = m.mode === 'fool'; const e = liarStart(r, m.cat); if (e) return e; } break;
    case 'liarVote': if (g && g.id === 'liar' && g.phase === 'show') liarVote(r); break;
    case 'draw':
      if (g && g.id === 'draw' && g.phase !== 'spin') {
        const pool = connected(r).filter(p => !(g.exclude && r.winners.has(p.token))), full = p => (p.dept ? p.dept + ' ' : '') + p.name;
        if (!pool.length) return '추첨할 참가자가 없습니다.';
        const w = pick(pool); g.winner = w.token; g.wname = full(w); g.i = (g.i || 0) + 1;
        const others = shuffle(pool.filter(p => p !== w).map(full)); g.names = (others.length ? others : [full(w)]).slice(0, 24);
        g.phase = 'spin'; g.endsAt = now() + 5200; r.winners.add(w.token);
        setTimer(r, 5300, () => { g.phase = 'won'; });
      }
      break;
    case 'drawex': if (g && g.id === 'draw') g.exclude = !g.exclude; break;
    case 'end': clearTimeout(r.timer); r.game = null; break;
    case 'lock': r.locked = !r.locked; break;
    case 'teams': if (g) return '게임 중에는 팀을 바꿀 수 없어요. 게임을 끝낸 뒤 바꿔 주세요.'; r.teamMode = !!m.on; r.pickTeam = !!(m.on && m.pick); if (m.max != null) r.pickMax = Math.min(MAX_PLAYERS, Math.max(0, Math.floor(+m.max) || 0)); r.teamCount = Math.min(8, Math.max(2, +m.count || r.teamCount)); if (Array.isArray(m.names)) m.names.forEach((n, i) => { if (i < 8) r.teamNames[i] = clip(n, 10) || r.teamNames[i]; });
      if (pickOn(r)) { for (const p of r.players.values()) if (p.team >= r.teamCount) p.team = assignTeam(r); r.plVer++; } else rebalance(r); // 직접 고른 번호는 섞지 않음
      break;
    case 'move': { // 번호를 잘못 고른 참가자 옮기기 (진행자만)
      if (g) return '게임 중에는 번호를 바꿀 수 없어요. 게임을 끝낸 뒤 바꿔 주세요.';
      const p = [...r.players.values()].find(x => x.id === m.id), n = pickNo(r, m.team); if (p && pickOn(r) && n >= 0) { p.team = n; r.plVer++; } break; }
    case 'bots': {
      if (+m.n > 0) { let k = [...r.players.values()].filter(p => p.bot).length; const n = Math.min(+m.n, MAX_PLAYERS - r.players.size, 100);
        for (let i = 0; i < n; i++) { k++; const p = { token: rid(16), id: rid(6), name: '🤖봇' + k, team: assignTeam(r), score: 0, sid: 'bot:' + rid(6), bot: true, joined: now(), skill: 0.45 + Math.random() * 0.45 }; r.players.set(p.token, p); } }
      else for (const p of [...r.players.values()]) if (p.bot) r.players.delete(p.token);
      r.plVer++; r.dirtyH = true; break; }
    case 'kick': { const p = [...r.players.values()].find(x => x.id === m.id); if (p) { if (p.sid) io.to(p.sid).emit('kicked'); r.players.delete(p.token); r.plVer++; } break; }
    case 'resetScores': for (const p of r.players.values()) { p.score = 0; p.solo = 0; } r.winners.clear(); r.awards = []; r.log = []; r.aw = 0; r.plVer++; break;
    case 'award': { // 게임 1등, 최고의 열정상 같은 상 주기. how: top(점수 1등, game=게임 이름) / pick(진행자가 고름) / rand(무작위)
      const t = clip(m.title, 16), all = [...r.players.values()]; if (!t) return '상 이름을 적어 주세요.';
      if (r.awards.some(x => x.at > now())) return '지금 발표 중이에요.';
      if (r.awards.length >= 40) return '상은 40개까지 줄 수 있어요.';
      let w = [];
      if (m.how === 'pick') w = all.filter(p => p.id === m.id);
      else if (m.how === 'rand') { const on = connected(r), got = new Set(r.awards.flatMap(x => x.w.map(y => y.id))), rest = on.filter(p => !got.has(p.id)); if (on.length) w = [pick(rest.length ? rest : on)]; } // 아직 상을 못 받은 사람 먼저
      else if (m.game) { const l = r.log.find(x => x.n === m.game); if (l) w = all.filter(p => l.w.includes(p.id)); }
      else { const top = Math.max(0, ...all.map(p => p.score)); if (top) w = all.filter(p => p.score === top); }
      if (!w.length) return m.how === 'pick' ? '받을 사람을 골라 주세요.' : m.how === 'rand' ? '접속한 참가자가 없어요.' : '아직 점수가 없어요. 게임을 한 판 한 뒤 발표해 주세요.';
      if (w.length > 4) return `1등이 ${w.length}명으로 같은 점수예요. 이름 고르기나 무작위로 정해 주세요.`;
      const x = { id: rid(6), t, at: now() + 3000, w: w.map(p => ({ id: p.id, n: p.name, d: p.dept || undefined })) }; r.awards.push(x); r.aw = x.id;
      setTimeout(() => touch(r), 3050); break; }
    case 'awardShow': r.aw = r.awards.some(x => x.id === m.id) ? m.id : 0; break;
    case 'awardDel': r.awards = r.awards.filter(x => x.id !== m.id); if (r.aw === m.id) r.aw = 0; break;
    case 'pack': if (DEF[m.game] !== undefined) r.packs[m.game] = String(m.text || '').slice(0, 20000); break;
    case 'packReset': if (DEF[m.game] !== undefined) r.packs[m.game] = defOf(r)[m.game]; break;
    case 'ai': runAI(r, m, sock); break;
  }
  return null;
}

/* ---------------- AI ---------------- */
let anthropic = null;
try { if (process.env.ANTHROPIC_API_KEY) { const Anthropic = require('@anthropic-ai/sdk'); anthropic = new (Anthropic.default || Anthropic)(); } } catch (e) { anthropic = null; }
async function runAI(r, m, sock) {
  const id = m.game; if (!AI[id]) return;
  if (!anthropic) return sock.emit('ai', { ok: false, msg: '서버에 ANTHROPIC_API_KEY가 설정되지 않았어요. 문제 편집으로 직접 입력할 수 있습니다.' });
  if (r.aiBusy) return sock.emit('ai', { ok: false, msg: '이미 만드는 중이에요.' });
  r.aiBusy = true;
  const prompt = `너는 한국 행사 MC를 돕는 파티게임 작가다. ${AI[id].d}
행사 주제와 참가자: ${clip(m.topic, 200) || (isCh(r) ? '교회 행사, 성도. 성경 내용은 개역개정 기준의 확실한 사실만' : '연말 송년회, 직장인')}
난이도: ${clip(m.level, 10) || '보통'}
개수: ${Math.min(30, Math.max(3, +m.num || 12))}개
규칙: 한국어로 쓴다. 누구도 불쾌하거나 차별적이지 않게, 실존 인물 비방 금지, 사실 문제는 확실한 사실만. 텍스트 안에 | 와 # 문자를 쓰지 않는다.
출력: 설명 없이 JSON 배열만. 형식: ${AI[id].s}`;
  try {
    const res = await anthropic.beta.messages.create({
      model: 'claude-opus-5-5', max_tokens: 16000, output_config: { effort: 'low' },
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      messages: [{ role: 'user', content: prompt }]
    });
    if (res.stop_reason === 'refusal') throw new Error('요청이 거절되었어요. 주제를 바꿔 보세요.');
    const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
    const j = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
    const out = toText[id](Array.isArray(j) ? j : []);
    if (!parse[id](out).length) throw new Error('형식이 맞지 않는 답이 왔어요.');
    r.packs[id] = m.mode === 'add' ? r.packs[id].trim() + '\n' + out : out;
    sock.emit('ai', { ok: true, game: id, text: r.packs[id], n: parse[id](r.packs[id]).length }); touch(r);
  } catch (e) {
    sock.emit('ai', { ok: false, msg: '만들지 못했어요: ' + (e.message || '알 수 없는 오류').slice(0, 200) });
  } finally { r.aiBusy = false; }
}

/* ---------------- views ---------------- */
function plist(r) { return [...r.players.values()].map(p => ({ id: p.id, n: p.name, d: p.dept || undefined, t: p.team, s: p.score, on: !!p.sid })); }
function hostView(r, full) {
  const g = r.game, on = connected(r).length;
  const v = { title: r.title || '', pin: r.pin, ed: r.ed || '', now: now(), locked: r.locked, teamMode: g ? !!g.team : r.teamMode, pickTeam: pickOn(r), pickMax: r.pickMax, teamCount: r.teamCount, teamNames: r.teamNames.slice(0, r.teamCount), count: r.players.size, on, ai: !!anthropic, teams: r.teamMode ? teamScores(r) : null,
    aw: r.aw || undefined, log: r.log.map(x => ({ n: x.n, k: x.w.length })), awards: r.awards.map(x => x.at > now() ? { id: x.id, t: x.t } : { id: x.id, t: x.t, w: x.w }) }; // 발표 전에는 이름을 보내지 않음
  if (full || r.sent.plVer !== r.plVer) { v.players = plist(r); r.sent.plVer = r.plVer; }
  if (full) v.packs = r.packs;
  if (!g) return v;
  const G_ = { mode: g.team ? 1 : g.opt?.team === false ? 0 : undefined, teamRank: g.teamRank, practice: g.practice, id: g.id, name: g.name, phase: g.phase, endsAt: g.endsAt, dur: g.phase === 'count' ? 3 : g.phase === 'vote' ? SEC.liarVote : g.sec, i: g.i, n: g.n, rank: g.phase === 'end' || g.phase === 'end2' ? g.rank : undefined };
  if (GAMES[g.id].type === 'q' && g.items && g.i >= 0 && g.i < g.n) {
    const it = g.items[g.i]; G_.item = it; G_.answered = g.answers.size;
    if (g.id === 'cho') G_.cho = chosung(it.a.split('/')[0]);
    if (isType(g)) { G_.correct = [...g.answers.values()].filter(a => a.ok).length; G_.firsts = g.firsts || []; G_.answered = g.answers.size; G_.alen = [...norm(it.a.split('/')[0])].length; if (g.phase === 'q') G_.item = { ...it, a: undefined, e: undefined }; else G_.item = { ...it, a: it.a.split('/')[0] }; }
    else if (g.phase === 'q' && !isVote(g)) G_.item = { ...it, a: undefined, e: undefined };
    if (isVote(g) && g.phase === 'q') { let A = 0; for (const a of g.answers.values()) if (a.v === 'A') A++; G_.live = { A, B: g.answers.size - A }; }
    if (g.phase === 'rev') { G_.dist = g.dist; G_.top = [...g.answers].filter(([, a]) => a.pts).sort((a, b) => b[1].pts - a[1].pts).slice(0, 5).map(([t, a]) => ({ n: r.players.get(t)?.name, s: a.pts })); }
    if (g.id === 'ox') { G_.alive = g.alive.size; G_.out = g.out; G_.canRevive = !!(g.lastOut && g.lastOut.length); }
  }
  if (g.id === 'ox' && g.phase === 'end') { G_.survivors = (g.survivors || []).map(p => p.name).slice(0, 30); G_.alive = g.survivors?.length || 0; }
  if (g.id === 'liar') {
    G_.cats = g.cats.map(c => c.cat); G_.stageN = g.stageN; G_.fool = g.fool; G_.laps = g.laps;
    if (g.stage) { G_.stage = g.stage.map(t => ({ id: r.players.get(t)?.id, n: r.players.get(t)?.name || '?' })); G_.cat = g.cat; G_.votes = g.votes.size; G_.turn = g.turn; G_.turns = liarTurns(g); G_.voters = Math.max(0, connected(r).length - (g.phase === 'vote' ? 0 : 0)); }
    if (g.phase === 'guess' || g.phase === 'rev') { G_.liar = r.players.get(g.liar)?.name; G_.liarId = r.players.get(g.liar)?.id; G_.caught = g.caught; G_.tally = Object.fromEntries(Object.entries(g.tally || {}).map(([t, c]) => [r.players.get(t)?.id, c])); G_.topId = g.top ? r.players.get(g.top)?.id : null; }
    if (g.phase === 'rev') { G_.word = g.word; G_.fake = g.fake; G_.guess = g.guess; G_.liarWin = g.liarWin; }
  }
  if (g.id === 'run' && g.prog) {
    G_.goal = GOAL; G_.top = [...g.prog].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, v]) => ({ n: r.players.get(t)?.name || '?', v, team: r.players.get(t)?.team }));
    G_.finish = g.finish.slice(0, 10).map(t => r.players.get(t)?.name); G_.runners = g.prog.size;
    if (g.team) G_.tp = teamProg(r, g.prog).map(x => ({ i: x.i, v: x.v }));
    G_.winTeam = g.winTeam;
  }
  if (g.id === 'tug' && g.side && !g.solo) { G_.sideN = g.sideN; G_.sideNames = g.sideNames; G_.pos = g.pull ? tugCalc(r) : 0; G_.win = g.win; G_.pull = g.pull; }
  if (g.id === 'ten') { G_.round = g.round; G_.rounds = g.rounds; G_.top = g.top; G_.done = g.res?.size || 0; G_.last = g.last; G_.teams = g.teams; G_.perfect = g.perfect; G_.endsAt = undefined; }
  if (g.id === 'react') { G_.round = g.round; G_.rounds = g.rounds; G_.top = g.top; G_.done = g.res?.size || 0; G_.fouls = g.fouls?.size || 0; G_.last = g.last; }
  if (SPORT[g.id] && g.sh) { G_.t0 = g.t0; G_.avg = g.sideN.map((_, s) => spAvg(g, s)); G_.u = SPORT[g.id].u; G_.nshot = SPORT[g.id].n; G_.feed = g.feed.slice(-40);
    G_.done = g.sideN.map(() => 0); for (const [t, a] of g.sh) { const s = g.side.get(t); if (s != null) G_.done[s] += a.length; }
    G_.top = [...g.sh].map(([t, a]) => ({ n: r.players.get(t)?.name || '?', v: a.reduce((x, y) => x + y.pts, 0), c: g.sideC[g.side.get(t)] })).sort((a, b) => b.v - a.v).slice(0, 6); }
  if (g.side && (g.id === 'rps' || g.id === 'bak' || g.id === 'flip' || g.id === 'kart' || g.id === 'sky' || SPORT[g.id])) { G_.sideNames = g.sideNames; G_.sideC = g.sideC; G_.sideN = g.sideN; G_.win = g.win; }
  if (g.id === 'kart' && g.prog) { G_.pct = g.sideN.map((_, s) => kartPct(g, s)); G_.fn = g.sideN.map((_, s) => g.fin.filter(f => g.side.get(f.t) === s).length);
    G_.top = [...g.prog].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, v]) => ({ n: r.players.get(t)?.name || '?', v: Math.min(100, Math.round(v / KART_D * 100)), c: g.sideC[g.side.get(t)] }));
    G_.finish = g.fin.slice(0, 10).map(f => r.players.get(f.t)?.name || '?'); }
  if (g.id === 'sky') { G_.round = g.round; G_.rounds = g.rounds; G_.tot = g.tot; G_.last = g.last; G_.fall = g.sec;
    if (g.rep) { G_.reps = g.rep.map(t => t ? r.players.get(t)?.name || '?' : null); G_.x = g.x.map(v => Math.round(v * 1000) / 1000); G_.vx = g.vx.map(v => Math.round(v * 1000) / 1000); G_.wind = Math.round(skyWind(g, now()) * 100) / 100; G_.w0 = g.w0; G_.t0 = g.t0; G_.sx = g.sx; G_.land = g.land; } }
  if (g.id === 'rps') { G_.round = g.round; G_.rounds = g.rounds; G_.wins = g.wins; G_.done = g.hands?.size || 0; G_.res = g.res; G_.last = g.last; }
  if (g.id === 'escape') { G_.sc = g.sc.name; G_.intro = g.sc.intro; G_.nl = g.sc.locks.length; G_.rooms = g.sc.locks.map(l => l.room);
    if (g.prog) { G_.teams = g.sideN.map((n, s) => ({ n: g.sideNames[s], c: g.sideC[s], cnt: n, k: g.prog[s], ms: escTime(g, s), hints: g.hints[s].size, rank: g.fin.findIndex(x => x.s === s) + 1 })).filter(t => t.cnt); if (g.solo) G_.teams = G_.teams.sort((a, b) => (a.ms ?? 1e9) - (b.ms ?? 1e9) || b.k - a.k).slice(0, 8); G_.order = g.solo ? undefined : g.order?.map(s => g.sideNames[s]); G_.elapsed = now() - g.t0; } }
  if (g.id === 'bak' && g.hits) { G_.t0 = g.t0; G_.pct = g.sideN.map((_, s) => bakPct(g, s)); G_.hits = g.hits; G_.top = [...g.ind].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, h]) => ({ n: r.players.get(t)?.name || '?', s: h })); }
  if (g.id === 'flip' && g.board) { G_.board = g.board.join(''); G_.cols = g.cols; G_.cnt = flipCount(g); }
  if (g.id === 'sync') { G_.sync = g.phase === 'rev' ? g.sync : undefined; if (g.phase === 'end') G_.syncRank = g.syncRank; }
  if (g.sideRank) G_.sideRank = true;
  if (g.id === 'cube' || g.id === 'match') { G_.round = g.round; G_.rounds = g.rounds; G_.last = g.last; G_.solved = g.order?.length || 0; G_.firsts = (g.order || []).slice(0, 8).map(t => r.players.get(t)?.name || '?'); G_.top = g.top;
    if (g.id === 'cube' && g.cubeT) { G_.target = g.cubeT.join(''); G_.start = g.cubeS.join(''); }
    if (g.id === 'match' && g.puz) { G_.kind = g.puz.kind; G_.st = g.puz.st; G_.mn = g.puz.n; G_.mk = g.puz.k; G_.mk0 = g.puz.k0; G_.plv = g.puz.lv; if (g.phase === 'rev') G_.sol = g.puz.sol; if (g.hint && g.phase === 'go') G_.hint = [...g.puz.st].map((v, i) => v === '1' && g.puz.sol[i] === '0' ? 1 : 0).join(''); } }
  if (g.id === 'draw') { G_.exclude = g.exclude; G_.names = g.names; G_.di = g.i; G_.wname = g.phase === 'won' || g.phase === 'spin' ? g.wname : undefined; G_.pool = connected(r).filter(p => !(g.exclude && r.winners.has(p.token))).length; }
  if (g.solo) { // 개인전: 큰 화면에는 앞선 8명만. 카트·박은 순위가 바뀐 칸만 사람이 바뀌고, 낙하산은 라운드 동안 고정
    const rk = soloRank(g), top = rk.slice(0, 8).map(x => x.s); G_.nAll = g.solo.length; G_.win = undefined; G_.winN = g.win?.slice(0, 4).map(s => g.sideNames[s]);
    G_.solo = rk.slice(0, 8).map(x => ({ n: g.sideNames[x.s], c: g.sideC[x.s], v: x.v, l: soloLab(g, x.s) }));
    if (['kart', 'bak', 'sky'].includes(g.id)) { if (g.id !== 'sky' || !g.slots || g.slots.length < top.length) { const keep = (g.slots || []).map(s => top.includes(s) ? s : null), rest = top.filter(s => !keep.includes(s)); g.slots = Array.from({ length: top.length }, (_, i) => keep[i] ?? rest.shift()); }
      for (const a of ['sideNames', 'pct', 'hits', 'reps', 'x', 'vx', 'tot', 'land']) if (Array.isArray(G_[a])) G_[a] = g.slots.map(s => G_[a][s]); G_.sideC = g.slots.map((_, i) => i); G_.sideN = g.slots.map(() => 1); G_.fn = undefined;
      rk.slice(0, 8).forEach((x, i) => { const k = g.slots.indexOf(x.s); G_.solo[i].c = k < 0 ? g.sideC[x.s] : k; }); }
    else if (g.id === 'flip') { G_.sideC = Array.from({ length: g.k || 8 }, (_, i) => i); G_.sideNames = G_.sideN = G_.cnt = undefined; }
    else if (g.id === 'rps') { if (g.res) { const c = { R: 0, P: 0, S: 0 }; for (const h of g.hands.values()) c[h]++; G_.res = { all: c, best: g.res.beat.map((w, s) => ({ n: g.sideNames[s], c: g.sideC[s], w, h: g.res.hand[s] })).sort((a, b) => b.w - a.w).slice(0, 3).filter(x => x.w) }; } G_.wins = G_.sideNames = G_.sideC = G_.sideN = undefined; }
    else if (SPORT[g.id]) { const n = Math.min(8, g.solo.length); G_.sideNames = Array.from({ length: n }, (_, i) => i + 1 + '번'); G_.sideC = G_.sideNames.map((_, i) => i); G_.sideN = G_.sideNames.map(() => 1); G_.avg = G_.done = undefined; if (G_.feed) G_.feed = G_.feed.map(f => ({ ...f, s: f.s % 8 })); } }
  v.game = G_; return v;
}
function rankOf(r, p) {
  if (r._rv !== r.plVer) { r._rv = r.plVer; r._ranks = new Map([...r.players.values()].sort((a, b) => b.score - a.score).map((x, i) => [x.token, i + 1])); }
  return r._ranks.get(p.token) || r.players.size;
}
function playerView(r, p) {
  const g = r.game, ts = r.teamMode ? teamScores(r) : null;
  let on = 0; for (const q of r.players.values()) if (q.sid) on++;
  const v = { now: now(), pin: r.pin, ed: r.ed || '', name: p.name, dept: p.dept || undefined, id: p.id, score: p.score, rank: rankOf(r, p), total: r.players.size, on, team: (g ? g.team : r.teamMode) && ts ? { i: p.team, n: r.teamNames[p.team], s: ts[p.team]?.s } : null };
  const aw = r.awards.filter(x => x.at <= now() && x.w.some(y => y.id === p.id)); if (aw.length) v.awards = aw.map(x => ({ id: x.id, t: x.t }));
  if (!g) return v;
  const G_ = { practice: g.practice, id: g.id, name: g.name, phase: g.phase, endsAt: g.endsAt, i: g.i, n: g.n, gain: g.gain.get(p.token) || 0 };
  if (GAMES[g.id].type === 'q' && g.items && g.i >= 0 && g.i < g.n) {
    const it = g.items[g.i], a = g.answers.get(p.token);
    G_.my = a ? { v: a.v, ok: a.ok, tries: a.tries, pts: a.pts, last: a.guesses?.at(-1) } : null;
    if (isQuiz(g)) { G_.q = it.q; G_.c = it.c; if (g.phase === 'rev') G_.a = it.a; }
    if (g.id === 'quiz') { G_.q = it.q; G_.max = TRIES.quiz; G_.len = [...norm(it.a.split('/')[0])].length; if (g.phase === 'rev') { G_.a = it.a.split('/')[0]; G_.e = it.e; } }
    if (g.id === 'ox') { G_.q = it.q; G_.alive = g.alive.has(p.token); if (g.phase === 'rev') { G_.a = it.a; G_.e = it.e; } }
    if (isVote(g)) { G_.A = it.a; G_.B = it.b; if (g.phase === 'rev' && g.dist) G_.dist = g.dist; }
    if (g.id === 'sync' && g.phase === 'rev' && g.sync) { const s = g.sync.find(x => x.i === (g.team ? p.team : 0)); if (s) G_.maj = s.maj, G_.ratio = s.ratio; }
    if (g.id === 'cho') { G_.q = chosung(it.a.split('/')[0]); G_.h = it.h; G_.max = TRIES.cho; if (g.phase === 'rev') G_.a = it.a.split('/')[0]; }
    if (G_.my) G_.my.near = a?.near;
  }
  if (g.id === 'ox' && g.phase === 'end') G_.alive = g.alive.has(p.token);
  if (g.id === 'liar' && g.stage) {
    G_.onStage = g.stage.includes(p.token); G_.cat = g.cat; G_.fool = g.fool;
    if (G_.onStage) G_.word = p.token === g.liar ? (g.fool ? g.fake : null) : g.word;
    const n = g.stage.length, cur = g.turn >= 0 && g.turn < liarTurns(g) ? g.stage[g.turn % n] : null;
    G_.speaker = cur ? r.players.get(cur)?.name : null; G_.myTurn = cur === p.token; G_.lap = g.turn >= 0 ? Math.floor(g.turn / n) + 1 : 0; G_.laps = g.laps;
    G_.stage = g.stage.filter(t => t !== p.token).map(t => ({ id: r.players.get(t)?.id, n: r.players.get(t)?.name || '?' }));
    const mv = g.votes.get(p.token); G_.myVote = mv ? r.players.get(mv)?.id : null;
    if (g.phase === 'guess') { G_.liar = r.players.get(g.liar)?.name; G_.iAmLiar = p.token === g.liar; G_.guessed = !!g.guess; }
    if (g.phase === 'rev') { G_.liar = r.players.get(g.liar)?.name; G_.wordRev = g.word; G_.fake = g.fake; G_.caught = g.caught; G_.liarWin = g.liarWin; G_.guess = g.guess; G_.iAmLiar = p.token === g.liar; G_.voteOk = mv === g.liar; }
  }
  if (g.id === 'run') { G_.goal = GOAL; G_.prog = g.prog?.get(p.token) || 0; G_.place = g.finish ? g.finish.indexOf(p.token) + 1 : 0; G_.in = !!g.prog?.has(p.token); }
  if (g.id === 'tug' && g.side) { G_.side = g.side.get(p.token); G_.sideNames = g.sideNames; G_.win = g.win; G_.pos = Math.round((g.pos || 0) * 10) / 10; }
  if (g.id === 'ten') { G_.round = g.round; G_.rounds = g.rounds; G_.mine = g.res?.get(p.token); if (g.phase === 'rev') { G_.myRank = g.top ? g.top.findIndex(x => x.n === p.name) + 1 : 0; } }
  if (g.id === 'react') { G_.round = g.round; G_.rounds = g.rounds; G_.mine = g.res?.get(p.token); G_.foul = g.fouls?.has(p.token); G_.best = g.best?.get(p.token); }
  if (g.id === 'kart' && g.prog) { const s = sideOf(r, g, p), f = g.fin.findIndex(x => x.t === p.token); G_.seed = g.seed; G_.D = KART_D; G_.V = KART_V; G_.t0 = g.t0; G_.prog = g.prog.get(p.token) || 0; G_.place = f + 1; G_.ms = f >= 0 ? g.fin[f].ms : null;
    const pc = g.sideN.map((_, x) => kartPct(g, x)); G_.tpct = pc[s]; G_.tpos = pc.filter(v => v > pc[s]).length + 1; G_.nt = g.sideN.filter(n => n).length; }
  if (g.id === 'sky') { G_.round = g.round; G_.rounds = g.rounds; G_.fall = g.sec; G_.last = g.last;
    if (g.rep) { const s = sideOf(r, g, p); G_.tot = g.tot[s]; G_.isRep = g.rep[s] === p.token; G_.repName = g.rep[s] ? r.players.get(g.rep[s])?.name || '?' : null; G_.x = Math.round(g.x[s] * 1000) / 1000; G_.vx = Math.round(g.vx[s] * 1000) / 1000; G_.wind = Math.round(skyWind(g, now()) * 100) / 100; G_.t0 = g.t0; G_.sx = g.sx; G_.land = g.land?.[s] || null; G_.steer = g.steer[s]; G_.tpos = g.tot.filter(v => v > g.tot[s]).length + 1; } }
  if (SPORT[g.id] && g.sh) { const s = sideOf(r, g, p), av = g.sideN.map((_, x) => spAvg(g, x)); G_.n = SPORT[g.id].n; G_.u = SPORT[g.id].u; G_.mine = spMine(g, p.token); G_.tavg = av[s]; G_.tpos = av.filter(v => v > av[s]).length + 1;
    G_.cond = g.cond.get(p.token); const pt = g.pitch.get(p.token); if (pt) G_.pitch = { at: pt.at, fl: pt.fl, kmh: pt.kmh, k: pt.k }; }
  if (g.side && (g.id === 'rps' || g.id === 'bak' || g.id === 'flip' || g.id === 'kart' || g.id === 'sky' || SPORT[g.id])) { const s = g.side.get(p.token); G_.side = s; G_.sideNames = g.sideNames; G_.sideC = g.sideC; G_.win = g.win; }
  if (g.id === 'rps') { G_.round = g.round; G_.rounds = g.rounds; G_.hand = g.hands?.get(p.token); if (g.res && G_.side !== undefined) { G_.teamHand = g.res.hand[G_.side]; G_.beat = g.res.beat[G_.side]; const mh = G_.teamHand; G_.lost = g.res.hand.filter((h, b) => b !== G_.side && h && mh && BEATS[h] === mh).length; } G_.wins = g.wins?.[G_.side]; }
  if (g.id === 'escape') { G_.sc = g.sc.name; G_.intro = g.sc.intro; G_.nl = g.sc.locks.length;
    if (g.prog) { const s = sideOf(r, g, p), k = g.prog[s], L = g.sc.locks[k]; G_.side = s; G_.sideNames = g.sideNames; G_.sideC = g.sideC; G_.k = k; G_.ms = escTime(g, s); G_.rank = g.fin.findIndex(x => x.s === s) + 1; G_.pen = g.pen[s];
      if (L) { const mem = escMem(r, g, s); G_.room = L.room; G_.story = L.story; G_.type = L.type; G_.fmt = L.fmt; G_.mem = mem.length; G_.clues = escClues(L.clues, mem.indexOf(p.token), mem.length); G_.hint = g.hints[s].has(k) ? L.hint : null; G_.wrong = g.wrong[s]?.k === k ? { n: g.wrong[s].n, v: g.wrong[s].v, t: g.wrong[s].t } : null; }
      if (k > 0) G_.last = { room: g.sc.locks[k - 1].room, by: g.solver.get(s + ':' + (k - 1)) };
      if (g.phase === 'rev') { G_.place = g.order.indexOf(s) + 1; G_.win = g.win; } } }
  if (g.id === 'bak' && g.hits) { G_.t0 = g.t0; G_.pct = G_.side !== undefined ? bakPct(g, G_.side) : 0; G_.mine = g.ind.get(p.token) || 0; }
  if (g.id === 'flip' && g.board) { G_.board = g.board.join(''); G_.cols = g.cols; G_.mine = g.fl.get(p.token) || 0; }
  if ((g.id === 'cube' || g.id === 'match') && g.done) { G_.round = g.round; G_.rounds = g.rounds; G_.mine = g.done.get(p.token); G_.place = g.order.indexOf(p.token) + 1; G_.tries = g.tries.get(p.token) || 0;
    if (g.id === 'cube') { G_.target = g.cubeT.join(''); G_.start = g.cubeS.join(''); }
    if (g.id === 'match') { G_.kind = g.puz.kind; G_.st = g.puz.st; G_.mn = g.puz.n; G_.mk = g.puz.k; G_.mk0 = g.puz.k0; G_.plv = g.puz.lv; if (g.phase === 'rev') G_.sol = g.puz.sol; } }
  if (g.id === 'draw') { G_.won = g.phase === 'won' && g.winner === p.token; G_.wname = g.phase === 'won' ? g.wname : null; G_.di = g.i; }
  if (g.solo) { const s = g.side?.get(p.token); G_.solo = 1; if (s !== undefined) { G_.side = 0; G_.sideNames = [p.name]; G_.sideC = [g.sideC[s]]; G_.win = g.win && (g.win.includes(s) ? [0] : [-1]); const me = soloVal(g, s); G_.tpos = g.solo.filter((_, x) => soloVal(g, x) > me).length + 1;
    if (g.id === 'tug') { G_.taps = g.taps?.get(p.token) || 0; G_.pos = 0; } if (g.id === 'rps') G_.rpts = rpsPts(g, G_.beat);
    if (g.id === 'flip') { G_.sideC = Array.from({ length: g.k || 8 }, (_, i) => i); G_.side = s % (g.k || 8); G_.sideNames = G_.sideC.map(() => p.name); } } }
  v.game = G_; return v;
}

/* ---------------- broadcast loop ---------------- */
setInterval(() => {
  for (const r of rooms.values()) try {
    const live = r.game && (r.game.phase === 'go' || r.game.phase === 'q' || r.game.phase === 'vote');
    if (r.dirtyH || (live && r.dirtyLive)) { io.to('h:' + r.pin).emit('h', hostView(r)); r.dirtyH = false; r.dirtyLive = false; }
    if (r.dirtyP) { r.dirtyP = false; for (const p of r.players.values()) if (p.sid && !p.bot) io.to(p.sid).emit('p', playerView(r, p)); }
    else if (r.dirtyMe) { for (const tok of r.dirtyMe) { const p = r.players.get(tok); if (p?.sid && !p.bot) io.to(p.sid).emit('p', playerView(r, p)); } }
    r.dirtyMe = null;
  } catch (e) { console.error('broadcast', e); r.dirtyMe = null; }
}, 150);
const markMe = (r, p) => { (r.dirtyMe ||= new Set()).add(p.token); r.dirtyLive = true; };

/* ---------------- player actions (휴대폰·테스트 봇 공용) ---------------- */
const ACT = {};
ACT.ans = (r, p, v, emit) => { if (!p || !r.game || GAMES[r.game.id].type !== 'q') return; qAnswer(r, p, v); markMe(r, p); };
ACT.guess = (r, p, v, emit) => { const g = r?.game; if (!p || g?.id !== 'liar' || g.phase !== 'guess' || p.token !== g.liar || g.guess) return;
  const txt = clip(v, 20); if (!norm(txt)) return; g.guess = { t: txt, ok: !!judge(txt, g.word) }; markMe(r, p); setTimer(r, 1200, () => liarEnd(r)); };
ACT.vote = (r, p, id, emit) => { const g = r?.game; if (!p || g?.id !== 'liar' || g.phase !== 'vote') return; const t = g.stage.find(t => r.players.get(t)?.id === id && t !== p.token); if (t) { g.votes.set(p.token, t); markMe(r, p); } };
ACT.step = (r, p, n, emit) => { const g = r?.game; if (!p || g?.id !== 'run' || g.phase !== 'go') return;
  if (!g.prog.has(p.token)) g.prog.set(p.token, 0); const cur = g.prog.get(p.token); if (cur >= GOAL) return;
  const v = Math.min(GOAL, cur + limit(g, p.token, n, 14)); g.prog.set(p.token, v);
  if (v >= GOAL) { g.finish.push(p.token); markMe(r, p); const on = connected(r).length; if (g.finish.length >= Math.min(on, g.prog.size)) setTimer(r, 1500, () => runEnd(r)); }
  r.dirtyLive = true; };
ACT.tap = (r, p, n, emit) => { const g = r?.game; if (!p || g?.id !== 'tug' || g.phase !== 'go') return;
  if (g.solo) { sideOf(r, g, p); g.taps.set(p.token, (g.taps.get(p.token) || 0) + limit(g, p.token, n, 15)); r.dirtyLive = true; if (!g.lastP || now() - g.lastP > 450) { g.lastP = now(); r.dirtyP = true; } return; }
  let s = g.side.get(p.token); if (s === undefined) { s = g.sideN[0] <= g.sideN[1] ? 0 : 1; g.side.set(p.token, s); g.sideN[s]++; }
  g.pull[s] += limit(g, p.token, n, 15); if (Math.abs(tugCalc(r)) >= 70) setTimer(r, 0, () => tugEnd(r)); r.dirtyLive = true; if (!g.lastP || now() - g.lastP > 450) { g.lastP = now(); r.dirtyP = true; } };
ACT.ten = (r, p, m, emit) => { const g = r?.game; if (!p || g?.id !== 'ten' || g.phase !== 'go' || g.res.has(p.token)) return;
  const ms = Math.round(+m?.ms); if (!(ms >= 1000 && ms <= 20000)) return;
  g.res.set(p.token, ms); markMe(r, p); r.dirtyLive = true; if (g.res.size >= connected(r).length) setTimer(r, 1200, () => tenEnd(r)); };
ACT.rps = (r, p, h, emit) => { const g = r?.game; if (!p || g?.id !== 'rps' || g.phase !== 'go' || !BEATS[h]) return;
  sideOf(r, g, p); g.hands.set(p.token, h); markMe(r, p); r.dirtyLive = true; };
ACT.bak = (r, p, m, emit) => { const g = r?.game; if (!p || g?.id !== 'bak' || g.phase !== 'go') return;
  if (!limit(g, p.token, 1, 3)) return; const s = sideOf(r, g, p), pw = +m?.p || 0, a = Math.max(-1.5, Math.min(1.5, +m?.a || 0));
  // 휴대폰에서 던진 순간(t) + 날아가는 시간 뒤에 박이 있는 곳과 던진 방향(a)이 맞으면 명중. 너무 살짝 튕기면 못 미침
  const t = Math.abs((+m?.t || 0) - now()) < 1500 ? +m.t : now(), x = bakX(g, t + BAK_FLY), lo = pw < 0.18, hi = false, off = a - x, hit = !lo && Math.abs(off) <= BAK_TOL;
  if (hit) { const was = bakPct(g, s); g.hits[s]++; g.ind.set(p.token, (g.ind.get(p.token) || 0) + 1); if (was < 100 && bakPct(g, s) >= 100) { g.opened.push(s); r.dirtyP = true; if (g.opened.length >= g.sideN.filter(x => x).length) setTimer(r, 1500, () => bakEnd(r)); } }
  emit('bakr', { hit, low: lo, high: hi, dir: hit || lo || hi ? 0 : Math.sign(off) }); markMe(r, p); };
ACT.kart = (r, p, m, emit) => { const g = r?.game; if (!p || g?.id !== 'kart' || g.phase !== 'go' || !g.prog) return;
  sideOf(r, g, p); if (g.fin.some(f => f.t === p.token)) return; const T = now(), prev = g.prog.get(p.token) || 0, lt = g.kt.get(p.token) ?? g.t0; let v = +m?.s; if (!isFinite(v)) return;
  v = Math.min(v, prev + KART_V * 1.35 * (T - lt) / 1000 + 1.5, KART_D); g.kt.set(p.token, T); if (v <= prev) return; g.prog.set(p.token, v);
  if (v >= KART_D) { g.fin.push({ t: p.token, ms: T - g.t0 }); markMe(r, p); if (g.fin.length >= connected(r).length) setTimer(r, 1500, () => kartEnd(r)); }
  r.dirtyLive = true; if (!g.lastP || T - g.lastP > 450) { g.lastP = T; r.dirtyP = true; } };
ACT.sp = (r, p, m, emit) => { const g = r?.game; if (!p || !SPORT[g?.id] || g.phase !== 'go' || !g.sh || !m) return;
  const s = sideOf(r, g, p), mine = spMine(g, p.token); if (mine.length >= SPORT[g.id].n || now() - (g.lt.get(p.token) || 0) < 1200) return; g.lt.set(p.token, now()); // 한 번 던지고 1.2초는 쉬기
  if (g.id === 'bat') { const pt = g.pitch.get(p.token); if (!pt || now() < pt.at) return; g.pitch.delete(p.token); } // 공이 던져진 뒤에만 스윙 인정
  const res = spShot(g, p.token, m); res.k = ++g.seq; mine.push(res); g.sh.set(p.token, mine); spNext(g, p.token);
  award(r, p, res.pts * SPORT[g.id].x); g.feed.push({ ...res, s, n: p.name }); if (g.feed.length > 60) g.feed.shift();
  emit('spr', res); markMe(r, p); r.dirtyP = true;
  const all = connected(r).every(q => spMine(g, q.token).length >= SPORT[g.id].n); if (all) setTimer(r, 3500, () => spEnd(r)); };
ACT.pitch = (r, p, m, emit) => { const g = r?.game; if (!p || g?.id !== 'bat' || g.phase !== 'go' || !g.sh) return; sideOf(r, g, p);
  if (spMine(g, p.token).length >= SPORT.bat.n) return; const pt = g.pitch.get(p.token); if (pt && now() < pt.at + pt.fl + 1500) return; // 던진 공이 아직 날아오는 중
  const R = Math.random, kmh = Math.round(110 + R() * 45), fl = Math.round(18.44 / (kmh / 3.6) * 1000 * 1.6); // 화면에서 보기 좋게 실제보다 조금 느리게
  g.pitch.set(p.token, { at: now() + 1400 + Math.round(R() * 900), fl, kmh, k: (g.pk = (g.pk || 0) + 1) }); markMe(r, p); };
ACT.sky = (r, p, m, emit) => { const g = r?.game; if (!p || g?.id !== 'sky' || g.phase !== 'go' || !g.rep) return;
  const s = sideOf(r, g, p); if (g.rep[s] !== p.token) return; g.steer[s] = Math.sign(+m?.d || 0); markMe(r, p); };
ACT.esc = (r, p, m, emit) => { const g = r?.game; if (!p || g?.id !== 'escape' || g.phase !== 'go') return;
  const s = sideOf(r, g, p), L = g.sc.locks, k = g.prog[s]; if (k >= L.length) return;
  if (m?.hint) { if (!g.hints[s].has(k)) { g.hints[s].add(k); g.pen[s] += ESC_PEN; r.dirtyP = true; r.dirtyLive = true; } return; }
  if (+m?.k !== k || !limit(g, p.token, 1, 2)) return; // 다른 팀원이 먼저 풀었으면 무시
  const v = String(m?.v ?? '').slice(0, 30); if (!norm(v)) return;
  if (now() < g.cool[s]) { emit('escr', { ok: false, wait: true }); return; }
  const ok = String(L[k].a).split('/').some(a => norm(a) === norm(v));
  if (!ok) { g.cool[s] = now() + 2000; g.wrong[s] = { n: p.name, v, t: now(), k }; emit('escr', { ok: false }); r.dirtyP = true; return; }
  g.prog[s]++; g.wrong[s] = null; g.solver.set(s + ':' + k, p.name); sideAward(r, g, s, 100); emit('escr', { ok: true });
  if (g.prog[s] >= L.length) { const ms = now() - g.t0 + g.pen[s]; g.fin.push({ s, ms }); g.fin.sort((a, b) => a.ms - b.ms);
    if (g.fin.length >= g.sideN.filter(x => x).length) setTimer(r, 2500, () => escEnd(r)); }
  r.dirtyP = true; r.dirtyH = true; };
ACT.flip = (r, p, i, emit) => { const g = r?.game; if (!p || g?.id !== 'flip' || g.phase !== 'go') return;
  i = +i; if (!(i >= 0 && i < g.board.length) || !limit(g, p.token, 1, 6)) return; const s = g.solo ? sideOf(r, g, p) % g.k : sideOf(r, g, p); if (g.board[i] === s) return;
  g.board[i] = s; g.fl.set(p.token, (g.fl.get(p.token) || 0) + 1); r.dirtyLive = true; if (!g.lastP || now() - g.lastP > 350) { g.lastP = now(); r.dirtyP = true; } };
ACT.cube = (r, p, mv, emit) => { const g = r?.game; if (!p || g?.id !== 'cube' || g.phase !== 'go' || g.done.has(p.token) || !Array.isArray(mv) || mv.length > 300) return;
  let b = g.cubeS; for (const m of mv) b = cubeMove(b, String(m)); if (b.join('') === g.cubeT.join('')) puzSolved(r, p); };
ACT.match = (r, p, st, emit) => { const g = r?.game; if (!p || g?.id !== 'match' || g.phase !== 'go' || g.done.has(p.token)) return;
  st = String(st); const right = g.puz.kind === 'eq' ? oneMove(g.puz.st, st) && eqTrue(eqRead(st)) : st.length === 24 && moveCount(g.puz.st, st) === g.puz.n && sqCount(st) === g.puz.k; g.tries.set(p.token, (g.tries.get(p.token) || 0) + 1);
  emit('matchr', { ok: right }); if (right) puzSolved(r, p); else markMe(r, p); };
ACT.react = (r, p, m, emit) => { const g = r?.game; if (!p || g?.id !== 'react') return;
  if (g.phase === 'wait') { g.fouls.add(p.token); markMe(r, p); return; }
  if (g.phase !== 'go' || g.res.has(p.token) || g.fouls.has(p.token)) return;
  const ms = Math.round(+m?.ms); if (!(ms >= 80 && ms <= 3000)) return; // 80ms 미만은 사람이 낼 수 없는 기록
  g.res.set(p.token, ms); markMe(r, p); if (g.res.size + g.fouls.size >= connected(r).length) setTimer(r, 600, () => reactEnd(r)); };

/* ---------------- 테스트 봇: 혼자서도 팀 게임을 시험해 볼 수 있게 가짜 참가자가 휴대폰처럼 플레이 ---------------- */
function cubeSolve(from, to) { // 너비 우선 탐색(섞은 횟수가 적어서 금방 찾음)
  const goal = to.join(''), seen = new Map([[from.join(''), null]]); let q = [from];
  const MV = ['r0', 'r1', 'r2', 'c0', 'c1', 'c2'];
  for (let d = 0; d < 8 && q.length; d++) { const nq = [];
    for (const b of q) { const k = b.join(''); if (k === goal) { const path = []; let c = k; while (seen.get(c)) { const [pk, m] = seen.get(c); path.unshift(m); c = pk; } return path; }
      for (const m of MV) { const nb = cubeMove(b, m), nk = nb.join(''); if (!seen.has(nk)) { seen.set(nk, [k, m]); nq.push(nb); } } }
    q = nq; }
  return null;
}
function botTick(r) {
  const g = r.game; if (!g) return; const bots = [...r.players.values()].filter(p => p.bot); if (!bots.length) return;
  const T = now(), R = Math.random, noop = () => {};
  const act = (p, k, v) => { try { ACT[k](r, p, v, noop); } catch (e) { console.error('bot', k, e.message); } };
  const mem = g.botMem ||= new Map(), once = (p, key, fn) => { const k = p.token + ':' + key; if (!mem.has(k)) mem.set(k, fn()); return mem.get(k); };
  const type = GAMES[g.id].type;
  for (const p of bots) {
    const sk = p.skill || 0.6, miss = 1.2 - sk;
    if (type === 'q') {
      if (g.phase !== 'q') continue; const it = g.items[g.i], a = g.answers.get(p.token);
      if (isQuiz(g)) { if (!a && R() < 0.12) act(p, 'ans', R() < sk ? it.a : 1 + Math.floor(R() * 4)); }
      else if (g.id === 'ox') { if (!a && g.alive.has(p.token) && R() < 0.15) act(p, 'ans', R() < sk + 0.1 ? it.a : (it.a === 'O' ? 'X' : 'O')); }
      else if (isVote(g)) { if (!a && R() < 0.15) act(p, 'ans', R() < 0.55 ? 'A' : 'B'); }
      else if ((!a || (!a.ok && a.tries < (TRIES[g.id] || 3))) && R() < 0.05) act(p, 'ans', R() < sk * 0.6 ? it.a.split('/')[0] : pick(['몰라요', '음…', '정답?', '이거다']));
      continue;
    }
    switch (g.id) {
      case 'liar': if (g.phase === 'vote' && !g.votes.has(p.token) && R() < 0.1) { const c = g.stage.filter(t => t !== p.token); if (c.length) act(p, 'vote', r.players.get(R() < 0.45 && c.includes(g.liar) ? g.liar : pick(c))?.id); }
        if (g.phase === 'guess' && p.token === g.liar && !g.guess && R() < 0.05) act(p, 'guess', R() < 0.3 ? g.word : pick(g.cats.find(c => c.cat === g.cat)?.words || ['몰라요'])); break;
      case 'run': if (g.phase === 'go') act(p, 'step', Math.max(1, Math.round(sk * 3 * (0.6 + R() * 0.8)))); break;
      case 'tug': if (g.phase === 'go') act(p, 'tap', Math.max(1, Math.round(sk * 3 * (0.6 + R() * 0.8)))); break;
      case 'ten': if (g.phase === 'go' && !g.res.has(p.token)) { const ms = once(p, 'ten' + g.round, () => Math.round(10000 + (R() - 0.5) * 2400 * miss)); if (T - (g.endsAt - 20000) >= ms) act(p, 'ten', { ms }); } break;
      case 'react':
        if (g.phase === 'wait' && R() < 0.004) act(p, 'react', {});
        if (g.phase === 'go' && !g.res.has(p.token) && !g.fouls.has(p.token)) { const ms = once(p, 'rc' + g.round, () => Math.round(230 + R() * 350 * miss)); if (T - g.goAt >= ms) act(p, 'react', { ms }); } break;
      case 'rps': if (g.phase === 'go' && !g.hands.has(p.token) && R() < 0.15) act(p, 'rps', pick(['R', 'P', 'S'])); break;
      case 'escape': if (g.phase === 'go' && g.prog) { const s = sideOf(r, g, p); if (!escMem(r, g, s).length && R() < 0.004 * sk) { const L = g.sc.locks[g.prog[s]]; if (L) act(p, 'esc', { k: g.prog[s], v: R() < 0.8 ? L.a.split('/')[0] : '0000' }); } } break;
      case 'bak': if (g.phase === 'go' && R() < 0.3) act(p, 'bak', { p: 0.15 + R() * 0.8, a: bakX(g, T + BAK_FLY) + (R() - 0.5) * 1.1 * miss, t: T }); break;
      case 'kart': if (g.phase === 'go' && g.prog) { const cur = g.prog.get(p.token) || 0; act(p, 'kart', { s: cur + KART_V * (0.45 + 0.45 * sk + (R() - 0.5) * 0.2) * 0.25 }); } break;
      case 'sky': if (g.phase === 'go' && g.rep) { const s = sideOf(r, g, p); if (g.rep[s] === p.token && R() < 0.5) { const left = Math.max(0, (g.endsAt - T) / 1000), pred = g.x[s] + g.vx[s] * Math.min(1.2, left); act(p, 'sky', { d: R() < miss * 0.25 ? pick([-1, 0, 1]) : Math.abs(pred) < 0.04 + miss * 0.1 ? 0 : -Math.sign(pred) }); } } break;
      case 'curl': case 'arch': case 'bowl': case 'bat': if (g.phase === 'go' && g.sh && spMine(g, p.token).length < SPORT[g.id].n) {
        const nt = once(p, 'sp' + spMine(g, p.token).length, () => T + 1500 + R() * 6000); if (T < nt) break; const c = g.cond.get(p.token) || 0, j = () => gau() * miss;
        if (g.id === 'curl') act(p, 'sp', { pw: 0.6 + j() * 0.12, ax: -c / 0.9 + j() * 0.35 });
        if (g.id === 'arch') act(p, 'sp', { x: -c + j() * 0.35, y: j() * 0.35, dr: 1 + R() });
        if (g.id === 'bowl') act(p, 'sp', { x: 0.1 * Math.sign(R() - 0.5) + j() * 0.3, a: j() * 0.25, v: 0.5 + R() * 0.4 });
        if (g.id === 'bat') { const pt = g.pitch.get(p.token); if (!pt) act(p, 'pitch', {}); else if (T > pt.at + pt.fl + 120) act(p, 'sp', { e: R() < 0.15 * miss ? null : Math.round(j() * 140) }); }
      } break;
      case 'flip': if (g.phase === 'go' && R() < 0.7) { const s = sideOf(r, g, p) % g.k, c = []; for (let i = 0; i < g.board.length; i++) if (g.board[i] !== s) c.push(i); if (c.length) act(p, 'flip', pick(c)); } break;
      case 'cube': if (g.phase === 'go' && !g.done.has(p.token)) { const at = once(p, 'cb' + g.round, () => R() < sk + 0.2 ? 6000 + R() * 25000 * miss : Infinity); if (T - g.t0 >= at) { const sol = once(p, 'cs' + g.round, () => cubeSolve(g.cubeS, g.cubeT)); if (sol) act(p, 'cube', sol); } } break;
      case 'match': if (g.phase === 'go' && !g.done.has(p.token)) { const at = once(p, 'mt' + g.round, () => R() < sk + 0.1 ? 6000 + R() * 25000 * miss : Infinity); if (T - g.t0 >= at) act(p, 'match', g.puz.sol); } break;
    }
  }
}
setInterval(() => { for (const r of rooms.values()) if (r.game) try { botTick(r); } catch (e) { console.error('bots', e); } }, 250);

/* ---------------- sockets ---------------- */
io.on('connection', sock => {
  let bucket = 40, lastRefill = now();
  const ok = () => { const t = now(); bucket = Math.min(40, bucket + (t - lastRefill) / 1000 * 25); lastRefill = t; if (bucket < 1) return false; bucket--; return true; };
  const room = () => rooms.get(sock.data.pin);

  const hostOn = r => (io.sockets.adapter.rooms.get('h:' + r.pin)?.size || 0) > 0;
  const liveRoom = ed => { let best = null; for (const r of rooms.values()) if (hostOn(r) && (ed == null || (r.ed || '') === ed) && (!best || (r.hostSeen || 0) > (best.hostSeen || 0))) best = r; return best; };
  sock.on('host:create', (m, cb) => {
    if (!ok() || typeof cb !== 'function') return;
    if (sock.data.pin) sock.leave('h:' + sock.data.pin);
    const r = makeRoom(m?.title, m?.ed); r.hostSeen = now(); sock.data.pin = r.pin; sock.data.host = true; sock.join('h:' + r.pin);
    cb({ pin: r.pin, hostToken: r.hostToken, title: r.title, ed: r.ed }); sock.emit('h', hostView(r, true)); saveSoon();
  });
  sock.on('host:peek', (m, cb) => {
    if (!ok() || typeof cb !== 'function') return;
    const r = rooms.get(String(m?.pin)); if (!r || r.hostToken !== m?.hostToken) return cb({ ok: false });
    cb({ ok: true, title: r.title || '', count: r.players.size, created: r.created, ed: r.ed || '' });
  });
  sock.on('host:resume', (m, cb) => {
    if (!ok() || typeof cb !== 'function') return;
    const r = rooms.get(String(m?.pin)); if (!r || r.hostToken !== m?.hostToken) return cb({ ok: false });
    if (sock.data.pin && sock.data.pin !== r.pin) sock.leave('h:' + sock.data.pin); r.hostSeen = now(); sock.data.pin = r.pin; sock.data.host = true; sock.join('h:' + r.pin); cb({ ok: true }); sock.emit('h', hostView(r, true));
  });
  sock.on('host', (m, cb) => {
    const r = room(); if (!r || !sock.data.host || !m || !ok()) return; r.hostSeen = now();
    let err = null; try { err = hostAction(r, m, sock); } catch (e) { console.error(e); err = '처리 중 오류가 났어요.'; }
    touch(r); if (typeof cb === 'function') cb({ err });
    if (m.a === 'pack' || m.a === 'packReset' || m.a === 'start') sock.emit('h', hostView(r, true));
  });

  // 입장 화면이 물어봄: 테이블 번호를 고르는 방이면 소속부서 칸을 함께 보여 줌
  const findRoom = m => { const r = rooms.get(String(m?.pin || '').trim()); return r && hostOn(r) ? r : liveRoom(typeof m?.ed === 'string' ? m.ed : null) || r; };
  sock.on('info', (m, cb) => { if (!ok() || typeof cb !== 'function') return; const r = findRoom(m); cb({ dept: !!r && pickOn(r) }); });
  sock.on('join', (m, cb) => {
    if (!ok() || typeof cb !== 'function') return;
    const r = findRoom(m); if (!r) return cb({ err: '지금 진행 중인 행사가 없어요. 진행 화면이 켜져 있는지 확인해 주세요.' });
    let p = m.token && r.players.get(String(m.token));
    if (!p) {
      if (r.locked) return cb({ err: '입장이 마감되었어요.' });
      if (r.players.size >= MAX_PLAYERS) return cb({ err: '인원이 가득 찼어요.' });
      let name = clip(m.name, 12); if (!name) return cb({ err: '닉네임을 입력해 주세요.' });
      const tn = !pickOn(r) ? assignTeam(r) : m.team === 'rand' ? pickRandom(r) : pickNo(r, m.team); 
      if (pickOn(r)) { const full = pickFull(r); if (tn < 0 || full[tn]) return cb({ err: tn < 0 ? '팀을 골라 주세요.' : `${r.teamNames[tn]} 팀은 자리가 다 찼어요.`, pick: r.teamNames.slice(0, r.teamCount), full, was: tn < 0 ? undefined : tn, pin: r.pin }); }
      const names = new Set([...r.players.values()].map(x => x.name)); let k = 2, base = name; while (names.has(name)) name = base + k++;
      p = { token: rid(16), id: rid(6), name, dept: pickOn(r) ? clip(m.dept, 12) : '', team: tn, score: 0, sid: null, joined: now() }; r.players.set(p.token, p);
    }
    if (p.sid && p.sid !== sock.id) io.to(p.sid).emit('replaced');
    p.sid = sock.id; sock.data.pin = r.pin; sock.data.tok = p.token; r.plVer++;
    cb({ token: p.token, pin: r.pin, name: p.name }); touch(r);
  });
  const me = () => { const r = room(); const p = r && r.players.get(sock.data.tok); return p && p.sid === sock.id ? [r, p] : []; };
  for (const k in ACT) sock.on(k, v => { if (!ok()) return; const [r, p] = me(); if (p) try { ACT[k](r, p, v, (e, d) => sock.emit(e, d)); } catch (e) { console.error('act', k, e); } });

  sock.on('disconnect', () => {
    const r = room(); if (!r) return;
    const p = sock.data.tok && r.players.get(sock.data.tok); if (p && p.sid === sock.id) { p.sid = null; r.plVer++; r.dirtyH = true; }
  });
});

/* ---------------- persistence (점수·명단·문제를 재시작 후에도 복구) ---------------- */
let saveT = null;
function saveSoon() { if (saveT) return; saveT = setTimeout(save, 3000); }
function save() {
  saveT = null;
  try {
    fs.mkdirSync(DATA, { recursive: true });
    const data = [...rooms.values()].map(r => ({ title: r.title, ed: r.ed || '', pin: r.pin, hostToken: r.hostToken, created: r.created, last: r.last, locked: r.locked, teamMode: r.teamMode, pickTeam: !!r.pickTeam, pickMax: r.pickMax, teamCount: r.teamCount, teamNames: r.teamNames, packs: r.packs, packVer: r.packVer, winners: [...r.winners], awards: r.awards, log: r.log, players: [...r.players.values()].filter(p => !p.bot).map(p => ({ token: p.token, id: p.id, name: p.name, dept: p.dept, team: p.team, score: p.score, solo: p.solo, joined: p.joined })) }));
    fs.writeFileSync(path.join(DATA, 'rooms.tmp'), JSON.stringify(data)); fs.renameSync(path.join(DATA, 'rooms.tmp'), path.join(DATA, 'rooms.json'));
  } catch (e) { console.error('save failed', e.message); }
}
function load() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(DATA, 'rooms.json'), 'utf8'));
    for (const d of data) { if (now() - d.last > ROOM_TTL) continue; const D = defOf(d), old = (d.packVer || 1) < PACK_VER, pk = { ...D, ...d.packs }; if (old) { pk.quiz = D.quiz; pk.ox = D.ox; pk.cho = D.cho; pk.liar = D.liar; } delete pk.emo; const r = { pickMax: 6, awards: [], log: [], aw: 0, ...d, packVer: PACK_VER, packs: pk, winners: new Set(d.winners), players: new Map(d.players.map(p => [p.token, { ...p, sid: null }])), game: null, plVer: 1, sent: {} }; rooms.set(r.pin, r); }
    console.log('restored rooms:', rooms.size);
  } catch (e) { /* first boot */ }
}
setInterval(() => { for (const [pin, r] of rooms) if (now() - r.last > ROOM_TTL && !connected(r).some(p => !p.bot)) rooms.delete(pin); }, 600e3);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { save(); process.exit(0); });

load();
// 현장 안전장치: 예상 못 한 오류가 나도 서버(=행사)가 멈추지 않게 기록만 하고 계속 진행
process.on('uncaughtException', e => console.error('uncaught', e));
process.on('unhandledRejection', e => console.error('unhandled', e));
// Render 무료 서버는 15분 동안 요청이 없으면 잠듦 → 최근 2시간 안에 진행 화면이 쓰인 방이 있으면 10분마다 스스로 깨워 둠(쉬는 시간 대비)
const SELF = process.env.RENDER_EXTERNAL_URL;
if (SELF) setInterval(() => { if ([...rooms.values()].some(r => now() - (r.hostSeen || r.last || 0) < 2 * 3600e3)) fetch(SELF + '/health').catch(() => {}); }, 600e3);
srv.listen(PORT, () => console.log(`위드아크 스마트 팀빌딩 LIVE on :${PORT}  (host: /host, players: /)  AI: ${anthropic ? 'on' : 'off'}`));
module.exports = { srv };
