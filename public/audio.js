// 진행 화면 소리: 효과음 + 배경음악. 음원 파일 없이 브라우저에서 직접 합성(저작권 걱정 없음)
(() => {
'use strict';
const get = (k, d) => { try { const v = localStorage.getItem('hpl_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const set = (k, v) => { try { localStorage.setItem('hpl_' + k, JSON.stringify(v)); } catch (e) {} };
let ac = null, sfxBus = null, bgmBus = null, noiseBuf = null;
const A = { sound: get('sound', true), music: get('music', true) };
function ctx() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return ac; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.gain.value = 1; sfxBus.connect(comp);
    bgmBus = ac.createGain(); bgmBus.gain.value = 0; bgmBus.connect(comp);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * .5, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ac = null; }
  return ac;
}
const N = m => 440 * Math.pow(2, (m - 69) / 12);
function osc(bus, f, t, d, type = 'square', v = .08, slide = 0) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(g).connect(bus); o.start(t); o.stop(t + d + .03);
}
function noise(bus, t, d, v = .1, hp = 6000) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = hp;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(f).connect(g).connect(bus); s.start(t); s.stop(t + d + .02);
}
const kick = (bus, t, v = .5) => osc(bus, 150, t, .18, 'sine', v, .3);
const snare = (bus, t, v = .18) => { noise(bus, t, .14, v, 1800); osc(bus, 220, t, .08, 'triangle', v * .5, .6); };
const hat = (bus, t, v = .05) => noise(bus, t, .04, v, 8000);

/* ---------- 효과음 ---------- */
const fx = fn => (...a) => { if (!A.sound || !ctx()) return; fn(ac.currentTime, ...a); };
const thr = {}; const once = (k, ms, fn) => (...a) => { const t = performance.now(); if (thr[k] && t - thr[k] < ms) return; thr[k] = t; fn(...a); };
const SFX = {
  tick: fx(t => osc(sfxBus, 1320, t, .05, 'square', .05)),
  end: fx(t => { osc(sfxBus, 392, t, .25, 'square', .1); osc(sfxBus, 262, t + .22, .6, 'sawtooth', .1); }),
  join: once('join', 90, fx(t => { osc(sfxBus, 1568, t, .06, 'triangle', .06); osc(sfxBus, 2093, t + .05, .08, 'triangle', .05); })),
  reveal: fx(t => { snareRoll(t, .5); [523, 659, 784, 1047].forEach((f, i) => osc(sfxBus, f, t + .5 + i * .07, .22, 'triangle', .13)); kick(sfxBus, t + .5, .5); }),
  fan: fx(t => { [523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => osc(sfxBus, f, t + i * .13, .24, 'square', .07)); [262, 330, 392].forEach(f => osc(sfxBus, f, t + .78, .8, 'triangle', .08)); for (let i = 0; i < 6; i++) kick(sfxBus, t + i * .13, .25); }),
  go: fx(t => { osc(sfxBus, 880, t, .12, 'square', .09); osc(sfxBus, 1760, t + .12, .35, 'square', .09); kick(sfxBus, t, .6); noise(sfxBus, t + .1, .3, .08, 3000); }),
  count: fx((t, n) => { osc(sfxBus, n > 1 ? 660 : 990, t, .16, 'square', .1); kick(sfxBus, t, .35); }),
  roll: fx(t => osc(sfxBus, 600 + Math.random() * 400, t, .03, 'square', .04)),
  pop: once('pop', 70, fx(t => { osc(sfxBus, 500 + Math.random() * 300, t, .08, 'sine', .14, 2.2); noise(sfxBus, t, .04, .04, 3000); })),
  blip: once('blip', 60, fx(t => osc(sfxBus, 700 + Math.random() * 500, t, .05, 'square', .035))),
  pull: once('pull', 160, fx(t => { osc(sfxBus, 110, t, .09, 'sawtooth', .05, .7); })),
  ding: once('ding', 80, fx(t => { osc(sfxBus, 1319, t, .35, 'sine', .1); osc(sfxBus, 1976, t + .04, .3, 'sine', .05); })),
  boom: fx(t => { kick(sfxBus, t, .8); noise(sfxBus, t, .8, .25, 400); [784, 988, 1175, 1568].forEach((f, i) => osc(sfxBus, f, t + .1 + i * .06, .3, 'triangle', .09)); }),
  wrong: fx(t => { osc(sfxBus, 180, t, .35, 'sawtooth', .1, .8); }),
  whoosh: fx(t => noise(sfxBus, t, .35, .12, 1200))
};
function snareRoll(t, d) { for (let x = 0; x < d; x += .045) snare(sfxBus, t + x, .04 + x / d * .1); }
SFX.drum = fx(t => { snareRoll(t, .7); kick(sfxBus, t + .7, .7); osc(sfxBus, 196, t + .7, .5, 'sawtooth', .08); });

/* ---------- 배경음악: 대기실(밝게) · 게임 중(빠르게) 4마디 반복 ---------- */
const SONG = {
  lobby: { bpm: 112, vol: .55, ch: [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]],
    lead: [76, 0, 79, 0, 81, 0, 79, 0, 76, 0, 74, 0, 72, 0, 0, 0, 74, 0, 76, 0, 79, 0, 76, 0, 74, 0, 71, 0, 67, 0, 0, 0, 72, 0, 76, 0, 81, 0, 79, 0, 76, 0, 72, 0, 76, 0, 0, 0, 77, 0, 76, 0, 74, 0, 72, 0, 74, 0, 0, 0, 0, 0, 0, 0] },
  game: { bpm: 148, vol: .5, ch: [[45, 48, 52], [41, 45, 48], [48, 52, 55], [43, 47, 50]],
    lead: [69, 0, 72, 0, 76, 0, 72, 0, 77, 0, 76, 0, 72, 0, 69, 0, 69, 0, 72, 0, 77, 0, 72, 0, 81, 0, 79, 0, 77, 0, 72, 0, 72, 0, 76, 0, 79, 0, 76, 0, 84, 0, 83, 0, 79, 0, 76, 0, 74, 0, 79, 0, 83, 0, 79, 0, 86, 0, 84, 0, 83, 0, 79, 0] }
};
let wanted = null, mode = null, step = 0, nextT = 0, timer = null, loop = 0;
function schedule() {
  if (!ac || !mode) return; const s = SONG[mode], dt = 60 / s.bpm / 4;
  if (nextT < ac.currentTime - .2) nextT = ac.currentTime + .05;
  while (nextT < ac.currentTime + .15) {
    const t = nextT, i = step % 64, bar = i >> 4, b = i & 15, ch = s.ch[bar];
    if (mode === 'lobby') {
      if (b % 4 === 0) osc(bgmBus, N(ch[0] - 12 + (b === 8 ? 12 : 0)), t, dt * 3, 'triangle', .16);
      if (b % 2 === 0) osc(bgmBus, N(ch[(b >> 1) % 3] + 12), t, dt * 1.6, 'triangle', .045);
      if (b === 0 || b === 8 || b === 10) kick(bgmBus, t, .28); if (b === 4 || b === 12) snare(bgmBus, t, .06); if (b % 2) hat(bgmBus, t, .025);
      if (s.lead[i] && loop % 2) osc(bgmBus, N(s.lead[i]), t, dt * 1.8, 'square', .03);
    } else {
      if (b % 2 === 0) osc(bgmBus, N(ch[0] - 12 + (b % 4 ? 12 : 0)), t, dt * 1.5, 'sawtooth', .07);
      if (b % 4 === 0) kick(bgmBus, t, .35); if (b === 4 || b === 12) snare(bgmBus, t, .08); hat(bgmBus, t, b % 2 ? .02 : .035);
      if (b === 0) ch.forEach(n => osc(bgmBus, N(n + 12), t, dt * 8, 'square', .016));
      if (s.lead[i]) osc(bgmBus, N(s.lead[i]), t, dt * 1.4, 'square', loop % 2 ? .028 : .018);
    }
    nextT += dt; step++; if (step % 64 === 0) loop++;
  }
}
function bgm(m) {
  if (!A.music) m = null;
  if (m === mode) return; mode = m;
  if (!m) { if (bgmBus) bgmBus.gain.setTargetAtTime(0, ac.currentTime, .15); return; }
  if (!ctx()) return;
  step = 0; loop = 0; nextT = ac.currentTime + .08;
  bgmBus.gain.cancelScheduledValues(ac.currentTime); bgmBus.gain.setTargetAtTime(SONG[m].vol, ac.currentTime, .3);
  if (!timer) timer = setInterval(schedule, 30);
}
// 정답 공개·결과처럼 효과음이 중요한 순간엔 배경음악을 잠깐 줄임
function duck(sec = 2.2) { if (!ac || !mode || !bgmBus) return; const t = ac.currentTime, v = SONG[mode].vol; bgmBus.gain.cancelScheduledValues(t); bgmBus.gain.setTargetAtTime(v * .2, t, .05); bgmBus.gain.setTargetAtTime(v, t + sec, .4); }
function setSound(on) { A.sound = on; set('sound', on); }
function setMusic(on) { A.music = on; set('music', on); if (!on) bgm(null); else { ctx(); bgm(wanted); } }
// 브라우저 자동재생 제한: 첫 클릭 때 소리 장치를 켬
addEventListener('pointerdown', () => { if (ctx() && wanted && !mode) bgm(wanted); }, { passive: true });
window.AUD = { A, SFX, bgm: m => { wanted = m; if (ac) bgm(m); }, duck, setSound, setMusic };
})();
