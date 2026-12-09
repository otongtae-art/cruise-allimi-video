// 러너에서 새 자료화면을 원 출처 API 로 받아 kit 이 쓰는 모양으로 만든다(2026-12-09).
// 왜: Pexels·Pixabay 약관은 보정·자르기만 한 파일을 그대로 나눠 주는 것(Standalone)을 막는다.
//     그래서 받은 파일은 러너 안에서만 쓰고 공개되는 곳(저장소·공개 릴리스)에는 남기지 않는다.
//     기존 29개(Pexels)는 비공개 저장소 cruise-allimi-assets 릴리스의 tar 로 받는다 — 여기서는 그 밖의 새 클립만 받는다.
// 목록: cloud/stock-list.txt 한 줄 = "[출처:]<번호> <파일 이름>" (출처 생략 = pexels). 예: "pixabay:125678 tokyo-bay-night"
// 키: PEXELS_API_KEY, PIXABAY_API_KEY (Secrets). 키가 없는 출처의 클립은 건너뛴다(이미 tar 에 있으면 문제없음). 키 값은 찍지 않는다.
// 결과: sources/pexels/<이름>.mp4(8초) · sources/pexels-bg/<이름>.mp4(0.4초부터 4.2초) → 이어서 node kit/grade.mjs
// 사용: node cloud/fetch-stock.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const S = path.join(ROOT, "sources");

// 출처 어댑터: id → { url, width, height } (세로 1080 이상 중 가장 작은 것, 없으면 가장 큰 것)
const pickPortrait = (v) => {
  const p = v.filter((f) => f.url && f.width && f.height && f.height >= f.width);
  return p.filter((f) => f.width >= 1080).sort((a, b) => a.width - b.width)[0] || p.sort((a, b) => b.width - a.width)[0];
};
const ADAPTERS = {
  pexels: {
    key: "PEXELS_API_KEY",
    async find(id, key) {
      const r = await fetch(`https://api.pexels.com/videos/videos/${id}`, { headers: { Authorization: key } });
      if (!r.ok) throw new Error(`Pexels API ${r.status}`);
      return pickPortrait(((await r.json()).video_files || []).filter((f) => f.file_type === "video/mp4").map((f) => ({ url: f.link, width: f.width, height: f.height })));
    },
  },
  pixabay: {
    key: "PIXABAY_API_KEY",
    async find(id, key) {
      const r = await fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&id=${encodeURIComponent(id)}`);
      if (!r.ok) throw new Error(`Pixabay API ${r.status}`);
      const hit = (await r.json()).hits?.[0];
      if (!hit) throw new Error("Pixabay 결과 없음");
      return pickPortrait(Object.values(hit.videos || {}));
    },
  },
};

const list = fs.readFileSync(path.join(ROOT, "cloud", "stock-list.txt"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => {
  const [ref, name] = l.split(/\s+/);
  const [src, id] = ref.includes(":") ? ref.split(":") : ["pexels", ref];
  return { src, id, name };
});
const tmp = path.join(process.env.RUNNER_TEMP || path.join(ROOT, "out"), "stock-raw");
for (const d of ["pexels", "pexels-bg", "pexels-graded", "pexels-bg-graded"]) fs.mkdirSync(path.join(S, d), { recursive: true });
fs.mkdirSync(tmp, { recursive: true });

let bad = 0, got = 0, skipped = 0;
for (const { src, id, name } of list) {
  const file = `${name}.mp4`;
  const have = (d) => fs.existsSync(path.join(S, d, file));
  if ((have("pexels-graded") && have("pexels-bg-graded")) || (have("pexels") && have("pexels-bg"))) continue; // tar 나 이전 실행에서 이미 있음
  const a = ADAPTERS[src];
  if (!a) { bad++; console.error(`모르는 출처 ${src}: ${name}`); continue; }
  const key = process.env[a.key];
  if (!key) { skipped++; console.log(`건너뜀 ${name}(${src}) — ${a.key} 없음`); continue; }
  try {
    const f = await a.find(id, key);
    if (!f) throw new Error("세로 mp4 없음");
    const raw = path.join(tmp, file), out = path.join(S, "pexels", file), bg = path.join(S, "pexels-bg", file);
    const res = await fetch(f.url);
    if (!res.ok) throw new Error(`받기 ${res.status}`);
    fs.writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
    const t = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0", raw]).toString().trim();
    const hdr = /arib-std-b67|smpte2084/.test(t) ? "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv," : "";
    const vf = `${hdr}scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p`;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-t", "8", "-vf", vf, "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-movflags", "+faststart", out]);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "0.4", "-i", out, "-t", "4.2", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-movflags", "+faststart", bg]);
    fs.rmSync(raw);
    got++;
    console.log(`받음 ${name}(${src} ${f.width}×${f.height}${hdr ? ", HDR→SDR" : ""})`);
  } catch (e) { bad++; console.error(`실패 ${name}(${src}:${id}): ${e.message}`); }
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`자료화면: 새로 받음 ${got}, 키 없어 건너뜀 ${skipped}, 실패 ${bad}`);
if (bad) process.exit(1);
