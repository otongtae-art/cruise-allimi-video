// 견본 v4 "알림이 쌓이는 영상" — 12-21 대표 "너무 별로: tts가 자연스럽지 않고, 마지막에 크루즈알리미 우리 표시도 안나오고, 뭔가 특색도 없고 /
//   실제 크루즈 영상들을 따와서 해주면 좋을텐데 후기영상이나 체험영상이나" → 대장 4가지 고칠 것
//  1) 목소리: kit/q3voice.mjs (빠르기 1.00~1.05, 줄마다 3번 뽑아 고름, 숨 간격 문장 끝마다 다르게, 꼬리표도 같은 빠르기)
//  2) 채널 표시: 영상 내내 왼쪽 위 작은 '알 크루즈알리미' + 끝에 화면 가운데 큰 알림 카드(1.6초 이상, 목소리와 같이)
//  3) 컨셉 관통: 사실 하나가 나올 때마다 '크루즈알리미' 알림이 위에서 내려와 쌓인다(옛 알림은 아래로 밀리며 작아짐).
//     알림마다 같은 '띵'(소리 로고), 같은 빨간 '알' 아이콘. 고르기 질문·댓글 안내도 알림의 버튼 모양
//  4) 화면: 실제 크루즈 영상(sources/real/clips, CC BY·커먼즈·Pexels·Pixabay — 출처는 화면에 안 씀, q4-manifest.json·설명란용) + 항구 사진
//   node kit/q4.mjs <spec.json> <편 폴더> [--no-render]
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { path as toolPath } from "./paths.mjs";
import { makeVoice, breathGap, probe, repolish } from "./q3voice.mjs";
import { sfx, credits } from "./sfxbank.mjs";
import { planFx, fxCheck } from "./reelfx.mjs";
import { photoOf } from "./photos.mjs";

const KIT = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(KIT, "..");
const HF = toolPath("HF_BIN");
const [specPath, epName] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const flag = (f) => process.argv.includes(f);
const S = JSON.parse(readFileSync(resolve(specPath), "utf8"));
const EP = join(ROOT, "episodes", epName);
const log = (...a) => console.log(`[q4 ${new Date().toTimeString().slice(0, 8)}]`, ...a);
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 26, ...opt });
for (const d of ["assets/fonts", "assets/img", "assets/vo", "out"]) mkdirSync(join(EP, d), { recursive: true });
for (const f of ["BlackHanSans-Regular.ttf", "PretendardVariable.ttf"]) copyFileSync(join(KIT, "fonts", f), join(EP, "assets/fonts", f));
copyFileSync(join(ROOT, "episodes/ref-sample-bellissima-v3/assets/gsap.min.js"), join(EP, "assets/gsap.min.js"));

// ── 1. 목소리 ──
const lines = S.lines, TAG_SAY = S.tag?.say || "다음 알림도, 크루즈알리미!";
// 다듬기 빠르기: 지난번 말 속도 맞추기에서 정한 값(vo-tempo.json)이 있으면 그것부터
const tempoF = join(EP, "vo-tempo.json");
let tempo = existsSync(tempoF) ? JSON.parse(readFileSync(tempoF, "utf8")).tempo : (S.speed || 1.0);
const synthF = join(EP, "vo-synth.json");
let synth = existsSync(synthF) ? JSON.parse(readFileSync(synthF, "utf8")).synth : (S.synthSpeed || 1.0);
const voice = () => makeVoice({ EP, lines, tag: { id: "tag", say: TAG_SAY }, glossary: S.glossary || [], speed: tempo, synthSpeed: synth, promptTempo: S.promptTempo || 1.0, instruct: S.instruct || "", ref: S.ref || "", tape: S.tape || 1.0, takes: S.takes || 3, log });
if (!flag("--no-voice")) voice();

