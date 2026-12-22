// 견본용 목소리(대표 목소리 복제, kit/voice.py) — 12-21 대표 "tts가 자연스럽지 않고" 고침
//  · 빠르기 후처리는 1.00~1.05 로만(예전 1.33배 atempo 가 로봇처럼 들린 원인). 말 속도는 대본 글자 수로 맞춘다
//  · 줄마다 여러 번(기본 3번) 뽑아 가장 자연스러운 것을 고른다:
//      받아 적기 통과(같음 ≥ 0.88, 숫자 틀림 없음)가 먼저, 그다음 점수 = 같음 + 0.4×실제 소리 같음(earshot realness p_real)
//      − 0.5×끝 잘림(마지막 0.06초가 전체보다 8dB 안쪽으로 크면 억양이 잘린 것) − 0.8×길이 튐(여러 번 뽑은 길이의 가운데값과 차이 비율)
//    통과한 판이 없으면 3번 더 뽑는다(최대 3바퀴)
//  · 줄 사이 숨 간격은 문장 끝 모양(? ! . ,)에 따라 다르게 + 줄마다 조금씩 흔들기(0.12~0.42초)
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, copyFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { toSpeech, normalizeKo } from "./konum.mjs";
import { path as toolPath } from "./paths.mjs";

const KIT = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(KIT, "..");
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26, ...opt });
export const probe = (f) => +parseFloat(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString()).toFixed(3);
const lev = (a, b) => { const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n); let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; };
const sim = (a, b) => { const x = normalizeKo(a), y = normalizeKo(b); return 1 - lev(x, y) / Math.max(1, x.length, y.length); };
const numsOf = (t) => new Set((String(t).match(/\d[\d,]*/g) || []).map((m) => String(+m.replace(/,/g, ""))));
const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

// 12-21 대표 "너무 느린 것 같은데": 빠르게는 ① 합성 단계(CosyVoice speed = 멜 길이 줄이기, 음높이 그대로) ② 프롬프트(대표 녹음)를 조금 빠르게 줘서 빠른 말투로 뽑기
//   ③ 그래도 모자라면 다듬을 때 rubberband(음질 좋은 늘이기)로 1.1배 안쪽만. atempo 로 세게 돌리지 않는다
export const SPEED_MIN = 1.0, SPEED_MAX = 1.1;
// 12-21 대표 "반값노트 tts가 더 좋다": 반값노트식 테이프 배속(tape) — 무음 제거(앞뒤 + 줄 안의 긴 쉼은 0.08초만 남김) 뒤 asetrate 로 속도·음높이를 같이 올림
const TAPE_AF = (tape) => ["aresample=44100", "silenceremove=start_periods=1:start_silence=0.01:start_threshold=-38dB:stop_periods=-1:stop_duration=0.12:stop_threshold=-38dB:stop_silence=0.08",
  "areverse", "silenceremove=start_periods=1:start_silence=0.01:start_threshold=-38dB", "areverse", `asetrate=${Math.round(44100 * tape)}`, "aresample=44100"];
export const AF = (sp, tape = 1) => [...(tape !== 1 ? TAPE_AF(tape) : []), "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03", "areverse", "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12", "areverse",
  ...(sp !== 1 ? [`rubberband=tempo=${sp}:formant=preserved:pitchq=quality:transients=smooth`] : []), "highpass=f=80", "equalizer=f=1800:t=q:w=0.9:g=-2", "equalizer=f=6000:t=q:w=1.4:g=-2", "loudnorm=I=-16:TP=-1.5:LRA=11"].join(",");

// 끝 잘림: 합성 원본(다듬기 전, 뒤 무음 그대로)의 마지막 0.06초 RMS 가 전체 RMS 보다 8dB 안쪽이면 말끝이 뚝 끊긴 것(정상이면 말이 끝나고 조용해짐)
function abruptEnd(f) {
  const d = probe(f);
  const read = (extra) => { const r = ffErr(["-hide_banner", "-nostats", ...extra, "-af", "astats", "-f", "null", "-"]); const v = [...r.matchAll(/RMS level dB: (-?[\d.]+|-inf)/g)].map((x) => x[1]).at(-1); return v === "-inf" || v == null ? -120 : +v; };
  const all = read(["-i", f]), tail = read(["-ss", String(Math.max(0, d - 0.06)), "-i", f]);
  return { abrupt: tail > all - 8, tailDb: +(tail - all).toFixed(1) };
}
// ffmpeg 는 astats 를 stderr 로 낸다
function ffErr(args) { const r = spawnSync("ffmpeg", args, { encoding: "utf8" }); return String(r.stderr || ""); }

