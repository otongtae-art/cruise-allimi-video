// 12-21 품질 기획 견본(영상_품질기획_2026-12-21.md): A 머리말 고정형 · B 지도 뱃길형 · C 큰 가격 카드형
//   node kit/q3.mjs <spec.json> <편 폴더 이름> [--no-voice] [--no-render]
// 원칙(기획 1번 표): 0.0초에 제목 글자+띵+첫 낱말 / 문장 1개 = 화면 1개(컷은 문장 끝) / 같은 그림 2.7초 이하(지도처럼 계속 움직이는 화면 제외)
//   / 말 사이 0.15초(0.3초 이하) / 자막 한 줄 6~12자·자리 고정·강조 색 1개 / 가격은 자막과 따로 큰 숫자 / 40~55% 지점 "그런데" 1번
//   / 4초 안에 "○○은 끝에" 예고 → 끝에서 답 / 끝은 고르기 질문 + "일정 전부는 댓글에 '크루즈'" + 꼬리표
// 화면 표시 규칙(검사 kit/qcheck.mjs 가 읽음): 문장 표지 .clip.sent[data-role] · 그림 컷 .clip.cut[data-img][data-moving] · 자막 .clip.sub · 카드 [data-card]
import { path as toolPath } from "./paths.mjs";
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, renameSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { toSpeech, normalizeKo } from "./konum.mjs";
import { TAG, TAG_SAY, endtagHtml, endtagTw, endtagCues } from "./endtag.mjs";
import { sfx, credits } from "./sfxbank.mjs";
import { planFx, fxCheck } from "./reelfx.mjs";
import { mapSvg } from "./q3map.mjs";
import { photoOf } from "./photos.mjs";

const KIT = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(KIT, "..");
const COSY_PY = toolPath("COSY_PY"), HF = toolPath("HF_BIN");
const VOICE_DIR = process.env.CRUISE_VOICE_DIR || join(ROOT, "sources/voice");
const [specPath, epName] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const flag = (f) => process.argv.includes(f);
const S = JSON.parse(readFileSync(specPath, "utf8"));
const EP = join(ROOT, "episodes", epName);
mkdirSync(join(EP, "assets/vo"), { recursive: true }); mkdirSync(join(EP, "assets/img"), { recursive: true }); mkdirSync(join(EP, "assets/fonts"), { recursive: true }); mkdirSync(join(EP, "out"), { recursive: true });
const log = (...a) => console.log(`[q3 ${new Date().toTimeString().slice(0, 8)}]`, ...a);
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26, ...opt });
const probe = (f) => +parseFloat(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString()).toFixed(3);
const GAP = 0.15, TARGET_RATE = 6.8; // 기획: 말 사이 0.3초 이하, 초당 6.5~7.5자

// ── 글꼴(9종 후보 중 세 편 같은 조합: 제목·숫자 Black Han Sans, 자막 Pretendard) ──
for (const f of ["BlackHanSans-Regular.ttf", "PretendardVariable.ttf"]) copyFileSync(join(KIT, "fonts", f), join(EP, "assets/fonts", f));
copyFileSync(join(ROOT, "episodes/ref-sample-bellissima-v3/assets/gsap.min.js"), join(EP, "assets/gsap.min.js"));

// ── 1. 목소리(대표 목소리 복제, kit/voice.py) + 받아 적기 대조 ──
const lines = S.lines;
const voScript = Object.fromEntries([...lines.map((l) => [l.id, toSpeech(l.tts || l.say)]), ["tag", toSpeech(TAG_SAY)]]);
writeFileSync(join(EP, "vo-script.json"), JSON.stringify(voScript, null, 1));
let speedNow = S.speed || 1.15;
const AF = (sp) => ["silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02", "areverse", "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06", "areverse",
  `atempo=${sp}`, "highpass=f=80", "equalizer=f=1800:t=q:w=0.9:g=-3", "equalizer=f=6000:t=q:w=1.4:g=-3", "loudnorm=I=-16:TP=-1.5:LRA=11"].join(",");
