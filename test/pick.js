// 테이블 번호 직접 고르기: 고른 번호대로 팀이 되는지, 기존 자동 배정은 그대로인지 확인
const { io } = require('socket.io-client'), assert = require('assert');
const URL = process.env.URL || 'http://localhost:3000', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const mk = () => io(URL, { transports: ['websocket'], forceNew: true });
  const host = mk(); let H = {}; host.on('h', s => { H = { ...H, ...s }; });
  const room = await new Promise(r => host.emit('host:create', {}, r));
  const act = (a, m = {}) => new Promise(r => host.emit('host', { a, ...m }, r));
  const join = (name, team, token) => new Promise(r => { const s = mk(); s.on('p', v => { s.v = v; }); s.emit('join', { pin: room.pin, name, team, token, dept: '경영지원팀' }, x => r({ s, x })); });
  const names = ['1번', '2번', '3번', '4번', '5번'], cnt = ps => names.map((_, i) => ps.filter(p => p.s.v.team.i === i).length);

  const info = () => new Promise(r => host.emit('info', { pin: room.pin }, r));
  await act('teams', { on: true, count: 5, names }); await sleep(200); assert(!(await info()).dept);
  const auto = await Promise.all([...Array(10)].map((_, i) => join('자동' + i))); await sleep(500);
  assert(auto.every(p => p.x.token && !p.x.pick && !p.s.v.dept)); assert.deepStrictEqual(cnt(auto), [2, 2, 2, 2, 2]); console.log('✓ 자동 배정은 그대로 (번호 묻지 않음, 2명씩)');

  await act('teams', { on: true, pick: true, max: 0, count: 5, names }); await sleep(300);
  assert(H.pickTeam); const before = auto.map(p => p.s.v.team.i);
  const ask = await join('번호없음'); assert(ask.x.err && ask.x.pick.length === 5 && !ask.x.token);
  for (const bad of [-1, 5, 1.5, 'x', '', null]) assert((await join('잘못', bad)).x.pick, 'bad ' + bad);
  const ps = await Promise.all([...Array(40)].map((_, i) => join('손님' + i, (i * 3) % 5))); await sleep(600);
  assert((await info()).dept); assert(ps.every(p => p.s.v.dept === '경영지원팀')); assert(H.players.filter(p => p.d === '경영지원팀').length === 40); console.log('✓ 소속부서는 번호 고르는 방에서만 받음');
  ps.forEach((p, i) => assert.strictEqual(p.s.v.team.i, (i * 3) % 5)); console.log('✓ 40명이 고른 번호 그대로');

  const idOf = p => p.s.v.id;
  ps[0].s.emit('team', 4); ps[0].s.emit('host', { a: 'move', id: idOf(ps[0]), team: 4 }); const re = await join('손님0', 4, ps[0].x.token); ps[0].s = re.s; await sleep(300);
  assert.strictEqual(re.s.v.team.i, 0); console.log('✓ 참가자는 번호를 바꿀 수 없음 (다시 접속하며 다른 번호를 보내도 그대로)');
  await act('move', { id: idOf(ps[0]), team: 4 }); await act('move', { id: idOf(ps[1]), team: 9 }); await sleep(300);
  assert.strictEqual(ps[0].s.v.team.i, 4); assert.strictEqual(ps[1].s.v.team.i, 3); console.log('✓ 진행자는 옮길 수 있음, 없는 번호는 무시');
  const now = () => ps.map(p => p.s.v.team.i), keep = now();
  await act('teams', { on: true, pick: true, count: 5, names }); await sleep(300); assert.deepStrictEqual(now(), keep); assert.deepStrictEqual(auto.map(p => p.s.v.team.i), before); console.log('✓ 다시 저장해도 섞이지 않음');

  await act('start', { game: 'kart' }); await sleep(400);
  await act('move', { id: idOf(ps[2]), team: 0 }); await sleep(300); assert.strictEqual(ps[2].s.v.team.i, 1);
  const late = await join('지각', 2); await act('next'); await sleep(4000); assert.strictEqual(late.s.v.team.i, 2);
  for (const p of [...ps, late]) assert.strictEqual(p.s.v.game.side, p.s.v.team.i); console.log('✓ 게임 속 팀 = 테이블 번호 (늦게 온 사람 포함), 게임 중 변경 불가'); await act('end');

  ps[5].s.disconnect(); const back = await join(null, undefined, ps[5].x.token); await sleep(300); assert(!back.x.err && back.s.v.team.i === keep[5]); console.log('✓ 다시 접속해도 번호 유지');
  await act('teams', { on: true, count: 5, names }); await sleep(300); assert((await join('다시자동')).x.token); console.log('✓ 끄면 예전 방식으로');

  // 자리 제한: 7테이블 6명씩, 한 번호에 20명이 동시에 몰려도 6명까지만
  const room2 = await new Promise(r => host.emit('host:create', {}, r)); room.pin = room2.pin; const n7 = [1, 2, 3, 4, 5, 6, 7].map(n => n + '번');
  await act('teams', { on: true, pick: true, max: 6, count: 7, names: n7 }); await sleep(200);
  const rush = await Promise.all([...Array(20)].map((_, i) => join('몰림' + i, 2))), ok = rush.filter(p => p.x.token), no = rush.filter(p => !p.x.token); await sleep(300);
  assert.strictEqual(ok.length, 6); assert(no.every(p => p.x.full[2] && p.x.was === 2 && !p.x.full[0])); console.log('✓ 20명이 동시에 3번을 눌러도 6명까지만 입장');
  ok[0].s.disconnect(); await sleep(200); assert((await join('새손님', 2)).x.err); const b2 = await join(null, undefined, ok[0].x.token); assert(b2.x.token); console.log('✓ 잠깐 끊긴 사람 자리는 유지');
  await act('move', { id: ok[1].s.v.id, team: 0 }); assert((await join('제자리', 2)).x.token); console.log('✓ 진행자가 한 명을 옮기면 그 자리가 다시 열림');
  const rest = await Promise.all([...Array(33)].map((_, i) => join('나머지' + i, [1, 3, 4, 0, 5, 6][i % 6]))); assert(rest.every(p => p.x.token)); console.log('✓ 40명 모두 입장');

  // 랜덤으로 뽑기: 40명이 7팀에 5~6명씩, 자리 제한도 지킴
  const room3 = await new Promise(r => host.emit('host:create', {}, r)); room.pin = room3.pin;
  await act('teams', { on: true, pick: true, max: 6, count: 7, names: n7 }); await sleep(200);
  const rnd = await Promise.all([...Array(42)].map((_, i) => join('랜덤' + i, 'rand'))); await sleep(300); assert(rnd.every(p => p.x.token));
  const seq = rnd.slice(0, 14).map(p => p.s.v.team.i).join(''); assert(seq !== '01234560123456'); assert.deepStrictEqual(n7.map((_, t) => rnd.filter(p => p.s.v.team.i === t).length), Array(7).fill(6));
  assert((await join('초과', 'rand')).x.err); console.log('✓ 랜덤으로 뽑기: 42명이 7팀에 6명씩, 다 차면 입장 안 됨');
  process.exit(0);
})().catch(e => { console.error('✗', e.message, e.stack.split('\n')[1]); process.exit(1); });
