/* 큰 화면 3D 장면: 카트 레이스 · 낙하산 과녁 착지 · 스피드 터치 릴레이
   진행 화면(host.js)이 서버 상태를 넘겨주면, 여기서는 그 상태를 향해 부드럽게 움직이며 그리기만 함.
   그림 파일 없이 기본 도형으로 만든 단순한 입체(로우폴리). WebGL이 없으면 host.js가 2D 화면을 그대로 씀. */
import * as T from 'three';

const ok = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#ffd23f';
const teamCol = i => new T.Color(css(`--t${(i ?? 0) % 8}`));
const R = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;

let renderer = null, cur = null, host = null, raf = 0, last = 0, G = null, off = 0, gotAt = 0;

/* ---------- 공용 소품 ---------- */
const M = {}; const mat = (c, o = {}) => M[new T.Color(c).getHexString() + JSON.stringify(o)] ||= new T.MeshLambertMaterial({ color: c, flatShading: true, ...o });
function tree(s = 1) {
  const g = new T.Group(), t = new T.Mesh(new T.CylinderGeometry(0.5 * s, 0.7 * s, 3 * s, 6), mat(0x7a4b2a));
  t.position.y = 1.5 * s; g.add(t);
  for (let k = 0; k < 3; k++) { const c = new T.Mesh(new T.ConeGeometry((3.2 - k * 0.8) * s, 3.6 * s, 7), mat([0x2f8a46, 0x3aa055, 0x48b562][k])); c.position.y = (4 + k * 2) * s; g.add(c); }
  return g;
}
// 우리 캐릭터: 동글동글한 몸 + 팀 색 헬멧 + 눈
function buddy(col, opt = {}) {
  const g = new T.Group(), skin = mat(0xffe0c2), tc = mat(col);
  const body = new T.Mesh(new T.CapsuleGeometry(1.1, 1.2, 4, 10), tc); body.position.y = 2.2; g.add(body);
  const head = new T.Mesh(new T.SphereGeometry(1.25, 14, 12), skin); head.position.y = 4.4; g.add(head);
  const helm = new T.Mesh(new T.SphereGeometry(1.32, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), tc); helm.position.y = 4.5; g.add(helm);
  for (const sx of [-0.45, 0.45]) { const e = new T.Mesh(new T.SphereGeometry(0.17, 8, 6), mat(0x1b1630)); e.position.set(sx, 4.45, 1.12); g.add(e); }
  const ch = new T.Mesh(new T.SphereGeometry(0.22, 8, 6), mat(0xff8fa3)); ch.position.set(0.75, 4.1, 0.95); g.add(ch); const ch2 = ch.clone(); ch2.position.x = -0.75; g.add(ch2);
  g.userData.legs = []; g.userData.arms = [];
  if (!opt.noLimbs) {
    for (const sx of [-0.5, 0.5]) { const p = new T.Group(); p.position.set(sx, 1.4, 0); const l = new T.Mesh(new T.CapsuleGeometry(0.32, 0.9, 3, 6), mat(0x2b2550)); l.position.y = -0.75; p.add(l); g.add(p); g.userData.legs.push(p); }
    for (const sx of [-1.25, 1.25]) { const p = new T.Group(); p.position.set(sx, 3, 0); const a = new T.Mesh(new T.CapsuleGeometry(0.28, 0.9, 3, 6), tc); a.position.y = -0.7; p.add(a); g.add(p); g.userData.arms.push(p); }
  }
  return g;
}
function label(text, col) { // 머리 위 이름표
  const c = document.createElement('canvas'), x = c.getContext('2d'), f = 44; x.font = `900 ${f}px "Noto Sans KR", sans-serif`;
  const w = Math.ceil(x.measureText(text).width) + 40; c.width = w; c.height = 72; x.font = `900 ${f}px "Noto Sans KR", sans-serif`;
  x.fillStyle = '#' + new T.Color(col).getHexString(); x.beginPath(); x.roundRect ? x.roundRect(0, 4, w, 62, 31) : x.rect(0, 4, w, 62); x.fill();
  x.fillStyle = '#1b1240'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(text, w / 2, 37);
  const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
  const s = new T.Sprite(new T.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); s.scale.set(w / 72 * 4, 4, 1); s.renderOrder = 10; s.userData.text = text; return s;
}
function setLabel(o, text, col) { if (o.userData.lbl?.userData.text === text) return; if (o.userData.lbl) { o.remove(o.userData.lbl); o.userData.lbl.material.map.dispose(); o.userData.lbl.material.dispose(); } const l = label(text, col); l.position.y = o.userData.lblY || 8; o.add(l); o.userData.lbl = l; }
function baseScene(sky = 0x8fd3ff, fogN = 160, fogF = 520) {
  const s = new T.Scene(); s.background = new T.Color(sky); s.fog = new T.Fog(sky, fogN, fogF);
  s.add(new T.HemisphereLight(0xffffff, 0x5a8f4a, 1.7)); const d = new T.DirectionalLight(0xffffff, 1.6); d.position.set(60, 120, 40); s.add(d);
  return s;
}
function crowd(n, w, h) { // 관중석 사람들(작은 공)
  const g = new T.InstancedMesh(new T.SphereGeometry(0.9, 6, 5), new T.MeshLambertMaterial(), n), m = new T.Matrix4(), cols = [0xff4f7b, 0xffd23f, 0x36d6ff, 0x2fe0a8, 0xffffff, 0xff9a3d, 0xb08cff];
  for (let i = 0; i < n; i++) { m.makeTranslation(R(-w / 2, w / 2), Math.floor(R(0, 4)) * 2.2 + 1.4, -Math.floor(R(0, 4)) * 2.4); g.setMatrixAt(i, m); g.setColorAt(i, new T.Color(cols[i % cols.length])); }
  g.userData.bob = true; return g;
}
function stand(w) { const g = new T.Group(); for (let k = 0; k < 4; k++) { const b = new T.Mesh(new T.BoxGeometry(w, 2.2, 2.4), mat(k % 2 ? 0x5b4fb0 : 0x4a3f9c)); b.position.set(0, k * 2.2 + 1.1, -k * 2.4); g.add(b); } g.add(crowd(Math.round(w * 1.2), w - 2, 0)); return g; }

