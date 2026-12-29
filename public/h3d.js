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
function label(text, col, fixed) { // 머리 위 이름표
  const c = document.createElement('canvas'), x = c.getContext('2d'), f = 44; x.font = `900 ${f}px "Noto Sans KR", sans-serif`;
  const w = Math.ceil(x.measureText(text).width) + 40; c.width = w; c.height = 72; x.font = `900 ${f}px "Noto Sans KR", sans-serif`;
  x.fillStyle = '#' + new T.Color(col).getHexString(); x.beginPath(); x.roundRect ? x.roundRect(0, 4, w, 62, 31) : x.rect(0, 4, w, 62); x.fill();
  x.fillStyle = '#1b1240'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(text, w / 2, 37);
  const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
  const s = new T.Sprite(new T.SpriteMaterial({ map: tx, depthTest: false, transparent: true, sizeAttenuation: !fixed })); const hh = fixed ? 0.042 : 4; s.scale.set(w / 72 * hh, hh, 1); s.renderOrder = 10; s.userData.text = text; return s; // fixed: 멀어도 가까워도 화면에서 같은 크기
}
function setLabel(o, text, col, fixed = o.userData.fixed) { if (o.userData.lbl?.userData.text === text) return; if (o.userData.lbl) { o.remove(o.userData.lbl); o.userData.lbl.material.map.dispose(); o.userData.lbl.material.dispose(); } const l = label(text, col, fixed); l.position.y = o.userData.lblY || 8; o.add(l); o.userData.lbl = l; }
function baseScene(sky = 0x8fd3ff, fogN = 160, fogF = 520) {
  const s = new T.Scene(); s.background = new T.Color(sky); s.fog = new T.Fog(sky, fogN, fogF);
  s.add(new T.HemisphereLight(0xffffff, 0x5a8f4a, 1.7)); s.userData.hemi = 1; const d = new T.DirectionalLight(0xffffff, 1.6); d.position.set(60, 120, 40); s.add(d);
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
    setLabel(d, land ? `${nm} ${land.pts}점` : g.solo ? nm : `${nm} · ${g.reps[i]}`, col); hs += d.position.y; hn++;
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

/* ---------- 휴대폰 모션 스포츠: 컬링·양궁·볼링·야구. 휴대폰에서 던진(쏜·친) 기록(feed)을 받아 새것만 날아가는 장면으로 ---------- */
const sideCol = s => teamCol(G?.sideC?.[s] ?? s);
function feedNew(sc) { // 처음 보는 기록만 골라냄. 새 판(연습 → 본 게임)이면 장면을 비움
  const g = G; if (sc.t0 !== g.t0) { sc.t0 = g.t0; sc.seen = new Set(); sc.reset?.(); sc.first = true; }
  const out = []; for (const f of g.feed || []) if (!sc.seen.has(f.k)) { sc.seen.add(f.k); out.push(f); }
  const first = sc.first; sc.first = false; return { out, first };
}
function tagLatest(sc, list, n = 3) { // 최근 n개만 이름표
  list.forEach((o, i) => { if (i < list.length - n) { if (o.userData.lbl) { o.remove(o.userData.lbl); o.userData.lbl = null; } } });
}
function arena(s, w, d, col = 0xdfe8f5) { // 실내 경기장 바닥·벽·관중
  const fl = new T.Mesh(new T.PlaneGeometry(w * 3, d * 3), mat(0x3a2f6b)); fl.rotation.x = -Math.PI / 2; fl.position.y = -0.05; s.add(fl);
  for (const sx of [-1, 1]) { const st = stand(d); st.rotation.y = -sx * Math.PI / 2; st.position.set(sx * (w / 2 + 22), 0, -d / 2 + 10); s.add(st); }
}
/* 컬링 */
const CR = 6, CZ = -40; // 하우스 반지름(1 = 6칸), 하우스 위치
function stoneMesh(col) { const g = new T.Group(); const b = new T.Mesh(new T.CylinderGeometry(0.85, 0.9, 0.55, 20), mat(0x9aa0ad)); b.position.y = 0.3; g.add(b);
  const t = new T.Mesh(new T.CylinderGeometry(0.6, 0.6, 0.12, 20), mat(col)); t.position.y = 0.62; g.add(t); const h = new T.Mesh(new T.BoxGeometry(0.9, 0.22, 0.22), mat(col)); h.position.set(0.25, 0.8, 0); g.add(h); g.userData.lblY = 3; g.userData.fixed = 1; return g; }
function buildCurl() {
  const s = baseScene(0x1c1540, 120, 400); s.fog.color.set(0x1c1540); s.background.set(0x1c1540);
  arena(s, 16, 90);
  const ice = new T.Mesh(new T.PlaneGeometry(16, 90), mat(0xf4f9ff)); ice.rotation.x = -Math.PI / 2; ice.position.z = -20; s.add(ice);
  [[1, 0x2f6fe0], [0.7, 0xffffff], [0.4, 0xe0454a], [0.15, 0xffffff]].forEach(([r, c], k) => { const m = new T.Mesh(new T.CircleGeometry(r * CR, 48), new T.MeshLambertMaterial({ color: c })); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.02 + k * 0.01, CZ); s.add(m); });
  for (const [x, z, w, d] of [[0, -20, 0.12, 90], [0, CZ, 16, 0.12], [0, 8, 16, 0.25]]) { const l = new T.Mesh(new T.PlaneGeometry(w, d), mat(x === 0 && w < 1 ? 0x9fb4d8 : 0xe0454a)); l.rotation.x = -Math.PI / 2; l.position.set(x, 0.03, z); s.add(l); }
  for (const sx of [-1, 1]) { const b = new T.Mesh(new T.BoxGeometry(0.5, 1, 90), mat(0xffd23f)); b.position.set(sx * 8.2, 0.5, -20); s.add(b); }
  const cam = new T.PerspectiveCamera(48, 2, 0.5, 800); cam.position.set(0, 20, -12);
  const sc = { s, cam, stones: [], anim: [] }; sc.reset = () => { for (const o of sc.stones) s.remove(o); sc.stones = []; sc.anim = []; }; return sc;
}
function stepCurl(sc, dt, t) {
  const { out, first } = feedNew(sc);
  for (const f of out) { const o = stoneMesh(sideCol(f.s)); const fx = Math.max(-7.4, Math.min(7.4, f.x * CR)), fz = CZ - f.y * CR; sc.s.add(o); sc.stones.push(o); o.userData.f = f;
    if (first) o.position.set(fx, 0, fz); else { o.position.set(0, 0, CZ + 22); sc.anim.push({ o, t0: t, fx, fz }); }
    setLabel(o, `${f.n} ${f.pts}점`, sideCol(f.s)); }
  while (sc.stones.length > 48) sc.s.remove(sc.stones.shift()); tagLatest(sc, sc.stones);
  sc.anim = sc.anim.filter(a => { const u = Math.min(1, (t - a.t0) / 2.4), k = 1 - (1 - u) ** 3; a.o.position.set(a.fx * k ** 1.7, 0, CZ + 22 + (a.fz - CZ - 22) * k); a.o.rotation.y += dt * 4 * (1 - u); return u < 1; });
  sc.cam.position.lerp(new T.Vector3(Math.sin(t * 0.15) * 1.5, 15, CZ + 25), Math.min(1, dt * 1.5)); sc.cam.lookAt(0, 0, CZ + 1); // 투구 라인부터 하우스까지 한눈에
}
/* 양궁 */
const AR = 5, AY = 6;
function arrowMesh(col) { const g = new T.Group(); const sh = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 4, 6), mat(0x8b5a2b)); sh.rotation.x = Math.PI / 2; sh.position.z = 2; g.add(sh);
  for (let k = 0; k < 3; k++) { const f = new T.Mesh(new T.BoxGeometry(0.04, 0.45, 0.8), mat(col)); f.position.z = 3.6; f.rotation.z = k * Math.PI / 1.5; f.position.x = Math.sin(k * 2.09) * 0.18; f.position.y = Math.cos(k * 2.09) * 0.18; g.add(f); } g.userData.lblY = 1.6; g.userData.fixed = 1; return g; }
