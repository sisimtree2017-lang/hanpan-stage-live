// 가상 참가자 N명으로 모든 게임을 한 바퀴 돌리는 부하·동작 테스트
const { io } = require('socket.io-client');
const URL = process.env.URL || 'http://localhost:3000', N = +process.env.N || 150;
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const host = io(URL, { transports: ['websocket'] }); let H = null; host.on('h', s => { H = { ...H, ...s }; });
  const room = await new Promise(r => host.emit('host:create', { ed: process.env.ED || '' }, r));
  const act = (a, m = {}) => new Promise(r => host.emit('host', { a, ...m }, x => { if (x?.err) console.log('host err', a, x.err); r(x); }));
  const ps = [], lat = []; let errs = 0;
  for (let i = 0; i < N; i++) {
    const s = io(URL, { transports: i % 5 ? ['websocket'] : ['polling'] }); // 20%는 polling 강제
    s.state = null; s.on('p', st => { s.state = st; if (s.waitT) { lat.push(Date.now() - s.waitT); s.waitT = 0; } });
    s.on('connect_error', () => errs++);
    ps.push(s);
  }
  await Promise.all(ps.map((s, i) => new Promise(r => s.emit('join', { pin: room.pin, name: '봇' + i }, x => { if (x.err) { console.log(x.err); errs++; } s.token = x.token; r(); }))));
  await sleep(500); console.log('joined', H.on, 'connected / players', H.count);
  await act('teams', { on: true, count: 4 });
  const play = async (id, fn, opt = {}) => {
    await act('start', { game: id, opt }); await sleep(300); const t = Date.now(); await fn(); console.log(`✓ ${id}  ${Date.now() - t}ms  phase=${H.game?.phase}`); await act('end'); await sleep(200);
  };
  const pickA = a => a[Math.floor(Math.random() * a.length)];
  const q = async (rounds, ans) => { for (let r = 0; r < rounds; r++) { await sleep(200); ps.forEach(s => { s.waitT = Date.now(); s.emit('ans', ans(s)); }); await sleep(500); await act('next'); await sleep(250); if (H.game?.phase === 'end') break; await act('next'); } };
  await play('quiz', () => q(3, () => pickA(['정답', '물고기', '후다닥', 'ㅋㅋ', '  '])), { count: 3 });
  await play('ox', () => q(4, () => Math.random() < .5 ? 'O' : 'X'), { count: 4 });
  await play('bal', () => q(2, () => Math.random() < .5 ? 'A' : 'B'), { count: 2 });
  await play('cho', () => q(2, s => s.state?.game?.q ? (Math.random() < .3 ? '송년회' : '오답') : '오답'), { count: 2 });
  await play('run', async () => { await act('next'); await sleep(3300); const iv = setInterval(() => ps.forEach(s => s.emit('step', 2)), 150); await sleep(5500); clearInterval(iv); await sleep(400); console.log('  finishers', H.game.finish?.length, 'phase', H.game.phase); if (H.game.phase === 'go') await act('next'); await act('next'); });
  await play('tug', async () => { await act('next'); await sleep(3300); const iv = setInterval(() => ps.forEach((s, i) => s.emit('tap', i % 2 ? 2 : 1)), 150); await sleep(4000); clearInterval(iv); console.log('  pos', H.game.pos?.toFixed(1), 'phase', H.game.phase); if (H.game.phase === 'go') await act('next'); });
  await play('ten', async () => { await act('next'); await sleep(300); ps.forEach(s => s.emit('ten', { ms: 9000 + Math.floor(Math.random() * 2000) })); await sleep(1700); console.log('  top', H.game.top?.[0], 'teams', H.game.teams?.[0], 'phase', H.game.phase); });
  await play('react', async () => { await act('next'); await sleep(5200); ps.forEach(s => s.emit('react', { ms: 150 + Math.floor(Math.random() * 300) })); await sleep(1200); console.log('  top', H.game.top?.[0], 'phase', H.game.phase); });
  await play('liar', async () => { await act('liar', { cat: 0 }); await sleep(200); for (let k = 0; k < 3; k++) { await act('next'); await sleep(80); } await act('liarVote'); await sleep(200); ps.forEach(s => { const st = s.state?.game?.stage; if (st?.length) s.emit('vote', pickA(st).id); }); await sleep(400); await act('next'); await sleep(300); if (H.game.phase === 'guess') { ps.forEach(s => s.emit('guess', '김치찌개')); await sleep(300); if (H.game.phase === 'guess') await act('next'); await sleep(200); } console.log('  liar', H.game.liar, 'caught', H.game.caught, 'liarWin', H.game.liarWin, 'phase', H.game.phase); });
  await play('math', () => q(3, () => 1 + Math.floor(Math.random() * 4)));
  await play('sync', () => q(3, () => Math.random() < .6 ? 'A' : 'B'));
  await play('rps', async () => { for (let k = 0; k < 2; k++) { await act('next'); await sleep(200); ps.forEach(s => s.emit('rps', 'RPS'[Math.floor(Math.random() * 3)])); await sleep(500); await act('next'); await sleep(300); console.log('  hands', JSON.stringify(H.game.res?.hand), 'wins', H.game.wins); } });
  await play('bak', async () => { await act('next'); await sleep(3300); const iv = setInterval(() => ps.forEach(s => s.emit('bak', { p: .3 + Math.random() * .6, a: Math.random() * 2 - 1, t: Date.now() })), 300); await sleep(4000); clearInterval(iv); console.log('  pct', H.game.pct); await act('next'); await sleep(300); });
  await play('kart', async () => { await act('next'); await sleep(3300); const d = new Map(); const iv = setInterval(() => ps.forEach((s, i) => { const v = (d.get(s) || 0) + 30 * 0.25 * (0.6 + (i % 5) * 0.12); d.set(s, v); s.emit('kart', { s: i === 0 ? 99999 : v }); }), 250); await sleep(5000); clearInterval(iv); console.log('  kart pct', H.game.pct, 'top', H.game.top?.[0]); await act('next'); await sleep(300); });
  await play('sky', async () => { for (let k = 0; k < 2; k++) { await act('next'); await sleep(3300); const reps = ps.filter(s => s.state?.game?.isRep); const iv = setInterval(() => reps.forEach(s => s.emit('sky', { d: Math.random() < .5 ? -1 : 1 })), 300); await sleep(5300); clearInterval(iv); console.log('  sky reps', reps.length, 'land', JSON.stringify(H.game.land?.map(l => l?.pts)), 'tot', H.game.tot); } await act('next'); await sleep(300); }, { sec: 5 });
  // 모션 스포츠: 각자 정해진 횟수만큼 던지고(쏘고) 팀 평균 확인. 야구는 공을 받은 뒤 휘두르기
  for (const [id, mk] of [['curl', () => ({ pw: .5 + Math.random() * .2, ax: Math.random() - .5 })], ['arch', () => ({ x: Math.random() - .5, y: Math.random() - .5, dr: 1 })], ['bowl', () => ({ x: .1, a: Math.random() * .4 - .2, v: .6 })]])
    await play(id, async () => { await act('next'); await sleep(3300); for (let k = 0; k < 3; k++) { ps.forEach(s => s.emit('sp', mk())); await sleep(1400); } console.log(`  ${id} avg`, H.game.avg, 'done', H.game.done, 'feed', H.game.feed?.length); await act('next'); await sleep(300); });
  await play('bat', async () => { await act('next'); await sleep(3300); for (let k = 0; k < 2; k++) { ps.forEach(s => s.emit('pitch', {})); await sleep(3400); ps.forEach(s => s.emit('sp', { e: Math.round(Math.random() * 300 - 150) })); await sleep(1600); } console.log('  bat avg', H.game.avg, 'done', H.game.done); await act('next'); await sleep(300); });
  await play('flip', async () => { await act('next'); await sleep(3300); const iv = setInterval(() => ps.forEach(s => s.emit('flip', Math.floor(Math.random() * 80))), 250); await sleep(4000); clearInterval(iv); console.log('  tiles', H.game.cnt); await act('next'); await sleep(300); });
  // 퍼즐: 봇이 직접 풀어 서버 판정 확인 (큐브는 너비 우선 탐색, 성냥개비는 모든 한 번 옮기기 시도)
  const cubeMove = (b, m) => { const k = +m[1], a = b.slice(), ix = m[0] === 'r' ? [k * 3, k * 3 + 1, k * 3 + 2] : [k, 3 + k, 6 + k], v = ix.map(i => b[i]); a[ix[0]] = v[2]; a[ix[1]] = v[0]; a[ix[2]] = v[1]; return a; };
  const solveCube = (st, tg) => { const M = ['r0', 'r1', 'r2', 'c0', 'c1', 'c2'], seen = new Set([st]); let q = [[st.split(''), []]]; while (q.length) { const nq = []; for (const [b, p] of q) for (const m of M) { const n = cubeMove(b, m), k = n.join(''); if (k === tg) return [...p, m]; if (!seen.has(k)) { seen.add(k); nq.push([n, [...p, m]]); } } q = nq; } };
  await play('cube', async () => { for (let k = 0; k < 2; k++) { await act('next'); await sleep(300); const sol = solveCube(H.game.start, H.game.target); ps.forEach((s, i) => setTimeout(() => s.emit('cube', i % 3 ? sol : ['r0']), i * 5)); await sleep(1500); console.log('  cube moves', sol.length, 'solved', H.game.solved, 'phase', H.game.phase); if (H.game.phase === 'go') await act('next'); await sleep(200); } });
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }, MK = Object.fromEntries(Object.entries(SEG).map(([d, s]) => [[...'abcdefg'].map(c => s.includes(c) ? 1 : 0).join(''), +d]));
  const truth = st => { const a = MK[st.slice(0, 7)], b = MK[st.slice(8, 15)], c = MK[st.slice(15)]; return a !== undefined && b !== undefined && c !== undefined && (st[7] === '1' ? a + b : a - b) === c; };
  await play('match', async () => { await act('next'); await sleep(300); const st = H.game.st; let ans = null; if (H.game.kind === 'eq') for (let i = 0; i < 22 && !ans; i++) if (st[i] === '1') for (let j = 0; j < 22; j++) if (st[j] === '0') { const a = st.split(''); a[i] = '0'; a[j] = '1'; if (truth(a.join(''))) { ans = a.join(''); break; } }
    ps.forEach((s, i) => s.emit('match', i % 2 ? ans : st)); await sleep(1200); console.log('  match', st, '->', ans, 'solved', H.game.solved); if (H.game.phase === 'go') await act('next'); await sleep(200); });
  const ESC = require('../lib/escape').SCENARIOS[0].locks.map(l => l.a);
  await play('escape', async () => { await act('next'); await sleep(3300); for (let k = 0; k < 6; k++) { ps.forEach((s, i) => { const g = s.state?.game; if (g?.k != null && g.k < 5 && i % 7 === 0) s.emit('esc', { k: g.k, v: Math.random() < .7 ? ESC[g.k] : '0000' }); }); await sleep(2300); } console.log('  escape fin', H.game.teams?.map(t => t.n + ':' + t.k + (t.ms != null ? ' ' + t.ms + 'ms' : '')).join(', ')); await act('next'); await sleep(300); await act('next'); await sleep(300); }, { sec: 120 });
  await play('draw', async () => { await act('draw'); await sleep(4900); const w = ps.filter(s => s.state?.game?.won).length; console.log('  winner', H.game.wname, 'phones lit', w); });
  // 재접속: 10명 끊었다가 같은 토큰으로 복귀
  for (const s of ps.slice(0, 10)) s.disconnect(); await sleep(300); console.log('after drop on=', H.on);
  await Promise.all(ps.slice(0, 10).map(s => new Promise(r => { s.connect(); s.emit('join', { pin: room.pin, token: s.token }, r); }))); await sleep(400);
  console.log('after rejoin on=', H.on, 'players', H.count);
  lat.sort((a, b) => a - b); console.log(`latency p50=${lat[lat.length >> 1]}ms p95=${lat[Math.floor(lat.length * .95)]}ms n=${lat.length}  connect errors=${errs}`);
  const mem = await (await fetch(URL + '/health')).json(); console.log('health', mem);
  process.exit(0);
})();