// ── 2. 시간표: 첫 말 0초, 줄 사이 숨 간격은 문장 끝 모양대로 ──
const chars0 = lines.reduce((a, l) => a + l.say.replace(/\s/g, "").length, 0);
const timing = () => { let t = 0; for (const [i, l] of lines.entries()) { l.vo = probe(join(EP, "assets/vo", `${l.id}.wav`)); l.start = +t.toFixed(3); l.gap = i < lines.length - 1 ? breathGap(l.say, l.id, S.gap) : 0; t += l.vo + l.gap; } return +(t + 0.3).toFixed(3); };
let BODY = timing();
// 말 속도 맞추기(S.rate=[낮,높] 자/초): 합성은 그대로, 다듬기 빠르기만(1.00~1.10, rubberband) 바꿔 맞춘다. 모자라면 명세의 synthSpeed·promptTempo 를 올려야 함
if (S.rate) {
  for (let k = 0; k < 3; k++) {
    const rate = chars0 / (BODY - 0.3); if (rate >= S.rate[0] && rate <= S.rate[1]) break;
    const want = (S.rate[0] + S.rate[1]) / 2, vo = lines.reduce((a, l) => a + l.vo, 0), gaps = lines.reduce((a, l) => a + l.gap, 0);
    const voWant = chars0 / want - gaps, next = +(tempo * vo / voWant).toFixed(3);
    if ((next > 1.1 || next < 1.0) && !flag("--no-voice") && k === 0) { // 다듬기로 못 맞추면 합성 빠르기를 바꿔 한 번 다시 뽑음(기계 배속 금지 — 다듬기는 1.00~1.10 안에서만)
      synth = +(synth * (next < 1 ? next * 0.99 : next / 1.1)).toFixed(3); tempo = 1.0; writeFileSync(synthF, JSON.stringify({ synth })); writeFileSync(tempoF, JSON.stringify({ tempo }));
      log(`말 속도 ${rate.toFixed(2)}자/초 — 다듬기 ${next}배는 1.00~1.10 밖 → 합성 빠르기 ${synth}로 다시 뽑음`); voice(); BODY = timing(); continue;
    }
    if (next > 1.1 || next < 1.0) log(`말 속도 ${rate.toFixed(2)}자/초 — 다듬기 ${next}배가 필요해 1.00~1.10 밖`);
    tempo = repolish(EP, Math.min(1.1, Math.max(1.0, next))); writeFileSync(tempoF, JSON.stringify({ tempo }));
    BODY = timing(); log(`말 속도 ${rate.toFixed(2)} → 다듬기 ${tempo}배 → ${(chars0 / (BODY - 0.3)).toFixed(2)}자/초`);
  }
}
lines.forEach((l, i) => { l.end = i < lines.length - 1 ? lines[i + 1].start : BODY; });
const tagVo = probe(join(EP, "assets/vo/tag.wav"));
const TAG = +Math.max(1.6, tagVo + 0.55).toFixed(3); // 끝 카드 1.6초 이상, 목소리보다 0.55초 길게
const END = +(BODY + TAG).toFixed(3);
const chars = lines.reduce((a, l) => a + l.say.replace(/\s/g, "").length, 0);
log(`길이 ${END}초(본문 ${BODY} + 끝 카드 ${TAG}), 말 속도 ${(chars / (BODY - 0.3)).toFixed(2)}자/초`);

// ── 3. 컷 ──
const cuts = [];
for (const l of lines) {
  const cs = l.cuts || [], span = l.end - l.start;
  let st = l.start;
  // until: "cap" = 이 컷은 j 번째 자막이 끝날 때 끝남(자막 한 줄 = 장면 하나, 말=장면 검사)
  const caps = l.caps || [l.say], w = caps.map((c) => c.replace(/\s/g, "").length), tot = w.reduce((a, b) => a + b, 0);
  const capEnd = (j) => +(l.start + l.vo * (w.slice(0, j + 1).reduce((a, b) => a + b, 0) / tot)).toFixed(3);
  cs.forEach((c, j) => {
    const en = j === cs.length - 1 ? l.end : c.until === "cap" ? capEnd(j) : +(l.start + span * (c.until ?? (j + 1) / cs.length)).toFixed(3);
    cuts.push({ ...c, line: l.id, start: +st.toFixed(3), dur: +(en - st).toFixed(3), id: `c${String(cuts.length + 1).padStart(2, "0")}` });
    st = en;
  });
}
const missing = [];
for (const c of cuts) {
  if (!c.img) continue;
  const src = resolve(ROOT, c.img), vid = /\.(mp4|webm)$/i.test(src);
  c.file = `assets/img/${basename(src).replace(/\.[^.]+$/, "")}${c.ss ? `-${c.ss}` : ""}.${vid ? "mp4" : "jpg"}`; c.video = vid;
  if (!existsSync(src)) { missing.push(c.img); continue; }
  if (existsSync(join(EP, c.file))) continue;
  if (vid) run("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(c.ss || 0), "-i", src, "-t", String(c.dur + 0.5), "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30", "-an", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", join(EP, c.file)]);
  else if (c.fit) run("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-filter_complex", `[0]split[a][b];[a]scale=1200:2134:force_original_aspect_ratio=increase,crop=1200:2134,boxblur=28:2,eq=brightness=-0.08[bg];[b]scale=${c.fitW || 1200}:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)*${c.fy ?? 0.5}`, "-q:v", "3", join(EP, c.file)]);
  else { const [px, py] = (c.pos || "50% 50%").split(" ").map((v) => parseFloat(v) / 100); run("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-vf", `scale=1200:2134:force_original_aspect_ratio=increase,crop=1200:2134:(iw-1200)*${px}:(ih-2134)*${py}`, "-q:v", "3", join(EP, c.file)]); }
}
if (missing.length) { console.error("그림 없음:", missing.join(", ")); process.exit(4); }

// ── 4. 자막 ──
const subs = [];
for (const l of lines) {
  const caps = l.caps || [l.say];
  const w = caps.map((c) => c.replace(/\s/g, "").length), tot = w.reduce((a, b) => a + b, 0);
  let st = l.start;
  caps.forEach((c, j) => {
    const en = j === caps.length - 1 ? l.end : +(st + l.vo * (w[j] / tot)).toFixed(3);
    const cut = [...cuts].reverse().find((x) => x.start <= st + 0.05) || cuts[0];
    subs.push({ text: c, hl: l.hl, start: +st.toFixed(3), dur: +(en - st).toFixed(3), see: cut?.see || "" });
    st = en;
  });
}

