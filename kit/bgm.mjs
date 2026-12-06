// 배경 음악 — 코드로 합성하는 오리지널(저작권 없음, 외부 음원·모델·인터넷 쓰지 않음)
// 잔잔한 패드(코드 4개 순환) + 부드러운 말렛 아르페지오 + 낮은 베이스. 편마다 씨앗(data.id)으로 조·순서가 조금 달라진다.
//   node kit/bgm.mjs <초> <출력.wav> [씨앗문자]
// 음량은 일부러 작게(최고점 -12 dBFS). 실제 크기와 목소리 아래로 내리는 것(덕킹)은 kit.mjs 의 <audio> 에서 한다.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SR = 48000;
const midi = (m) => 440 * 2 ** ((m - 69) / 12);
function rng(seed) { let x = seed >>> 0 || 1; return () => ((x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296); }
const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

function wavStereo(L, R, path, peakDb) {
  let peak = 0; for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = peak ? 10 ** (peakDb / 20) / peak : 1;
  const out = Buffer.alloc(44 + L.length * 4);
  out.write("RIFF", 0); out.writeUInt32LE(36 + L.length * 4, 4); out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(SR, 24);
  out.writeUInt32LE(SR * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write("data", 36); out.writeUInt32LE(L.length * 4, 40);
  for (let i = 0; i < L.length; i++) {
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g)) * 32767), 44 + i * 4);
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g)) * 32767), 46 + i * 4);
  }
  writeFileSync(path, out);
}

export function makeBgm(seconds, path, seedText = "cruiselog") {
  const r = rng(hash(seedText));
  const n = Math.ceil(seconds * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const root = [57, 58, 60, 62, 55][Math.floor(r() * 5)]; // A, Bb, C, D, G — 밝고 잔잔한 장조
  // I - V - vi - IV 또는 I - vi - IV - V (장조, 가볍게 maj7/add9)
  const progs = [[[0, 4, 7, 11], [7, 11, 14, 16], [9, 12, 16, 19], [5, 9, 12, 16]], [[0, 4, 7, 14], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]]];
  const prog = progs[Math.floor(r() * progs.length)];
  const bpm = 84, beat = 60 / bpm, bar = beat * 4;
  const add = (t0, dur, pan, fn) => {
    const a = Math.floor(t0 * SR), len = Math.min(n - a, Math.floor(dur * SR));
    const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
    for (let i = 0; i < len; i++) { const v = fn(i / SR, dur); L[a + i] += v * gl; R[a + i] += v * gr; }
  };
  // 패드: 사인 + 살짝 어긋난 사인(합창 느낌), 느린 오르내림
  const pad = (t0, dur, f, amp, pan) => add(t0, dur, pan, (t, d) => {
    const env = Math.min(1, t / 0.9) * Math.min(1, (d - t) / 0.9);
    return amp * env * (Math.sin(2 * Math.PI * f * t) + 0.6 * Math.sin(2 * Math.PI * f * 1.003 * t + 1.3) + 0.15 * Math.sin(4 * Math.PI * f * t));
  });
  // 말렛(마림바 비슷하게): 기음 + 4배 배음이 빨리 사라짐
  const mallet = (t0, f, amp, pan) => add(t0, 1.4, pan, (t) => amp * Math.min(1, t * 400) * (Math.exp(-t * 3.2) * Math.sin(2 * Math.PI * f * t) + 0.35 * Math.exp(-t * 18) * Math.sin(2 * Math.PI * f * 3.93 * t)));
  const bass = (t0, dur, f, amp) => add(t0, dur, 0, (t, d) => amp * Math.min(1, t / 0.05) * Math.exp(-t * 1.1) * Math.min(1, (d - t) / 0.2) * Math.sin(2 * Math.PI * f * t));

  const arp = [0, 1, 2, 3, 2, 1, 3, 2];
  for (let k = 0, t = 0; t < seconds; k++, t += bar) {
    const ch = prog[k % prog.length];
    // 넓게: 패드 음은 좌우 끝 가까이, 말렛은 좌우로 흩는다(목소리는 가운데 모노라 음악이 폭을 만든다)
    ch.forEach((iv, j) => pad(t, bar + 0.9, midi(root + iv - 12), 0.05, [-0.85, 0.85, -0.5, 0.5][j]));
    bass(t, bar, midi(root + ch[0] - 24), 0.16);
    arp.forEach((j, s) => { if (r() < 0.82) mallet(t + s * beat / 2, midi(root + ch[j] + (s > 4 ? 12 : 0)), 0.07, (r() * 2 - 1) * 0.8); });
  }
  // 짧은 잔향(좌우가 서로 다른 지연) — 공간감과 폭
  for (const [dl, dr, g] of [[0.113, 0.149, 0.24], [0.171, 0.207, 0.17]]) {
    const ol = Math.floor(dl * SR), or = Math.floor(dr * SR);
    for (let i = n - 1; i >= or; i--) { L[i] += R[i - ol] * g; R[i] += L[i - or] * g; }
  }
  for (let i = 0; i < n; i++) { const t = i / SR, tail = seconds - t; const e = Math.min(1, t / 0.6) * Math.min(1, tail / 1.5); L[i] *= e; R[i] *= e; }
  wavStereo(L, R, path, -12);
  return { path, seconds, root, bpm };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [sec, out, seed] = process.argv.slice(2);
  console.log(makeBgm(+sec, out, seed));
}