const polish = (ids) => { for (const id of ids) { const raw = join(EP, "assets/vo-raw", `${id}.wav`); if (existsSync(raw)) run("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-af", AF(id === "tag" ? 1.35 : speedNow), "-ar", "48000", "-ac", "1", join(EP, "assets/vo", `${id}.wav`)]); } };
const lev = (a, b) => { const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n); let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; };
const sim = (a, b) => { const x = normalizeKo(a), y = normalizeKo(b); return 1 - lev(x, y) / Math.max(1, x.length, y.length); };
const numsOf = (t) => new Set((String(t).match(/\d[\d,]*/g) || []).map((m) => String(+m.replace(/,/g, ""))));
const voRep = existsSync(join(EP, "vo-report.json")) ? JSON.parse(readFileSync(join(EP, "vo-report.json"), "utf8")) : {};
if (voRep._speed) speedNow = voRep._speed; // 지난번에 맞춘 빠르기(다시 만든 줄도 같은 빠르기로 다듬게)
if (!flag("--no-voice")) {
  mkdirSync(join(EP, "assets/vo-raw"), { recursive: true });
  let todo = Object.keys(voScript).filter((id) => id !== "_speed").filter((id) => !(voRep[id]?.tts === voScript[id] && voRep[id]?.pass && existsSync(join(EP, "assets/vo-raw", `${id}.wav`))));
  const gloss = [...new Set([...(S.glossary || []), "크루즈알리미", "알리미"])].map(toSpeech).join(", ");
  for (let k = 0; k < 3 && todo.length; k++) {
    log(`목소리 합성 ${todo.length}줄 (${k + 1}번째)`);
    run(COSY_PY, [join(KIT, "voice.py"), EP, join(VOICE_DIR, "prompt.wav"), join(VOICE_DIR, "prompt.txt"), todo.join(",")], { env: { ...process.env } });
    for (const id of todo) renameSync(join(EP, "assets/vo", `${id}.wav`), join(EP, "assets/vo-raw", `${id}.wav`));
    polish(todo);
    const out = join(EP, "out/stt.json");
    run(COSY_PY, [join(KIT, "stt.py"), process.env.CRUISE_STT_MODEL || "large-v3", out, ...todo.map((id) => join(EP, "assets/vo", `${id}.wav`))], { env: { ...process.env, CRUISE_STT_PROMPT: gloss } });
    const heard = JSON.parse(readFileSync(out, "utf8"));
    const fail = [];
    for (const id of todo) {
      const say = id === "tag" ? TAG_SAY : lines.find((l) => l.id === id).say, h = heard[join(EP, "assets/vo", `${id}.wav`)] || "";
      // 숫자 대조: 받아 적은 숫자(68,000)를 읽는 말(육만팔천)로 바꿔 대본 읽는 말 안에 있는지 본다 — "6만 8천"과 "68,000"은 같은 수
      const s = sim(say, h), sayK = normalizeKo(say), want = numsOf(say), wrong = [...numsOf(h)].filter((v) => !want.has(v) && !sayK.includes(normalizeKo(v)));
      voRep[id] = { say, tts: voScript[id], heard: h, similarity: +s.toFixed(3), wrong_numbers: wrong, pass: s >= 0.88 && !wrong.length };
      if (!voRep[id].pass) fail.push(id);
    }
    log(`받아 적기: 통과 ${todo.length - fail.length}/${todo.length}${fail.length ? " — 다시: " + fail.map((id) => `${id}(${voRep[id].similarity} "${voRep[id].heard}")`).join(" ") : ""}`);
    todo = fail;
  }
  writeFileSync(join(EP, "vo-report.json"), JSON.stringify(voRep, null, 1));
  if (todo.length) { console.error("받아 적기 미통과:", todo.join(",")); process.exit(3); }
  // 말 속도: 띄어쓰기 뺀 글자 ÷ (목소리 합 + 줄 사이) 를 6.8 근처로(다듬기 빠르기 0.95~1.35)
  for (let k = 0; k < 3; k++) {
    const d = lines.map((l) => probe(join(EP, "assets/vo", `${l.id}.wav`))), chars = lines.reduce((a, l) => a + l.say.replace(/\s/g, "").length, 0);
    const rate = chars / (d.reduce((a, b) => a + b, 0) + GAP * (lines.length - 1));
    if (rate >= 6.5 && rate <= 7.3) { log(`말 속도 ${rate.toFixed(2)}자/초 (빠르기 ${speedNow})`); break; }
    speedNow = +Math.min(1.35, Math.max(0.95, speedNow * TARGET_RATE / rate)).toFixed(3);
    log(`말 속도 ${rate.toFixed(2)} → 빠르기 ${speedNow}`); polish(lines.map((l) => l.id));
  }
  voRep._speed = speedNow; writeFileSync(join(EP, "vo-report.json"), JSON.stringify(voRep, null, 1));
}

// ── 2. 시간표: 첫 말 0.00초, 줄 사이 GAP ──
let t = 0;
for (const l of lines) { l.vo = probe(join(EP, "assets/vo", `${l.id}.wav`)); l.start = +t.toFixed(3); t += l.vo + GAP; }
const BODY = +(t - GAP + 0.25).toFixed(3); // 마지막 말 끝 + 0.25초 뒤 꼬리표
lines.forEach((l, i) => { l.end = i < lines.length - 1 ? lines[i + 1].start : BODY; });
const END = +(BODY + TAG).toFixed(3);
const chars = lines.reduce((a, l) => a + l.say.replace(/\s/g, "").length, 0);
log(`길이 ${END}초(본문 ${BODY} + 꼬리표 ${TAG}), 말 속도 ${(chars / lines.reduce((a, l) => a + l.vo + GAP, -GAP)).toFixed(2)}자/초`);