// ── 5. 알림 쌓기 ──
const P = { white: "#FFFFFF", accent: "#FFE600", red: "#E5322D", ink: "#0B1220", navy: "#0F1B2D", card: "rgba(250,250,247,.97)" };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const hlText = (s, hl) => { const e = esc(s); if (!hl) return e; for (const h of [].concat(hl)) { const he = esc(h); if (e.includes(he)) return e.replace(he, `<b class="hl">${he}</b>`); } return e; };
let html = "", tw = "";
const cues = [], cards = [];
// 알림 목록: 0초 첫 알림(S.alert) + 줄마다 noti
const notis = [{ ...S.alert, at: 0, id: "n0", first: true }, ...lines.filter((l) => l.noti).map((l) => ({ ...l.noti, at: l.start, id: `n${l.id}`, line: l }))];
const H0 = 168; // 머리줄 + 제목 한 줄
// 높이는 실제보다 넉넉히(새 알림·밀린 알림 사이 18px 이상 — 간격 검사)
const HK = { alert: 350, ship: H0 + 84, terms: H0 + 84, route: H0 + 116, compare: H0 + 40 + 3 * 110, price: H0 + 176, calc: H0 + 184, choice: H0 + 150, cta: H0 + 136 };
const TOP = 214, FLOOR = 1100, GAPN = 34;
const nh = (n) => HK[n.kind] ?? H0 + (n.rows ? n.rows.length * 104 + 24 : 0);
const head = `<div class="nh"><i>알</i><span>크루즈알리미</span><em>지금</em></div>`;
const body = (n) => {
  const tt = n.title ? `<div class="nt">${n.badge ? `<s>${esc(n.badge)}</s>` : ""}${esc(n.title)}</div>` : "";
  switch (n.kind) {
    case "alert": case "price": return tt + `<div class="nbig"><b id="${n.id}v">${esc(n.value)}</b><small>${esc(n.unit || "")}</small>${n.mark ? `<u>${esc(n.mark)}</u>` : ""}</div>`;
    case "ship": case "terms": return tt + `<div class="ntx">${esc(n.text)}</div>`;
    case "route": return tt + `<div class="chips">${n.chips.map((c) => `<span>${esc(c)}</span>`).join("")}</div>`;
    case "compare": return tt + `<div class="rows">${n.rows.map((r, j) => `<div class="r${r[2] ? " on" : ""}" id="${n.id}r${j}"><span>${esc(r[0])}</span><b>${esc(r[1])}</b></div>`).join("")}</div>`;
    case "calc": return tt + `<div class="calc"><span>${esc(n.from)}</span><b>${esc(n.value)}</b></div>`;
    case "choice": return tt + `<div class="btns">${n.options.map((o) => `<span>${esc(o)}</span>`).join("")}</div>`;
    case "cta": return tt + `<div class="btns one"><span>${esc(n.button)}</span></div>`;
    default: return tt;
  }
};
// 화면 장치(12-21 기획 자동화): 기획서의 device 에 따라 알림을 다르게 놓는다. 알림 모양·띵·채널 표시·끝 카드는 그대로
//   stack 쌓기 · footage 작게 쌓기(실제 영상이 보이게) · single 한 장씩 · bignum 한 장씩 + 큰 숫자 · bottom 아래 잠금화면 알림(자막은 위)
//   table 한눈에 정리표 · receipt 영수증(줄이 하나씩 붙고 답이 합계 줄)
const DEV = S.device || "stack";
if (S.plan) writeFileSync(join(EP, "plan.json"), JSON.stringify(S.plan, null, 1)); // 기획서 → gate 기획 겹침 검사
const life = Object.fromEntries(notis.map((n) => [n.id, BODY]));
const emitNoti = (n, top, { from = -90 } = {}) => {
  const dur = +(life[n.id] - n.at).toFixed(3);
  html += `<div id="${n.id}" class="clip noti-w" data-card="${n.kind}" data-start="${n.at}" data-duration="${dur}" data-track-index="${30 + (notis.indexOf(n) % 4)}" style="z-index:${40 + notis.indexOf(n)}"><div class="noti k-${n.kind}" style="top:${top}px">${head}${body(n)}</div></div>\n`;
  cards.push({ kind: n.kind, at: n.at });
  tw += `tl.fromTo("#${n.id} .noti",{y:${from},opacity:0},{y:0,opacity:1,duration:0.22,ease:"back.out(1.6)"},${n.at});\n`;
  cues.push({ at: n.at, role: n.first ? "ding" : "noti", key: "notif" });
  if (/^[\d,]+$/.test(String(n.value || "")) && +String(n.value).replace(/,/g, "") > 9) { const v = +String(n.value).replace(/,/g, ""); tw += `{const o={v:${Math.round(v * 0.5)}};tl.to(o,{v:${v},duration:0.45,ease:"power2.out",onUpdate:()=>{document.querySelector("#${n.id}v").textContent=Math.round(o.v).toLocaleString("en-US")}},${(n.at + 0.05).toFixed(3)});}\n`; cues.push({ at: n.at + 0.45, role: "price-ding", key: "pop-c" }); }
  if (n.kind === "compare") n.rows.forEach((r, j) => { tw += `tl.fromTo("#${n.id}r${j}",{x:-30,opacity:0},{x:0,opacity:1,duration:0.18,ease:"power2.out"},${(n.at + 0.15 + j * 0.3).toFixed(3)});\n`; });
  if (n.kind === "choice") tw += `tl.fromTo("#${n.id} .btns span",{scale:0.7,opacity:0},{scale:1,opacity:1,duration:0.22,stagger:0.12,ease:"back.out(2)"},${(n.at + 0.15).toFixed(3)});\n`;
  if (life[n.id] < BODY - 0.01) tw += `tl.to("#${n.id} .noti",{opacity:0,duration:0.16},${(life[n.id] - 0.18).toFixed(3)});\n`;
};
const singleLife = (list) => list.forEach((n, k) => { if (list[k + 1]) life[n.id] = +(list[k + 1].at + 0.12).toFixed(3); });
if (DEV === "stack" || DEV === "footage") {
  const k0 = DEV === "footage" ? 0.8 : 1, k1 = DEV === "footage" ? 0.7 : 0.9, floor = DEV === "footage" ? 820 : FLOOR;
  const ys = {};
  for (const [k, n] of notis.entries()) {
    let y = TOP; const shown = [];
    for (let j = k; j >= 0; j--) {
      const m = notis[j]; if (life[m.id] < n.at) continue;
      const sc = j === k ? k0 : k1, h = nh(m) * sc;
      if (j !== k && y + h > floor) { life[m.id] = Math.min(life[m.id], n.at + 0.2); continue; }
      shown.push([m.id, y, sc]); y += h + GAPN * k0;
    }
    ys[n.at] = shown;
  }
  for (const n of notis) emitNoti(n, TOP);
  if (k0 !== 1) for (const n of notis) tw += `tl.set("#${n.id} .noti",{scale:${k0}},${n.at});\n`;
  for (const n of notis) for (const [id, y, sc] of ys[n.at] || []) { if (id === n.id) continue; tw += `tl.to("#${id} .noti",{y:${(y - TOP).toFixed(1)},scale:${sc},opacity:${sc === k0 ? 1 : 0.82},duration:0.24,ease:"power2.out"},${n.at});\n`; }
} else if (DEV === "single" || DEV === "bignum") {
  singleLife(notis);
  for (const n of notis) emitNoti(n, TOP);
  if (DEV === "bignum") for (const n of notis) {
    const big = n.kind === "calc" ? n.value : n.value ? `${n.value}${n.unit || ""}` : null; if (!big) continue;
    const fs = Math.min(210, Math.floor(1500 / Math.max(4, String(big).length)));
    html += `<div id="${n.id}g" class="clip bigw" data-start="${n.at}" data-duration="${(life[n.id] - n.at).toFixed(3)}" data-track-index="45" style="z-index:39"><div class="bign" style="font-size:${fs}px">${esc(big)}</div></div>\n`;
    tw += `tl.fromTo("#${n.id}g .bign",{scale:0.6,opacity:0},{scale:1,opacity:1,duration:0.26,ease:"back.out(2)"},${(n.at + 0.12).toFixed(3)});\n`;
  }
} else if (DEV === "bottom") {
  singleLife(notis);
  for (const n of notis) emitNoti(n, 1540 - nh(n), { from: 140 });
} else if (DEV === "table" || DEV === "receipt") {
  // 첫 알림(훅)과 고르기·댓글 안내는 한 장 알림, 나머지 사실은 정리표(영수증) 줄로
  const isRow = (n) => !n.first && !["choice", "cta"].includes(n.kind);
  const rowsOf = (n) => (n.kind === "compare" ? n.rows.map((r) => [r[0], r[1]]) : [[n.title || "", n.kind === "route" ? n.chips.join(" · ") : n.kind === "calc" ? n.value : n.value ? `${/^\d{4,}$/.test(n.value) ? Number(n.value).toLocaleString("en-US") : n.value}${n.unit || ""}` : n.text || ""]]);
  const singles = notis.filter((n) => !isRow(n)), rowsN = notis.filter(isRow);
  // 표 묶음: 6줄까지 한 장, 넘으면 새 장
  const groups = []; let g = null;
  for (const n of rowsN) { const rs = rowsOf(n); if (!g || g.count + rs.length > 5) { g = { at: n.at, items: [], count: 0 }; groups.push(g); } g.items.push({ n, rs }); g.count += rs.length; }
  const RH = 128, PH = 150; // 12-21 대장 "영수증 글자가 작아 휴대폰에서 안 읽힘" — 줄 높이·글자 키움, 금액은 큰 숫자
  // 한 장 알림·표 묶음을 시간순으로 이어 붙임(앞의 것은 다음 것이 오면 사라짐)
  const seq = [...singles.map((n) => ({ at: n.at, n })), ...groups.map((x) => ({ at: x.at, g: x }))].sort((a, b) => a.at - b.at);
  seq.forEach((x, k) => { x.end = seq[k + 1] ? +(seq[k + 1].at + 0.12).toFixed(3) : BODY; if (x.n) life[x.n.id] = x.end; });
  for (const x of seq) {
    if (x.n) { emitNoti(x.n, TOP); continue; }
    // 표 한 장 = 한 클립(줄은 카드 안 자식이라 겹침이 아님). 줄은 말할 때 하나씩 나타남
    const id = `tb${groups.indexOf(x.g)}`, h = PH + x.g.count * RH + 36, ttl = DEV === "receipt" ? "크루즈 영수증" : "한눈에 정리";
    let rows = "", r = 0;
    for (const { n, rs } of x.g.items) {
      rs.forEach((row, j) => {
        const rid = `${n.id}t${j}`, total = DEV === "receipt" && n.line?.role === "answer";
        rows += `<div id="${rid}" class="tbr${DEV === "receipt" ? " rc" : ""}${total ? " tot" : ""}" style="top:${PH + r * RH}px"><span>${esc(row[0])}</span><b${/^[\d,]+(달러|원)$|^\$?[\d,]+$/.test(row[1]) ? ' class="money"' : ""}>${esc(row[1])}</b></div>`;
        tw += `tl.fromTo("#${rid}",{x:-40,opacity:0},{x:0,opacity:1,duration:0.2,ease:"power2.out"},${(n.at + j * 0.2).toFixed(3)});\n`;
        r++;
      });
      // 줄이 붙을 때마다 카드가 그만큼 길어짐(처음부터 빈 칸이 큰 카드가 보이지 않게)
      tw += `tl.to("#${id} .tbl",{height:${PH + r * RH + 36},duration:0.2,ease:"power2.out"},${n.at.toFixed(3)});\n`;
      html += `<div class="clip cmark" data-card="${n.kind}" data-start="${n.at}" data-duration="0.1" data-track-index="36"></div>\n`;
      cues.push({ at: n.at, role: "noti", key: "notif" });
      cards.push({ kind: n.kind, at: n.at });
    }
    html += `<div id="${id}" class="clip tbw" data-start="${x.at}" data-duration="${(x.end - x.at).toFixed(3)}" data-track-index="34" style="z-index:40"><div class="tbl ${DEV}" style="top:${TOP}px;height:${PH + x.g.items[0].rs.length * RH + 36}px">${head}<div class="tt">${ttl}</div>${rows}</div></div>\n`;
    tw += `tl.fromTo("#${id} .tbl",{y:-90,opacity:0},{y:0,opacity:1,duration:0.22,ease:"back.out(1.6)"},${x.at});\n`;
    if (x.end < BODY - 0.01) tw += `tl.to("#${id} .tbl",{opacity:0,duration:0.16},${(x.end - 0.18).toFixed(3)});\n`;
  }
}

