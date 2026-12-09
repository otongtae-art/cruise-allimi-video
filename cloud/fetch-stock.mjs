// 러너에서 자료화면을 Pexels 에서 직접 받아 kit 이 쓰는 모양으로 만든다(2026-12-09).
// 왜: Pexels 약관(Terms of Service)은 보정·자르기만 한 파일을 그대로 나눠 주는 것("Standalone")을 막는다.
//     그래서 보정본 묶음을 공개 릴리스에 두지 않고, 실행할 때마다 Pexels API 로 원본을 받아 러너 안에서만 만든다.
// 사용: PEXELS_API_KEY=… node cloud/fetch-stock.mjs   → sources/pexels(8초) · sources/pexels-bg(0.4초부터 4.2초) → node kit/grade.mjs
// 목록: cloud/stock-list.txt ("<Pexels 번호> <파일 이름>"). 키 값은 찍지 않는다.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEY = process.env.PEXELS_API_KEY;
if (!KEY) { console.error("PEXELS_API_KEY 가 없어요(저장소 Secrets)"); process.exit(1); }
const S = path.join(ROOT, "sources");
for (const d of ["pexels", "pexels-bg"]) fs.mkdirSync(path.join(S, d), { recursive: true });
const list = fs.readFileSync(path.join(ROOT, "cloud", "stock-list.txt"), "utf8").split("\n").map((l) => l.trim().split(/\s+/)).filter((x) => x.length === 2);
const tmp = path.join(process.env.RUNNER_TEMP || path.join(ROOT, "out"), "pexels-raw");
fs.mkdirSync(tmp, { recursive: true });

// 세로 1080×1920 이상 중 가장 작은 파일(없으면 가장 큰 것)
function pick(files) {
  const v = files.filter((f) => f.file_type === "video/mp4" && f.width && f.height && f.height >= f.width);
  const ok = v.filter((f) => f.width >= 1080).sort((a, b) => a.width - b.width);
  return ok[0] || v.sort((a, b) => b.width - a.width)[0];
}

let bad = 0;
for (const [id, name] of list) {
  const out = path.join(S, "pexels", `${name}.mp4`), bg = path.join(S, "pexels-bg", `${name}.mp4`);
  if (fs.existsSync(out) && fs.existsSync(bg)) continue;
  try {
    const r = await fetch(`https://api.pexels.com/videos/videos/${id}`, { headers: { Authorization: KEY } });
    if (!r.ok) throw new Error(`API ${r.status}`);
    const f = pick((await r.json()).video_files || []);
    if (!f) throw new Error("세로 mp4 없음");
    const raw = path.join(tmp, `${name}.mp4`);
    fs.writeFileSync(raw, Buffer.from(await (await fetch(f.link)).arrayBuffer()));
    const t = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0", raw]).toString().trim();
    const hdr = /arib-std-b67|smpte2084/.test(t) ? "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv," : "";
    const vf = `${hdr}scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p`;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-t", "8", "-vf", vf, "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-movflags", "+faststart", out]);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "0.4", "-i", out, "-t", "4.2", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-movflags", "+faststart", bg]);
    fs.rmSync(raw);
    console.log(`받음 ${name} (${f.width}×${f.height}${hdr ? ", HDR→SDR" : ""})`);
  } catch (e) { bad++; console.error(`실패 ${name}(${id}): ${e.message}`); }
}
fs.rmSync(tmp, { recursive: true, force: true });
if (bad) process.exit(1);