// ── 3. 컷(그림): 줄마다 cuts[] — 둘이면 split(기본 0.5) 지점에서 나눔. 사진은 3초에 108%까지 천천히 확대 ──
const cuts = [];
for (const l of lines) {
  const cs = l.cuts || [], span = l.end - l.start;
  let st = l.start;
  cs.forEach((c, j) => {
    const en = j === cs.length - 1 ? l.end : +(l.start + span * (c.until ?? (j + 1) / cs.length)).toFixed(3);
    cuts.push({ ...c, line: l.id, start: +st.toFixed(3), dur: +(en - st).toFixed(3), id: `c${String(cuts.length + 1).padStart(2, "0")}` });
    st = en;
  });
}
const missing = [];
// 그림 파일 준비: 사진은 1080x1920 으로 잘라(pos), 영상은 그대로 복사(앞 0.3초 버림)
for (const c of cuts) {
  if (!c.img) continue;
  const src = resolve(ROOT, c.img), ext = /\.(mp4|webm)$/i.test(src) ? "mp4" : "jpg";
  c.file = `assets/img/${basename(src).replace(/\.[^.]+$/, "")}.${ext}`;
  c.video = ext === "mp4";
  if (!existsSync(src)) { log(`그림 없음(나중에 다시): ${c.img}`); missing.push(c.img); if (flag("--draft")) run("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x445566:s=1200x2134", "-frames:v", "1", join(EP, c.file)]); continue; }
  if (!existsSync(join(EP, c.file))) {
    if (c.video) run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "0.3", "-i", src, "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30", "-an", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", join(EP, c.file)]);
    // 가로로 긴 배 사진(fit): 잘라 내면 배가 토막 나서 → 흐린 같은 사진을 바닥에 깔고 사진 전체를 가로 꽉 차게 얹음(fy = 세로 자리 0~1)
    else if (c.fit) run("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-filter_complex", `[0]split[a][b];[a]scale=1200:2134:force_original_aspect_ratio=increase,crop=1200:2134,boxblur=28:2,eq=brightness=-0.08[bg];[b]scale=${c.fitW || 1200}:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)*${c.fy ?? 0.5}`, "-q:v", "3", join(EP, c.file)]);
    else { const [px, py] = (c.pos || "50% 50%").split(" ").map((v) => parseFloat(v) / 100); run("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-vf", `scale=1200:2134:force_original_aspect_ratio=increase,crop=1200:2134:(iw-1200)*${px}:(ih-2134)*${py}`, "-q:v", "3", join(EP, c.file)]); }
  }
}

// ── 4. 자막: 줄마다 caps[](6~12자 구절) — 글자 수 비율로 목소리 안에 나눔. 강조 낱말 1개(hl)만 강조 색 ──
const subs = [];
for (const l of lines) {
  const caps = l.caps || [l.say];
  const w = caps.map((c) => c.replace(/\s/g, "").length), tot = w.reduce((a, b) => a + b, 0);
  let st = l.start;
  caps.forEach((c, j) => {
    const en = j === caps.length - 1 ? l.end : +(st + l.vo * (w[j] / tot)).toFixed(3);
    const cut = [...cuts].reverse().find((x) => x.start <= st + 0.05) || cuts[0];
    subs.push({ text: c, hl: l.hl, start: +st.toFixed(3), dur: +(en - st).toFixed(3), see: cut?.see || "", line: l.id });
    st = en;
  });
}

