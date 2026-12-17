// 최종 검사(video-gate, 대표 2026-12-16 "최종 테스트까지 진행해야 영상이 끝나는 거야"): 렌더가 끝난 판마다 돈다.
// 규칙·배치 검사는 대장이 만든 ~/.claude/skills/video-gate 와 같은 것(kit/videogate/rules.json · layout.js)을 쓴다.
//  ① 단어 중간 줄바꿈 ② 외톨이 마지막 줄 ③ 글자·카드 겹침 ④ 따로 놓인 요소 간격 18px 미만 ⑤ 안전 영역(가로 50~1030, 세로 120~1560)
//  ⑥ 금지 문구(화면 글자·대사·올릴 글) ⑦ 첫 1초 110px 이상 큰 글자 ⑧ 0~0.6초 움직임 ⑨ 첫 1초 소리 ⑩ 검은 화면 ⑪ LUFS -16~-9
// 0.6초 이상 이어지는 배치 문제만 FAIL(등장 중 잠깐 겹침 제외), 줄바꿈 문제는 한 번만 보여도 FAIL.
// 결과: out/vgate-<판>.json + out/vgate-<판>-sheet.jpg (12장 시트, 기록용). gate.mjs 19) 가 이 파일을 보고 FAIL 이면 보류.
// 사용: node kit/vgate.mjs <편 폴더> <판 이름> <mp4> [대사·글 파일(json 배열)]  (make.mjs 가 렌더 뒤에 부른다)
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const VG = JSON.parse(readFileSync(join(HERE, "videogate", "rules.json"), "utf8"));
const LAYOUT_JS = readFileSync(join(HERE, "videogate", "layout.js"), "utf8");
const CHROME = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));
const STEP = 0.2;

