// 상 주기: 서버를 켠 뒤 URL=http://localhost:4201 node test/award.js
const { io } = require('socket.io-client'), assert = require('assert'), U = process.env.URL || 'http://localhost:3000', sleep = t => new Promise(r => setTimeout(r, t));
(async () => {
  const host = io(U, { forceNew: true }); let H = {}, L = []; host.on('h', v => { H = v; if (v.players) L = v.players; }); const room = await new Promise(r => host.emit('host:create', {}, r));
  const act = (a, m = {}) => new Promise(r => host.emit('host', { a, ...m }, r));
  const join = (name, token) => new Promise(r => { const s = io(U, { forceNew: true }), o = { s, name }; s.on('p', v => o.v = v); s.emit('join', { pin: room.pin, name, token }, x => { o.x = x; r(o); }); });
  const ps = await Promise.all([...Array(12)].map((_, i) => join('손님' + i))); await sleep(300);
  assert((await act('award', { title: '게임 1등', how: 'top' })).err); assert((await act('award', { title: ' ', how: 'rand' })).err); assert((await act('award', { title: '열정상', how: 'pick', id: 'x' })).err); console.log('✓ 점수 없음·빈 이름·없는 사람은 발표 안 됨');
  ps[0].s.emit('host', { a: 'award', title: '몰래', how: 'rand' }); await sleep(200); assert.strictEqual(H.awards.length, 0); console.log('✓ 참가자는 상을 줄 수 없음');

  // 게임 한 판: 보기를 나눠 찍어서 점수 차이를 만듦
  await act('start', { game: 'math', opt: { sec: 5 } });
  for (let i = 0; i < 120 && H.game?.phase !== 'end'; i++) { if (H.game?.phase === 'q') for (let k = 0; k < 9; k++) { ps[k].s.emit('ans', k % 4); await sleep(4); } await sleep(40); await act('next'); }
  await act('end'); await sleep(200); const hi = Math.max(...L.map(p => p.s)), top = L.filter(p => p.s === hi).map(p => p.n).sort(); assert(hi > 0 && H.log.length === 1);
  for (const game of ['', H.log[0].n]) { const x = await act('award', { title: '게임 1등', how: 'top', game }); assert(!x?.err, x?.err); await sleep(3300); assert.deepStrictEqual(H.awards.at(-1).w.map(w => w.n).sort(), top); await act('awardDel', { id: H.awards.at(-1).id }); } console.log('✓ 게임 1등 = 점수 1위 (전체, 게임별)', top.join(), hi);

  const e = await act('award', { title: '최고의 열정상', how: 'pick', id: ps[3].v.id }); assert(!e?.err); await sleep(300);
  assert(H.aw && !H.awards[0].w && !ps[3].v.awards); assert((await act('award', { title: '또', how: 'rand' })).err); console.log('✓ 발표 전 3초 동안 이름을 보내지 않음, 겹쳐 발표 안 됨');
  await sleep(3200); assert.strictEqual(H.awards[0].w[0].n, '손님3'); assert.strictEqual(ps[3].v.awards[0].t, '최고의 열정상'); assert(!ps[4].v.awards); console.log('✓ 받은 사람 휴대폰에만 알림');
  const got = new Set(['손님3']);
  for (let i = 0; i < 3; i++) { await act('award', { title: '행운상', how: 'rand' }); await sleep(3200); const n = H.awards.at(-1).w[0].n; assert(!got.has(n)); got.add(n); } console.log('✓ 무작위는 아직 못 받은 사람부터');
  ps[3].s.disconnect(); const b = await join(null, ps[3].x.token); await sleep(200); assert.strictEqual(b.v.awards.length, 1); console.log('✓ 다시 접속해도 유지');
  await act('awardDel', { id: H.awards[0].id }); await sleep(200); assert(!b.v.awards && H.awards.length === 3); await act('awardShow', { id: H.awards[0].id }); await sleep(100); assert.strictEqual(H.aw, H.awards[0].id);
  await act('resetScores'); await sleep(200); assert.strictEqual(H.awards.length, 0); assert(!H.aw); console.log('✓ 취소, 다시 보기, 점수 초기화');
  process.exit(0);
})().catch(e => { console.error('✗', e.message, e.stack.split('\n')[1]); process.exit(1); });
