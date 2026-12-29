// 게임마다 팀전·개인전: 서버를 켠 뒤 URL=http://localhost:4201 node test/mode.js   (G="tug bak" 로 일부만)
const { io } = require('socket.io-client'), assert = require('assert'), U = process.env.URL || 'http://localhost:3000', sleep = t => new Promise(r => setTimeout(r, t));
const ALL = 'tug bak flip rps kart sky escape curl arch bowl bat run ox cho quiz math bal sync cube match ten react', G = (process.env.G || ALL).split(' '), SIDE = ALL.split(' ').slice(0, 11);
(async () => {
  const host = io(U, { forceNew: true }); let H = {}, L = []; host.on('h', v => { H = v; if (v.players) L = v.players; }); const room = await new Promise(r => host.emit('host:create', {}, r));
  const act = (a, m = {}) => new Promise(r => host.emit('host', { a, ...m }, r));
  const join = name => new Promise(r => { const s = io(U, { forceNew: true }), o = { s, name }; s.on('p', v => o.v = v); s.emit('join', { pin: room.pin, name }, x => { o.x = x; r(o); }); });
  const ps = await Promise.all([...Array(4)].map((_, i) => join('사람' + i))); await act('bots', { n: 16 }); await sleep(300);
  const play = async (game, opt) => {
    const e = await act('start', { game, opt: { sec: 5, ...opt } }); assert(!e?.err, e?.err); await sleep(250); const seen = { mode: H.game.mode, solo: 0, late: null };
    const t0 = Date.now(); let k = 0;
    while (H.game && H.game.phase !== 'end' && Date.now() - t0 < 60000) { const g = H.game; if (g.solo) { seen.solo = Math.max(seen.solo, g.solo.length); assert(g.solo.every(x => x.n && x.l && Number.isFinite(x.v)), JSON.stringify(g.solo)); }
      if (g.phase === 'go' && !seen.late) seen.late = await join('지각' + game);
      if (g.phase === 'go') for (const p of ps) { p.s.emit('tap', 3); p.s.emit('rps', 'R'); p.s.emit('flip', k % 48); p.s.emit('kart', { s: k * 3 }); p.s.emit('sky', { d: 1 }); p.s.emit('sp', { pw: 0.6, ax: 0, x: 0, y: 0, a: 0, v: 0.8 }); }
      if (!['go', 'count', 'wait'].includes(g.phase) || (g.phase === 'go' && g.id === 'escape' && Date.now() - t0 > 7000) || (g.phase === 'go' && g.solo && k > 60) || (g.id === 'ten' && g.phase === 'go' && k % 20 === 19)) await act('next'); k++; await sleep(120); }
    assert.strictEqual(H.game?.phase, 'end', game + ' 끝나지 않음 ' + H.game?.phase); await sleep(200); seen.rank = H.game.rank; seen.teamRank = H.game.teamRank; seen.p = ps[0].v.game; await act('end'); await sleep(200); seen.late?.s.disconnect(); return seen; };
  const teamsOf = () => L.filter(p => !p.n.startsWith('지각')).map(p => p.id + p.t).join();
  for (const game of G) {
    await act('teams', { on: false }); await act('resetScores'); await sleep(200);
    const s = await play(game, { team: false }); assert.strictEqual(s.mode, 0); assert(!H.teamMode, '개인전인데 팀이 생김');
    if (SIDE.includes(game)) { assert.strictEqual(s.solo, 8, '큰 화면 8명'); assert(s.rank.length === 10 && !s.rank.some(x => /청팀|홍팀|명\)/.test(x.n)), JSON.stringify(s.rank)); }
    const t = await play(game, { team: true, n: 5 }); assert.strictEqual(t.mode, game === 'tug' ? undefined : 1); if (game !== 'tug') { assert(H.teamMode && H.teamCount === 5); assert(new Set(L.map(p => p.t)).size === 5); if (!SIDE.includes(game) && game !== 'sync') assert(t.teamRank.length === 5); }
    if (game !== 'tug') { const before = teamsOf(), sum = H.teams.map(x => x.s).join(); const u = await play(game, { team: false }); assert.strictEqual(u.mode, 0); assert(H.teamMode && H.teamCount === 5); assert.strictEqual(teamsOf(), before, '팀이 섞임'); assert.strictEqual(H.teams.map(x => x.s).join(), sum, '개인전 점수가 팀 점수에 들어감'); }
    console.log('✓', game, '개인전', s.rank.slice(0, 2).map(x => x.n + ' ' + x.s).join(' / '), '· 팀전', (t.teamRank || t.rank).slice(0, 2).map(x => (x.n ?? x.i) + ' ' + (x.s ?? x.v)).join(' / '));
  }
  process.exit(0);
})().catch(e => { console.error('✗', e.message, e.stack.split('\n').slice(1, 3).join(' ')); process.exit(1); });