// 컷 층
for (const [i, c] of cuts.entries()) {
  const inner = c.kind === "color" ? `<div class="flipc" style="background:${c.bg || P.accent}"><span>${esc(c.text || "그런데")}</span></div>`
    : c.video ? `<video id="${c.id}i" src="${c.file}" muted playsinline data-start="${c.start}" data-duration="${c.dur}" class="clip ph" data-track-index="${20 + (i % 2)}"></video>`
    : `<img id="${c.id}i" class="ph" src="${c.file}" alt="">`;
  html += `<div id="${c.id}" class="clip cut" data-img="${c.file || c.kind}" data-see="${esc(c.see || "")}"${c.moving || c.video ? ' data-moving="1"' : ""} data-start="${c.start}" data-duration="${c.dur}" data-track-index="${i % 2 ? 2 : 1}" style="z-index:${2 + (i % 2)}">${inner}</div>\n`;
  if (!c.video && c.kind !== "color") tw += `tl.fromTo("#${c.id}i",{scale:1},{scale:${(1 + 0.08 * Math.min(c.dur, 3) / 3).toFixed(4)},duration:${c.dur},ease:"none"},${c.start});\n`;
}
for (const c of cuts) if (c.kind === "color") cues.push({ at: c.start - 0.05, role: "whoosh", key: "whoosh-a" });
// 문장 표지(검사용)
for (const l of lines) html += `<div class="clip sent" data-vo="${l.vo}" data-role="${l.role || ""}" data-say="${esc(l.say)}" data-start="${l.start}" data-duration="${(l.end - l.start).toFixed(3)}" data-track-index="40"></div>\n`;
// 자막
for (const [i, s] of subs.entries()) {
  html += `<div id="t${i}" class="clip sub" data-start="${s.start}" data-duration="${s.dur}" data-see="${esc(s.see)}" data-track-index="${10 + (i % 2)}"><span>${hlText(s.text, s.hl)}</span></div>\n`;
  tw += `tl.fromTo("#t${i} span",{scale:0.92},{scale:1,duration:0.1,ease:"power2.out"},${s.start});\n`;
}
// 채널 표시(영상 내내 왼쪽 위)
html += `<div id="badge" class="clip" data-start="0" data-duration="${BODY}" data-track-index="8" style="z-index:70"><div class="badge"><i>알</i><span>크루즈알리미</span></div></div>\n`;
// 끝 카드: 화면 가운데 큰 알림(채널 표시) + 같은 '띵' + 목소리
html += `<div id="endtag" class="clip" data-start="${BODY}" data-duration="${TAG}" data-track-index="9" style="z-index:90"><div class="endbg"></div><div class="endc"><div class="eh"><i>알</i><span>크루즈알리미</span><em>지금</em></div><div class="et">크루즈알리미</div><div class="es">다음 알림도 받으려면</div><div class="eb">팔로우</div></div></div>\n`;
tw += `tl.fromTo("#endtag .endbg",{opacity:0},{opacity:1,duration:0.18},${BODY});\ntl.fromTo("#endtag .endc",{y:-120,scale:0.86,opacity:0},{y:0,scale:1,opacity:1,duration:0.3,ease:"back.out(1.8)"},${BODY});\ntl.fromTo("#endtag .eb",{scale:1},{scale:1.08,duration:0.16,yoyo:true,repeat:1,ease:"power1.inOut"},${(BODY + 0.7).toFixed(3)});\n`;
cues.push({ at: BODY, role: "logo", key: "notif" });