const tpl = (html) => {
  const m = html.match(/<template>([\s\S]*)<\/template>/);
  const inner = m ? m[1] : html;
  return {
    css: [...inner.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((x) => x[1]).join("\n"),
    js: [...inner.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((x) => x[1]).join("\n"),
    body: inner.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<script>[\s\S]*?<\/script>/g, ""),
  };
};
const strip = (h) => h.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

// ⑥ 금지 문구. texts = [{ where, text }]
export function bannedHits(texts) {
  const out = [];
  // 출처·사진 표기 금지(12-17)는 화면·썸네일·게시글 규칙 — 유튜브 설명은 출처와 사진 작가를 적는 자리라 뺀다
  const SRC = (r) => /위키미디어/.test(r.re);
  for (const { where, text } of texts) for (const r of VG.banned) if (!(SRC(r) && /youtube_description|유튜브 설명/.test(where || ""))) for (const m of String(text || "").matchAll(new RegExp(r.re, "g"))) {
    out.push({ check: "금지 문구", why: r.why, where, text: String(text).slice(Math.max(0, m.index - 15), m.index + m[0].length + 15).trim() });
  }
  return out;
}

// ①~⑤, ⑦(큰 글자): 완성 합성을 장면마다 펼쳐 0.2초마다 layout.js 로 잰다(kit/frames.mjs 와 같은 펼치기)
export function layoutCheck(ep) {
  if (!CHROME) return { skipped: "크롬 없음", fails: [], warns: [], maxFont1s: 0, screenText: "" };
  const index = readFileSync(join(ep, "index.html"), "utf8");
  const total = +index.match(/data-composition-id="main"[^>]*data-duration="([\d.]+)"/)[1];
  const hosts = [...index.matchAll(/<div id="([\w-]+)" data-composition-id="[\w-]+" data-composition-src="compositions\/([\w-]+)\.html" data-start="([\d.]+)" data-duration="([\d.]+)"[^>]*style="z-index:(\d+)"/g)]
    .map((m) => ({ id: m[1], file: m[2], start: +m[3], dur: +m[4], z: +m[5] }));
  const parts = hosts.map((h) => {
    const t = tpl(readFileSync(join(ep, "compositions", `${h.file}.html`), "utf8")), rid = `R-${h.id}`;
    return { ...h, css: t.css.replace(/#root\b/g, `#${rid}`), body: t.body.replace(/<div id="root"/, `<div id="${rid}"`).replace(/(<video[^>]*?)\ssrc="/g, '$1 data-src="'), js: `(function(){ ${t.js} })();` };
  });
  const indexCss = [...index.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((x) => x[1]).join("\n");
  const html = `<!doctype html><html><head><meta charset="utf-8"><base href="${pathToFileURL(ep).href}/">
<script src="assets/vendor/gsap.min.js"></script>
<style>${indexCss}
.host{position:absolute;left:0;top:0;width:1080px;height:1920px} #vg-out{display:none}
${parts.map((p) => p.css).join("\n")}</style></head><body>
${parts.map((p) => `<div id="H-${p.id}" class="host" style="z-index:${p.z}">${p.body}</div>`).join("\n")}
<pre id="vg-out">wait</pre>
<script>window.__timelines = {}; window.__gateNoSeek = true;</script>
${parts.map((p) => `<script>${p.js}</script>`).join("\n")}
<script>${LAYOUT_JS}</script>
<script>
const HOSTS = ${JSON.stringify(parts.map((p) => ({ id: p.id, start: p.start, dur: p.dur })))}, CFG = ${JSON.stringify(VG.layout)}, TOTAL = ${total}, STEP = ${STEP}, HOOK_S = ${VG.hook.within_s};
document.fonts.ready.then(() => {
  const clips = [...document.querySelectorAll(".host .clip[data-start]")].map((e) => ({ e, h: HOSTS.find((h) => e.closest("#H-" + h.id)), s: +e.dataset.start, d: +e.dataset.duration }));
  const hits = {}; let maxFont1s = 0;
  for (let t = 0; t < TOTAL - 0.05; t += STEP) {
    for (const h of HOSTS) { const loc = t - h.start, on = loc >= 0 && loc < h.dur; document.getElementById("H-" + h.id).style.display = on ? "" : "none"; if (on && window.__timelines[h.id]) window.__timelines[h.id].seek(Math.max(0, loc), false); }
    for (const c of clips) { const loc = t - c.h.start; c.e.style.display = loc >= c.s && loc < c.s + c.d ? "" : "none"; }
    const res = window.__gate(t, CFG);
    if (t <= HOOK_S) maxFont1s = Math.max(maxFont1s, res.maxFont);
    for (const f of res.fails) { const k = f.check + "|" + f.text; (hits[k] = hits[k] || { f, times: [] }).times.push(Math.round(t * 100) / 100); }
  }
  document.getElementById("vg-out").textContent = JSON.stringify({ hits: Object.values(hits), maxFont1s });
});
</script></body></html>`;
  mkdirSync(join(ep, "out"), { recursive: true });
  const page = join(ep, "out", ".vgate.html");
  writeFileSync(page, html);
  const dom = execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--allow-file-access-from-files", "--virtual-time-budget=180000", "--window-size=1080,1920", "--dump-dom", pathToFileURL(page).href], { maxBuffer: 1 << 28, timeout: 900000 }).toString();
  const m = dom.match(/<pre id="vg-out">([^<]*)<\/pre>/);
  let res;
  try { res = JSON.parse(m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')); } catch { return { error: "배치 검사 결과를 못 읽음", fails: [{ check: "검사", why: "배치 검사 결과를 못 읽음" }], warns: [], maxFont1s: 0 }; }
  const persist = Math.max(1, Math.round(VG.layout.persist_s / STEP)), fails = [], warns = [];
  for (const { f, times } of res.hits) {
    let run = 0, best = 0, prev = null;
    for (const tt of times) { run = prev !== null && Math.abs(tt - prev - STEP) < 0.011 ? run + 1 : 1; best = Math.max(best, run); prev = tt; }
    if (best >= (f.instant ? 1 : persist)) (f.level === "WARN" ? warns : fails).push({ ...f, at: times[0], times: `${times[0]}~${times[times.length - 1]}초` });
  }
  const screenText = [index, ...hosts.map((h) => readFileSync(join(ep, "compositions", `${h.file}.html`), "utf8"))].map(strip).join(" ");
  return { fails, warns, maxFont1s: res.maxFont1s, screenText };
}

// ⑧~⑪: 렌더 파일
const ff = (args) => spawnSync("ffmpeg", ["-hide_banner", ...args], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr || "";
export function fileCheck(mp4, total, sheet) {
  const fails = [];
  if (!existsSync(mp4)) return [{ check: "렌더", why: "mp4 없음" }];
  const pr = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", mp4]).toString());
  const v = pr.streams.filter((s) => s.codec_type === "video"), a = pr.streams.filter((s) => s.codec_type === "audio"), dur = +pr.format.duration;
  if (!v.length || v[0].width !== 1080 || v[0].height !== 1920) fails.push({ check: "렌더", why: "1080x1920 세로 영상이 아님" });
  if (!a.length) fails.push({ check: "소리", why: "소리 트랙 없음" });
  if (total && Math.abs(dur - total) > 0.5) fails.push({ check: "렌더", why: `길이 ${dur.toFixed(1)}초 ≠ 설계 ${total.toFixed(1)}초` });
  for (const m of ff(["-i", mp4, "-vf", "blackdetect=d=0.3:pix_th=0.08", "-an", "-f", "null", "-"]).matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)) fails.push({ check: "검은 화면", why: `${m[1]}~${m[2]}초 화면이 까맣게 비어 있음` });
  const ps = ff(["-ss", "0.05", "-i", mp4, "-ss", "0.6", "-i", mp4, "-frames:v", "1", "-filter_complex", "[0:v][1:v]psnr", "-f", "null", "-"]).match(/average:([\d.inf]+)/);
  if (ps && (ps[1] === "inf" || +ps[1] > VG.hook.static_psnr)) fails.push({ check: "후킹", why: "첫 0.6초 동안 화면이 거의 안 움직임(0초부터 움직여야 함)" });
  let lufs = null;
  if (a.length) {
    const l = [...ff(["-i", mp4, "-af", "ebur128", "-f", "null", "-"]).matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop();
    if (l) { lufs = +l[1]; const [lo, hi] = VG.audio.lufs; if (lufs < lo || lufs > hi) fails.push({ check: "소리", why: `전체 크기 ${lufs} LUFS (기준 ${lo}~${hi})` }); }
    const vmax = ff(["-t", "1", "-i", mp4, "-af", "volumedetect", "-vn", "-f", "null", "-"]).match(/max_volume: (-?[\d.]+) dB/);
    if (vmax && +vmax[1] < -30) fails.push({ check: "후킹", why: "첫 1초가 조용함(시작부터 소리가 나야 함)" });
  }
  if (sheet) ff(["-y", "-loglevel", "error", "-i", mp4, "-vf", `fps=${(12 / Math.max(dur, 1)).toFixed(4)},scale=270:-1,tile=6x2`, "-frames:v", "1", sheet]);
  return { fails, lufs, dur };
}

export function videoGate(ep, label, mp4, texts = []) {
  const L = layoutCheck(ep);
  const index = readFileSync(join(ep, "index.html"), "utf8");
  const total = +index.match(/data-composition-id="main"[^>]*data-duration="([\d.]+)"/)[1];
  const sheet = join(ep, "out", `vgate-${label}-sheet.jpg`);
  const F = mp4 ? fileCheck(mp4, total, sheet) : { fails: [] };
  const fails = [...bannedHits([{ where: "화면", text: L.screenText || "" }, ...texts]), ...(L.fails || []), ...(Array.isArray(F) ? F : F.fails)];
  // reels_v2(12-18 대표 승인 릴스 기획안 v2): 끝 5초 화면에 댓글 안내, 길이 인스타 ≤31초·유튜브 ≤62초. 자동 편 kit 이 v2 판으로 바뀔 때까지 WARN(그 뒤 FAIL 로)
  // 장면·브랜드는 compositions/*.html 에 있어 함께 본다(사진 작가 줄·끝 안내도 거기)
  const cdir = join(ep, "compositions"), allHtml = [index, ...(existsSync(cdir) ? readdirSync(cdir).filter((f) => f.endsWith(".html")).map((f) => readFileSync(join(cdir, f), "utf8")) : [])].join("\n");
  const R2 = VG.reels_v2, v2warns = [];
  if (R2) {
    const lim = R2.max_s[/reels$/.test(label) ? "ig" : "yt"];
    if (lim && total > lim) v2warns.push({ check: "길이(v2)", why: `${total}초 > ${lim}초(${/reels$/.test(label) ? "인스타" : "유튜브"})` });
    const at = allHtml.indexOf('id="brand-end"'), endTxt = at < 0 ? "" : allHtml.slice(allHtml.indexOf(">", at) + 1, at + 2500).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
    if (!new RegExp(R2.end_cta_re).test(endTxt)) v2warns.push({ check: "끝 안내(v2)", why: "마지막 5초 화면에 댓글 안내 글자가 없음", text: endTxt.replace(/\s+/g, " ").trim().slice(0, 60) });
  }
  // html_forbid(12-17 대장 rules.json): 릴스판 배경음악 트랙(인스타 음원을 게시 때 붙임), 화면 사진 작가 줄(credit)
  for (const r of VG.html_forbid || []) { if (/music|bgm/.test(r.re) && !/reels$/.test(label)) continue; const m = allHtml.match(new RegExp(r.re)); if (m) fails.push({ check: "금지 HTML", why: r.why, text: m[0].slice(0, 80) }); }
  if (!L.skipped && L.maxFont1s < VG.hook.min_font_px) fails.push({ check: "후킹", why: `첫 ${VG.hook.within_s}초 안에 ${VG.hook.min_font_px}px 이상 큰 글자(가격·숫자 훅)가 없음(가장 큰 글자 ${Math.round(L.maxFont1s)}px)` });
  const rep = { label, checked_at: new Date().toISOString(), rules: "kit/videogate/rules.json + layout.js (video-gate 스킬과 같음)", result: fails.length ? "FAIL" : "PASS", fails, warns: [...(L.warns || []), ...v2warns], skipped: L.skipped || null, lufs: F.lufs ?? null, max_font_1s: L.maxFont1s, sheet: existsSync(sheet) ? sheet : null };
  writeFileSync(join(ep, "out", `vgate-${label}.json`), JSON.stringify(rep, null, 1));
  return rep;
}

// 표지 검사(2026-12-17 대장 video-gate thumb.py 이식, 대표 "썸네일들도 다 중요한거 알지?"): out/cover-src/{reels-cover,thumb}.html 을 열어
//  금지 문구 · 줄바꿈·간격·겹침·가려짐(layout.js) · 안전 영역(릴스 표지 = 프로필 격자 3:4 안 여백 60px, 썸네일 = 가장자리 40px) · 썸네일 오른쪽 아래 재생시간 칸(x>1080, y>610) 비움 · 훅(가장 큰 글자 릴스 ≥160px, 썸네일 ≥130px)
export const COVER_SPECS = {
  "reels-cover": { W: 1080, H: 1920, safe: { x0: 60, x1: 1020, y0: 300, y1: 1620 }, hook: 160 },
  thumb: { W: 1280, H: 720, safe: { x0: 40, x1: 1240, y0: 40, y1: 680 }, hook: 130, avoid: [1080, 610] },
};
export function coverCheck(outDir) {
  const src = join(outDir, "cover-src"), fails = [], seen = {};
  if (!CHROME) return { result: "PASS", skipped: "크롬 없음", fails };
  for (const [name, sp] of Object.entries(COVER_SPECS)) {
    const f = join(src, `${name}.html`);
    if (!existsSync(f)) { fails.push({ check: "표지", why: "검사할 표지 HTML 없음", where: name }); continue; }
    const cfg = { ...VG.layout, W: sp.W, H: sp.H, safe: sp.safe };
    const probe = `<pre id="vg-out" style="display:none">wait</pre><script>window.__timelines = {}; window.__gateNoSeek = true;</script><script>${LAYOUT_JS}</script><script>
document.fonts.ready.then(() => setTimeout(() => { try {
  const res = window.__gate(0, ${JSON.stringify(cfg)});
  const avoid = ${JSON.stringify(sp.avoid || null)};
  const hit = avoid ? [...document.querySelectorAll("body *")].filter((e) => e.id !== "vg-out" && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).some((e) => { const r = e.getBoundingClientRect(); return r.right > avoid[0] && r.bottom > avoid[1]; }) : false;
  document.getElementById("vg-out").textContent = JSON.stringify({ fails: res.fails, maxFont: res.maxFont, hit, text: document.body.innerText.replace("wait", "") });
  } catch (err) { document.getElementById("vg-out").textContent = JSON.stringify({ error: String(err && err.stack || err) }); } }, 200));
</script></body>`;
    const page = join(src, `.check-${name}.html`);
    writeFileSync(page, readFileSync(f, "utf8").replace("</body>", probe));
    const dom = execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--allow-file-access-from-files", "--virtual-time-budget=5000", `--window-size=${sp.W},${sp.H}`, "--dump-dom", pathToFileURL(page).href], { maxBuffer: 1 << 26, timeout: 120000 }).toString();
    const m = dom.match(/<pre id="vg-out"[^>]*>([^<]*)<\/pre>/);
    let r; try { r = JSON.parse(m[1].replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')); } catch { fails.push({ check: "표지", why: "표지 검사 결과를 못 읽음", where: name }); continue; }
    if (r.error) { fails.push({ check: "표지", why: "표지 검사 오류: " + r.error.split("\n")[0], where: name }); continue; }
    seen[name] = { max_font: Math.round(r.maxFont), text: r.text.trim().slice(0, 300) };
    for (const x of bannedHits([{ where: name, text: r.text }])) fails.push(x);
    for (const x of r.fails) fails.push({ ...x, where: name });
    if (r.maxFont < sp.hook) fails.push({ check: "후킹", why: `표지 가장 큰 글자가 작음(${Math.round(r.maxFont)}px < ${sp.hook}px)`, where: name });
    if (r.hit) fails.push({ check: "재생시간 칸", why: "썸네일 오른쪽 아래 재생시간 칸에 글자가 있음", where: name });
  }
  // 시트: 릴스 표지 + 썸네일 나란히(사람이 볼 것)
  const cv = join(outDir, "covers"), sheet = join(outDir, "vgate-covers-sheet.jpg");
  if (existsSync(join(cv, "reels-cover.jpg")) && existsSync(join(cv, "thumb.jpg"))) spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", join(cv, "reels-cover.jpg"), "-i", join(cv, "thumb.jpg"), "-filter_complex", "[0]scale=-1:960[a];[1]scale=960:-1,pad=960:960:0:(oh-ih)/2:color=0x111111[b];[a][b]hstack", sheet]);
  const rep = { label: "covers", checked_at: new Date().toISOString(), rules: "kit/videogate (video-gate thumb.py 와 같은 기준)", result: fails.length ? "FAIL" : "PASS", fails, seen, sheet: existsSync(sheet) ? sheet : null };
  writeFileSync(join(outDir, "vgate-covers.json"), JSON.stringify(rep, null, 1));
  return rep;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ep, label = "main", mp4, textFile] = process.argv.slice(2);
  if (label === "covers") { const r = coverCheck(join(resolve(ep), "out")); console.log(`== cover-gate: ${r.result} (FAIL ${r.fails.length})`); for (const x of r.fails) console.log(" FAIL", x.where, x.check, "-", x.why, "|", x.text || ""); process.exit(r.fails.length ? 1 : 0); }
  if (!ep) { console.error("사용: node kit/vgate.mjs <편 폴더> <판 이름> <mp4> [대사·글 json]"); process.exit(2); }
  const texts = textFile ? JSON.parse(readFileSync(textFile, "utf8")) : [];
  const r = videoGate(resolve(ep), label, mp4 ? resolve(mp4) : null, texts);
  console.log(`== video-gate(${label}): ${r.result}  (FAIL ${r.fails.length} · WARN ${r.warns.length})${r.skipped ? " — " + r.skipped : ""}`);
  for (const x of r.fails) console.log(" FAIL", x.check, "-", x.why, "|", x.text || "", x.times || "");
  for (const x of r.warns) console.log(" WARN", x.check, "-", x.why, "|", x.text || "", x.times || "");
  process.exit(r.fails.length ? 1 : 0);
}
