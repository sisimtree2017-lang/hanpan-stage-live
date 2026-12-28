// 테이블 번호 직접 고르기: 고른 번호대로 팀이 되는지, 기존 자동 배정은 그대로인지 확인
const { io } = require('socket.io-client'), assert = require('assert');
const URL = process.env.URL || 'http://localhost:3000', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mk = () => io(URL, { transports: ['websocket'], forceNew: true });
  const host = mk(); let H = {}; host.on('h', s => { H = { ...H, ...s }; });
  const room = await new Promise(r => host.emit('host:create', {}, r));
  const act = (a, m = {}) => new Promise(r => host.emit('host', { a, ...m }, r));
  const join = (name, team, token) => new Promise(r => { const s = mk(); s.on('p', v => { s.v = v; }); s.emit('join', { pin: room.pin, name, team, token }, x => r({ s, x })); });
  const names = ['1번', '2번', '3번', '4번', '5번'], cnt = ps => names.map((_, i) => ps.filter(p => p.s.v.team.i === i).length);

  await act('teams', { on: true, count: 5, names }); await sleep(200);
  const auto = await Promise.all([...Array(10)].map((_, i) => join('자동' + i))); await sleep(500);
  assert(auto.every(p => p.x.token && !p.s.v.pick)); assert.deepStrictEqual(cnt(auto), [2, 2, 2, 2, 2]); console.log('✓ 자동 배정은 그대로 (번호 묻지 않음, 2명씩)');

  await act('teams', { on: true, pick: true, count: 5, names }); await sleep(300);
  assert(auto[0].s.v.pick.length === 5 && H.pickTeam); const before = auto.map(p => p.s.v.team.i);
  const ask = await join('번호없음'); assert(ask.x.err && ask.x.pick.length === 5 && !ask.x.token);
  for (const bad of [-1, 5, 1.5, 'x', '', null]) assert((await join('잘못', bad)).x.pick, 'bad ' + bad);
  const ps = await Promise.all([...Array(40)].map((_, i) => join('손님' + i, (i * 3) % 5))); await sleep(600);
  ps.forEach((p, i) => assert.strictEqual(p.s.v.team.i, (i * 3) % 5)); console.log('✓ 40명이 고른 번호 그대로');

  ps[0].s.emit('team', 4); ps[1].s.emit('team', 9); await sleep(300);
  assert.strictEqual(ps[0].s.v.team.i, 4); assert.strictEqual(ps[1].s.v.team.i, 3); console.log('✓ 대기 중 번호 바꾸기, 없는 번호는 무시');
  const now = () => ps.map(p => p.s.v.team.i), keep = now();
  await act('teams', { on: true, pick: true, count: 5, names }); await sleep(300); assert.deepStrictEqual(now(), keep); assert.deepStrictEqual(auto.map(p => p.s.v.team.i), before); console.log('✓ 다시 저장해도 섞이지 않음');

  await act('start', { game: 'kart' }); await sleep(400);
  ps[2].s.emit('team', 0); await sleep(300); assert.strictEqual(ps[2].s.v.team.i, 1);
  const late = await join('지각', 2); await act('next'); await sleep(4000); assert.strictEqual(late.s.v.team.i, 2);
  for (const p of [...ps, late]) assert.strictEqual(p.s.v.game.side, p.s.v.team.i); console.log('✓ 게임 속 팀 = 테이블 번호 (늦게 온 사람 포함), 게임 중 변경 불가'); await act('end');

  ps[5].s.disconnect(); const back = await join(null, undefined, ps[5].x.token); await sleep(300); assert(!back.x.err && back.s.v.team.i === keep[5]); console.log('✓ 다시 접속해도 번호 유지');
  await act('teams', { on: true, count: 5, names }); await sleep(300); assert(!ps[0].s.v.pick && (await join('다시자동')).x.token); console.log('✓ 끄면 예전 방식으로');
  process.exit(0);
})().catch(e => { console.error('✗', e.message, e.stack.split('\n')[1]); process.exit(1); });