// 화면 효과(v2 검사: fx-plan.json)
const fx = planFx(cuts.map((c) => ({ text: (lines.find((l) => l.id === c.line) || {}).say || "", big: false })));
cuts.forEach((c, i) => { if (c.kind === "color") fx[i] = "flip-card"; });
const chk = fxCheck(fx);
cuts.forEach((c, i) => {
  const f = fx[i]; if (!f || f === "hook" || c.kind === "color") return;
  if (f === "whip") tw += `tl.fromTo("#${c.id}",{x:900},{x:0,duration:0.22,ease:"power3.out"},${c.start});\n`;
  else if (f === "punch") tw += `tl.fromTo("#${c.id}",{scale:1},{scale:1.1,duration:0.07,ease:"power2.out"},${(c.start + 0.12).toFixed(3)});\ntl.to("#${c.id}",{scale:1,duration:0.3,ease:"power2.inOut"},${(c.start + 0.19).toFixed(3)});\n`;
  else if (f === "pop") tw += `tl.fromTo("#${c.id}",{scale:1.06,opacity:0.6},{scale:1,opacity:1,duration:0.25,ease:"back.out(2)"},${c.start});\n`;
});
[[-10, 6], [9, -7], [-6, 4], [4, -3], [0, 0]].forEach(([x, y], j) => { tw += `tl.to("#stage",{x:${x},y:${y},duration:0.06,ease:"none"},${(j * 0.06).toFixed(3)});\n`; });

