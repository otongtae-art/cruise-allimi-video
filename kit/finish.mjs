// 마무리 도구(클로드 없이 도는 무료 로컬 도구만: FFmpeg, 있으면 earshot CLI)
//  - measureAudio: 소리 점수(ITU-R BS.1770 통합 음량 LUFS, 실제 최고점 dBTP, 음량 폭 LRA) — ffmpeg ebur128
//  - masterAudio: 최종 음량 맞춤(2회 측정 loudnorm, 목표 -14 LUFS: 유튜브·인스타 재생 음량. 최고점은 -1.5 dBTP 로
//    맞춰 AAC 압축 뒤에도 -1 dBTP 아래에 머물게 한다 — 첫 시험에서 -1.0 으로 맞추니 압축 뒤 -0.9 가 나왔다)
//  - contactSheet: 장면마다 한 장씩 뽑아 한 장짜리 장면표(jpg)로
//  - earshotMeasure: earshot CLI 가 깔려 있으면 같은 숫자를 한 번 더 잰다(없으면 건너뜀, 필수 아님)
// 따로 쓰기: node kit/finish.mjs measure <영상> | sheet <영상> <manifest.json> <출력.jpg>
import { path as toolPath } from "./paths.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const TARGET = { I: -14, TP: -1.5, LRA: 11 };
export const EARSHOT = toolPath("EARSHOT"); // 없으면 소리 점수만 건너뜀

function ff(args) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`ffmpeg 실패: ${(r.stderr || "").slice(-400)}`);
  return r.stderr || "";
}

export function measureAudio(file) {
  const err = ff(["-i", file, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const tail = err.slice(err.lastIndexOf("Summary:"));
  const num = (re) => { const m = tail.match(re); return m ? +m[1] : null; };
  return { lufs: num(/I:\s+(-?[\d.]+) LUFS/), true_peak_dbtp: num(/Peak:\s+(-?[\d.]+) dBFS/), lra_lu: num(/LRA:\s+(-?[\d.]+) LU/) };
}

// 2회 측정 loudnorm: 1회째로 재고, 2회째에 그 값을 넣어 선형으로 맞춘다(소리 모양을 덜 건드림)
export function masterAudio(input, output, t = TARGET) {
  const first = ff(["-i", input, "-map", "0:a:0", "-af", `loudnorm=I=${t.I}:TP=${t.TP}:LRA=${t.LRA}:print_format=json`, "-f", "null", "-"]);
  const j = JSON.parse(first.slice(first.lastIndexOf("{"), first.lastIndexOf("}") + 1));
  const af = `loudnorm=I=${t.I}:TP=${t.TP}:LRA=${t.LRA}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
  ff(["-y", "-i", input, "-map", "0:a:0", "-af", af, "-ar", "48000", "-ac", "2", output]);
  return { measured: { lufs: +j.input_i, true_peak_dbtp: +j.input_tp, lra_lu: +j.input_lra }, mode: j.normalization_type };
}

// 장면표: 장면 가운데 시점마다 한 장 → 가로 N장 격자
export function contactSheet(video, beats, out, cols = 4) {
  const tmp = join(dirname(out), ".sheet");
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const shots = beats.map((b, i) => ({ t: +(b.start + Math.min(b.dur * 0.6, b.dur - 0.2)).toFixed(2), id: b.id, i }));
  shots.forEach((s) => ff(["-y", "-ss", String(s.t), "-i", video, "-frames:v", "1", "-vf", `scale=270:480,drawtext=text='${s.id} ${s.t}s':x=8:y=8:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.6`, join(tmp, `s${String(s.i).padStart(2, "0")}.png`)]));
  const rows = Math.ceil(shots.length / cols);
  ff(["-y", "-framerate", "1", "-i", join(tmp, "s%02d.png"), "-vf", `tile=${cols}x${rows}:padding=6:color=0x222222`, "-frames:v", "1", "-q:v", "3", out]);
  rmSync(tmp, { recursive: true, force: true });
  return out;
}

export function earshotMeasure(file) {
  if (!existsSync(EARSHOT)) return null;
  const r = spawnSync(EARSHOT, ["measure", file, "--json"], { encoding: "utf8", maxBuffer: 1 << 26, timeout: 180000 });
  if (r.status !== 0) return { error: (r.stderr || "").slice(-200) };
  try { return JSON.parse(r.stdout); } catch { return { raw: (r.stdout || "").slice(0, 400) }; }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, a, b, c] = process.argv.slice(2);
  if (cmd === "measure") console.log(JSON.stringify(measureAudio(a)));
  else if (cmd === "sheet") console.log(contactSheet(a, JSON.parse(readFileSync(b, "utf8")).beats, c));
  else if (cmd === "earshot") console.log(JSON.stringify(earshotMeasure(a), null, 1));
  else console.error("사용: node kit/finish.mjs measure <영상> | sheet <영상> <manifest.json> <출력.jpg> | earshot <파일>");
}