function buildArch() {
  const s = baseScene(0x9fd3ff, 120, 500);
  const gr = new T.Mesh(new T.PlaneGeometry(800, 800), mat(0x6cc26a)); gr.rotation.x = -Math.PI / 2; s.add(gr);
  const cols = [0xffffff, 0xffffff, 0x222222, 0x222222, 0x2f8fe0, 0x2f8fe0, 0xe0454a, 0xe0454a, 0xffd23f, 0xffd23f];
  const tg = new T.Group(); tg.position.set(0, AY, 0); cols.forEach((c, i) => { const m = new T.Mesh(new T.CircleGeometry(AR * (1 - i / 10), 48), new T.MeshLambertMaterial({ color: c })); m.position.z = i * 0.01; tg.add(m); });
  const back = new T.Mesh(new T.CylinderGeometry(AR * 1.15, AR * 1.15, 1.2, 32), mat(0xd9b77a)); back.rotation.x = Math.PI / 2; back.position.z = -0.65; tg.add(back); s.add(tg);
  for (const sx of [-1, 1]) { const l = new T.Mesh(new T.BoxGeometry(0.4, AY + 2, 0.4), mat(0x7a4b2a)); l.position.set(sx * 3, (AY + 2) / 2 - 1, -1.6); l.rotation.x = -0.25; s.add(l); }
  for (let i = 0; i < 60; i++) { const t = tree(R(0.9, 1.6)); t.position.set(R(-150, 150), 0, R(-160, -30)); s.add(t); }
  const st = stand(80); st.position.set(-34, 0, 30); st.rotation.y = Math.PI / 2; s.add(st);
  const flag = new T.Group(), pole = new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 12, 6), mat(0xcccccc)); pole.position.y = 6; flag.add(pole); const cl = new T.Mesh(new T.PlaneGeometry(3, 1.8), mat(0xff7a1a, { side: T.DoubleSide })); cl.position.set(1.5, 11, 0); flag.add(cl); flag.position.set(12, 0, -2); s.add(flag);
  const cam = new T.PerspectiveCamera(42, 2, 0.5, 1500); cam.position.set(0, 7, 30);
  const sc = { s, cam, arrows: [], anim: [], flag: cl }; sc.reset = () => { for (const o of sc.arrows) s.remove(o); sc.arrows = []; sc.anim = []; }; return sc;
}
function stepArch(sc, dt, t) {
  const { out, first } = feedNew(sc);
  for (const f of out) { const o = arrowMesh(sideCol(f.s)), x = Math.max(-1.7, Math.min(1.7, f.x)) * AR, y = AY + Math.max(-1.7, Math.min(1.7, f.y)) * AR; sc.s.add(o); sc.arrows.push(o);
    if (first) o.position.set(x, y, 0.1); else { o.position.set(x * 0.3, 3, 40); sc.anim.push({ o, t0: t, x, y }); } setLabel(o, `${f.n} ${f.pts}점`, sideCol(f.s)); }
  while (sc.arrows.length > 60) sc.s.remove(sc.arrows.shift()); tagLatest(sc, sc.arrows);
  sc.anim = sc.anim.filter(a => { const u = Math.min(1, (t - a.t0) / 0.55); a.o.position.set(a.x * 0.3 + (a.x - a.x * 0.3) * u, 3 + (a.y - 3) * u + Math.sin(u * Math.PI) * 2, 40 - 39.9 * u); if (u >= 1) a.o.rotation.z = Math.sin(t * 40) * 0.02; return u < 1; });
  sc.flag.rotation.y = Math.sin(t * 3) * 0.3; const busy = sc.anim.length > 0;
  sc.cam.position.lerp(new T.Vector3(Math.sin(t * 0.2) * 3, AY + 1, busy ? 24 : 27), Math.min(1, dt * 1.5)); sc.cam.lookAt(0, AY, 0);
}
/* 볼링: 팀마다 레인 하나, 그 팀의 가장 최근 투구를 다시 보여 줌 */
const BL = 60, BK = 3.2; // 레인 길이, 1 = 3.2칸
const PINXY = [[0, 0], [-0.12, 1], [0.12, 1], [-0.24, 2], [0, 2], [0.24, 2], [-0.36, 3], [-0.12, 3], [0.12, 3], [0.36, 3]];
function pinMesh() { const g = new T.Group(); const b = new T.Mesh(new T.CylinderGeometry(0.22, 0.32, 1.3, 10), mat(0xffffff)); b.position.y = 0.65; g.add(b); const h = new T.Mesh(new T.SphereGeometry(0.22, 10, 8), mat(0xffffff)); h.position.y = 1.45; g.add(h); const st = new T.Mesh(new T.CylinderGeometry(0.235, 0.24, 0.14, 10), mat(0xe0454a)); st.position.y = 1.15; g.add(st); return g; }
function buildBowl() {
  const s = baseScene(0x1c1540, 100, 300); s.background.set(0x1c1540); s.fog.color.set(0x1c1540);
  const fl = new T.Mesh(new T.PlaneGeometry(400, 400), mat(0x2a2140)); fl.rotation.x = -Math.PI / 2; fl.position.y = -0.1; s.add(fl);
  const back = new T.Mesh(new T.BoxGeometry(200, 14, 1), mat(0x3b22ad)); back.position.set(0, 7, -BL - 4); s.add(back);
  const cam = new T.PerspectiveCamera(46, 2, 0.5, 800); cam.position.set(0, 16, 20);
  const sc = { s, cam, lanes: new Map() }; sc.reset = () => { for (const L of sc.lanes.values()) s.remove(L.g); sc.lanes.clear(); }; return sc;
}
function bowlLane(sc, s, n) { const g = new T.Group(), W = 0.6 * BK * 2; const lane = new T.Mesh(new T.BoxGeometry(W, 0.3, BL + 4), mat(0xe8bf86)); lane.position.set(0, -0.15, -BL / 2); g.add(lane);
  for (const sx of [-1, 1]) { const gt = new T.Mesh(new T.BoxGeometry(0.8, 0.2, BL + 4), mat(0x5d5577)); gt.position.set(sx * (W / 2 + 0.4), -0.3, -BL / 2); g.add(gt); const cap = new T.Mesh(new T.BoxGeometry(0.4, 0.6, BL + 4), mat(0x3a2f6b)); cap.position.set(sx * (W / 2 + 1), 0, -BL / 2); g.add(cap); }
  for (let i = 0; i < 7; i++) { const ar = new T.Mesh(new T.ConeGeometry(0.18, 0.6, 3), mat(0x9a6a3a)); ar.rotation.x = -Math.PI / 2; ar.position.set((i - 3) * W / 8, 0.02, -15 - Math.abs(i - 3) * 0.6); g.add(ar); }
  const pins = PINXY.map(([x, r]) => { const p = pinMesh(); p.position.set(x * BK, 0, -BL + 3 - r * 1.1); g.add(p); return p; });
  const ball = new T.Mesh(new T.SphereGeometry(0.75, 18, 14), mat(sideCol(s))); ball.position.set(0, 0.75, 2); ball.userData.fixed = 1; g.add(ball);
  const tag = label(G.sideNames?.[s] || '', sideCol(s), 1); tag.position.set(0, 0.4, -BL + 17); g.add(tag);
  const L = { g, pins, ball, q: [], cur: null, W }; return L; }