/* ---------- 카트 레이스: 타원 경주로, 팀 카트가 팀원 평균 거리만큼 ---------- */
const KA = 150, KR = 78, KW = 34;
function kpath(u, off) { const r = KR + off, L = [KA, Math.PI * r, 2 * KA, Math.PI * r, KA], tot = L.reduce((a, b) => a + b, 0); let d = ((u % 1) + 1) % 1 * tot;
  if (d <= L[0]) return [d, r, 0]; d -= L[0];
  if (d <= L[1]) { const t = d / r; return [KA + r * Math.sin(t), r * Math.cos(t), -t]; } d -= L[1];
  if (d <= L[2]) return [KA - d, -r, -Math.PI]; d -= L[2];
  if (d <= L[3]) { const t = d / r; return [-KA - r * Math.sin(t), -r * Math.cos(t), -Math.PI - t]; } d -= L[3];
  return [-KA + d, r, -2 * Math.PI]; }
function ribbon(n, f, y, colorAt) { // 경로를 따라가는 띠
  const pos = [], col = [], idx = [];
  for (let i = 0; i <= n; i++) { const u = i / n, [x1, z1] = f(u, -1), [x2, z2] = f(u, 1); pos.push(x1, y, z1, x2, y, z2); const c = colorAt(i); col.push(c.r, c.g, c.b, c.r, c.g, c.b); if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
}
function kartCar(col) {
  const g = new T.Group(), tc = mat(col);
  const body = new T.Mesh(new T.BoxGeometry(7, 1.6, 4.2), tc); body.position.y = 1.6; g.add(body);
  const nose = new T.Mesh(new T.BoxGeometry(2.4, 1.1, 3.4), tc); nose.position.set(4.2, 1.4, 0); g.add(nose);
  const spoiler = new T.Mesh(new T.BoxGeometry(0.6, 1.4, 4.6), mat(0x1b1630)); spoiler.position.set(-3.6, 2.8, 0); g.add(spoiler);
  g.userData.wheels = [];
  for (const [x, z] of [[2.6, 2.4], [2.6, -2.4], [-2.4, 2.5], [-2.4, -2.5]]) { const w = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, 1, 10), mat(0x1b1630)); w.rotation.x = Math.PI / 2; w.position.set(x, 1.1, z); g.add(w); g.userData.wheels.push(w); }
  const d = buddy(col, { noLimbs: true }); d.scale.setScalar(0.62); d.position.set(-0.6, 1.2, 0); d.rotation.y = Math.PI / 2; g.add(d);
  g.userData.lblY = 7.5; return g;
}
function buildKart() {
  const s = baseScene(0x9bd8ff, 220, 700);
  const grass = new T.Mesh(new T.PlaneGeometry(1400, 1400), mat(0x5cb85c)); grass.rotation.x = -Math.PI / 2; s.add(grass);
  const asphalt = new T.Color(0x4a4f63), red = new T.Color(0xe0454a), white = new T.Color(0xf2f2f6);
  const P = (u, side) => { const [x, z] = kpath(u, side * KW / 2); return [x, z]; };
  s.add(ribbon(400, P, 0.05, () => asphalt));
  for (const sd of [-1, 1]) s.add(ribbon(400, (u, k) => { const [x, z] = kpath(u, sd * (KW / 2 + 1.2 + k * 1.2)); return [x, z]; }, 0.08, i => (i % 2 ? red : white)));
  // 가운데 점선, 출발선(체크무늬)
  for (let i = 0; i < 80; i += 2) { const [x, z, a] = kpath(i / 80, 0); const m = new T.Mesh(new T.BoxGeometry(4, 0.1, 0.5), mat(0xffffff)); m.position.set(x, 0.12, z); m.rotation.y = -a; s.add(m); }
  for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) { const m = new T.Mesh(new T.BoxGeometry(1.4, 0.12, KW / 12), mat((i + j) % 2 ? 0x111111 : 0xffffff)); m.position.set(j * 1.4, 0.14, KR - KW / 2 + (i + 0.5) * KW / 12); s.add(m); }
  // 출발 아치
  const arch = new T.Group(); for (const z of [KR - KW / 2 - 3, KR + KW / 2 + 3]) { const p = new T.Mesh(new T.BoxGeometry(1.6, 16, 1.6), mat(0xffd23f)); p.position.set(0, 8, z); arch.add(p); }
  const top = new T.Mesh(new T.BoxGeometry(2.4, 4, KW + 8), mat(0xff4f7b)); top.position.set(0, 16, KR); arch.add(top); const al = label('START · FINISH', 0xffd23f); al.position.set(1.6, 16, KR); al.scale.multiplyScalar(2.2); arch.add(al); s.add(arch);
  // 나무·관중석·타이어 벽
  for (let i = 0; i < 90; i++) { const a = R(0, Math.PI * 2), d = R(0, 1); let x, z; if (i < 30) { x = R(-KA, KA); z = R(-KR + KW, KR - KW) * 0.8; } else { x = Math.cos(a) * (KA + KR + 60 + d * 200); z = Math.sin(a) * (KR + 60 + d * 160); } const t = tree(R(0.8, 1.4)); t.position.set(x, 0, z); s.add(t); }
  const st = stand(160); st.position.set(0, 0, -KR - KW / 2 - 14); st.rotation.y = 0; s.add(st);
  const st2 = stand(160); st2.position.set(0, 0, KR + KW / 2 + 14); st2.rotation.y = Math.PI; s.add(st2);
  for (let i = 0; i < 120; i++) { const [x, z] = kpath(i / 120, KW / 2 + 4); const tire = new T.Mesh(new T.TorusGeometry(1, 0.5, 6, 10), mat([0xff4f7b, 0xffffff, 0x36d6ff][i % 3])); tire.rotation.x = Math.PI / 2; tire.position.set(x, 0.6, z); s.add(tire); }
  const cam = new T.PerspectiveCamera(48, 2, 1, 2000); cam.position.set(0, 160, 260);
  return { s, cam, cars: new Map(), u: new Map() };
}
function stepKart(sc, dt, t) {
  const g = G; if (!g) return; const names = g.sideNames || [], n = names.length;
  names.forEach((nm, i) => { if (!g.sideN?.[i]) return; let c = sc.cars.get(i); const col = teamCol(g.sideC?.[i] ?? i);
    if (!c) { c = kartCar(col); sc.s.add(c); sc.cars.set(i, c); sc.u.set(i, 0); }
    const target = Math.min(1, (g.pct?.[i] || 0) / 100), u0 = sc.u.get(i), u = lerp(u0, target, Math.min(1, dt * 3)); sc.u.set(i, u);
    const [x, z, a] = kpath(Math.min(u, 0.9999), (i - (n - 1) / 2) * Math.min(7, 26 / n)); c.position.set(x, 0, z); c.rotation.y = -a;
    const sp = (u - u0) / Math.max(dt, 1e-3); c.userData.wheels.forEach(w => { w.rotation.y += sp * 400 * dt; }); c.position.y = Math.abs(Math.sin(t * 14 + i)) * Math.min(0.5, sp * 20);
    setLabel(c, `${nm} ${g.pct?.[i] ?? 0}%`, col); });
  // 중계 카메라: 선두 카트를 뒤 위쪽에서 따라감
  let lead = null, lu = -1; for (const [i, u] of sc.u) if (u > lu) { lu = u; lead = sc.cars.get(i); }
  if (lead && (g.phase === 'go' || g.phase === 'rev')) { const fw = new T.Vector3(Math.cos(-lead.rotation.y), 0, Math.sin(-lead.rotation.y)).multiplyScalar(-1);
    const want = lead.position.clone().add(fw.multiplyScalar(58)).add(new T.Vector3(0, 36, 0)).add(new T.Vector3(-fw.z, 0, fw.x).multiplyScalar(0.25));
    sc.cam.position.lerp(want, Math.min(1, dt * 1.6)); sc.look = (sc.look || lead.position.clone()).lerp(lead.position.clone().add(new T.Vector3(0, 4, 0)), Math.min(1, dt * 3)); sc.cam.lookAt(sc.look); }
  else { sc.cam.position.lerp(new T.Vector3(-40, 70, KR + 120), Math.min(1, dt * 2)); sc.cam.lookAt(0, 0, KR); }
}