// ── 6. 소리: 목소리 + 효과음(같은 '띵'이 알림마다 = 소리 로고). 음악은 굽지 않음(게시 때 인스타 음원) ──
const parts = lines.map((l) => ({ f: join(EP, "assets/vo", `${l.id}.wav`), at: l.start, vol: 1 }));
parts.push({ f: join(EP, "assets/vo/tag.wav"), at: BODY + 0.15, vol: 1 });
const used = [], VOL = { ding: 0.55, noti: 0.32, "price-ding": 0.4, whoosh: 0.45, logo: 0.6 };
for (const c of cues) { const f = sfx(c.key); if (!f) continue; used.push(c.key); parts.push({ f, at: Math.max(0, c.at), vol: VOL[c.role] ?? 0.4, role: c.role }); }
const fl = parts.map((p, i) => `[${i}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${p.vol},adelay=${Math.round(p.at * 1000)}|${Math.round(p.at * 1000)}[a${i}]`).join(";")
  + ";" + parts.map((_, i) => `[a${i}]`).join("") + `amix=inputs=${parts.length}:normalize=0,apad=whole_dur=${END},atrim=0:${END},afade=t=out:st=${(END - 0.3).toFixed(2)}:d=0.3,loudnorm=I=-14:TP=-1.5:LRA=11[out]`;
run("ffmpeg", ["-loglevel", "error", "-y", ...parts.flatMap((p) => ["-i", p.f]), "-filter_complex", fl, "-map", "[out]", "-ar", "48000", join(EP, "assets/mix.wav")]);

