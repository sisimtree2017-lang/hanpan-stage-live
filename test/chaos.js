// 현장 사고 대비: 게임마다 중간 이탈·재접속·강퇴·늦은 입장·이상한 입력·진행자 재접속·팀 변경을 마구 섞어 서버가 버티는지 확인
const { io } = require('socket.io-client');
const URL = process.env.URL || 'http://localhost:3000', N = +process.env.N || 30;
const sleep = ms => new Promise(r => setTimeout(r, ms)), R = Math.random, pick = a => a[Math.floor(R() * a.length)];
const GAMES = (process.env.G || 'quiz ox bal cho math sync liar run tug ten react rps bak flip cube match escape kart sky curl arch bowl bat draw').split(' ');
const EVENTS = ['ans', 'vote', 'guess', 'step', 'tap', 'ten', 'rps', 'bak', 'flip', 'cube', 'match', 'react', 'esc', 'kart', 'sky', 'sp', 'pitch'];
const JUNK = [null, undefined, {}, [], '', 'x'.repeat(500), -1, 1e309, NaN, 99999, { p: 'a', a: {}, t: -5, ms: 'z' }, ['r9', 'zz', null], '0'.repeat(24), 1, 'A', 'O', 'R', { ms: 10000 }];
(async () => {
  let host = io(URL, { transports: ['websocket'] }), H = {}; const onH = s => { H = { ...H, ...s }; }; host.on('h', onH);
  const room = process.env.PIN ? { pin: process.env.PIN, hostToken: process.env.HT } : await new Promise(r => host.emit('host:create', { title: '혼돈 테스트' }, r));
  if (process.env.PIN) await new Promise(r => host.emit('host:resume', room, r));
  const act = (a, m = {}) => new Promise(r => { const t = setTimeout(() => r({ err: 'timeout' }), 3000); host.emit('host', { a, ...m }, x => { clearTimeout(t); r(x); }); });
  const ps = []; let made = 0;
  const join = () => new Promise(r => { const s = io(URL, { transports: ['websocket'] }); s.on('p', st => { s.st = st; }); s.on('kicked', () => { s.kicked = true; });
    s.emit('join', { pin: room.pin, name: '폰' + (made++) }, x => { s.token = x?.token; ps.push(s); r(s); }); });
  for (let i = 0; i < N; i++) await join();
  await act('bots', { n: 10 }); await act('teams', { on: true, count: 3 });
  const bad = [];
  const health = async () => { try { const h = await (await fetch(URL + '/health')).json(); return h.ok; } catch (e) { return false; } };
  // 빈 방/적은 인원에서 시작
  for (const id of GAMES) {
    const t0 = Date.now(); let n = 0;
    const e = await act('start', { game: id, opt: { sec: 5, kind: 'mix', ...(R() < 0.7 ? { team: R() < 0.3, n: 2 + Math.floor(R() * 7) } : {}) } }); if (e?.err) console.log('  start err', id, e.err);
    if (id === 'liar') await act('liar', { cat: 0 });
    for (let k = 0; k < 40; k++) {
      const x = R();
      if (x < 0.25) { await act('next'); }
      else if (x < 0.33) { const s = pick(ps); s.disconnect(); setTimeout(() => { s.connect(); s.emit('join', { pin: room.pin, token: s.token }, () => {}); }, 300 + R() * 1500); }
      else if (x < 0.38) { await join(); }
      else if (x < 0.42) { const pl = (H.players || []).filter(p => !p.n.startsWith('🤖')); if (pl.length > 10) await act('kick', { id: pick(pl).id }); }
      else if (x < 0.45) { await act('bots', { n: 0 }); await act('bots', { n: 5 }); }
      else if (x < 0.48) { host.disconnect(); host = io(URL, { transports: ['websocket'] }); host.on('h', onH); await new Promise(r => host.emit('host:resume', { pin: room.pin, hostToken: room.hostToken }, r)); }
      else if (x < 0.50) { await act('teams', { on: R() < 0.7, count: 2 + Math.floor(R() * 7) }); }
      else if (x < 0.52) { await act(pick(['reveal', 'revive', 'draw', 'drawex', 'resetScores', 'lock', 'lock'])); }
      // 나머지: 참가자들이 정상·비정상 입력을 마구 보냄
      for (const s of ps) if (s.connected && R() < 0.5) { const ev = pick(EVENTS); s.emit(ev, R() < 0.5 ? pick(JUNK) : (ev === 'ans' ? pick([1, 2, 3, 4, 'O', 'X', 'A', 'B', '정답', '후다닭', 'x'.repeat(500)]) : ev === 'flip' ? Math.floor(R() * 80) : { pw: R() * 2 - .5, ax: R() * 4 - 2, x: R() * 4 - 2, y: R() * 4 - 2, dr: R() * 20, v: R() * 3, e: pick([null, R() * 5000 - 2500, 'x', NaN]), p: R(), a: R() - .5, ms: 9000 + R() * 2000, t: Date.now(), k: Math.floor(R() * 6), v: pick(['7418', '최김박이', '0000', '']), hint: R() < 0.1 })); }
      await sleep(150 + R() * 250); n++;
      if (!H.game) break;
    }
    const ok = await health(); if (!ok) { bad.push(id); console.log('✗ SERVER DOWN after', id); break; }
    console.log(`✓ ${id} ${n}단계 ${Date.now() - t0}ms 마지막=${H.game?.phase || '목록'} 접속=${H.on}`);
    await act('end'); await sleep(200);
  }
  if (process.env.PIN) { console.log(bad.length ? 'FAIL ' + bad : 'ALL OK'); process.exit(0); }
  // 0명일 때 시작
  for (const s of ps) s.disconnect(); await act('bots', { n: 0 }); await sleep(500);
  for (const id of GAMES) { await act('start', { game: id, opt: { sec: 5 } }); if (id === 'liar') await act('liar', { cat: 0 }); for (let k = 0; k < 12; k++) { if (id === 'liar' && k === 6) await act('liarVote'); await act('next'); await sleep(100); } await act('end'); }
  console.log('빈 방 시작 테스트', (await health()) ? '✓' : '✗ DOWN');
  console.log(bad.length ? 'FAIL ' + bad : 'ALL OK'); process.exit(0);
})();