function stepBowl(sc, dt, t) {
  const g = G, act = (g.sideNames || []).map((_, i) => i).filter(i => g.sideN?.[i]), n = act.length;
  const { out, first } = feedNew(sc);
  act.forEach((s, j) => { let L = sc.lanes.get(s); if (!L) { L = bowlLane(sc, s, n); sc.s.add(L.g); sc.lanes.set(s, L); } L.g.position.x = (j - (n - 1) / 2) * (L.W + 3.2); });
  for (const f of out) { const L = sc.lanes.get(f.s); if (!L) continue; if (first) L.q = [f]; else { L.q.push(f); if (L.q.length > 2) L.q.splice(0, L.q.length - 2); } }
  for (const L of sc.lanes.values()) {
    if (!L.cur && L.q.length) { L.cur = { f: L.q.shift(), t0: first ? t - 10 : t }; L.pins.forEach(p => { p.rotation.set(0, 0, 0); p.position.y = 0; p.userData.dx = 0; }); setLabel(L.ball, `${L.cur.f.n} ${L.cur.f.gut ? '거터' : L.cur.f.pins === 10 ? '스트라이크!' : L.cur.f.pins + '핀'}`, 0xffd23f); L.ball.userData.lblY = 2.6; }
    const c = L.cur; if (!c) continue; const f = c.f, u = Math.min(1, (t - c.t0) / 1.8), x0 = f.x0 * BK, x1 = f.ix * BK;
    L.ball.position.set(x0 + (x1 - x0) * u * u, f.gut && u > 0.6 ? 0.45 : 0.75, -BL * 0.55 + (-BL + 2 + BL * 0.55) * u); // 화면에 보이는 레인 중간부터 굴러감 L.ball.rotation.x -= dt * 10 * (1 - u * 0.5);
    const fu = Math.min(1, Math.max(0, (t - c.t0 - 1.8) / 0.6));
    L.pins.forEach((p, i) => { if (!((f.mask >> i) & 1)) return; const dir = Math.sign(PINXY[i][0] * BK - x1) || (i % 2 ? 1 : -1); p.rotation.z = -dir * fu * 1.45; p.rotation.x = -fu * 0.5; p.position.x = PINXY[i][0] * BK + dir * fu * 1.2; });
    if (t - c.t0 > 4.2 && L.q.length) L.cur = null; }
  const span = Math.max(12, n * 7); sc.cam.position.lerp(new T.Vector3(0, 8 + span * 0.25, -BL + 18 + span * 0.45), Math.min(1, dt * 2)); sc.cam.lookAt(0, 1, -BL + 7);
}
/* 야구: 친 공이 날아가 떨어진 자리에 팀 색 표시가 남음 */
const FENCE = 120;
function buildBat() {
  const s = baseScene(0x88ccff, 250, 900);
  const gr = new T.Mesh(new T.CircleGeometry(FENCE + 60, 64), mat(0x4fae55)); gr.rotation.x = -Math.PI / 2; s.add(gr);
  for (let i = 0; i < 12; i++) { const st = new T.Mesh(new T.RingGeometry(10 + i * 9, 14 + i * 9, 64, 1, Math.PI / 4, Math.PI / 2), new T.MeshLambertMaterial({ color: 0x5cbd61 })); st.rotation.x = -Math.PI / 2; st.rotation.z = Math.PI; st.position.y = 0.02; if (i % 2) s.add(st); }
  const dirt = new T.Mesh(new T.CircleGeometry(30, 4), mat(0xc98b52)); dirt.rotation.x = -Math.PI / 2; dirt.rotation.z = Math.PI / 4; dirt.position.set(0, 0.03, -21); s.add(dirt);
  const inn = new T.Mesh(new T.CircleGeometry(18, 4), mat(0x5cbd61)); inn.rotation.x = -Math.PI / 2; inn.rotation.z = Math.PI / 4; inn.position.set(0, 0.04, -21); s.add(inn);
  for (const [x, z] of [[0, 0], [19, -19], [0, -38], [-19, -19]]) { const b = new T.Mesh(new T.BoxGeometry(1.6, 0.3, 1.6), mat(0xffffff)); b.position.set(x, 0.1, z); s.add(b); }
  const mound = new T.Mesh(new T.CylinderGeometry(3, 3.5, 0.6, 20), mat(0xc98b52)); mound.position.set(0, 0.2, -18.4); s.add(mound);
  for (const sx of [-1, 1]) { const l = new T.Mesh(new T.BoxGeometry(0.3, 0.05, FENCE * 1.42), mat(0xffffff)); l.position.set(sx * FENCE / 2, 0.06, -FENCE / 2); l.rotation.y = -sx * Math.PI / 4; s.add(l); }
  const fen = new T.Mesh(new T.CylinderGeometry(FENCE, FENCE, 5, 48, 1, true, -Math.PI / 4 + Math.PI, Math.PI / 2), mat(0x2b4bff, { side: T.DoubleSide })); fen.position.y = 2.5; s.add(fen);
  for (let k = 0; k < 7; k++) { const a = Math.PI + (k - 3) / 3 * Math.PI / 4.6, st = stand(40); st.position.set(Math.sin(a) * (FENCE + 12), 0, Math.cos(a) * (FENCE + 12)); st.rotation.y = a + Math.PI; s.add(st); }
  const hrSign = label('HOME RUN 120m', 0xffd23f); hrSign.position.set(0, 14, -FENCE - 6); hrSign.scale.multiplyScalar(2.2); s.add(hrSign);
  const cam = new T.PerspectiveCamera(50, 2, 1, 2000); cam.position.set(0, 55, 60);
  const sc = { s, cam, marks: [], anim: [] }; sc.reset = () => { for (const o of sc.marks) s.remove(o); for (const a of sc.anim) s.remove(a.b); sc.marks = []; sc.anim = []; }; return sc;
}
const BATN = { hr: '홈런!', '2b': '2루타', '1b': '안타', foul: '파울', k: '헛스윙' };
function stepBat(sc, dt, t) {
  const { out, first } = feedNew(sc);
  for (const f of out) { const col = sideCol(f.s);
    if (f.res === 'k') { if (!first) { const m = new T.Group(); m.position.set(0, 0, 0); m.userData.lblY = 4; m.userData.fixed = 1; sc.s.add(m); setLabel(m, `${f.n} 헛스윙`, col); sc.anim.push({ b: m, t0: t, k: 1 }); } continue; }
    const a = f.ang * Math.PI / 180, x = Math.sin(a) * f.dist, z = -Math.cos(a) * f.dist;
    const mk = new T.Mesh(new T.CylinderGeometry(f.res === 'hr' ? 2.4 : 1.6, f.res === 'hr' ? 2.4 : 1.6, 0.2, 16), mat(col)); mk.position.set(x, 0.15, z); mk.userData.lblY = 4; mk.userData.f = f; mk.userData.fixed = 1;
    if (first) { sc.s.add(mk); sc.marks.push(mk); } else { const b = new T.Mesh(new T.SphereGeometry(f.res === 'hr' ? 1.4 : 1, 12, 10), mat(0xffffff)); b.position.set(0, 1, 0); sc.s.add(b); sc.anim.push({ b, t0: t, x, z, h: f.res === 'hr' ? 42 : f.res === 'foul' ? 18 : 14 + f.dist * 0.1, mk, f, col }); } }
  sc.anim = sc.anim.filter(A => { const u = Math.min(1, (t - A.t0) / (A.k ? 1.8 : 1.9));
    if (A.k) { if (u >= 1) { sc.s.remove(A.b); return false; } return true; }
    A.b.position.set(A.x * u, 1 + A.h * 4 * u * (1 - u), A.z * u); if (u >= 1) { sc.s.remove(A.b); sc.s.add(A.mk); sc.marks.push(A.mk); setLabel(A.mk, `${A.f.n} ${BATN[A.f.res]}`, A.col); return false; } return true; });
  for (const m of sc.marks) if (!m.userData.lbl && sc.marks.indexOf(m) >= sc.marks.length - 3) setLabel(m, `${m.userData.f.n} ${BATN[m.userData.f.res]}`, m.material.color);
  while (sc.marks.length > 80) sc.s.remove(sc.marks.shift()); tagLatest(sc, sc.marks);
  const fly = sc.anim.find(A => !A.k && A.f.res === 'hr'); const want = fly ? new T.Vector3(fly.b.position.x * 0.3, 40, 40 + fly.b.position.z * 0.2) : new T.Vector3(Math.sin(t * 0.12) * 8, 46, 44);
  sc.cam.position.lerp(want, Math.min(1, dt * 1.2)); sc.look = (sc.look || new T.Vector3(0, 0, -60)).lerp(fly ? fly.b.position.clone() : new T.Vector3(0, 0, -62), Math.min(1, dt * 1.5)); sc.cam.lookAt(sc.look);
}

/* ---------- 공용 루프 ---------- */
const BUILD = { kart: buildKart, sky: buildSky, run: buildRun, curl: buildCurl, arch: buildArch, bowl: buildBowl, bat: buildBat }, STEP = { kart: stepKart, sky: stepSky, run: stepRun, curl: stepCurl, arch: stepArch, bowl: stepBowl, bat: stepBat };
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