// ── 5. 형식별 화면 ──
const P = { white: "#FFFFFF", accent: "#FFE600", price: "#FFE600", ink: "#0B1220", navy: "#0F1B2D" }; // 글자 색: 흰 + 강조 1(노랑, 가격도 같은 노랑)
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const hlText = (s, hl) => { const e = esc(s); if (!hl) return e; const parts = [].concat(hl); let o = e; for (const h of parts) { const he = esc(h); if (o.includes(he)) { o = o.replace(he, `<b class="hl">${he}</b>`); break; } } return o; };
let html = "", tw = "", cues = [], cards = [];
const card = (kind, at) => cards.push({ kind, at });
// 컷 층
for (const [i, c] of cuts.entries()) {
  if (c.kind === "map") continue; // 지도는 따로 그림(계속 움직임)
  const inner = c.kind === "color" ? `<div class="flipc" style="background:${c.bg || P.accent}"><span>${esc(c.text || "그런데")}</span></div>`
    : c.video ? `<video id="${c.id}i" src="${c.file}" muted playsinline data-start="${c.start}" data-duration="${c.dur}" class="clip ph" data-track-index="${20 + (i % 2)}"></video>`
    : `<img id="${c.id}i" class="ph" src="${c.file}" alt="">`;
  html += `<div id="${c.id}" class="clip cut" data-img="${c.file || c.kind}" data-see="${esc(c.see || "")}"${c.moving ? ' data-moving="1"' : ""} data-start="${c.start}" data-duration="${c.dur}" data-track-index="${i % 2 ? 2 : 1}" style="z-index:${2 + (i % 2)}">${inner}</div>\n`;
  if (!c.video && c.kind !== "color") tw += `tl.fromTo("#${c.id}i",{scale:1},{scale:${(1 + 0.08 * Math.min(c.dur, 3) / 3).toFixed(4)},duration:${c.dur},ease:"none"},${c.start});\n`;
}
// 지도(B)
let mapInfo = null;
const mapCuts = cuts.filter((c) => c.kind === "map");
if (mapCuts.length) {
  mapInfo = mapSvg(S.map);
  // 지도는 한 장(#m)을 첫 지도 컷부터 끝까지 깔고(사진 컷이 그 위를 덮음), 지도 컷은 시간 표시만 한다 — 뱃길이 컷 사이에도 이어짐
  const m0 = mapCuts[0].start, m1 = Math.max(...mapCuts.map((c) => c.start + c.dur)); // 마지막 지도 컷까지만(뒤 사진 컷 밑에 지도가 깔려 있지 않게)
  html += `<div id="mapclip" class="clip" data-start="${m0}" data-duration="${(m1 - m0).toFixed(3)}" data-track-index="4" style="z-index:1"><div class="mapbox">${mapInfo.layer("m")}</div></div>\n`;
  for (const c of mapCuts) html += `<div id="${c.id}" class="clip cut" data-img="map" data-see="${esc(c.see || "a map with a red route line over the sea")}" data-moving="1" data-start="${c.start}" data-duration="${c.dur}" data-track-index="5" style="z-index:1"></div>\n`;
  tw += mapInfo.tweens(mapCuts.map((c) => ({ ...c, id: "m" })));
  // 지도 컷이 아닐 때는 지도(이름표 포함)를 꺼 둔다 — 사진 컷 밑에 이름표가 남아 글자와 겹치지 않게
  for (const c of mapCuts) tw += `tl.set("#mapclip .mapbox",{opacity:0},${(c.start + c.dur).toFixed(3)});\n`;
  for (const c of mapCuts) tw += `tl.set("#mapclip .mapbox",{opacity:1},${c.start});\n`;
  for (const a of mapInfo.arrivals(mapCuts)) cues.push({ at: a, role: "map-pop", key: "pop-a" });
}
// 알림 카드(0초, 띵) — 세 형식 공통 컨셉
const A0 = S.alert;
html += `<div id="alert" class="clip" data-card="alert" data-start="0" data-duration="${A0.dur || 1.8}" data-track-index="30" style="z-index:40"><div class="alert"><div class="ah"><i>알</i><span>크루즈알리미</span><em>지금</em></div><div class="ab"><s>${esc(A0.badge)}</s><span>${esc(A0.text)}</span></div>${A0.num ? `<div class="anum"><b id="anum">${esc(A0.num)}</b><small>${esc(A0.numUnit || "")}</small></div>` : ""}</div></div>\n`;
card("alert", 0);
tw += `tl.fromTo("#alert .alert",{y:-60,opacity:0},{y:0,opacity:1,duration:0.15,ease:"power2.out"},0);\ntl.to("#alert .alert",{y:-40,opacity:0,duration:0.2,ease:"power2.in"},${((A0.dur || 1.8) - 0.2).toFixed(2)});\n`;
if (A0.num && /^\d/.test(A0.num)) { const v = +A0.num.replace(/,/g, ""); tw += `{const o={v:${Math.round(v * 0.55)}};tl.to(o,{v:${v},duration:0.4,ease:"power2.out",onUpdate:()=>{document.querySelector("#anum").textContent=Math.round(o.v).toLocaleString("en-US")}},0.05);}\n`; }
cues.push({ at: 0, role: "ding", key: "notif" });
// A: 머리말 고정(영상 내내)
if (S.head) {
  const hAt = A0.dur || 1.8;
  html += `<div id="head" class="clip" data-start="${hAt}" data-duration="${(BODY - hAt).toFixed(3)}" data-track-index="31" style="z-index:35"><div class="h1">${esc(S.head[0])}</div><div class="h2">${esc(S.head[1])}</div></div>\n`;
  tw += `tl.fromTo("#head .h1,#head .h2",{y:-30,opacity:0},{y:0,opacity:1,duration:0.2,stagger:0.06,ease:"power2.out"},${hAt});\n`;
}
// 큰 숫자·카드(줄에 붙음): num(가격 숫자 카운트업) · stack(B 숫자 3줄) · compare(C 두 가격, 싼 쪽 빨간 네모) · choice(끝 고르기)
for (const l of lines) {
  const id = `k${l.id}`;
  if (l.num) {
    const v = +String(l.num.value).replace(/,/g, "");
    html += `<div id="${id}" class="clip" data-card="${l.num.card || "price"}" data-start="${l.start}" data-duration="${(l.end - l.start).toFixed(3)}" data-track-index="32" style="z-index:30"><div class="num" style="top:${l.num.top || 780}px">${l.num.pre ? `<span class="npre">${esc(l.num.pre)}</span>` : ""}<b id="${id}v">${esc(l.num.value)}</b><span class="nunit">${esc(l.num.unit || "")}</span>${l.num.sub ? `<div class="nsub">${esc(l.num.sub)}</div>` : ""}</div></div>\n`;
    tw += `tl.fromTo("#${id} .num",{y:40,opacity:0},{y:0,opacity:1,duration:0.2,ease:"power2.out"},${l.start});\n`;
    if (Number.isFinite(v) && v > 9) tw += `{const o={v:0};tl.to(o,{v:${v},duration:0.4,ease:"power2.out",onUpdate:()=>{document.querySelector("#${id}v").textContent=Math.round(o.v).toLocaleString("en-US")}},${l.start});}\n`;
    cues.push({ at: l.start + 0.4, role: "price-ding", key: "pop-c" });
    card(l.num.card || "price", l.start);
  }
  if (l.stack) {
    html += `<div id="${id}" class="clip" data-card="stack" data-start="${l.start}" data-duration="${(l.end - l.start).toFixed(3)}" data-track-index="32" style="z-index:30"><div class="stack">${l.stack.map((s, j) => `<div class="st${j === 1 ? " big" : ""}">${esc(s)}</div>`).join("")}</div></div>\n`;
    l.stack.forEach((_, j) => { tw += `tl.fromTo("#${id} .st:nth-child(${j + 1})",{x:-40,opacity:0},{x:0,opacity:1,duration:0.2,ease:"power2.out"},${(l.start + j * 0.3).toFixed(3)});\n`; });
    cues.push({ at: l.start + 0.3, role: "price-ding", key: "pop-c" });
    card("stack", l.start);
  }
  if (l.compare) {
    const C = l.compare;
    html += `<div id="${id}" class="clip" data-card="compare" data-start="${l.start}" data-duration="${(l.end - l.start).toFixed(3)}" data-track-index="32" style="z-index:30"><div class="cmp">${C.rows.map((r, j) => `<div class="row" id="${id}r${j}"><span>${esc(r[0])}</span><b>${esc(r[1])}</b>${r[2] ? `<svg class="box" viewBox="0 0 900 150" preserveAspectRatio="none"><rect x="5" y="5" width="890" height="140" rx="18" pathLength="1"/></svg>` : ""}</div>`).join("")}</div></div>\n`;
    C.rows.forEach((r, j) => { tw += `tl.fromTo("#${id}r${j}",{y:30,opacity:0},{y:0,opacity:1,duration:0.2,ease:"power2.out"},${(l.start + j * 0.35).toFixed(3)});\n`; });
    const k = C.rows.findIndex((r) => r[2]);
    if (k >= 0) { tw += `tl.fromTo("#${id}r${k} rect",{strokeDashoffset:1},{strokeDashoffset:0,duration:0.2,ease:"none"},${(l.start + C.boxAt).toFixed(3)});\n`; cues.push({ at: l.start + C.boxAt, role: "price-ding", key: "pop-c" }); }
    card("compare", l.start);
  }
  if (l.choice) {
    html += `<div id="${id}" class="clip" data-card="choice" data-start="${l.start}" data-duration="${(BODY - l.start).toFixed(3)}" data-track-index="32" style="z-index:30"><div class="choice"><div class="ch">${esc(l.choice[0])}</div><div class="vs">vs</div><div class="ch">${esc(l.choice[1])}</div></div></div>\n`;
    tw += `tl.fromTo("#${id} .ch",{scale:0.7,opacity:0},{scale:1,opacity:1,duration:0.25,stagger:0.12,ease:"back.out(2.2)"},${l.start});\n`;
    card("choice", l.start);
  }
  if (l.cta) {
    html += `<div id="${id}" class="clip" data-card="cta" data-start="${l.start}" data-duration="${(BODY - l.start).toFixed(3)}" data-track-index="33" style="z-index:30"><div class="cta">${esc(l.cta)}</div></div>\n`;
    tw += `tl.fromTo("#${id} .cta",{y:30,opacity:0},{y:0,opacity:1,duration:0.2,ease:"power2.out"},${l.start});\n`;
    card("cta", l.start);
  }
  // 문장 표지(검사용, 보이지 않음)
  html += `<div class="clip sent" data-vo="${l.vo}" data-role="${l.role || ""}" data-say="${esc(l.say)}" data-start="${l.start}" data-duration="${(l.end - l.start).toFixed(3)}" data-track-index="40"></div>\n`;
}
// 뒤집기 컷에 휙, 큰 구간(지도 → 답) 바뀔 때 휙 1번
for (const c of cuts) if (c.kind === "color") cues.push({ at: c.start - 0.05, role: "whoosh", key: "whoosh-a" });
for (const l of lines) if (l.whoosh) cues.push({ at: l.start - 0.05, role: "whoosh", key: "whoosh-b" });
// 자막(자리 고정)
for (const [i, s] of subs.entries()) {
  html += `<div id="t${i}" class="clip sub" data-start="${s.start}" data-duration="${s.dur}" data-see="${esc(s.see)}" data-track-index="${10 + (i % 2)}"><span>${hlText(s.text, s.hl)}</span></div>\n`;
  tw += `tl.fromTo("#t${i} span",{scale:0.92},{scale:1,duration:0.1,ease:"power2.out"},${s.start});\n`;
}
html += endtagHtml(BODY);
tw += endtagTw(BODY);