// ── 7. index.html ──
const css = `@font-face{font-family:"BH";src:url('assets/fonts/BlackHanSans-Regular.ttf')}
@font-face{font-family:"Pre";src:url('assets/fonts/PretendardVariable.ttf');font-weight:100 900}
html,body{margin:0;background:#000}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;background:${P.navy};font-family:"Pre",sans-serif}
#stage{position:absolute;inset:0}
.cut{position:absolute;inset:0;overflow:hidden}
[data-card],#badge,#endtag{position:absolute;inset:0;pointer-events:none}
.noti,.badge,.endbg,.endc{pointer-events:auto}
.ph{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform-origin:50% 50%}
.cut::after{content:"";position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,.38),rgba(0,0,0,0) 40%,rgba(0,0,0,0) 52%,rgba(0,0,0,.5))}
.flipc{position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding-bottom:420px;box-sizing:border-box} /* 쌓인 알림(위)·자막(1150) 아래 빈 자리 */
.flipc span{font-family:"BH";font-size:150px;color:${P.ink}}
.noti{position:absolute;left:60px;right:60px;background:${P.card};border-radius:38px;padding:24px 32px 28px;box-shadow:0 18px 44px rgba(0,0,0,.38);color:${P.ink};transform-origin:50% 0}
.nh{display:flex;align-items:center;gap:14px;font-size:30px;color:#5a5f6a;font-weight:600;height:46px}
.nh i,.badge i,.eh i{font-style:normal;background:${P.red};color:#fff;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:900}
.nh i{width:46px;height:46px;font-size:28px}.nh em{margin-left:auto;font-style:normal;font-size:28px}
.nt{margin-top:16px;font-size:48px;font-weight:800;white-space:nowrap;display:flex;align-items:center;gap:14px;letter-spacing:-0.01em}
.nt s{text-decoration:none;background:${P.red};color:#fff;font-size:30px;padding:4px 14px;border-radius:10px}
.nbig{margin-top:4px;font-family:"BH";font-size:150px;line-height:1;display:flex;align-items:baseline;gap:8px}.nbig b{font-weight:400}.nbig small{font-size:74px}
.nbig u{text-decoration:none;font-family:"Pre";font-weight:900;font-size:36px;color:#fff;background:${P.red};padding:6px 16px;border-radius:12px;margin-left:auto;align-self:center}
.ntx{margin-top:10px;font-size:44px;font-weight:700;color:#3a3f4a}
.chips{margin-top:18px;display:flex;gap:20px;flex-wrap:nowrap}.chips span{background:#EDEFF3;border-radius:999px;padding:10px 14px;font-size:32px;font-weight:800;white-space:nowrap}
.rows{margin-top:18px}.r{display:flex;justify-content:space-between;align-items:center;height:86px;padding:0 24px;margin-top:22px;border-radius:18px;background:#EDEFF3;font-size:42px;font-weight:800}
.r b{font-family:"BH";font-weight:400;font-size:64px}.r.on{background:${P.ink};color:#fff}.r.on b{color:${P.accent}}
.calc{margin-top:10px;display:flex;flex-direction:column}.calc span{font-size:40px;font-weight:700;color:#5a5f6a}.calc b{font-family:"BH";font-weight:400;font-size:100px;line-height:1.1}
.btns{margin-top:20px;display:flex;gap:26px}.btns span{flex:1;text-align:center;background:${P.ink};color:#fff;border-radius:22px;padding:22px 8px;font-size:44px;font-weight:900;white-space:nowrap}
.btns.one span{background:${P.red}}
.badge{position:absolute;left:60px;top:126px;display:flex;align-items:center;gap:12px;background:rgba(11,18,32,.62);border-radius:999px;padding:8px 22px 8px 8px}
.badge i{width:44px;height:44px;font-size:26px;border-radius:999px}.badge span{color:#fff;font-weight:800;font-size:32px}
.sub{position:absolute;left:60px;right:60px;top:1150px;text-align:center;white-space:nowrap;z-index:60}
.sub span{display:inline-block;font-family:"Pre";font-weight:900;font-size:72px;color:${P.white};paint-order:stroke fill;-webkit-text-stroke:12px #000;letter-spacing:-0.02em}
.sub .hl{color:${P.accent}}
.endbg{position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,#1f3550,#0B1220 70%)}
.endc{position:absolute;left:90px;right:90px;top:560px;background:${P.card};border-radius:56px;padding:40px 48px 52px;color:${P.ink};text-align:center;box-shadow:0 30px 70px rgba(0,0,0,.5)}
.eh{display:flex;align-items:center;gap:16px;font-size:34px;color:#5a5f6a;font-weight:600}.eh i{width:64px;height:64px;font-size:38px;border-radius:16px}.eh em{margin-left:auto;font-style:normal}
.et{margin-top:34px;font-family:"BH";font-size:122px;line-height:1.05;color:${P.ink}}
.es{margin-top:20px;font-size:48px;font-weight:800;color:#3a3f4a}
.eb{display:inline-block;margin-top:30px;background:${P.red};color:#fff;font-size:56px;font-weight:900;padding:20px 80px;border-radius:999px}
.sent{display:none}
.cmark{display:none}
.bigw,.tbw,.tbr-w{position:absolute;inset:0;pointer-events:none}
.bign{position:absolute;left:60px;right:60px;top:800px;text-align:center;font-family:"BH";line-height:1.05;color:#fff;paint-order:stroke fill;-webkit-text-stroke:14px #000;white-space:nowrap;pointer-events:auto}
.tbl{position:absolute;left:60px;right:60px;background:${P.card};border-radius:38px;padding:24px 32px 28px;box-shadow:0 18px 44px rgba(0,0,0,.38);color:${P.ink};box-sizing:border-box;pointer-events:auto}
.tbl .tt{margin-top:10px;font-size:44px;font-weight:900}
.tbl.receipt{border-radius:14px;background:#FBFAF6}
.tbr{position:absolute;left:32px;right:32px;height:114px;display:flex;flex-direction:column;justify-content:center;border-bottom:3px solid #E2E4EA;pointer-events:auto}
.tbr span{font-size:32px;font-weight:700;color:#5a5f6a;white-space:nowrap;line-height:1.1}.tbr b{font-size:46px;font-weight:900;color:${P.ink};white-space:nowrap;line-height:1.15}.tbr b.money{font-family:"BH";font-weight:400;font-size:66px;line-height:1}
.tbr.rc{border-bottom:3px dashed #C9CCD4}
.tbr.tot{background:${P.accent};border-radius:14px;padding:0 18px;border-bottom:none}
.dev-bottom .sub{top:300px}`;
const doc = `<!doctype html><html><head><meta charset="utf-8"><script src="assets/gsap.min.js"></script><style>${css}</style></head><body>
<div id="root" class="v2 dev-${DEV}" data-q3="N" data-composition-id="q4" data-cut="ig" data-start="0" data-duration="${END}" data-width="1080" data-height="1920">
<div id="stage">
${html}</div>
<audio id="mix" src="assets/mix.wav" data-start="0" data-duration="${END}" data-track-index="50"></audio>
</div>
<script>window.__timelines=window.__timelines||{};const tl=gsap.timeline({paused:true});
${tw}window.__timelines["q4"]=tl;</script></body></html>`;
writeFileSync(join(EP, "index.html"), doc);
writeFileSync(join(EP, "hyperframes.json"), JSON.stringify({ $schema: "https://hyperframes.heygen.com/schema/hyperframes.json", paths: { blocks: "compositions", components: "compositions/components", assets: "assets" } }, null, 1));
writeFileSync(join(EP, "fx-plan.json"), JSON.stringify({ fx: cuts.map((c, i) => ({ t: c.start, cut: c.id, img: c.file || c.kind, fx: fx[i] || "켄번스만" })), check: chk, sfx: parts.filter((p) => p.role).map((p) => ({ at: +p.at.toFixed(2), role: p.role, file: basename(p.f) })), credits: credits(used) }, null, 1));
// 출처(화면에는 안 씀): 실제 영상 sources/real/_real.json·segments.json, 항구 사진 _meta.json, 배 사진 photos.mjs
const real = existsSync(join(ROOT, "sources/real/_real.json")) ? JSON.parse(readFileSync(join(ROOT, "sources/real/_real.json"), "utf8")) : [];
const segs = existsSync(join(ROOT, "sources/real/segments.json")) ? JSON.parse(readFileSync(join(ROOT, "sources/real/segments.json"), "utf8")) : [];
const credOf = (img) => {
  const b = basename(img);
  const sg = segs.find((s) => `${s.seg_id}.mp4` === b); if (sg) { const r = real.find((x) => x.id === sg.src_id) || {}; return { file: b, author: r.author, license: r.license, page: r.url, title: r.title, source: r.source }; }
  const q = join(ROOT, "sources/photos/q3");
  const pm = existsSync(join(q, "_meta.json")) ? Object.values(JSON.parse(readFileSync(join(q, "_meta.json"), "utf8"))).flat() : [];
  const p = pm.find((x) => basename(x.file || "") === b); if (p) return { file: b, author: p.author, license: p.license, page: p.page, title: p.title };
  const k = photoOf(b); if (k) return { file: b, author: k.author, license: k.license, page: k.page, title: k.title };
  // 커먼즈 분류에서 받은 배·도시 사진(kit/shipphoto.mjs 캐시 _shipcat.json)·항구 대표 사진(kit/portphoto.mjs 캐시 _ports.json)
  for (const cf of ["sources/photos/_shipcat.json", "sources/photos/_ports.json"]) {
    const c = existsSync(join(ROOT, cf)) ? JSON.parse(readFileSync(join(ROOT, cf), "utf8")) : {};
    const x = Object.values(c).filter(Array.isArray).flat().find((y) => y && basename(y.file || "") === b);
    if (x) return { file: b, author: x.author, license: x.license, page: x.page, title: x.title };
  }
  return { file: b, author: "?", license: "?" };
};
writeFileSync(join(EP, "q4-manifest.json"), JSON.stringify({ id: S.id, duration_s: END, body_s: BODY, chars, rate: +(chars / (BODY - 0.3)).toFixed(2),
  lines: lines.map((l) => ({ id: l.id, role: l.role || "", say: l.say, start: l.start, end: +l.end.toFixed(3), vo: l.vo, gap: l.gap })), notis: notis.map((n) => ({ id: n.id, kind: n.kind, at: n.at, until: life[n.id] })),
  cuts: cuts.map((c) => ({ id: c.id, line: c.line, img: c.file || c.kind, start: c.start, dur: c.dur })), cards, photos: [...new Set(cuts.filter((c) => c.img).map((c) => c.img))].map(credOf) }, null, 1));
writeFileSync(join(EP, "caption.txt"), S.caption || "");
log(`index.html ${END}초 · 컷 ${cuts.length} · 알림 ${notis.length} · 자막 ${subs.length} · 효과 ${JSON.stringify(chk)}`);

// ── 8. 렌더 ──
if (flag("--no-render")) process.exit(0);
try { run("node", [HF, "check", "--json"], { cwd: EP }); } catch (e) { writeFileSync(join(EP, "out/check.json"), String(e.stdout || "")); log("hyperframes check 경고/오류 → out/check.json"); }
const t0 = Date.now();
run("node", [HF, "render", "-o", "out/master.mp4"], { cwd: EP, timeout: 900000 });
const outMp4 = join(EP, "out", `${S.id}-reels.mp4`);
run("ffmpeg", ["-y", "-loglevel", "error", "-i", join(EP, "out/master.mp4"), "-i", join(EP, "assets/mix.wav"), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", outMp4]);
log(`렌더 ${Math.round((Date.now() - t0) / 1000)}초 → out/${basename(outMp4)}`);