/* ---------- 낙하산: 과녁 하나에 모든 팀 대표가 함께 내려옴. 점수는 좌우(x) 거리로 ---------- */
const SK = 34, SKY_H = 150; // 1 = 34 단위, 시작 높이
function canopy(col) {
  const g = new T.Group(), n = 12, geo = new T.SphereGeometry(9, n, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), cols = [], c1 = new T.Color(col), c2 = new T.Color(0xffffff), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const a = Math.atan2(pos.getZ(i), pos.getX(i)), k = Math.floor((a + Math.PI) / (Math.PI * 2) * n) % 2; const c = k ? c1 : c2; cols.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); const m = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide })); m.scale.set(1, 0.55, 0.8); g.add(m);
  const lp = []; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; lp.push(Math.cos(a) * 8, 1.2, Math.sin(a) * 6.2, 0, -9, 0); }
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lp, 3)); g.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x333344 })));
  return g;
}
function buildSky() {
  const s = baseScene(0x88ccff, 200, 800);
  const grass = new T.Mesh(new T.PlaneGeometry(1600, 1600), mat(0x6cc26a)); grass.rotation.x = -Math.PI / 2; s.add(grass);
  const rings = [[0.8, 0xffffff], [0.55, 0xe83f5f], [0.35, 0xffffff], [0.2, 0xe83f5f], [0.08, 0xffd23f]];
  rings.forEach(([r, c], k) => { const m = new T.Mesh(new T.CircleGeometry(r * SK, 48), new T.MeshLambertMaterial({ color: c })); m.rotation.x = -Math.PI / 2; m.position.y = 0.05 + k * 0.02; s.add(m); });
  const base = new T.Mesh(new T.CylinderGeometry(0.82 * SK, 0.86 * SK, 0.6, 48), mat(0xdedede)); base.position.y = -0.25; s.add(base);
  for (let i = 0; i < 160; i++) { const a = R(0, Math.PI * 2), d = R(60, 420), x = Math.cos(a) * d, z = Math.sin(a) * d - 60; if (z > -40 && Math.abs(x) < 160) continue; const t = tree(R(0.9, 1.8)); t.position.set(x, 0, z); s.add(t); } // 과녁 앞(카메라 쪽)은 비워 둠
  for (let i = 0; i < 8; i++) { const h = new T.Mesh(new T.SphereGeometry(R(80, 160), 10, 8), mat([0x7fbf6a, 0x6aaa5c, 0x8fcf7a][i % 3])); h.position.set(R(-600, 600), -40, R(-700, -380)); h.scale.y = 0.5; s.add(h); }
  // 바람 자루(바람 방향 보기)
  const sock = new T.Group(), pole = new T.Mesh(new T.CylinderGeometry(0.4, 0.4, 18, 6), mat(0xcccccc)); pole.position.y = 9; sock.add(pole);
  const cone = new T.Mesh(new T.ConeGeometry(2, 9, 10, 1, true), mat(0xff7a1a, { side: T.DoubleSide })); cone.rotation.z = Math.PI / 2; const arm = new T.Group(); arm.position.y = 17; cone.position.x = 4.5; arm.add(cone); sock.add(arm); sock.position.set(-48, 0, -10); s.add(sock);
  const sock2 = sock.clone(); sock2.position.set(48, 0, -10); s.add(sock2);
  const st = stand(120); st.position.set(0, 0, -70); s.add(st);
  const cam = new T.PerspectiveCamera(62, 2, 1, 2500); cam.position.set(0, 95, 160);
  return { s, cam, divers: new Map(), arms: [arm, sock2.children[1]], shadows: new Map() };
}
function stepSky(sc, dt, t) {
  const g = G; if (!g) return; const n = (g.sideNames || []).length, now = Date.now() + off;
  if (sc.round !== g.round) { for (const d of sc.divers.values()) sc.s.remove(d); for (const h of sc.shadows.values()) sc.s.remove(h); sc.divers.clear(); sc.shadows.clear(); sc.round = g.round; sc.snap = true; } // 새 라운드는 하늘에서 새로
  const y01 = g.phase === 'go' ? Math.max(0, Math.min(1, (now - g.t0) / (g.fall * 1000))) : g.phase === 'rev' ? 1 : 0;
  let hs = 0, hn = 0;
  (g.sideNames || []).forEach((nm, i) => {
    if (!g.reps?.[i]) { const d = sc.divers.get(i); if (d) { sc.s.remove(d); sc.divers.delete(i); } return; }
    let d = sc.divers.get(i); const col = teamCol(g.sideC?.[i] ?? i);
    if (!d) { d = new T.Group(); d.scale.setScalar(1.35); const b = buddy(col); b.userData.lblY = 0; d.add(b); const cp = canopy(col); cp.position.y = 14; d.add(cp); d.userData = { b, cp, lblY: -2.5 }; sc.s.add(d); // 이름표는 발밑(낙하산 위는 화면 밖으로 잘림)
      const sh = new T.Mesh(new T.CircleGeometry(3, 16), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25 })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.2; sc.s.add(sh); sc.shadows.set(i, sh); sc.divers.set(i, d); }
    const land = g.land?.[i], xv = land ? land.x : (g.x?.[i] ?? 0) + (g.vx?.[i] ?? 0) * Math.min(0.4, (Date.now() - gotAt) / 1000);
    const tx = Math.max(-1.5, Math.min(1.5, xv)) * SK, tz = (i - (n - 1) / 2) * Math.min(5, 18 / Math.max(1, n));
    d.position.x = lerp(d.position.x, tx, Math.min(1, dt * 6)); d.position.z = tz; const ty = (1 - y01) * SKY_H; d.position.y = g.phase === 'go' ? ty : lerp(d.position.y, ty, Math.min(1, dt * 4));
    const on = d.position.y < 0.5; d.userData.cp.visible = true; d.userData.cp.scale.y = on ? lerp(d.userData.cp.scale.y, 0.15, dt * 3) : 1; d.userData.cp.position.y = on ? 3 : 14; d.userData.cp.position.x = on ? -6 : 0;
    d.rotation.z = on ? 0 : Math.sin(t * 1.8 + i) * 0.12 - (g.vx?.[i] || 0) * 0.15; d.userData.b.userData.legs.forEach((l, k) => { l.rotation.x = on ? 0 : Math.sin(t * 3 + k * Math.PI) * 0.4; });
    const sh = sc.shadows.get(i); sh.position.x = d.position.x; sh.position.z = tz; sh.scale.setScalar(0.6 + (1 - d.position.y / SKY_H) * 0.8);
    setLabel(d, land ? `${nm} ${land.pts}점` : `${nm} · ${g.reps[i]}`, col); hs += d.position.y; hn++;
  });
  const w = g.wind ?? g.w0 ?? 0; sc.arms.forEach(a => { a.rotation.y = lerp(a.rotation.y, w < 0 ? Math.PI : 0, dt * 2); a.rotation.z = Math.sin(t * 5) * 0.08 - (1 - Math.min(1, Math.abs(w) / 0.6)) * 0.6; });
  const h = hn ? hs / hn : SKY_H; const want = new T.Vector3(0, 28 + h * 0.45, 80 + h * 0.55); // 내려오는 사람과 과녁이 함께 보이게
  sc.cam.position.lerp(want, sc.snap ? 1 : Math.min(1, dt * 2)); sc.snap = false; sc.cam.lookAt(0, h * 0.53 + 4, 0);
}