// 효과 계획(v2 검사: fx-plan.json) — 컷마다 화면 효과(켄번스 기본 + 큰 효과 40~60%: 팝·휙·펀치). 효과음은 기획 5번대로 줄임(띵·가격 딩·뱃길 뽁·구간 휙)
const fxCuts = cuts.map((c) => ({ text: (lines.find((l) => l.id === c.line) || {}).say || "", big: c.kind === "map" }));
const fx = planFx(fxCuts);
// 지도 컷(카메라가 뱃길을 따라감)·뒤집기 색 카드는 그 자체가 큰 움직임 — 계획표에 그대로 적고, 그 컷에 붙은 다른 효과는 지운다
cuts.forEach((c, i) => { if (c.kind === "map") fx[i] = "map-follow"; else if (c.kind === "color") fx[i] = "flip-card"; });
const chk = fxCheck(fx);
cuts.forEach((c, i) => {
  const f = fx[i];
  if (!f || f === "hook" || c.kind === "map" || c.kind === "color") return;
  if (f === "whip") tw += `tl.fromTo("#${c.id}",{x:900},{x:0,duration:0.22,ease:"power3.out"},${c.start});\n`;
  else if (f === "punch") tw += `tl.fromTo("#${c.id}",{scale:1},{scale:1.1,duration:0.07,ease:"power2.out"},${(c.start + 0.12).toFixed(3)});\ntl.to("#${c.id}",{scale:1,duration:0.3,ease:"power2.inOut"},${(c.start + 0.19).toFixed(3)});\n`;
  else if (f === "pop") tw += `tl.fromTo("#${c.id}",{scale:1.06,opacity:0.6},{scale:1,opacity:1,duration:0.25,ease:"back.out(2)"},${c.start});\n`;
});
// 0초 훅: 화면 살짝 흔들림(첫 0.6초 움직임)
[[-10, 6], [9, -7], [-6, 4], [4, -3], [0, 0]].forEach(([x, y], j) => { tw += `tl.to("#stage",{x:${x},y:${y},duration:0.06,ease:"none"},${(j * 0.06).toFixed(3)});\n`; });

