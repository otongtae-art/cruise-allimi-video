// 자료화면 색 맞추기(2026-12-05 대장 A-4): 5편이 같은 색으로 보이게 미리 한 번 보정해 둔다(렌더 때 CSS 필터를 쓰지 않음 → 매번 같은 화면)
//  · 어두운 화면은 밝게: 평균 밝기(YAVG)가 TARGET 보다 낮으면 감마로 끌어올림(최대 1.7배)
//  · 공통 색: 그림자는 남청(브랜드 #0D3B4E 쪽), 밝은 곳은 살짝 노랑(브랜드 #ffe14d 쪽), 채도·대비 조금
// 결과: sources/pexels-graded/(원본 길이, 훅 장면용) · sources/pexels-bg-graded/(4.2초 배경 조각) · sources/pexels-graded/grade.json
// 사용: node kit/grade.mjs [--force]   (cruise 폴더에서). 새 자료화면을 넣으면 다시 돌린다(이미 있는 파일은 건너뜀)
import { execFileSync } from "child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = join(ROOT, "sources");
const TARGET = 112; // 0~255. 위에 반투명 그늘·판이 얹히므로 조금 밝게 둔다
const LOOK = "colorbalance=rs=-0.05:gs=0.0:bs=0.06:rm=-0.02:bm=0.02:rh=0.05:gh=0.035:bh=-0.05,eq=saturation=1.08:contrast=1.04";
const force = process.argv.includes("--force");

function yavg(f) {
  const out = execFileSync("ffmpeg", ["-v", "error", "-i", f, "-vf", "fps=2,scale=270:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"], { maxBuffer: 1 << 26 }).toString();
  const v = [...out.matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1]);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 128;
}
function filt(y) {
  const g = y < TARGET ? Math.min(1.7, Math.log(y / 255) / Math.log(TARGET / 255)) : 1;
  return { g: +g.toFixed(3), vf: `${g > 1.01 ? `eq=gamma=${g.toFixed(3)},` : ""}${LOOK},format=yuv420p` };
}
function enc(src, dst, vf) {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-vf", vf, "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-movflags", "+faststart", dst]);
}

mkdirSync(join(S, "pexels-graded"), { recursive: true });
mkdirSync(join(S, "pexels-bg-graded"), { recursive: true });
const log = {};
for (const name of readdirSync(join(S, "pexels")).filter((f) => f.endsWith(".mp4"))) {
  const src = join(S, "pexels", name), y0 = yavg(src), { g, vf } = filt(y0);
  const full = join(S, "pexels-graded", name), lite = join(S, "pexels-bg", name), liteOut = join(S, "pexels-bg-graded", name);
  if (force || !existsSync(full)) enc(src, full, vf);
  if (existsSync(lite) && (force || !existsSync(liteOut))) enc(lite, liteOut, vf);
  log[name] = { yavg_before: +y0.toFixed(1), gamma: g, yavg_after: +yavg(existsSync(liteOut) ? liteOut : full).toFixed(1) };
  console.log(name, JSON.stringify(log[name]));
}
writeFileSync(join(S, "pexels-graded", "grade.json"), JSON.stringify({ made: new Date().toISOString().slice(0, 10), target_yavg: TARGET, look: LOOK, clips: log }, null, 1));