// 숨 간격: 물음표·느낌표 뒤는 길게, 쉼표 뒤는 짧게, 줄마다 ±0.04초 흔들기
export function breathGap(say, id, g = {}) {
  const end = String(say).trim().slice(-1), k = g.scale ?? 1;
  const base = (end === "?" ? 0.34 : end === "!" ? 0.3 : end === "," ? 0.16 : 0.24) * k;
  const j = ((hash(id + say) % 81) - 40) / 1000 * k;
  return +Math.min(g.max ?? 0.42, Math.max(g.min ?? 0.12, base + j)).toFixed(3);
}

// lines: [{id, say, tts?}], tag: {id:"tag", say}
export function makeVoice({ EP, lines, tag, glossary = [], speed = 1.0, synthSpeed = 1.0, promptTempo = 1.0, instruct = "", ref = "", tape = 1.0, takes = 3, log = console.log, VOICE_DIR = process.env.CRUISE_VOICE_DIR || join(ROOT, "sources/voice") }) {
  const COSY_PY = toolPath("COSY_PY");
  speed = Math.min(SPEED_MAX, Math.max(SPEED_MIN, speed)); synthSpeed = Math.min(1.4, Math.max(0.85, synthSpeed)); promptTempo = Math.min(1.3, Math.max(1.0, promptTempo));
  const key = `${synthSpeed}/${promptTempo}/${instruct ? hash(instruct) : "zs"}/${ref ? ref.split(/[\\/]/).pop() : "prompt"}/${tape}`; // 합성 조건만(다듬기 빠르기가 바뀌면 고른 판을 다시 다듬기만 함)
  const all = [...lines, ...(tag ? [tag] : [])];
  const text = Object.fromEntries(all.map((l) => [l.id, toSpeech(l.tts || l.say)]));
  mkdirSync(join(EP, "assets/vo"), { recursive: true }); mkdirSync(join(EP, "assets/vo-raw"), { recursive: true }); mkdirSync(join(EP, "assets/vo-takes"), { recursive: true }); mkdirSync(join(EP, "out"), { recursive: true });
  const repF = join(EP, "vo-report.json");
  const rep = existsSync(repF) ? JSON.parse(readFileSync(repF, "utf8")) : {};
  const gloss = [...new Set([...glossary, "크루즈알리미", "알리미"])].map(toSpeech).join(", ");
  for (const id of all.map((l) => l.id)) if (rep[id]?.v === 4 && rep[id]?.key === key && rep[id]?.tts === text[id] && rep[id]?.pass && rep[id]?.speed !== speed && existsSync(join(EP, "assets/vo-raw", `${rep[id].picked}.wav`))) { run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(EP, "assets/vo-raw", `${rep[id].picked}.wav`), "-af", AF(speed, tape), "-ar", "48000", "-ac", "1", join(EP, "assets/vo", `${id}.wav`)]); rep[id].speed = speed; }
  let todo = all.map((l) => l.id).filter((id) => !(rep[id]?.v === 4 && rep[id]?.tts === text[id] && rep[id]?.key === key && rep[id]?.pass && existsSync(join(EP, "assets/vo", `${id}.wav`))));
  // 빠른 프롬프트: 대표 녹음을 rubberband 로 promptTempo 배(같은 대본) — 모델이 그 빠르기로 말하게
  let promptWav = ref ? (existsSync(ref) ? ref : join(VOICE_DIR, ref)) : join(VOICE_DIR, "prompt.wav");
  if (promptTempo > 1) { promptWav = join(EP, "assets", `prompt-x${promptTempo}.wav`); if (!existsSync(promptWav)) run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(VOICE_DIR, "prompt.wav"), "-af", `rubberband=tempo=${promptTempo}:formant=preserved:pitchq=quality`, "-ar", "16000", "-ac", "1", promptWav]); }
  const pool = {}; // id → [{file, ...점수}]
  for (let round = 0; round < 3 && todo.length; round++) {
    const ids = todo.flatMap((id) => Array.from({ length: takes }, (_, k) => `${id}~${round * takes + k + 1}`));
    log(`목소리 ${todo.length}줄 × ${takes}번 뽑기 (${round + 1}바퀴)`);
    writeFileSync(join(EP, "vo-script.json"), JSON.stringify(Object.fromEntries(ids.map((x) => [x, text[x.split("~")[0]]])), null, 1));
    run(COSY_PY, [join(KIT, "voice.py"), EP, promptWav, join(VOICE_DIR, "prompt.txt"), ids.join(",")], { env: { ...process.env, CRUISE_VO_SPEED: String(synthSpeed), CRUISE_VO_INSTRUCT: instruct } });
    const files = [];
    for (const x of ids) {
      const raw = join(EP, "assets/vo-raw", `${x}.wav`), pol = join(EP, "assets/vo-takes", `${x}.wav`);
      renameSync(join(EP, "assets/vo", `${x}.wav`), raw);
      run("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-af", AF(speed, tape), "-ar", "48000", "-ac", "1", pol]);
      files.push(pol);
    }
    run(COSY_PY, [join(KIT, "stt.py"), process.env.CRUISE_STT_MODEL || "large-v3", join(EP, "out/stt.json"), ...files], { env: { ...process.env, CRUISE_STT_PROMPT: gloss } });
    const heard = JSON.parse(readFileSync(join(EP, "out/stt.json"), "utf8"));
    let real = {};
    try {
      const j = JSON.parse(String(run(process.env.EARSHOT_BIN || join(ROOT, "..", "ai/earshot-venv/Scripts/earshot.exe"), ["realness", "--json", ...files])));
      for (const r of j.files || []) real[resolve(r.path)] = r.p_real;
    } catch (e) { if (process.env.CRUISE_REQUIRE_EARSHOT === "1") throw new Error("earshot realness 실패(클라우드는 기준을 낮추지 않음 — 실제 소리 점수 없이 고르지 않음): " + e.message); log("earshot realness 못 씀 — 실제 소리 점수 없이 고름"); }
    for (const [i, x] of ids.entries()) {
      const id = x.split("~")[0], say = all.find((l) => l.id === id).say, h = heard[files[i]] || "";
      const s = sim(say, h), sayK = normalizeKo(say), want = numsOf(say), wrong = [...numsOf(h)].filter((v) => !want.has(v) && !sayK.includes(normalizeKo(v)));
      const end = abruptEnd(join(EP, "assets/vo-raw", `${x}.wav`));
      (pool[id] ||= []).push({ take: x, file: files[i], heard: h, similarity: +s.toFixed(3), wrong_numbers: wrong, pass: s >= 0.88 && !wrong.length, p_real: real[resolve(files[i])] ?? null, abrupt: end.abrupt, tail_db: end.tailDb, dur: probe(files[i]) });
    }
    const next = [];
    for (const id of todo) {
      const P = pool[id], med = P.map((p) => p.dur).sort((a, b) => a - b)[Math.floor(P.length / 2)];
      for (const p of P) { p.score = +(p.similarity + 0.4 * (p.p_real ?? 0.5) - 0.5 * (p.abrupt ? 1 : 0) - 0.8 * (Math.abs(p.dur - med) / med)).toFixed(3); }
      const ok = P.filter((p) => p.pass && !p.abrupt).sort((a, b) => b.score - a.score);
      const best = ok[0] || (round === 2 ? P.filter((p) => p.pass).sort((a, b) => b.score - a.score)[0] : null);
      if (!best) { next.push(id); continue; }
      copyFileSync(best.file, join(EP, "assets/vo", `${id}.wav`));
      rep[id] = { v: 4, say: all.find((l) => l.id === id).say, tts: text[id], key, speed, synthSpeed, promptTempo, instruct, ref, tape, pass: true, picked: best.take, heard: best.heard, similarity: best.similarity, p_real: best.p_real, abrupt: best.abrupt, tail_db: best.tail_db, takes: P.map(({ file, ...r }) => r) };
    }
    log(`고름: ${todo.filter((id) => !next.includes(id)).map((id) => `${id}=${rep[id].picked.split("~")[1]}(${rep[id].similarity}/${rep[id].p_real})`).join(" ")}${next.length ? ` — 다시: ${next.join(",")}` : ""}`);
    todo = next;
  }
  writeFileSync(repF, JSON.stringify(rep, null, 1));
  if (todo.length) throw new Error("받아 적기·말끝 검사 통과한 판이 없음: " + todo.join(","));
  return rep;
}

// 고른 판을 다른 다듬기 빠르기로 다시 만든다(합성 다시 안 함) — 말 속도 맞추기용, 1.00~1.10 안
export function repolish(EP, tempo) {
  tempo = Math.min(SPEED_MAX, Math.max(SPEED_MIN, +tempo.toFixed(3)));
  const repF = join(EP, "vo-report.json"), rep = JSON.parse(readFileSync(repF, "utf8"));
  for (const [id, r] of Object.entries(rep)) {
    if (!r?.picked) continue;
    run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(EP, "assets/vo-raw", `${r.picked}.wav`), "-af", AF(tempo, r.tape ?? 1), "-ar", "48000", "-ac", "1", join(EP, "assets/vo", `${id}.wav`)]);
    r.speed = tempo;
  }
  writeFileSync(repF, JSON.stringify(rep, null, 1));
  return tempo;
}