// ── 6. 소리: 목소리 + 효과음(은행 실제 녹음) + 바탕 파도 소리(아주 작게) → -14 LUFS ──
const parts = lines.map((l) => ({ f: join(EP, "assets/vo", `${l.id}.wav`), at: l.start, vol: 1 }));
parts.push({ f: join(EP, "assets/vo/tag.wav"), at: BODY + 0.12, vol: 0.8 });
const used = [];
const VOL = { ding: 0.55, "price-ding": 0.5, "map-pop": 0.45, whoosh: 0.45, logo: 0.5 };
for (const c of [...cues, ...endtagCues(BODY)]) {
  if (c.role === "tag-voice") continue;
  const key = c.key || (c.role === "logo" ? "chime" : null); if (!key) continue;
  const f = sfx(key); if (!f) continue;
  used.push(key); parts.push({ f, at: Math.max(0, c.at), vol: VOL[c.role] ?? 0.5, role: c.role });
}
// 바탕 파도 소리: 기본은 뺀다(12-21 대장: 릴스는 게시 때 인스타 음원이 30으로 붙음 → 음원과 섞이면 탁해짐, earshot 에서 "물속·거품"으로 읽힘). 명세에 ambVol 을 주면 넣는다
const amb = S.ambVol ? sfx("amb-sea") : null; if (amb) { used.push("amb-sea"); parts.push({ f: amb, at: 0, vol: S.ambVol, role: "ambience" }); }
const inputs = parts.flatMap((p) => ["-i", p.f]);
const fl = parts.map((p, i) => `[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${p.vol},adelay=${Math.round(p.at * 1000)}|${Math.round(p.at * 1000)}[a${i}]`).join(";")
  + ";" + parts.map((_, i) => `[a${i}]`).join("") + `amix=inputs=${parts.length}:normalize=0,atrim=0:${END},afade=t=out:st=${(END - 0.4).toFixed(2)}:d=0.4,loudnorm=I=-14:TP=-1.5:LRA=11[out]`;
run("ffmpeg", ["-loglevel", "error", "-y", ...inputs, "-filter_complex", fl, "-map", "[out]", "-ar", "48000", join(EP, "assets/mix.wav")]);