/* ---------- 스피드 터치 릴레이: 100m 직선 트랙, 레인마다 달리는 캐릭터 ---------- */
const RL = 160, LW = 8, NL = 16; // 트랙 길이(=100m), 레인 폭, 레인 수(팀 8 + 개인 8)
function buildRun() {
  const s = baseScene(0x9fd9ff, 200, 600);
  const grass = new T.Mesh(new T.PlaneGeometry(1200, 1200), mat(0x5cb85c)); grass.rotation.x = -Math.PI / 2; s.add(grass);
  const track = new T.Mesh(new T.PlaneGeometry(RL + 60, LW * NL), mat(0xc9573f)); track.rotation.x = -Math.PI / 2; track.position.set(RL / 2, 0.05, 0); s.add(track);
  for (let k = -NL / 2; k <= NL / 2; k++) { const l = new T.Mesh(new T.PlaneGeometry(RL + 60, 0.35), mat(0xffffff)); l.rotation.x = -Math.PI / 2; l.position.set(RL / 2, 0.08, k * LW); s.add(l); }
  for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { const m = new T.Mesh(new T.PlaneGeometry(1.5, LW * NL / 8), mat((i + j) % 2 ? 0x111111 : 0xffffff)); m.rotation.x = -Math.PI / 2; m.position.set(RL + j * 1.5, 0.1, -LW * NL / 2 + (i + 0.5) * LW * NL / 8); s.add(m); }
  const arch = new T.Group(); for (const z of [-LW * NL / 2 - 3, LW * NL / 2 + 3]) { const p = new T.Mesh(new T.BoxGeometry(1.6, 18, 1.6), mat(0xffd23f)); p.position.set(RL, 9, z); arch.add(p); } const tape = new T.Mesh(new T.BoxGeometry(0.3, 0.3, LW * NL + 6), mat(0xffffff)); tape.position.set(RL, 3.2, 0); arch.add(tape); const al = label('FINISH 100m', 0xffd23f); al.position.set(RL, 21, -LW * NL / 2 - 3); al.scale.multiplyScalar(1.5); arch.add(al); s.add(arch); // 결승 테이프(카메라 앞을 가리는 큰 문 대신)
  for (let m = 25; m < 100; m += 25) { const b = label(m + 'm', 0xffffff); b.position.set(m / 100 * RL, 3, -LW * NL / 2 - 4); s.add(b); }
  const st = stand(RL + 80); st.position.set(RL / 2, 0, -LW * NL / 2 - 14); s.add(st);
  for (let i = 0; i < 70; i++) { const t = tree(R(0.9, 1.6)); t.position.set(R(-120, RL + 160), 0, i % 2 ? R(-260, -LW * NL / 2 - 30) : R(320, 420)); s.add(t); } // 카메라 앞은 비움
  const cam = new T.PerspectiveCamera(46, 2, 1, 2000); cam.position.set(0, 40, 110);
  return { s, cam, runners: new Map(), u: new Map() };
}
function stepRun(sc, dt, t) {
  const g = G; if (!g) return; const goal = g.goal || 60;
  const lanes = (g.tp && g.teamMode ? g.tp.map(x => ({ k: 'T' + x.i, n: (g.teamNames?.[x.i] || '') + ' 팀', v: x.v, team: x.i, tm: 1 })) : []).concat((g.top || []).slice().sort((a, b) => a.n < b.n ? -1 : 1).map(x => ({ k: 'P' + x.n, n: x.n, v: x.v, team: x.team })));
  const keep = new Set(lanes.map(l => l.k)); for (const [k, r] of sc.runners) if (!keep.has(k)) { sc.s.remove(r); sc.runners.delete(k); sc.u.delete(k); }
  const N = lanes.length; let lead = 0, back = 1;
  lanes.forEach((l, i) => { let r = sc.runners.get(l.k); const col = l.team != null ? teamCol(l.team) : new T.Color(0xffd23f);
    if (!r) { r = buddy(col); r.userData.lblY = 7.5; r.rotation.y = Math.PI / 2; sc.s.add(r); sc.runners.set(l.k, r); sc.u.set(l.k, 0); if (l.tm) { const f = new T.Mesh(new T.BoxGeometry(0.2, 3, 2.2), mat(col)); f.position.set(0, 7.5, -1.2); r.add(f); } }
    const tu = Math.min(1, l.v / goal), u0 = sc.u.get(l.k), u = lerp(u0, tu, Math.min(1, dt * 4)); sc.u.set(l.k, u); lead = Math.max(lead, u);
    const z = (i - (N - 1) / 2) * LW, place = l.tm ? 0 : (g.finish || []).indexOf(l.n) + 1; r.position.set(u * RL + (place ? Math.min(1, (u - 0.98) * 50) * 10 : 0), 0, z); // 결승선 통과하면 조금 더 달려 나감
    const sp = Math.min(1, (u - u0) / Math.max(dt, 1e-3) * 6), ph = t * 14 + i; r.position.y = Math.abs(Math.sin(ph)) * 0.8 * sp;
    r.userData.legs.forEach((p, k) => { p.rotation.z = Math.sin(ph + k * Math.PI) * 0.9 * sp; }); r.userData.arms.forEach((p, k) => { p.rotation.z = -Math.sin(ph + k * Math.PI) * 0.8 * sp; });
    setLabel(r, place ? `${place}등 ${l.n}` : `${l.n} ${Math.min(100, Math.round(tu * 100))}m`, place ? (place <= 3 ? 0xffd23f : 0xffffff) : col); });
  // 중계 카메라: 옆에서 무리 전체가 들어오게 따라감
  for (const u of sc.u.values()) if (u > lead - 0.45) back = Math.min(back, u); // 한참 뒤처진 사람은 화면 밖으로 보내고 선두 무리를 잡음
  const mid = (lead + Math.min(back, lead)) / 2 * RL, d = Math.max(80, (lead - Math.min(back, lead)) * RL * 0.75 + 60);
  sc.cam.position.lerp(new T.Vector3(Math.min(mid - d * 0.15, RL - 30), d * 0.62, d * 0.8 + N * LW * 0.2), Math.min(1, dt * 2)); sc.look = (sc.look || new T.Vector3(mid, 0, 0)).lerp(new T.Vector3(mid + 6, 0, -4), Math.min(1, dt * 2)); sc.cam.lookAt(sc.look);
}