// ── 7. index.html ──
const fmt = S.format;
const css = `@font-face{font-family:"BH";src:url('assets/fonts/BlackHanSans-Regular.ttf')}
@font-face{font-family:"Pre";src:url('assets/fonts/PretendardVariable.ttf');font-weight:100 900}
html,body{margin:0;background:#000}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;background:${P.navy};font-family:"Pre",sans-serif}
#stage{position:absolute;inset:0}
.cut{position:absolute;inset:0;overflow:hidden}
[data-card],#mapclip{position:absolute;inset:0;pointer-events:none}
[data-card] *{pointer-events:auto}
.ph{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform-origin:50% 50%}
.cut::after{content:"";position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,.42),rgba(0,0,0,0) 34%,rgba(0,0,0,0) 52%,rgba(0,0,0,.5))}
.flipc{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.flipc span{font-family:"BH";font-size:150px;color:${P.ink}}
.mapbox{position:absolute;inset:0;background:${P.navy};overflow:hidden}
.pill{position:absolute;background:#fff;color:${P.ink};font-family:"Pre";font-weight:800;font-size:54px;padding:6px 26px;border-radius:999px;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.35);opacity:0}
.alert{position:absolute;left:90px;right:90px;top:140px;background:rgba(250,250,247,.97);border-radius:34px;padding:22px 30px;box-shadow:0 18px 40px rgba(0,0,0,.35);color:${P.ink}}
.ah{display:flex;align-items:center;gap:14px;font-size:30px;color:#555;font-weight:600}.ah i{font-style:normal;background:#E53935;color:#fff;width:46px;height:46px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:800}.ah em{margin-left:auto;font-style:normal;font-size:28px}
.ab{display:flex;align-items:center;gap:14px;margin-top:28px;font-size:46px;font-weight:800;white-space:nowrap}.ab s{text-decoration:none;background:#E53935;color:#fff;font-size:30px;padding:4px 14px;border-radius:10px}
.anum{margin-top:6px;font-family:"BH";color:${P.ink};font-size:173px;line-height:1}.anum small{font-size:80px;margin-left:8px}
#head{position:absolute;left:0;right:0;top:300px;text-align:center;font-family:"BH";font-size:100px;line-height:1.12;paint-order:stroke fill;-webkit-text-stroke:16px #000;letter-spacing:-0.01em}
#head .h1{color:${P.white}}#head .h2{color:${P.accent}}
.sub{position:absolute;left:60px;right:60px;top:${fmt === "A" ? 1110 : 1150}px;text-align:center;white-space:nowrap;z-index:50}
.sub span{display:inline-block;font-family:"Pre";font-weight:900;font-size:${fmt === "A" ? 80 : fmt === "C" ? 76 : 68}px;color:${P.white};paint-order:stroke fill;-webkit-text-stroke:12px #000;letter-spacing:-0.02em}
.sub .hl{color:${P.accent}}
.num{position:absolute;left:0;right:0;text-align:center;font-family:"BH";color:${P.price};paint-order:stroke fill;-webkit-text-stroke:14px #000;line-height:1}
.num b{font-weight:400;font-size:150px}.num .nunit{font-size:80px;margin-left:6px}.num .npre{display:block;font-size:64px;color:${P.white};margin-bottom:10px}.num .nsub{font-family:"Pre";font-weight:800;font-size:46px;color:${P.white};-webkit-text-stroke:8px #000;margin-top:14px}
.stack{position:absolute;left:110px;right:110px;top:384px;font-family:"BH";paint-order:stroke fill;-webkit-text-stroke:12px #000;line-height:1.08}
.st{font-size:92px;color:${P.white}}.st.big{font-size:118px;color:${P.price}}
.cmp{position:absolute;left:90px;right:90px;top:560px}
.row{position:relative;display:flex;align-items:center;justify-content:space-between;height:150px;padding:0 40px;margin-bottom:26px;background:rgba(11,18,32,.82);border-radius:18px;color:${P.white};font-family:"Pre";font-weight:800;font-size:54px}
.row b{font-family:"BH";font-weight:400;font-size:88px;color:${P.price}}
.box{position:absolute;inset:-4px;width:calc(100% + 8px);height:calc(100% + 8px)}.box rect{fill:none;stroke:#FF2D2D;stroke-width:8;stroke-dasharray:1;stroke-dashoffset:1}
.choice{position:absolute;left:80px;right:80px;top:640px;display:flex;align-items:center;justify-content:center;gap:24px}
.ch{flex:1;background:rgba(11,18,32,.85);border:5px solid #fff;border-radius:28px;padding:30px 10px;text-align:center;color:${P.white};font-family:"Pre";font-weight:900;font-size:52px;white-space:nowrap}
.vs{font-family:"BH";color:${P.accent};font-size:64px;paint-order:stroke fill;-webkit-text-stroke:10px #000}
.cta{position:absolute;left:80px;right:80px;top:980px;text-align:center;background:${P.accent};color:${P.ink};font-family:"Pre";font-weight:900;font-size:52px;padding:22px 10px;border-radius:24px;white-space:nowrap}
.sent{display:none}`;
const doc = `<!doctype html><html><head><meta charset="utf-8"><script src="assets/gsap.min.js"></script><style>${css}</style></head><body>
<div id="root" class="v2" data-q3="${fmt}" data-composition-id="q3" data-cut="ig" data-start="0" data-duration="${END}" data-width="1080" data-height="1920">
<div id="stage">
${html}</div>
<audio id="mix" src="assets/mix.wav" data-start="0" data-duration="${END}" data-track-index="50"></audio>
</div>
<script>window.__timelines=window.__timelines||{};const tl=gsap.timeline({paused:true});
${mapInfo ? mapInfo.pillsJs : ""}${tw}window.__timelines["q3"]=tl;</script></body></html>`;
writeFileSync(join(EP, "index.html"), doc);
writeFileSync(join(EP, "hyperframes.json"), JSON.stringify({ $schema: "https://hyperframes.heygen.com/schema/hyperframes.json", paths: { blocks: "compositions", components: "compositions/components", assets: "assets" } }, null, 1));
writeFileSync(join(EP, "fx-plan.json"), JSON.stringify({ fx: cuts.map((c, i) => ({ t: c.start, cut: c.id, img: c.file || c.kind, fx: fx[i] || "켄번스만" })), check: chk, sfx: parts.filter((p) => p.role).map((p) => ({ at: +p.at.toFixed(2), role: p.role, file: basename(p.f) })), credits: credits(used) }, null, 1));
// 사진 작가·라이선스(화면에는 안 씀, 설명란·장부용): 항구 _meta.json · 배 _ships.json · kit/photos.mjs
const credOf = (img) => {
  const b = basename(img), q = join(ROOT, "sources/photos/q3");
  const pm = existsSync(join(q, "_meta.json")) ? Object.values(JSON.parse(readFileSync(join(q, "_meta.json"), "utf8"))).flat() : [];
  const p = pm.find((x) => basename(x.file || "") === b); if (p) return { file: b, author: p.author, license: p.license, page: p.page, title: p.title };
  const sm = existsSync(join(q, "_ships.json")) ? JSON.parse(readFileSync(join(q, "_ships.json"), "utf8")) : {};
  if (sm[b]) return { file: b, ...sm[b] };
  const k = photoOf(b); if (k) return { file: b, author: k.author, license: k.license, page: k.page, title: k.title };
  return /scene-test|gen-/.test(img) ? { file: b, author: "크루즈알리미(이 PC에서 만든 장면)", license: "자체 제작" } : { file: b, author: "?", license: "?" };
};
const manifest = { id: S.id, format: fmt, duration_s: END, body_s: BODY, rate: +(chars / lines.reduce((a, l) => a + l.vo + GAP, -GAP)).toFixed(2), vo_speed: speedNow,
  lines: lines.map((l) => ({ id: l.id, role: l.role || "", say: l.say, start: l.start, end: +l.end.toFixed(3), vo: l.vo })),
  cuts: cuts.map((c) => ({ id: c.id, line: c.line, img: c.file || c.kind, start: c.start, dur: c.dur, moving: !!(c.moving || c.kind === "map" || c.video) })),
  subs: subs.map((s) => ({ text: s.text, start: s.start, dur: s.dur })), cards, photos: [...new Set(cuts.filter((c) => c.img).map((c) => c.img))].map(credOf) };
writeFileSync(join(EP, "q3-manifest.json"), JSON.stringify(manifest, null, 1));
writeFileSync(join(EP, "caption.txt"), S.caption || "");
writeFileSync(join(EP, "lines.json"), JSON.stringify(lines.map((l) => ({ id: l.id, say: l.say })), null, 1));
log(`index.html ${END}초 · 컷 ${cuts.length} · 자막 ${subs.length} · 효과 ${JSON.stringify(chk)} · 효과음 ${parts.filter((p) => p.role).length}`);

// ── 8. 확인 → 렌더 → 휴대폰용 ──
if (missing.length && !flag("--draft")) { console.error("그림이 모자라 렌더하지 않음:", missing.join(", ")); process.exit(4); }
if (!flag("--no-render")) {
  try { run("node", [HF, "check", "--json"], { cwd: EP }); } catch (e) { writeFileSync(join(EP, "out/check.json"), String(e.stdout || "")); log("hyperframes check 경고/오류 → out/check.json"); }
  const t0 = Date.now();
  run("node", [HF, "render", "-o", "out/master.mp4"], { cwd: EP });
  run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(EP, "out/master.mp4"), "-i", join(EP, "assets/mix.wav"), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", join(EP, "out", `${S.id}-reels.mp4`)]);
  log(`렌더 ${((Date.now() - t0) / 1000).toFixed(0)}초 → out/${S.id}-reels.mp4`);
}