/* ---------- 공용 루프 ---------- */
const BUILD = { kart: buildKart, sky: buildSky, run: buildRun }, STEP = { kart: stepKart, sky: stepSky, run: stepRun };
function ensure(el, id) {
  if (!renderer) { renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1)); renderer.outputColorSpace = T.SRGBColorSpace; }
  if (!cur || cur.id !== id) { if (cur) dispose(cur.s); cur = { id, ...BUILD[id]() }; }
  if (renderer.domElement.parentNode !== el) el.appendChild(renderer.domElement);
  host = el;
}
function dispose(s) { s.traverse(o => { o.geometry?.dispose?.(); if (o.material?.map) o.material.map.dispose(); }); }
function frame(ts) {
  raf = 0; const el = document.getElementById('g3d'); if (!el || !cur) { if (renderer?.domElement.parentNode) renderer.domElement.remove(); return; }
  if (el !== host) ensure(el, cur.id);
  const w = el.clientWidth, h = el.clientHeight; if (w && h) { const c = renderer.domElement; if (c.width !== Math.round(w * renderer.getPixelRatio()) || c.height !== Math.round(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); c.style.width = '100%'; c.style.height = '100%'; cur.cam.aspect = w / h; cur.cam.updateProjectionMatrix(); } }
  const dt = Math.min(0.1, (ts - (last || ts)) / 1000); last = ts; const t = ts / 1000;
  STEP[cur.id](cur, dt, t);
  cur.s.traverse(o => { if (o.userData?.bob) o.position.y = Math.sin(t * 6) * 0.25; });
  renderer.render(cur.s, cur.cam);
  raf = requestAnimationFrame(frame);
}
window.H3D = {
  ok, ids: Object.keys(BUILD),
  update(g, offset, extra) { // host.js가 상태를 받을 때마다 부름
    G = g ? { ...g, ...(extra || {}) } : null; off = offset || 0; gotAt = Date.now();
    const el = document.getElementById('g3d'); if (!el || !g || !BUILD[g.id]) return;
    ensure(el, g.id); if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }
};
window.dispatchEvent(new Event('h3d'));
