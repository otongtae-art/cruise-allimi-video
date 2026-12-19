// 크루즈로그 릴스·쇼츠 공통 틀 (2026-12-02 확장)
// 장면 두 종류:
//   ① 영상·사진 장면  { clip | img, strip, key, lines, log, pill, note }  (화면에 출처·자료화면 표기는 하지 않는다)  — 첫 장면(훅)과 전환용
//   ② 그래픽 장면     { gfx: {type: ...}, kicker, title, big, bigSub, broll[], srcId }  — 뒤에 자료화면, 출처는 데이터에만
// 공통: say(읽을 문장), dur(최소 길이, 목소리가 길면 늘어난다)
// 안전 영역(릴스·쇼츠 공통): 가로 192~888(화면 가운데 대칭), 세로 288~1248. 읽는 글자는 전부 이 안에 둔다.
// 외부에서 불러오는 것 없음: gsap 은 kit/vendor 에서 복사한다.
import { writeFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { sfx as bankSfx } from "./sfxbank.mjs";
import { TAG, TAG_SAY, endtagHtml, endtagTw } from "./endtag.mjs";
import { kindStyle } from "./allimi.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GFX_CSS, gfxHtml, gfxTexts, C, esc, shape, setNoBreak, noBreakNames, bell } from "./gfx.mjs";
import { hookV3, infoV3, allimiV3, brandV3, capsV3, ALERT_LAND3, setDisplay, displayFile, BODY, setStyle, isV4, titleLines, hookNote } from "./v3.mjs";

const KIT = dirname(fileURLToPath(import.meta.url));
const W = 1080, H = 1920;
export const SAFE = { l: 192, r: 888, t: 288, b: 1248 }; // 가로 192~888 = 화면 가운데(540) 기준 좌우 대칭. 쇼츠(48~888)·릴스(65~1015) 둘 다 안(2026-12-03)
// 읽는 글자의 오른쪽 끝은 780px 까지(840px 아래는 틱톡·릴스 버튼 자리). 끝 화면만 768px 폭 가운데 정렬
export const CONTENT_R = 888;
const COLW = SAFE.r - SAFE.l, COL = CONTENT_R - SAFE.l, CX = SAFE.l + COLW / 2, TOP = SAFE.t;
// 레퍼런스 반영 배치(2026-12-02, 스타일지침 '레퍼런스 분석' 장):
//   288~454 고정 제목(두 줄 띠) · 480~1100 정보 판(또는 핵심 숫자 한 방) · 1124~1240 내레이션 자막 · 뒤에는 늘 자료화면
const HEAD_B = 454, COL_T = 510, COL_B = 1100, CAP_T = 1124, CAP_B = 1240;
export const BRAND = { name: "크루즈알리미", en: "CRUISE ALLIMI", navy: C.navy, coral: C.coral, yellow: C.yellow, pink: "#ff4fa3", cyan: "#4fe3ff", ink: C.ink };
const FONT = `@font-face{font-family:"Noto Sans KR";src:url('assets/fonts/NotoSansKR-sub.ttf');font-weight:100 900}`;

// 글 폭 어림(em): 한글 1, 숫자·영문 .6, 공백 .28, 문장부호 .4 → 자간 -0.04em 반영
export function widthEm(t) {
  let w = 0;
  for (const ch of String(t).replace(/\[|\]/g, "")) {
    if (/[가-힣]/.test(ch)) w += 0.98;
    else if (/[0-9A-Za-z]/.test(ch)) w += 0.6;
    else if (ch === " " || ch === " ") w += 0.28;
    else if (/[~‘’'·!?,.()]/.test(ch)) w += 0.42;
    else w += 0.9;
    w -= 0.04;
  }
  return w;
}
const fit = (t, max, width = COL) => Math.min(max, Math.floor(width / Math.max(1, widthEm(t))));
const hl = (t, color) => t.replace(/\[(.+?)\]/g, `<span style="color:${color}">$1</span>`);

// ── 그래픽 장면 글자 크기 재기: 장면들을 한 쪽에 늘어놓고 크롬으로 28~60px 을 2px씩 넣어 보며
// 본문이 칸(세로)과 칸 안 상자(가로)를 넘지 않는 가장 큰 크기를 찾는다. 없으면 null.
const CHROME = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
export const FS_MIN = 34, FS_MAX = 60; // 최소 34px(2026-12-03 대장 디자인 검토 C-7)
function measureFit(out, gbeats) {
  if (!CHROME) return {};
  const parts = gbeats.map((b) => ({ id: b.id, ...gfxBeatHtml(b, 0, FS_MIN, true) }));
  const ids = parts.map((p) => p.id);
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style>
${parts.map((p) => `<style>${p.css.replace("#root{position:absolute;inset:0;", `#m-${p.id}{position:relative;width:${W}px;height:${H}px;`)}</style>`).join("\n")}
</head><body>${parts.map((p) => `<div id="m-${p.id}">${p.body}</div>`).join("")}<pre id="fit-out">wait</pre>
<script>
document.fonts.ready.then(() => {
  const res = {};
  for (const id of ${JSON.stringify(ids)}) {
    const col = document.getElementById(id + "-col"), bodyEl = document.getElementById(id + "-body"), gEl = document.getElementById(id + "-g");
    const fits = () => bodyEl.clientHeight > 0 && bodyEl.scrollHeight <= bodyEl.clientHeight + 1 && [...gEl.querySelectorAll("div,span,b")].every((e) => !e.clientWidth || e.scrollWidth <= e.clientWidth + 1);
    let best = null;
    for (let f = ${FS_MIN}; f <= ${FS_MAX}; f += 2) { col.style.fontSize = f + "px"; if (fits()) best = f; else if (best != null) break; }
    // 판 높이: 고른 크기에서 실제 글자 높이(제목+본문)만큼만(2026-12-03 판 위가 비어 보임)
    let h = null;
    if (best != null) { col.style.fontSize = best + "px"; const hd = document.getElementById(id + "-hd"); h = Math.ceil(hd.offsetHeight + 16 + gEl.scrollHeight + 12); }
    res[id] = { fs: best, h };
  }
  document.getElementById("fit-out").textContent = JSON.stringify(res);
});
</script></body></html>`;
  const page = join(out, ".measure.html");
  writeFileSync(page, html);
  const dom = execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--allow-file-access-from-files", "--virtual-time-budget=8000", "--dump-dom", pathToFileURL(page).href], { maxBuffer: 1 << 26 }).toString();
  const m = dom.match(/<pre id="fit-out">([^<]*)<\/pre>/);
  try { return JSON.parse(m[1]); } catch { console.warn("글자 크기 재기 실패 — 기본 크기로 둡니다"); return {}; }
}

// 줄 수에 맞춰 글자 크기를 고른다(재기가 안 될 때 쓰는 기본값)
function autoFs(g) {
  const n = (g.rows || g.items || []).length + (g.note ? 1 : 0) + (g.type === "incl" ? Math.ceil(((g.yes?.items?.length || 0) + (g.no?.items?.length || 0)) / 2) + 1 : 0);
  const per = { size: 2.6, table: 2.3, days: 2.2, steps: 2.2, list: 2.0, facts: 1.6, incl: 1.5 }[g.type] || 1.5;
  return Math.max(34, Math.min(40, Math.floor(620 / Math.max(1, n * per * 1.25))));
}
// 판 모양 세 가지를 장면마다 돌려 쓴다(같은 카드가 계속 나오면 틀로 찍은 티가 난다, 2026-12-02 AI 티 제거)
//  0 둥근 카드 · 1 화면 끝까지 닿는 띠 · 2 왼쪽 색 막대가 달린 각진 카드
const PANEL = [
  (id, colH) => `#${id}-panel{position:absolute;left:${SAFE.l - 28}px;top:${COL_T - 26}px;width:${COL + 56}px;height:${colH + 52}px;background:rgba(9,38,52,.9);border-radius:30px;box-shadow:0 18px 50px rgba(0,0,0,.35)}`,
  (id, colH) => `#${id}-panel{position:absolute;left:0;top:${COL_T - 30}px;width:${W}px;height:${colH + 60}px;background:linear-gradient(180deg,rgba(6,30,42,.93),rgba(9,44,58,.93));border-top:6px solid ${C.yellow};border-bottom:6px solid ${C.yellow}}`,
  (id, colH) => `#${id}-panel{position:absolute;left:${SAFE.l - 40}px;top:${COL_T - 26}px;width:${COL + 68}px;height:${colH + 52}px;background:rgba(10,34,44,.92);border-left:14px solid ${C.peach};border-radius:6px;box-shadow:16px 16px 0 rgba(0,0,0,.35)}`,
];
const PANEL_IN = [
  (id, at) => `tl.fromTo("#${id}-panel", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: .3, ease: "power3.out" }, ${at});`,
  (id, at) => `tl.fromTo("#${id}-panel", { scaleY: 0, transformOrigin: "50% 50%" }, { scaleY: 1, duration: .32, ease: "power3.out" }, ${at});`,
  (id, at) => `tl.fromTo("#${id}-panel", { opacity: 0, x: -80 }, { opacity: 1, x: 0, duration: .32, ease: "power3.out" }, ${at});`,
];
// ── 장면 전환(2026-12-05 대장 A-3): 컷 대신 앞 장면 위로 새 장면이 들어온다. 앞 장면은 TR 초 더 이어진다(겹침)
//  wipe: 오른쪽에서 노란 선이 쓸고 지나가며 새 장면(같은 흐름의 다음 정보)
//  iris: 가운데서 둥글게 열림(훅 → 첫 정보, '들어가 보자')
//  push: 새 장면이 카드처럼 덮으며 밀려 들어옴(다른 갈래 — 배·항로가 바뀔 때)
// 레지스트리 whip-pan-cut·iris-reveal 의 방식(한 줄로 밀기, 원 마스크, power3.inOut 0.4~0.55초)을 장면 합성에 맞게 옮김
export const TR = 0.42;
const TR_JS = {
  wipe: (id) => `tl.fromTo("#${id}-tr", { clipPath: "inset(0% 0% 0% 100%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: ${TR}, ease: "power3.inOut" }, 0);
  tl.fromTo("#${id}-edge", { x: ${W} }, { x: -24, duration: ${TR}, ease: "power3.inOut" }, 0);`,
  iris: (id) => `tl.fromTo("#${id}-tr", { clipPath: "circle(0% at 50% 45%)" }, { clipPath: "circle(80% at 50% 45%)", duration: .5, ease: "expo.out" }, 0);
  tl.fromTo("#${id}-trs", { scale: 1.12 }, { scale: 1, duration: .6, ease: "expo.out" }, 0);`,
  push: (id) => `tl.fromTo("#${id}-tr", { x: ${W} }, { x: 0, duration: ${TR}, ease: "power3.inOut" }, 0);`,
};
const trWrap = (b, inner) => `
    <div id="${b.id}-tr" data-layout-allow-overflow style="position:absolute;inset:0;overflow:hidden;background:${b.gfx ? C.navy : "#000"}${b.tr === "push" ? ";box-shadow:-28px 0 50px rgba(0,0,0,.5)" : ""}"><div id="${b.id}-trs" style="position:absolute;inset:0">${inner}
    </div></div>${b.tr === "wipe" ? `
    <div id="${b.id}-edge" data-layout-ignore style="position:absolute;left:0;top:0;width:24px;height:${H}px;background:${C.yellow}"></div>` : ""}`;
// 숫자 세기(2026-12-05 A-2): '171,598톤'·'58㎡'처럼 숫자+짧은 단위면 0 에서 올라간다. 타임라인 시간으로만 정해진다(재생할 때마다 같음)
const COUNT_JS = `function countUp(tl, els, at, dur) { els.forEach((el) => { const full = el.getAttribute("data-full") || el.textContent.trim(); const m = full.match(/^(\\d[\\d,]*(?:\\.\\d+)?)(\\D{0,3})$/); if (!m) return; el.setAttribute("data-full", full); const n = parseFloat(m[1].replace(/,/g, "")), dec = (m[1].split(".")[1] || "").length, comma = m[1].includes(","); const fmt = (v) => { const s = v.toFixed(dec); return (comma ? Number(s).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s) + m[2]; }; const o = { v: 0 }; el.textContent = fmt(0); tl.fromTo(o, { v: 0 }, { v: n, duration: dur, ease: "power2.out", onUpdate: () => { el.textContent = fmt(o.v); } }, at); }); }`;
// 그래픽 종류마다 다른 등장(같은 등장을 모든 장면에 반복하지 않는다): 처음 값과 곡선
const ENTER = {
  table: `{ opacity: 0, x: -40 }`, days: `{ opacity: 0, x: -40 }`, steps: `{ opacity: 0, x: -40 }`,
  facts: `{ opacity: 0, scale: .86 }`, size: `{ opacity: 0, y: 16 }`, list: `{ opacity: 0, y: 20 }`,
  fare: `{ opacity: 0, scale: .94 }`, route: `{ opacity: 0, y: 14 }`, vs: `{ opacity: 0, y: 24 }`, allimi: `{ opacity: 0, x: 50 }`,
};
function gfxBeatHtml(b, i, fsFit, partsOnly = false) {
  const id = b.id, md = (b.mdur || b.dur) + (b.tail || 0);
  const pv = (b.panel ?? i) % PANEL.length;
  // 제목: 한 줄에 들어가면 크게, 아니면 두 줄(42px)
  const one = fit(b.title || "", 54);
  const tSize = one >= 42 ? one : 42;
  // 판 크기: 위 고정 제목(~454)과 아래 자막(1124~) 사이. 출처 줄은 없다(2026-12-02 대표 지시: 화면에 출처 표기 안 함)
  //  - 글자: 만들 때 헤드리스 크롬으로 재서(measureFit) 본문이 칸을 넘지 않는 가장 큰 크기를 장면에 고정한다(34~60px)
  //  - 지도: 남는 높이를 어림해 지도 세로 비율을 정한다(b.mapShrink 가 있으면 그만큼 줄인다)
  const colH = b.fitH ? Math.min(COL_B - COL_T, b.fitH) : COL_B - COL_T;
  const hdrH = (b.kicker ? 36 : 0) + (b.title ? (one >= 42 ? tSize * 1.18 : 42 * 1.18 * 2) : 0) + 16;
  const bodyH = colH - hdrH - 12;
  if (b.gfx.type === "route") {
    const fs0 = b.gfx.fs || 34;
    const lines = (t, k) => (t ? Math.ceil((widthEm(t) * fs0 * k) / COL) : 0);
    const chainT = b.gfx.chain === false ? "" : b.gfx.stops.map((s) => s.name).join(" → ");
    const textH = lines(chainT, 1.02) * fs0 * 1.02 * 1.3 + lines(b.gfx.note, 0.84) * fs0 * 0.84 * 1.35 + fs0 * 0.45 * 2 + 12;
    b.gfx = { ...b.gfx, fs: fs0, ratio: +Math.min(1.1, Math.max(0.3, (bodyH - textH) / COL - (b.mapShrink || 0))).toFixed(3) };
  }
  const g = gfxHtml(b.gfx, id, COL);
  // 배경 자료화면: 장면 길이를 2.6~3.2초 조각으로 나눠 조각마다 다른 화면(레퍼런스 컷 평균 2~3초)
  const broll = b.broll || [];
  const nSeg = broll.length ? (isV4() ? Math.min(broll.length, Math.max(1, Math.ceil(md / 1.6))) : Math.max(1, Math.ceil(md / 2.0))) : 0; /* v4: 돌려 쓰지 않음(대장 12-14) */ // 2026-12-05: 분양통 실측 컷 평균 1.5~2.0초에 맞춰 2초 넘지 않게(예전 3.2초), 모자라면 돌려 쓴다
  const seg = nSeg ? +(md / nSeg).toFixed(3) : 0;
  const T = b.tr ? 0.16 : 0; // 전환이 반쯤 열린 뒤부터 판이 들어온다
  // 핵심 숫자 한 방(2026-12-05 A-5 '숫자 하나 전체 화면'): 판 없이 숫자만 크게, 0 에서 세어 올라간 뒤 판이 들어온다
  const bigEnd = b.big ? +(T + Math.min(1.8, Math.max(1.3, b.dur * 0.32))).toFixed(2) : 0;
  const bigSize = b.big ? fit(b.big, 230, COL) : 0;
  const css = `${FONT}
  #root{position:absolute;inset:0;font-family:"Noto Sans KR",sans-serif;overflow:hidden;color:#fff}
  #${id}-bgv{position:absolute;inset:0;overflow:hidden}
  #${id}-bgv video{position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover}
  #${id}-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,22,30,.55) 0%,rgba(6,22,30,.25) 24%,rgba(6,22,30,.25) 56%,rgba(6,22,30,.7) 100%)}
  ${PANEL[pv](id, colH)}
  #${id}-col{position:absolute;left:${SAFE.l}px;top:${COL_T}px;width:${COL}px;height:${colH}px;display:flex;flex-direction:column;gap:16px;font-size:${fsFit || b.gfx.fs || autoFs(b.gfx)}px}
  #${id}-body{flex:1;display:flex;flex-direction:column;justify-content:safe center;padding-bottom:12px;min-height:0}
  #${id}-kk{font-size:34px;font-weight:800;color:${C.peach};letter-spacing:-.5px;line-height:1.2}
  #${id}-tt{font-size:${tSize}px;font-weight:900;letter-spacing:-${Math.round(tSize * 0.04)}px;line-height:1.18;word-break:keep-all;text-wrap:balance}
  #${id}-tt .mk{color:${C.yellow};position:relative} #${id}-tt .mkb{position:absolute;left:0;right:0;bottom:.02em;height:.13em;background:${C.yellow};border-radius:.07em;transform-origin:0 50%}
  #${id}-big{position:absolute;left:${SAFE.l}px;width:${COL}px;top:${COL_T - 60}px;height:${colH + 60}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}
  #${id}-bign{font-size:${bigSize}px;font-weight:900;letter-spacing:-${Math.round(bigSize * 0.05)}px;line-height:1.02;color:${C.yellow};white-space:nowrap;font-variant-numeric:tabular-nums;-webkit-text-stroke:${Math.round(bigSize * 0.055)}px #000;paint-order:stroke fill;text-shadow:0 10px 0 rgba(0,0,0,.35)}
  #${id}-bigs{font-size:52px;font-weight:900;color:#fff;letter-spacing:-1.5px;-webkit-text-stroke:8px #000;paint-order:stroke fill;white-space:nowrap}
  ${GFX_CSS}`;
  const inner = `
    <div id="${id}-bgv" data-layout-ignore>${Array.from({ length: nSeg }, (_, k) => broll[k % broll.length]).map((c, k) => `<video id="${id}-v${k}" class="clip" data-start="${(k * seg).toFixed(3)}" data-hf-media-start-basis="local" data-duration="${seg}" data-media-start="0" muted playsinline src="assets/bg/${c.split("/").pop()}"></video>`).join("")}</div>
    <div id="${id}-shade" data-layout-ignore></div>
    <div id="${id}-panel" data-layout-ignore></div>
    <div id="${id}-col" data-hold>
      <div id="${id}-hd">${b.kicker ? `<div id="${id}-kk">${esc(b.kicker)}</div>` : ""}${b.title ? `<div id="${id}-tt">${esc(b.title).replace(/\[(.+?)\]/g, '<span class="mk">$1<i class="mkb"></i></span>')}</div>` : ""}</div>
      <div id="${id}-body">${g.html}</div>
    </div>
    ${b.big ? `<div id="${id}-big"><div id="${id}-bign">${esc(b.big)}</div>${b.bigSub ? `<div id="${id}-bigs">${esc(b.bigSub)}</div>` : ""}</div>` : ""}`;
  const body = b.tr ? trWrap(b, inner) : `<div id="${id}-tr" style="position:absolute;inset:0;background:${C.navy}">${inner}</div>`;
  if (partsOnly) return { css, body };
  const t0 = bigEnd ? bigEnd + 0.05 : T;
  const type = b.gfx.type;
  const js = `
  ${COUNT_JS}
  const tl = gsap.timeline({ paused: true });
  ${b.tr ? TR_JS[b.tr](id) : ""}
  ${Array.from({ length: nSeg }).map((_, k) => `tl.fromTo("#${id}-v${k}", { scale: 1.1 }, { scale: 1.0, duration: ${seg}, ease: "none" }, ${(k * seg).toFixed(3)});`).join("\n  ")}
  ${b.big
    ? `tl.fromTo("#${id}-big", { opacity: 0, scale: 1.8, rotation: -7 }, { opacity: 1, scale: 1, rotation: 0, duration: .22, ease: "back.out(1.3)" }, ${(T + 0.02).toFixed(2)});
  tl.fromTo("#${id}-trs", { x: 0 }, { x: 9, duration: .04, yoyo: true, repeat: 3, ease: "none" }, ${(T + 0.22).toFixed(2)}); // 도장이 찍히는 순간 짧게 흔들림
  countUp(tl, [document.querySelector("#${id}-bign")], ${(T + 0.04).toFixed(2)}, ${Math.min(0.85, bigEnd - T - 0.45).toFixed(2)});
  ${b.bigSub ? `tl.fromTo("#${id}-bigs", { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: .26, ease: "power3.out" }, ${(T + 0.3).toFixed(2)});` : ""}
  tl.to("#${id}-big", { opacity: 0, scale: .92, duration: .16, ease: "power2.in" }, ${(bigEnd - 0.16).toFixed(2)});
  tl.fromTo("#${id}-col", { opacity: 0 }, { opacity: 1, duration: .01 }, ${t0.toFixed(2)});`
    : ""}
  ${PANEL_IN[pv](id, t0.toFixed(2))}
  tl.fromTo("#${id}-hd", { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: .28, ease: "power3.out" }, ${(t0 + 0.04).toFixed(2)});
  gsap.utils.toArray("#${id}-tt .mkb").forEach((el) => tl.fromTo(el, { scaleX: 0 }, { scaleX: 1, duration: .38, ease: "power2.out" }, ${(t0 + 0.36).toFixed(2)})); // 노란 밑줄 쓸기
  // 줄마다 차례로: 간격은 뒤로 갈수록 줄어든다(같은 간격 금지 — choreograph)
  const rows = gsap.utils.toArray("#${id}-g .r");
  const step = Math.min(.3, ${Math.max(0.3, b.dur * 0.5 - t0).toFixed(2)} / Math.max(1, rows.length));
  let at = ${(t0 + 0.2).toFixed(2)};
  rows.forEach((el, k) => {
    let from = ${ENTER[type] || `{ opacity: 0, y: 18 }`}, ease = "power3.out";
    ${type === "incl" ? `from = { opacity: 0, x: k % 2 ? 70 : -70 };` : ""}
    ${type === "qa" ? `if (el.classList.contains("g-a")) { from = { opacity: 0, scale: .72 }; ease = "back.out(1.8)"; } else if (el.classList.contains("g-q")) from = { opacity: 0, x: -40 };` : ""}
    ${type === "facts" ? `ease = "back.out(1.6)";` : ""}
    tl.fromTo(el, from, { opacity: 1, x: 0, y: 0, scale: 1, duration: .34, ease }, at);
    el.querySelectorAll(".g-ic").forEach((ic) => tl.fromTo(ic, { scale: 0 }, { scale: 1, duration: .3, ease: "back.out(2.6)" }, at + .16));
    el.querySelectorAll(".ckp").forEach((p) => tl.fromTo(p, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: .28, ease: "power2.out" }, at + .18));
    el.querySelectorAll(".bar").forEach((br) => tl.fromTo(br, { scaleX: 0, transformOrigin: "0 50%" }, { scaleX: 1, duration: .8, ease: "power3.out" }, at + .1));
    countUp(tl, el.querySelectorAll(".g-szv,.g-fv,.g-vv"), at + .08, .8);
    el.querySelectorAll(".ul").forEach((u) => tl.fromTo(u, { scaleX: 0 }, { scaleX: 1, duration: .32, ease: "power2.out" }, at + .3)); // 증거 밑줄
    at += step * Math.pow(.86, k);
  });
  ${g.extra.line ? `tl.fromTo("${g.extra.line}", { strokeDashoffset: ${g.extra.len} }, { strokeDashoffset: 0, duration: ${Math.min(2.2, b.dur * 0.6).toFixed(2)}, ease: "power1.inOut" }, ${(t0 + 0.26).toFixed(2)});` : ""}
  ${b.mdur && b.mdur > b.dur ? `tl.fromTo(["#${id}-col", "#${id}-panel"], { opacity: 1 }, { opacity: 0, duration: .2 }, ${(b.dur - 0.05).toFixed(2)});` : ""}
  window.__timelines["${id}"] = tl;`;
  return wrap(id, css, body, js);
}

// ── 첫 장면(훅, 2026-12-05 대장 A-1): 판 없이 질문·숫자 한 줄을 화면 가득. 0초에 위 줄이 이미 보이고, 큰 글자는 0.5초 안에 다 내려앉는다
function hookBeatHtml(b) {
  const id = b.id, md = (b.mdur || b.dur) + (b.tail || 0);
  const media = b.img
    ? `<img id="${id}-m" src="assets/${b.img}" alt="" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover;object-position:${b.pos || "50% 50%"}">`
    : `<video id="${id}-m" class="clip" data-start="0" data-duration="${md}" data-media-start="${b.from || 0}" muted playsinline src="assets/${b.clip}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover"></video>`;
  // 큰 글자: 한 줄로 230px 까지, 너무 길면 띄어쓰기에서 두 줄로 나눠 더 크게
  const key = String(b.key || "");
  const words = key.split(" ");
  let lines = [key];
  if (words.length > 1 && fit(key, 230) < 150 && !noBreakNames().some((nm) => key.includes(nm))) {
    let best = null;
    for (let k = 1; k < words.length; k++) { const L = [words.slice(0, k).join(" "), words.slice(k).join(" ")]; const s = Math.min(...L.map((t) => fit(t, 230))); if (!best || s > best.s) best = { L, s }; }
    lines = best.L;
  }
  const keySize = Math.min(...lines.map((t) => fit(t, 230)));
  const stripSize = b.strip ? Math.min(66, fit(b.strip, 66)) : 0;
  const chars = (t) => [...t].map((c) => c === " " ? " " : `<span class="ch">${esc(c)}</span>`).join("");
  const css = `${FONT}
  #root{position:absolute;inset:0;background:#000;font-family:"Noto Sans KR",sans-serif;overflow:hidden;color:#fff}
  #${id}-frame{position:absolute;inset:0;overflow:hidden}
  #${id}-shade{position:absolute;inset:0;background:rgba(4,20,28,.38)}
  #${id}-center{position:absolute;left:${SAFE.l}px;width:${COL}px;top:${SAFE.t}px;height:${SAFE.b - SAFE.t}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px}
  #${id}-strip{font-size:${stripSize}px;font-weight:900;letter-spacing:-2px;color:#fff;white-space:nowrap;line-height:1.2;-webkit-text-stroke:9px #000;paint-order:stroke fill}
  .${id}-kl{font-size:${keySize}px;font-weight:900;letter-spacing:-${Math.round(keySize * 0.045)}px;color:${b.keyColor || C.yellow};white-space:nowrap;line-height:1.06;
    -webkit-text-stroke:${Math.round(keySize * 0.075)}px #000;paint-order:stroke fill;text-shadow:0 ${Math.round(keySize * 0.06)}px 0 rgba(0,0,0,.4)}
  .${id}-kl .ch{display:inline-block}
  #${id}-pill{font-size:52px;font-weight:900;color:${C.ink};background:${C.yellow};padding:10px 36px 14px;border-radius:999px;letter-spacing:-2px;white-space:nowrap;margin-top:10px}
  #${id}-note{font-size:34px;font-weight:600;color:#fff;background:rgba(0,0,0,.6);padding:4px 16px;border-radius:10px;white-space:nowrap}`;
  const body = `
    <div id="${id}-frame" data-layout-allow-overflow><div id="${id}-mw" style="position:absolute;inset:0">${media}</div></div>
    <div id="${id}-shade"></div>
    <div id="${id}-center">${b.strip ? `<div id="${id}-strip">${hl(esc(b.strip), C.yellow)}</div>` : ""}<div id="${id}-key">${lines.map((t, k) => `<div id="${id}-kl${k}" class="${id}-kl">${chars(t)}</div>`).join("")}</div>${b.pill ? `<div id="${id}-pill">${esc(b.pill)}</div>` : ""}${b.note ? `<div id="${id}-note">${esc(b.note)}</div>` : ""}</div>`;
  const [s0, s1] = b.zoom || [1.14, 1.0];
  const js = `
  const tl = gsap.timeline({ paused: true });
  tl.fromTo("#${id}-mw", { scale: ${s0} }, { scale: ${s1}, duration: ${md}, ease: "power1.out" }, 0);
  // 글자마다 아래에서 튀어 오름: 첫 글자 0.02초, 간격은 뒤로 갈수록 짧게 → 마지막 글자도 0.5초 전에 자리
  const cs = gsap.utils.toArray("#${id}-key .ch");
  let at = .02;
  cs.forEach((el, k) => { tl.fromTo(el, { opacity: 0, y: 90, scale: .55 }, { opacity: 1, y: 0, scale: 1, duration: .3, ease: "back.out(2.2)" }, at); at += .06 * Math.pow(.84, k); });
  ${b.strip ? `tl.fromTo("#${id}-strip", { y: 0 }, { y: -6, duration: .3, ease: "power2.out" }, .3);` : ""}
  ${b.pill ? `tl.fromTo("#${id}-pill", { scale: 0, rotation: -6 }, { scale: 1, rotation: 0, duration: .34, ease: "back.out(2.5)" }, .55);` : ""}
  ${b.note ? `tl.fromTo("#${id}-note", { opacity: 0 }, { opacity: 1, duration: .25 }, .7);` : ""}
  ${b.mdur && b.mdur > b.dur ? `tl.fromTo("#${id}-center", { opacity: 1 }, { opacity: 0, duration: .2 }, ${(b.dur - 0.05).toFixed(2)});` : ""}
  window.__timelines["${id}"] = tl;`;
  return wrap(id, css, body, js);
}

// ── 알림 도착(2026-12-07 컨셉 고정 장치 1): 폰 잠금화면처럼 '크루즈알리미' 알림 카드가 위에서 내려오고 띵. 알림 한 줄이 곧 훅
//  b.alert = { kind: "추천 알림", line: "일본 일주 9박 · 1인 US$1,374부터", sub: "2027.7.2 요코하마 출발" }, b.key = 아래 큰 글자(선택)
export const ALERT_LAND = 0.42; // 카드가 자리에 닿는 시각(띵 소리를 여기에 맞춘다)
function alertHookHtml(b) {
  const id = b.id, md = (b.mdur || b.dur) + (b.tail || 0), a = b.alert;
  const media = b.img
    ? `<img id="${id}-m" src="assets/${b.img}" alt="" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover;object-position:${b.pos || "50% 50%"}">`
    : `<video id="${id}-m" class="clip" data-start="0" data-duration="${md}" data-media-start="${b.from || 0}" muted playsinline src="assets/${b.clip}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover"></video>`;
  const one = fit(a.line, 58, COL - 56), lineSize = one >= 46 ? one : 50; // 한 줄에 46px 이상 들어가면 한 줄, 아니면 50px 두 줄
  const keySize = b.key ? Math.min(150, fit(b.key, 150)) : 0;
  const chars = (t) => [...t].map((c) => c === " " ? " " : `<span class="ch">${esc(c)}</span>`).join("");
  const css = `${FONT}
  #root{position:absolute;inset:0;background:#000;font-family:"Noto Sans KR",sans-serif;overflow:hidden;color:#fff}
  #${id}-frame{position:absolute;inset:0;overflow:hidden}
  #${id}-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(4,20,28,.62) 0%,rgba(4,20,28,.3) 45%,rgba(4,20,28,.5) 100%)}
  #${id}-nt{position:absolute;left:${SAFE.l}px;top:${SAFE.t + 104}px;width:${COL}px;background:rgba(248,250,252,.96);color:${C.ink};border-radius:36px;padding:22px 28px 26px;box-shadow:0 18px 50px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:12px}
  #${id}-nt .top{display:flex;align-items:center;gap:14px;font-size:32px;font-weight:800;color:#3c4a52;background:rgba(248,250,252,.96)}
  #${id}-nt .ap{display:flex;width:56px;height:56px;border-radius:13px;overflow:hidden;flex:none}
  #${id}-nt .now{margin-left:auto;font-weight:600;color:#6b7a82}
  #${id}-nt .kd{align-self:flex-start;display:flex;align-items:center;gap:8px;background:${kindStyle(a.kind)?.bg || C.yellow};color:${kindStyle(a.kind)?.fg || C.ink};border-radius:99px;padding:4px 18px 6px 12px;font-size:34px;font-weight:900}
  #${id}-nt .kd .bell{width:34px;height:34px}
  #${id}-nt .ln{font-size:${lineSize}px;font-weight:900;letter-spacing:-1.5px;line-height:1.22;word-break:keep-all;text-wrap:balance;background:rgba(248,250,252,.96)}
  #${id}-nt .sb{font-size:36px;font-weight:700;color:#3c4a52;line-height:1.3;background:rgba(248,250,252,.96)}
  #${id}-key{position:absolute;left:${SAFE.l}px;width:${COL}px;top:${SAFE.t + 580}px;display:flex;justify-content:center}
  .${id}-kl{font-size:${keySize}px;font-weight:900;letter-spacing:-${Math.round(keySize * 0.045)}px;color:${b.keyColor || C.yellow};white-space:nowrap;line-height:1.06;
    -webkit-text-stroke:${Math.round(keySize * 0.075)}px #000;paint-order:stroke fill;text-shadow:0 ${Math.round(keySize * 0.06)}px 0 rgba(0,0,0,.4)}
  .${id}-kl .ch{display:inline-block}`;
  const body = `
    <div id="${id}-frame" data-layout-allow-overflow><div id="${id}-mw" style="position:absolute;inset:0">${media}</div></div>
    <div id="${id}-shade"></div>
    <div id="${id}-nt">
      <div class="top"><span class="ap">${mark(56)}</span><span>${BRAND.name}</span><span class="now">지금</span></div>
      <div class="kd">${bell(34, kindStyle(a.kind)?.fg || C.ink)}<span>${esc(a.kind)}</span></div>
      <div class="ln">${keepDot(a.line)}</div>${a.sub ? `
      <div class="sb">${keepDot(a.sub)}</div>` : ""}
    </div>${b.key ? `
    <div id="${id}-key"><div class="${id}-kl">${chars(b.key)}</div></div>` : ""}`;
  const [s0, s1] = b.zoom || [1.14, 1.0];
  const js = `
  const tl = gsap.timeline({ paused: true });
  tl.fromTo("#${id}-mw", { scale: ${s0} }, { scale: ${s1}, duration: ${md}, ease: "power1.out" }, 0);
  // 알림이 위에서 떨어져 ${ALERT_LAND}초에 닿고, 닿는 순간 살짝 눌렸다 돌아온다(띵과 같은 순간)
  tl.fromTo("#${id}-nt", { y: -${SAFE.t + 360}, opacity: 1 }, { y: 0, duration: ${ALERT_LAND - 0.04}, ease: "power3.out" }, 0.04);
  tl.fromTo("#${id}-nt", { scale: 1 }, { scale: .97, duration: .07, yoyo: true, repeat: 1, ease: "power1.inOut" }, ${ALERT_LAND});
  tl.fromTo("#${id}-nt .kd", { scale: .6, opacity: 0 }, { scale: 1, opacity: 1, duration: .26, ease: "back.out(2.4)" }, ${ALERT_LAND + 0.04});
  tl.fromTo("#${id}-nt .kd .bell", { rotation: -22 }, { rotation: 0, duration: .5, ease: "elastic.out(1.2,.35)", transformOrigin: "50% 10%" }, ${ALERT_LAND + 0.04});
  ${b.key ? `const cs = gsap.utils.toArray("#${id}-key .ch");
  let at = ${ALERT_LAND + 0.3};
  cs.forEach((el, k) => { tl.fromTo(el, { opacity: 0, y: 90, scale: .55 }, { opacity: 1, y: 0, scale: 1, duration: .3, ease: "back.out(2.2)" }, at); at += .05 * Math.pow(.84, k); });` : ""}
  ${b.mdur && b.mdur > b.dur ? `tl.fromTo(["#${id}-nt", "#${id}-key"].filter((s) => document.querySelector(s)), { opacity: 1 }, { opacity: 0, duration: .2 }, ${(b.dur - 0.05).toFixed(2)});` : ""}
  window.__timelines["${id}"] = tl;`;
  return wrap(id, css, body, js);
}

// ── 영상·사진 장면
function mediaBeatHtml(b, i, beats, style) {
  if (i === 0 && b.alert) return alertHookHtml(b);
  if (i === 0 && style !== "kdal" && !b.lines) return hookBeatHtml(b);
  const id = b.id, md = (b.mdur || b.dur) + (b.tail || 0);
  const prevLog = i > 0 ? beats[i - 1].log || "" : "";
  const media = b.img
    ? `<img id="${id}-m" src="assets/${b.img}" alt="" style="position:absolute;${b.pan ? "left:0;top:-60px;height:2300px;width:auto;max-width:none" : `left:0;top:0;width:${W}px;height:${H}px;object-fit:cover;object-position:${b.pos || "50% 50%"}`}">`
    : `<video id="${id}-m" class="clip" data-start="0" data-duration="${md}" data-media-start="${b.from || 0}" muted playsinline src="assets/${b.clip}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover"></video>`;
  const keyColor = b.keyColor || BRAND.yellow;
  const keySize = b.key ? fit(b.key, b.keyMax || 150) : 0;
  const stripSize = b.strip ? fit(b.strip, 58, COL - 60) : 0;
  const kLines = (b.lines || []).map((l) => ({ t: l, s: fit(l, 84) }));
  const kSize = kLines.length ? Math.min(...kLines.map((l) => l.s)) : 0;
  const css = `${FONT}
  #root{position:absolute;inset:0;font-family:"Noto Sans KR",sans-serif;overflow:hidden;color:#fff}
  #${id}-frame{position:absolute;inset:0;overflow:hidden}
  #${id}-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,.14) 30%,rgba(0,0,0,.14) 55%,rgba(0,0,0,.6) 100%)}
  #${id}-log{position:absolute;left:${SAFE.l}px;top:${TOP + 76}px;max-width:640px;background:rgba(0,0,0,.62);border-radius:12px;padding:12px 18px 14px;font-size:34px;font-weight:600;line-height:1.45;letter-spacing:-.5px}
  #${id}-log .p{color:rgba(255,255,255,.5)}
  #${id}-log .c{color:#fff}
  #${id}-center{position:absolute;left:${SAFE.l}px;width:${COL}px;top:${b.centerTop || 600}px;display:flex;flex-direction:column;align-items:center;gap:22px}
  #${id}-strip{font-size:${stripSize}px;font-weight:800;letter-spacing:-1.5px;background:#000;color:#fff;padding:6px 26px 10px;white-space:nowrap;line-height:1.2}
  #${id}-key{font-size:${keySize}px;font-weight:900;letter-spacing:-${Math.round(keySize * 0.04)}px;color:${keyColor};white-space:nowrap;line-height:1.08;
    -webkit-text-stroke:${Math.round(keySize * 0.09)}px #000;paint-order:stroke fill;text-shadow:0 6px 0 rgba(0,0,0,.4)}
  .${id}-kl{font-size:${kSize}px;font-weight:900;letter-spacing:-${Math.round(kSize * 0.04)}px;color:#fff;white-space:nowrap;line-height:1.22;
    -webkit-text-stroke:${Math.round(kSize * 0.13)}px #000;paint-order:stroke fill;text-shadow:0 6px 18px rgba(0,0,0,.45)}
  #${id}-pill{font-size:52px;font-weight:900;color:${BRAND.ink};background:${BRAND.yellow};padding:10px 36px 14px;border-radius:999px;letter-spacing:-2px;white-space:nowrap;margin-top:10px}
  #${id}-note{font-size:34px;font-weight:600;color:#fff;background:rgba(0,0,0,.6);padding:4px 16px;border-radius:10px;white-space:nowrap}`;
  const center = style === "kdal"
    ? kLines.map((l, k) => `<div id="${id}-kl${k}" class="${id}-kl">${hl(esc(l.t), BRAND.yellow)}</div>`).join("")
    : `${b.strip ? `<div id="${id}-strip">${hl(esc(b.strip), BRAND.yellow)}</div>` : ""}${b.key ? `<div id="${id}-key">${esc(b.key)}</div>` : ""}`;
  const inner = `
    <div id="${id}-frame" data-layout-allow-overflow><div id="${id}-mw" style="position:absolute;inset:0">${media}</div></div>
    <div id="${id}-shade"></div>
    ${b.log ? `<div id="${id}-log">${prevLog ? `<div class="p">&gt;&gt; ${esc(prevLog)}</div>` : ""}<div class="c">&gt;&gt; ${esc(b.log)}</div></div>` : ""}
    <div id="${id}-center">${center}${b.pill ? `<div id="${id}-pill">${esc(b.pill)}</div>` : ""}${b.note ? `<div id="${id}-note">${esc(b.note)}</div>` : ""}</div>`;
  const body = b.tr ? trWrap(b, inner) : `<div id="${id}-tr" style="position:absolute;inset:0;background:#000">${inner}</div>`;
  const [s0, s1] = b.zoom || [1.1, 1.0];
  const T = b.tr ? 0.16 : 0;
  const js = `
  const tl = gsap.timeline({ paused: true });
  ${b.tr ? TR_JS[b.tr](id) : ""}
  ${b.pan
    ? `const im = document.querySelector("#${id}-m"); const w = 2300 * (im.naturalWidth / im.naturalHeight || ${b.aspect || 2.057});
  tl.fromTo(im, { x: 0 }, { x: -(w - ${W}), duration: ${md}, ease: "sine.inOut" }, 0);`
    : `tl.fromTo("#${id}-mw", { scale: ${s0}, x: ${b.dx ? -b.dx : 0} }, { scale: ${s1}, x: ${b.dx || 0}, duration: ${md}, ease: "none" }, 0);`}
  ${b.log ? `tl.fromTo("#${id}-log .c", { opacity: ${i === 0 ? 1 : 0}, x: ${i === 0 ? 0 : -16} }, { opacity: 1, x: 0, duration: .25, ease: "power2.out" }, ${(T + 0.05).toFixed(2)});` : ""}
  ${style === "kdal"
    ? kLines.map((_, k) => `tl.fromTo("#${id}-kl${k}", { opacity: ${i === 0 ? 1 : 0}, y: ${i === 0 ? 0 : 26}, scale: ${i === 0 ? 1 : 0.92} }, { opacity: 1, y: 0, scale: 1, duration: .28, ease: "back.out(2)" }, ${(T + 0.06 + k * 0.12 * Math.pow(0.85, k)).toFixed(2)});`).join("\n  ")
    : `${b.strip ? `tl.fromTo("#${id}-strip", { opacity: ${i === 0 ? 1 : 0}, y: ${i === 0 ? 0 : 18} }, { opacity: 1, y: 0, duration: .24, ease: "power3.out" }, ${(T + 0.04).toFixed(2)});` : ""}
  ${b.key ? `tl.fromTo("#${id}-key", { opacity: ${i === 0 ? 1 : 0}, scale: ${i === 0 ? 1 : 1.35} }, { opacity: 1, scale: 1, duration: .3, ease: "back.out(2.4)" }, ${(T + (b.strip ? 0.22 : 0.06)).toFixed(2)});` : ""}`}
  ${b.pill ? `tl.fromTo("#${id}-pill", { scale: 0, rotation: -6 }, { scale: 1, rotation: 0, duration: .34, ease: "back.out(2.5)" }, ${(T + 0.5).toFixed(2)});` : ""}
  ${b.note ? `tl.fromTo("#${id}-note", { opacity: 0 }, { opacity: 1, duration: .25 }, ${(T + 0.7).toFixed(2)});` : ""}
  ${b.mdur && b.mdur > b.dur ? `tl.fromTo(["#${id}-center", "#${id}-log"].filter((s) => document.querySelector(s)), { opacity: 1 }, { opacity: 0, duration: .2 }, ${(b.dur - 0.05).toFixed(2)});` : ""}
  window.__timelines["${id}"] = tl;`;
  return wrap(id, css, body, js);
}
const wrap = (id, css, body, js) => `<template>
  <style>${css}</style>
  <div id="root" data-composition-id="${id}" data-width="${W}" data-height="${H}">${body}
  </div>
  <script>${js}
  </script>
</template>
`;

// ── 줄곧 떠 있는 브랜드 로고(왼쪽 위) + 마지막 마무리 카드
// " · " 로 나뉜 마디는 한 줄 안에 둔다(이름·"2인 1실"이 줄 끝에서 갈리지 않게, 2026-12-09)
// 알림 카드는 " · " 마디마다 한 줄씩 쓴다(줄 끝에 "·"가 남지 않게, 2026-12-09)
const keepDot = (t) => String(t).split(" · ").map((x) => `<span style="display:block">${esc(x)}</span>`).join("");
function brandHtml(total, endDur, endLine, ov = {}) {
  const endAt = +(total - endDur).toFixed(2);
  // 고정 제목(두 줄 띠): 훅 장면이 끝난 뒤부터 끝 화면 전까지. 크기는 각 줄이 본문 칸 폭(660)에 들어가는 만큼
  // 알림 종류 딱지(2026-12-07 컨셉 고정 장치 2): 있으면 위 띠 첫 줄을 노란 딱지(종 그림 + '추천 알림')로 쓰고 제목은 한 줄
  const head = ov.badge ? [(ov.headline || []).slice(-1)[0]].filter(Boolean) : (ov.headline || []).slice(-2);
  const hs = head.map((t, k) => Math.min(k === head.length - 1 ? 62 : 44, fit(t, 62, COL - 44 - (k === 0 && head.length > 1 ? 52 : 0))));
  const headAt = ov.headStart ?? 0;
  // 자막: 내레이션을 짧은 마디로 끊어 목소리 길이에 나눠 보여 준다(레퍼런스: 말하는 내내 자막)
  const caps = ov.caps || [];
  // 끝 문구: 한 줄에 44px 까지, 안 들어가면(정리본 안내처럼 긴 문구) 40px 두 줄
  const oneLine = fit(endLine, 48, COL - 64);
  const lineSize = oneLine >= 38 ? oneLine : 40;
  return `<template>
  <style>${FONT}
  #root{position:absolute;inset:0;font-family:"Noto Sans KR",sans-serif;pointer-events:none}
  #brand-logo{position:absolute;left:${SAFE.l}px;top:${TOP}px;display:flex;align-items:center;gap:12px;background:rgba(13,59,78,.88);border-radius:16px;padding:6px 22px 6px 6px}
  #brand-logo .dot{width:50px;height:50px;display:flex;border-radius:11px;overflow:hidden;box-shadow:0 0 0 2px rgba(255,255,255,.9)}
  #brand-logo .t{font-size:34px;font-weight:900;color:#fff;letter-spacing:-1px}
  #brand-end{position:absolute;inset:0;background:rgba(13,59,78,.9)}
  #head{position:absolute;left:${SAFE.l}px;top:${TOP}px;width:${COL}px;height:${HEAD_B - TOP}px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:10px}
  #head .h{background:${BRAND.navy};color:#fff;font-weight:900;padding:4px 22px 8px;border-radius:12px;line-height:1.22;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.3);display:flex;align-items:center;gap:12px}
  #head .h .hm{display:flex;width:40px;height:40px;border-radius:9px;overflow:hidden;flex:none;box-shadow:0 0 0 2px rgba(255,255,255,.85)}
  #head .h .y{color:${BRAND.yellow}}
  #head .bd{background:${BRAND.yellow};color:${BRAND.ink};font-weight:900;font-size:40px;padding:4px 24px 8px 14px;border-radius:99px;display:flex;align-items:center;gap:10px;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.3)}
  #head .bd .bell{width:40px;height:40px}
  .cap{position:absolute;left:${SAFE.l}px;width:${COL}px;top:${CAP_T}px;height:${CAP_B - CAP_T}px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:50px;font-weight:900;line-height:1.2;letter-spacing:-1.5px;color:#fff;word-break:keep-all;text-wrap:balance}
  /* 밝은 화면에서도 읽히게: 글자 뒤 반투명 검은 띠 + 검은 테(2026-12-03 대장 검토 C-8) */
  .cap .cw{max-width:100%;text-wrap:balance} .cap .ct{background:rgba(0,0,0,.82);border-radius:14px;padding:4px 20px 8px;-webkit-box-decoration-break:clone;box-decoration-break:clone;-webkit-text-stroke:8px #000;paint-order:stroke fill;text-shadow:0 3px 10px rgba(0,0,0,.6)}
  /* 끝 화면은 본문 칸(192~888px, 화면 가운데 대칭)에 가운데 맞춤 */
  #brand-end .in{position:absolute;left:${SAFE.l}px;width:${COL}px;top:${TOP}px;height:${SAFE.b - TOP}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px}
  #brand-end .big{display:flex;align-items:center;gap:20px}
  #brand-end .big .dot{width:104px;height:104px;display:flex;border-radius:23px;overflow:hidden;box-shadow:0 0 0 4px #fff}
  #brand-end .big .t{font-size:100px;font-weight:900;color:#fff;letter-spacing:-6px}
  #brand-end .en{font-size:38px;font-weight:800;color:#f3a28f;letter-spacing:12px}
  /* 끝 안내(2026-12-05 A-7): 노란 띠 안에 크게 — 빈 로고 화면이 아니라 '다음에 할 일'이 남게 */
  #brand-end .line{font-size:${lineSize}px;font-weight:900;color:${BRAND.ink};background:${BRAND.yellow};border-radius:22px;padding:14px 30px 18px;letter-spacing:-1px;margin-top:22px;word-break:keep-all;text-align:center;line-height:1.32;max-width:${COL}px;text-wrap:balance}
  #brand-end .big .t span{display:inline-block}
  </style>
  <div id="root" data-composition-id="brand" data-width="${W}" data-height="${H}">
    <div id="brand-logo"><div class="dot">${mark(50)}</div><div class="t">${BRAND.name}</div></div>
    ${head.length ? `<div id="head" class="clip" data-start="${headAt}" data-duration="${+(endAt - headAt).toFixed(2)}">${ov.badge ? `<div class="bd">${bell(40, BRAND.ink)}<span>${esc(ov.badge)}</span></div>` : ""}${head.map((t, k) => `<div class="h" style="font-size:${hs[k]}px">${k === 0 && head.length > 1 && !ov.badge ? `<span class="hm">${mark(40)}</span>` : ""}<span class="ht">${hl(esc(t), "").replace(/<span style="color:">/g, '<span class="y">')}</span></div>`).join("")}</div>` : ""}
${caps.map((c, k) => `    <div id="cap${k}" class="cap" style="opacity:0"><div class="cw"><span class="ct">${esc(c.t)}</span></div></div>`).join("\n")}
    <div id="brand-end" class="clip" data-start="${endAt}" data-duration="${endDur}"><div class="in">
      <div class="big"><div class="dot">${mark(104, "endmk")}</div><div class="t">${[...BRAND.name].map((c) => `<span>${c}</span>`).join("")}</div></div>
      <div class="en">${BRAND.en}</div>
      <div class="line">${/,\s/.test(endLine) && endLine.length > 16 ? endLine.split(/,\s*/).map((p) => `<span style="display:block">${esc(p)}</span>`).join("") : esc(endLine)}</div>
    </div></div>
  </div>
  <script>
  const tl = gsap.timeline({ paused: true });
  ${head.length ? `tl.fromTo("#brand-logo", { opacity: 1 }, { opacity: 0, duration: .15 }, ${Math.max(0, headAt - 0.2).toFixed(2)});
  tl.fromTo("#head .h, #head .bd", { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: .3, stagger: .08, ease: "power3.out" }, ${headAt});` : `tl.fromTo("#brand-logo", { opacity: 1 }, { opacity: 0, duration: .2 }, ${endAt});`}
  ${caps.map((c, k) => `tl.fromTo("#cap${k}", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .12, ease: "power2.out" }, ${c.s}); tl.set("#cap${k}", { opacity: 0 }, ${+(c.s + c.d).toFixed(3)});`).join("\n  ")}
  // 끝 화면: 로고 마크가 튀어나오고 → 배가 물결 위로 들어오며 물결선이 그려지고 → 이름 글자가 차례로 → 안내 띠가 펼쳐진다
  tl.fromTo("#brand-end", { opacity: 0 }, { opacity: 1, duration: .22, ease: "power2.out" }, ${endAt});
  tl.fromTo("#brand-end .big .dot", { scale: .5, opacity: 0, rotation: -8 }, { scale: 1, opacity: 1, rotation: 0, duration: .42, ease: "back.out(2.2)" }, ${endAt + 0.05});
  tl.fromTo("#endmk-ship", { x: -30, opacity: 0 }, { x: 0, opacity: 1, duration: .5, ease: "expo.out" }, ${endAt + 0.18});
  tl.fromTo("#endmk-wave", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: .55, ease: "power2.out" }, ${endAt + 0.16});
  gsap.utils.toArray("#brand-end .big .t span").forEach((el, k) => tl.fromTo(el, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: .34, ease: "back.out(1.8)" }, ${endAt + 0.16} + .07 * k * Math.pow(.85, k)));
  tl.fromTo("#brand-end .en", { opacity: 0, scaleX: 1.35 }, { opacity: 1, scaleX: 1, duration: .5, ease: "expo.out" }, ${endAt + 0.34});
  tl.fromTo("#brand-end .line", { opacity: 0, clipPath: "inset(0% 50% 0% 50% round 22px)" }, { opacity: 1, clipPath: "inset(0% 0% 0% 0% round 22px)", duration: .42, ease: "power3.out" }, ${endAt + 0.42});
  window.__timelines["brand"] = tl;
  </script>
</template>
`;
}
// 크루즈로그 사이트 로고 마크(landing/logo.svg 의 정사각 마크와 같은 모양)
export function mark(s, id = "") {
  return `<svg width="${s}" height="${s}" viewBox="4 4 72 72"><rect x="4" y="4" width="72" height="72" rx="14" fill="${BRAND.navy}"/><g transform="translate(40 40)"><g${id ? ` id="${id}-ship"` : ""}><path d="M -22 6 L 22 6 L 18 14 L -18 14 Z" fill="#fff"/><rect x="-18" y="-2" width="36" height="8" fill="#fff" opacity=".95"/><rect x="-12" y="-9" width="24" height="7" fill="#fff" opacity=".85"/><rect x="-5" y="-15" width="10" height="6" fill="#fff" opacity=".75"/><rect x="6" y="-13" width="4" height="9" fill="${BRAND.coral}"/><circle cx="-10" cy="2" r="1.4" fill="${BRAND.navy}"/><circle cx="-4" cy="2" r="1.4" fill="${BRAND.navy}"/><circle cx="2" cy="2" r="1.4" fill="${BRAND.navy}"/><circle cx="8" cy="2" r="1.4" fill="${BRAND.navy}"/></g></g><path${id ? ` id="${id}-wave" pathLength="1" stroke-dasharray="1"` : ""} d="M 8 62 Q 20 58 32 62 T 56 62 T 72 62" stroke="${BRAND.coral}" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>`;
}

// ── 줄바꿈 자동 검사(2026-12-03 대장 디자인 검토 A-3): 렌더 전에 글자 상자마다 실제 줄을 읽어
//  (a) 배·선사·항구 이름이 두 줄로 갈림  (b) 두 줄 이상인데 마지막 줄이 3자 이하
//  (c) 줄이 '·' '→' ',' 로 끝남(또는 '·' '→' 로 시작)  (d) 상자 넘침
// 하나라도 있으면 make 가 그 편을 보류한다. 결과는 out/wrap.json, manifest 의 wrap.
export function auditWrap(out, beats, { caps = [], headline = [], endLine = "", lastLine = "" } = {}) {
  if (!CHROME) return { pass: true, skipped: "크롬 없음", issues: [] };
  const gb = beats.filter((b) => b.gfx);
  const parts = gb.map((b) => ({ id: b.id, ...gfxBeatHtml(b, 0, b.fsFit, true) }));
  const capCss = `.a-cap{position:relative;width:${COL}px;font-size:46px;font-weight:900;line-height:1.24;letter-spacing:-1.5px;word-break:keep-all;text-wrap:balance;text-align:center;margin:20px 0}
  .a-end{position:relative;width:${COL}px;font-weight:700;letter-spacing:-1px;word-break:keep-all;text-align:center;line-height:1.35;text-wrap:balance;margin:20px 0}
  .a-head{position:relative;display:inline-block;font-weight:900;padding:4px 22px 8px;line-height:1.22;white-space:nowrap;max-width:${COL}px;overflow:hidden}`;
  const ends = [endLine, lastLine].filter(Boolean).map((t) => ({ t, fs: (() => { const o = fit(t, 44, COL); return o >= 36 ? o : 40; })() }));
  const hs = (headline || []).slice(-2).map((t, k, a) => ({ t, fs: Math.min(k === a.length - 1 ? 62 : 44, fit(t, 62, COL - 44)) }));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;font-family:"Noto Sans KR",sans-serif}${FONT.replace("assets/", "assets/")}${capCss}</style>
${parts.map((p) => `<style>${p.css.replace("#root{position:absolute;inset:0;", `#m-${p.id}{position:relative;width:${W}px;height:${H}px;`)}</style>`).join("\n")}
</head><body>
${parts.map((p) => `<div id="m-${p.id}" data-where="장면 ${p.id}">${p.body}</div>`).join("")}
<div data-where="자막">${caps.map((c) => `<div class="a-cap" data-box>${esc(c.t)}</div>`).join("")}</div>
<div data-where="위 제목">${hs.map((h) => `<div><div class="a-head" data-box style="font-size:${h.fs}px">${esc(h.t).replace(/\[|\]/g, "")}</div></div>`).join("")}</div>
<div data-where="끝 화면">${ends.flatMap((e) => (/,\s/.test(e.t) && e.t.length > 16 ? e.t.split(/,\s*/) : [e.t]).map((t) => `<div class="a-end" data-box style="font-size:${e.fs}px">${esc(t)}</div>`)).join("")}</div>
<pre id="wrap-out">wait</pre>
<script>
const NAMES = ${JSON.stringify(noBreakNames())};
document.fonts.ready.then(() => {
  const issues = [];
  const norm = (t) => t.replace(/\\u00A0/g, " ");
  const hasOwnText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const boxes = [...document.querySelectorAll("body *")].filter((e) => !e.closest("svg,pre,script,style") && hasOwnText(e) && ![...ancestors(e)].some(hasOwnText));
  function* ancestors(e) { let p = e.parentElement; while (p && p !== document.body) { yield p; p = p.parentElement; } }
  for (const el of boxes) {
    const where = el.closest("[data-where]")?.dataset.where || "?";
    const chars = [];
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n; while ((n = tw.nextNode())) for (let i = 0; i < n.textContent.length; i++) {
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
      const rc = r.getClientRects()[0]; if (!rc) continue;
      chars.push({ c: n.textContent[i], y: rc.top + rc.height / 2, h: rc.height });
    }
    if (!chars.length) continue;
    const lines = []; let cur = null;
    for (const ch of chars) {
      if (!cur || Math.abs(ch.y - cur.y) > ch.h * 0.5) { cur = { y: ch.y, t: "" }; lines.push(cur); }
      cur.t += ch.c;
    }
    const L = lines.map((l) => norm(l.t).trim()).filter(Boolean);
    const full = norm(el.textContent).replace(/\\s+/g, " ").trim();
    const add = (rule, msg) => issues.push({ where, rule, text: full, lines: L, msg });
    if (L.length >= 2) {
      // (a) 이름 갈림: 이름 글자가 두 줄에 걸치면
      const joined = L.join("\\n");
      for (const nm of NAMES) if (full.includes(nm) && !joined.includes(nm)) add("a", "이름이 두 줄로 갈림: " + nm);
      // (b) 마지막 줄 외톨이
      const lastLen = L[L.length - 1].replace(/[\\s.,!?·→)(]/g, "").length;
      if (lastLen <= 3) add("b", "마지막 줄 " + lastLen + "자: " + L[L.length - 1]);
      // (c) 줄 끝·시작 문장부호
      L.forEach((l, k) => { if (k < L.length - 1 && /[·→,+]$/.test(l)) add("c", "줄이 '" + l.slice(-1) + "' 로 끝남: " + l); if (k > 0 && /^[·→]/.test(l)) add("c", "줄이 '" + l[0] + "' 로 시작: " + l); });
    }
    // (d) 넘침: 상자 폭을 넘음
    if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) add("d", "가로로 넘침 " + el.scrollWidth + ">" + el.clientWidth);
  }
  // (d) 판 안 상자 가로 넘침(줄바꿈 안 되는 이름이 칸 밖으로 삐져나감) + 맞는 글자 크기를 못 찾은 장면
  for (const id of ${JSON.stringify(gb.map((b) => b.id))}) for (const el of document.querySelectorAll("#m-" + id + " .g *")) {
    if (el.closest("svg") || !el.clientWidth) continue;
    if (el.scrollWidth > el.clientWidth + 1) issues.push({ where: "장면 " + id, rule: "d", text: norm(el.textContent).trim(), lines: [], msg: "칸 밖으로 넘침 " + el.scrollWidth + ">" + el.clientWidth });
  }
  for (const id of ${JSON.stringify(gb.filter((b) => !b.fsFit).map((b) => b.id))}) issues.push({ where: "장면 " + id, rule: "d", text: "", lines: [], msg: "34px 이상에서 칸에 맞는 글자 크기가 없음" });
  // (d) 장면 칸 세로 넘침
  for (const id of ${JSON.stringify(gb.map((b) => b.id))}) {
    const body = document.getElementById(id + "-body");
    if (body && body.scrollHeight > body.clientHeight + 1) issues.push({ where: "장면 " + id, rule: "d", text: "", lines: [], msg: "판 세로로 넘침 " + body.scrollHeight + ">" + body.clientHeight });
  }
  // 작은 글자(34px 미만) — 판 안 글자만
  for (const id of ${JSON.stringify(gb.map((b) => b.id))}) for (const el of document.querySelectorAll("#m-" + id + " *")) {
    if (el.closest("svg") || !hasOwnText(el)) continue;
    const fz = parseFloat(getComputedStyle(el).fontSize);
    if (fz < 33.5) issues.push({ where: "장면 " + id, rule: "size", text: norm(el.textContent).trim(), lines: [], msg: "글자 " + fz.toFixed(1) + "px (34px 미만)" });
  }
  document.getElementById("wrap-out").textContent = JSON.stringify(issues);
});
</script></body></html>`;
  const page = join(out, ".wrap.html");
  writeFileSync(page, html);
  const dom = execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--allow-file-access-from-files", "--virtual-time-budget=8000", "--window-size=1080,1920", "--dump-dom", pathToFileURL(page).href], { maxBuffer: 1 << 26 }).toString();
  const m = dom.match(/<pre id="wrap-out">([^<]*)<\/pre>/);
  let issues;
  try { issues = JSON.parse(m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')); } catch { return { pass: false, skipped: "검사 실패", issues: [] }; }
  // 같은 글자가 두 번 잡히면 한 번만
  const seen = new Set(); issues = issues.filter((x) => { const k = x.where + x.rule + x.text + x.msg; if (seen.has(k)) return false; seen.add(k); return true; });
  const res = { pass: issues.length === 0, checked: { scenes: gb.length, captions: caps.length, head: hs.length, end: ends.length }, issues };
  writeFileSync(join(out, "wrap.json"), JSON.stringify(res, null, 1));
  return res;
}

// 장면에 보이는 글자 목록(최종 검사용)
export function beatTexts(b) {
  const clean = (t) => String(t).replace(/\[|\]/g, "").replace(/\n/g, " ");
  if (b.v3) return [...(b.v3.chunks || []).flatMap((c) => [c.label, c.big, ...[].concat(c.sub || [])]), ...(b.v3.route?.stops || []).flatMap((s) => [s.name, s.tag]), ...(b.v3.table ? [...b.v3.table.head, ...b.v3.table.rows.flat()] : [])].filter(Boolean).map(clean);
  if (b.num && isV4()) return [...titleLines(b.numTitle), b.num, hookNote(b)].filter(Boolean).map(clean); // v4 첫 화면: 제목 두 줄 + 숫자 + 작은 한 줄만 그린다
  if (b.num) return [b.numTitle, b.num, b.numBadge, b.numLabel, ...[].concat(b.numSub || []), ...(b.alert ? [b.alert.kind, b.alert.line, b.alert.sub, "지금"] : [])].filter(Boolean).map(clean);
  if (b.gfx) return [b.kicker, b.title, b.big, b.bigSub, ...gfxTexts(b.gfx)].filter(Boolean).map((t) => String(t).replace(/\[|\]/g, ""));
  return [b.log, b.strip, b.key, ...(b.lines || []), b.pill, b.note, ...(b.alert ? [b.alert.kind, b.alert.line, b.alert.sub, "지금"] : [])].filter(Boolean).map((t) => String(t).replace(/\[|\]/g, ""));
}

// 자막 마디: 문장부호에서 끊고, 16자 넘으면 가운데 가까운 띄어쓰기에서 한 번 더 끊는다
export function capChunks(text) {
  // 2026-12-05: '1인 1박'·'1월 26일'·배 이름은 한 마디 안에(화면 줄바꿈 묶음 shape() 과 같은 규칙, 끝에서 보통 띄어쓰기로 되돌림)
  const parts = String(text || "").split(/(?<=[,.?!])\s+/).map((x) => shape(x.trim())).filter(Boolean);
  const out = [];
  const cut = (t) => {
    if ((t.replace(/\s/g, "").length <= 12 && t.split(" ").length <= 4) || !t.includes(" ")) return out.push(t); // 2026-12-05: 한 마디 2~4어절(분양통 실측)
    // 끊을 자리 고르기(2026-12-05): 가운데에 가까울수록 좋고, 조사·어미(는·을·에서·고·면·데·요…) 뒤면 더 좋다.
    // '네|가지', '몇|편', '한|번', '배|가운데'처럼 꾸미는 말 뒤나 '가지·편·번·개' 같은 단위 앞에서는 끊지 않는다
    const mid = t.length / 2; let best = -1, bestCost = Infinity;
    for (let i = 0; i < t.length; i++) {
      if (t[i] !== " ") continue;
      const pw = t.slice(0, i).split(" ").pop(), nw = t.slice(i + 1).split(" ")[0];
      let cost = Math.abs(i - mid);
      if (/^(네|몇|두|세|한|첫|이|그|저|같은|여러|배|더|꼭|이만큼)$/.test(pw) || /^\d/.test(nw) && /^[^\d]{1,3}$/.test(pw) && !/[은는이가을를에도과와고면]$/.test(pw)) cost += 100;
      if (/^(가지|편|번|개|척|대|명|수|것|곳|만큼|때|중)/.test(nw)) cost += 100;
      if (/\d(만|천|억)?$/.test(pw) && /^(원|달러|박|명|곳|척|시|분|월|일|톤|만)/.test(nw)) cost += 100; // 2026-12-09: '16만|원' 같은 숫자·단위 떼기 금지
      if (/[는은이가을를에서고면데요도과와,]$/.test(pw)) cost -= 6;
      if (cost < bestCost) { bestCost = cost; best = i; }
    }
    cut(t.slice(0, best)); cut(t.slice(best + 1));
  };
  parts.forEach(cut);
  // 짧은 마디는 앞 마디에 붙인다(0.4초 만에 사라지는 자막 방지). 문장이 끝난 마디(. ? !)에는 붙이지 않는다
  const merged = [];
  const len = (x) => x.replace(/[\s,.?!]/g, "").length;
  for (const t of out) {
    const prev = merged[merged.length - 1];
    if (prev && !/[.?!]$/.test(prev) && (len(t) < 5 || len(prev) < 5) && len(prev + t) <= 13 && (prev + " " + t).split(" ").length <= 4) merged[merged.length - 1] = prev + " " + t;
    else merged.push(t);
  }
  // 앞에 못 붙은 짧은 마디('2027년' 하나만)는 뒤 마디에 붙인다
  for (let k = merged.length - 2; k >= 0; k--) {
    const t = merged[k], nx = merged[k + 1];
    if (len(t) < 5 && !/[.?!]$/.test(t) && len(t + nx) <= 13 && (t + " " + nx).split(" ").length <= 5) merged.splice(k, 2, t + " " + nx);
  }
  return merged.map((t) => t.replace(/[,.]$/, "").replace(/ /g, " "));
}
export function buildReel({ beats, style = "neon", endDur, endLine = "자세한 내용은 설명란 링크", out = ".", meta = "", headline = null, endVo = null, extraVo = {}, noBreak = null, badge = "", design = "", font = "", bodyFont = "", layout = "", voPad = 0.32, beatMin = 1.7 }) {
  if (noBreak) setNoBreak(noBreak);
  // v4(2026-12-12)는 v3 합성·검사를 그대로 쓰고 모양만 바꾼다(kit/v3.mjs setStyle)
  const v3 = design === "v3" || design === "v4";
  setStyle(design, layout);
  const dispKey = v3 ? setDisplay(process.env.CRUISE_FONT || font) : "";
  // 끝 화면 길이: 끝 문구를 읽을 시간(hyperframes check 기준 0.5초 + 낱말당 0.3초, 마지막 줄 2초 이상) + 검사기가 "읽힘"으로 치기 시작하는 데 걸리는 약 1.4초
  // 2026-12-02: 2.6초 고정일 때 문구가 1.3초만 보여 "끝 안내 없음"처럼 보였다
  endDur = endDur ?? +Math.max(3.8, 1.4 + 0.6 + 0.36 * String(endLine).trim().split(/\s+/).length).toFixed(2);
  // 끝 안내 목소리(assets/vo/<endVo>.wav): 끝 화면 0.35초 뒤에 읽고, 다 읽은 뒤 1.1초 더 둔다(2026-12-03)
  const endVoFile = endVo ? join(out, "assets/vo", endVo + ".wav") : null;
  const endVoDur = endVoFile && existsSync(endVoFile) ? +parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", endVoFile]).toString()).toFixed(3) : 0;
  if (endVoDur) endDur = +Math.max(endDur, 0.35 + endVoDur + 1.1).toFixed(2);
  // 2026-12-10 대장: 끝 화면은 2초 이하(v3). 끝 안내 목소리가 그보다 길면 마지막 장면(알리미 카드) 끝에서 먼저 읽기 시작하고,
  // 그만큼 카드 장면을 늘린다(대본은 그대로, 멈춘 끝 화면만 줄어든다). gate 14 가 끝 화면 2.5초 초과를 보류
  const END_MAX = v3 ? 2.0 : 0;
  let endVoLead = 0;
  if (END_MAX) { endVoLead = endVoDur ? Math.max(0, +(0.2 + endVoDur + 0.3 - END_MAX).toFixed(2)) : 0; endDur = END_MAX; }
  mkdirSync(join(out, "compositions"), { recursive: true });
  mkdirSync(join(out, "assets/fonts"), { recursive: true });
  mkdirSync(join(out, "assets/vendor"), { recursive: true });
  copyFileSync(join(KIT, "vendor/gsap.min.js"), join(out, "assets/vendor/gsap.min.js"));
  // 효과음: 실제 녹음 은행(kit/sfxbank.json). 바탕 파도(합성 sea60)는 12-19부터 뺌 — 실사례 19편에 바탕 파도 효과음 없음(효과음_분석_2026-12-19.md). 길이는 파일에서 잰다
  const SFX = ["whoosh_1.wav", "whoosh_2.wav", "pop_3.wav", "pop_21.wav", "pop_22.wav", "thump.wav", "ding.wav"];
  const LEN = {};
  // 대표 2026-12-19 "효과음은 다운받아서, 만들지 말고": 같은 자리 이름에 실제 녹음(kit/sfxbank.json, 릴스 19편 분석으로 고름)을 넣는다.
  // 받기에 실패한 소리만 예전 kit/sfx 파일로 두고 sfx-source.json 에 적는다(video-gate·보고에서 보임)
  const BANK_OF = { "whoosh_1.wav": "whoosh-b", "whoosh_2.wav": "whoosh-a", "pop_3.wav": "pop-a", "pop_21.wav": "pop-b", "pop_22.wav": "pop-c", "thump.wav": "hit", "ding.wav": "notif" };
  const sfxSource = {};
  for (const f of SFX) {
    const b = BANK_OF[f] ? bankSfx(BANK_OF[f]) : null;
    sfxSource[f] = b ? BANK_OF[f] : "kit/sfx(받기 실패 또는 은행에 없음)";
    copyFileSync(b || join(KIT, "sfx", f), join(out, "assets", f));
    LEN[f] = +parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(out, "assets", f)]).toString()).toFixed(3);
  }
  writeFileSync(join(out, "sfx-source.json"), JSON.stringify(sfxSource, null, 1));
  // 내레이션: assets/vo/<장면id>.wav 가 있으면 그 길이에 맞춰 장면을 늘리고 장면 시작에 깐다
  beats.forEach((b, i) => {
    b.id = b.id || `b${i + 1}`;
    const vo = join(out, "assets/vo", b.id + ".wav");
    if (existsSync(vo)) {
      const d = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", vo]).toString());
      b.vo = { src: `assets/vo/${b.id}.wav`, dur: +d.toFixed(3) };
      // 12-19 대장·대표 "소리 없이 너무 긴 구간": 장면 길이는 그 장면 목소리 + voPad(말과 말 사이 0.4초 이하). 예전엔 정해 둔 길이(카드 4.2초)가 더 길면 말 없이 떠 있었다
      b.dur = +Math.max(d + voPad, beatMin).toFixed(2); // 글자가 1.2초 넘게 보이게(frames.mjs holdMin) — 짧은 줄은 beatMin
    }
  });
  const hasVo = beats.some((b) => b.vo);
  if (hasVo) for (const b of beats) if (!b.vo) b.dur = Math.min(b.dur, 0.5); // 말 없는 장면은 0.5초 안(12-19 대장)
  // 내레이션 대본(장면 id → 읽을 문장) — kit/voice.py 가 읽는다. sayTts(숫자를 한글로 푼 것)가 있으면 그것을 쓴다
  writeFileSync(join(out, "vo-script.json"), JSON.stringify({ ...Object.fromEntries(beats.filter((b) => b.say).map((b) => [b.id, b.sayTts || b.say])), ...extraVo, tag: TAG_SAY }, null, 1));
  // 끝 안내 목소리를 앞당겨 읽는 만큼 마지막 장면을 늘린다(마지막 장면 목소리가 끝난 뒤 0.3초 쉬고 시작)
  if (endVoLead) { const lb = beats[beats.length - 1]; lb.dur = +Math.max(lb.dur, 0.12 + (lb.vo?.dur || 0) + 0.3 + endVoLead - 0.2).toFixed(2); }
  // 최소 길이(2026-12-14): 목소리가 빨라 30초에 조금 못 미치면(29.9초로 두 번 보류) 마지막 장면(알리미 카드)을 그만큼 더 보여 준다
  const MIN_TOTAL = +(process.env.CRUISE_MIN_TOTAL || 15); // 12-19: 릴스 15~30초 — 예전 30.4초 채우기가 끝 카드에 4초 무음을 만들었음
  { const sum = beats.reduce((a, b) => a + b.dur, 0) + endDur; if (hasVo && sum < MIN_TOTAL) { const lb = beats[beats.length - 1]; lb.dur = +(lb.dur + (MIN_TOTAL - sum)).toFixed(2); } }
  let acc = 0;
  beats.forEach((b) => { b.start = +acc.toFixed(2); acc += b.dur; });
  const total = +(acc + endDur).toFixed(2);
  const last = beats[beats.length - 1];
  last.mdur = +(last.dur + endDur).toFixed(2);
  // 전환(2026-12-05 A-3): 장면마다 앞 장면이 TR 초 더 이어지고 새 장면이 그 위로 들어온다. 훅 → 첫 정보는 iris, 그 뒤로 wipe·push 를 번갈아
  //  (그래픽 종류가 같으면 wipe — 같은 흐름의 다음 정보, 바뀌면 장면 순서로 push·wipe)
  beats.forEach((b, i) => {
    b.tail = i < beats.length - 1 ? TR : 0;
    b.tr = i === 0 ? null : i === 1 ? "iris" : (b.gfx?.type === beats[i - 1].gfx?.type ? "wipe" : (i % 2 ? "push" : "wipe"));
  });
  const files = {};
  beats.forEach((b, i) => {
    if (v3) { b.markSvg = mark(52); files[b.id] = i === 0 ? hookV3(b) : b.gfx?.type === "allimi" ? allimiV3(b, i) : infoV3(b, i); return; }
    files[b.id] = b.gfx ? gfxBeatHtml(b, i) : mediaBeatHtml(b, i, beats, style);
  });
  // 자막: 목소리가 있으면 그 길이에, 없으면 장면 길이에 글자 수 비례로 나눈다
  const caps = [];
  for (const b of beats) {
    if (!b.say || (v3 && b.gfx?.type === "allimi")) continue; // v3: 알리미 카드 장면은 자막을 끈다(카드가 크게)
    const ch = capChunks(b.say), n = ch.reduce((a, t) => a + t.replace(/\s/g, "").length, 0) || 1;
    let t = b.start + (b.vo ? 0.12 : 0.1);
    const span = b.vo ? b.vo.dur : b.dur - 0.3;
    for (const c of ch) { const d = +(span * c.replace(/\s/g, "").length / n).toFixed(3); caps.push({ t: c, s: +t.toFixed(3), d: +Math.max(0.4, d - 0.02).toFixed(3) }); t += d; }
  }
  // 그 시각에 이미 시작한 장면 중 가장 늦은 것(앞 장면의 tail 이 다음 장면 시작과 겹쳐도 새 장면으로 센다 — 12-09 자막 끊김 원인)
  const beatAt = (c) => beats.reduce((k, b, i) => (c.s >= b.start - 1e-6 ? i : k), -1);
  const capsOut = v3 ? capsV3(caps, beatAt) : caps;
  files.brand = v3
    ? brandV3(total, endDur, endLine, { badge, caps: capsOut, badgeFrom: beats.length > 1 ? +(beats[1].start + (beats[0].alert ? 0.45 : 0)).toFixed(2) : 0, /* 12-19: 알림 카드가 다음 장면에 덮일 때까지(약 0.42초) 딱지를 미뤄 겹치지 않게 */ markBig: mark(110, "endmk") })
    : brandHtml(total, endDur, endLine, { headline, badge, caps, headStart: beats.length > 1 ? beats[1].start : 0 });
  for (const [id, html] of Object.entries(files)) writeFileSync(join(out, "compositions", `${id}.html`), html);

  // 소리: 파도 바탕, 컷마다 휙(두 가지 번갈아), 키워드·표 착지 퐁, 마무리 쿵
  // 효과음 시점: 휙 소리가 시작되는 곳(어택)이 컷 ±0.1초 안에 오도록 0.06초 먼저 깐다.
  // (최고점을 컷에 맞추면 시작이 0.2초 이상 앞서 earshot critique 가 "컷에 새 소리 없음"으로 짚었다)
  const F = 1 / 30;
  const sfx = [];
  beats.forEach((b, i) => {
    if (i > 0 && !(isV4() && i > 3)) { // v4: 휙은 앞 컷 3개만(띵 1 + 휙 3 + 끝 쿵 1 = 5개)
      const f = "whoosh_2.wav"; // whoosh_1 은 어택이 너무 부드러워 earshot critique 가 컷 소리로 못 잡았다(2026-12-02 시험)
      sfx.push({ src: f, at: Math.max(0, b.start - 0.06 + F), dur: LEN[f], vol: hasVo ? 0.5 : 0.7, track: 3 }); // 내레이션이 있으면 3dB 낮춤(2026-12-03 earshot: 두드러진 소리 1.90회/초 > 기준 1.66)
    }
    if (b.key || b.lines || b.gfx || b.alert || b.v3 || b.num) {
      const p = ["pop_3.wav", "pop_21.wav", "pop_22.wav"][i % 3];
      const land = i === 0 ? 0.3 : (b.tr ? 0.16 : 0) + (b.gfx ? 0.3 : b.key ? (b.strip ? 0.22 : 0.06) + 0.16 : 0.2);
      if (isV4()) { if (i === 0) sfx.push({ src: "ding.wav", at: 0.47, dur: LEN["ding.wav"], vol: 0.8, track: 4 }); return; } // v4: 숫자가 멈출 때 띵 하나(효과음은 한 편 5개까지)
      if (i === 0 && v3) { sfx.push({ src: "thump.wav", at: 0, dur: LEN["thump.wav"], vol: 0.6, track: 3 }); sfx.push({ src: "ding.wav", at: ALERT_LAND3 - 0.03, dur: LEN["ding.wav"], vol: 0.8, track: 4 }); } // v3 훅: 숫자 도장 쿵 + 알림 띵
      else if (i === 0 && b.alert) sfx.push({ src: "ding.wav", at: ALERT_LAND - 0.03, dur: LEN["ding.wav"], vol: 0.8, track: 4 }); // 알림 도착 띵(카드가 닿는 순간)
      else if (i === 0 && b.key) sfx.push({ src: "pop_21.wav", at: land, dur: LEN["pop_21.wav"], vol: 0.55 * (hasVo ? 0.6 : 1), track: 4 }); // 훅 큰 글자가 내려앉는 순간
      if (b.big) sfx.push({ src: "thump.wav", at: b.start + (b.tr ? 0.16 : 0) + 0.2, dur: LEN["thump.wav"], vol: 0.5 * (hasVo ? 0.7 : 1), track: 4 }); // 숫자 도장이 찍히는 순간 쾅(2026-12-05)
      if (i > 0 && v3) sfx.push({ src: p, at: b.start + 0.36 + F, dur: LEN[p], vol: 0.5 * (hasVo ? 0.45 : 1), track: 4 }); // v3: 첫 덩어리가 찍히는 순간
      else if (i > 0) sfx.push({ src: p, at: b.start + land + F, dur: LEN[p], vol: (b.price ? 0.8 : 0.5) * (hasVo ? 0.45 : 1), track: 4 });
    }
  });
  sfx.push({ src: "thump.wav", at: total - endDur + 0.05 + 0.2 - 0.18 + F, dur: LEN["thump.wav"], vol: 0.6, track: 3 });
  // 끝 화면을 3.8초 이상으로 늘린 뒤(문구 읽을 시간) 마지막 몇 초가 음악 꼬리뿐이라 earshot 이 "끝이 본문보다 10 LU 작다"고 짚었다(2026-12-02).
  // 끝나기 직전에 한 번 더 쿵을 넣어 '끝맺는 소리'로 닫는다
  const endVoAt = END_MAX ? +(total - endDur + 0.2 - endVoLead).toFixed(3) : +(total - endDur + 0.35).toFixed(3);
  if (endDur >= 3) sfx.push({ src: "thump.wav", at: endVoDur ? Math.min(endVoAt + endVoDur + 0.05, total - 0.6) : Math.max(total - endDur + 1.5, total - Math.min(LEN["thump.wav"], 1.1)), dur: LEN["thump.wav"], vol: 0.7, track: 4 });
  // 끝 꼬리표(대표 12-19): 마지막 TAG 초 — 벨 + 빠르게 말하는 "크루즈알리미!"
  const full = +(total + TAG).toFixed(2);
  { const ch = bankSfx("chime"); if (ch) { copyFileSync(ch, join(out, "assets", "tag-chime.wav")); sfx.push({ src: "tag-chime.wav", at: total - 0.02, dur: 1.2, vol: 0.6, track: 4 }); } }
  let tagVo = "";
  if (existsSync(join(out, "assets/vo/tag.wav"))) {
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", join(out, "assets/vo/tag.wav"), "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,atempo=1.35,volume=-6dB", join(out, "assets/vo/tag-fast.wav")]);
    const td = +parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(out, "assets/vo/tag-fast.wav")]).toString()).toFixed(3);
    tagVo = `\n      <audio id="vo-tag" class="clip" src="assets/vo/tag-fast.wav" data-start="${(total + 0.12).toFixed(3)}" data-duration="${Math.min(td, TAG - 0.12).toFixed(3)}" data-track-index="5" data-volume="0.9"></audio>`;
  }
  const voAudio = beats.filter((b) => b.vo).map((b) => `      <audio id="vo-${b.id}" class="clip" src="${b.vo.src}" data-start="${(b.start + 0.12).toFixed(3)}" data-duration="${b.vo.dur}" data-track-index="5" data-volume="1"></audio>`).join("\n")
    + (endVoDur ? `\n      <audio id="vo-end" class="clip" src="assets/vo/${endVo}.wav" data-start="${endVoAt}" data-duration="${endVoDur}" data-track-index="5" data-volume="1"></audio>` : "");
  const audio = sfx.map((a, k) => `      <audio id="sfx${k}" class="clip" src="assets/${a.src}" data-start="${a.at.toFixed(3)}" data-duration="${a.dur}" data-track-index="${a.track}" data-volume="${a.vol}"></audio>`).join("\n");
  // 배경 음악(assets/bgm.wav, make.mjs 가 kit/bgm.mjs 로 합성): 처음부터 끝까지 깔고, 내레이션 동안 0.3 배로 내린다(덕킹)
  let bgmTag = "";
  if (existsSync(join(out, "assets/bgm.wav"))) {
    const UNDER = 0.35, RAMP = 0.25, pts = [{ t: 0, v: 1 }];
    const ducks = [...beats.filter((x) => x.vo).map((x) => ({ s: x.start + 0.12, d: x.vo.dur })), ...(endVoDur ? [{ s: endVoAt, d: endVoDur }] : [])];
    for (const dk of ducks) {
      const s = dk.s, e = s + dk.d;
      pts.push({ t: +Math.max(0, s - RAMP).toFixed(3), v: 1 }, { t: +s.toFixed(3), v: UNDER }, { t: +e.toFixed(3), v: UNDER }, { t: +Math.min(total, e + RAMP).toFixed(3), v: 1 });
    }
    // 겹치거나 거꾸로 가는 점을 정리(바로 이어지는 두 내레이션 사이에서는 올리지 않는다)
    const clean = [];
    for (const p of pts) { while (clean.length && clean[clean.length - 1].t >= p.t) clean.pop(); clean.push(p); }
    const lane = JSON.stringify({ version: 1, lanes: [{ target: "volume", points: clean.slice(0, 512) }] });
    bgmTag = `      <audio id="bgm" class="clip" src="assets/bgm.wav" data-start="0" data-duration="${total}" data-track-index="6" data-volume="0.55" data-fade-in="0.4" data-fade-out="0.5" data-automation='${lane}'></audio>`;
  }
  // 장면끼리 TR 초 겹치므로 트랙을 번갈아(0·8) 쓰고, 뒤 장면이 위에 오게 z-index 를 올린다
  const hosts = beats.map((b, i) => `      <div id="${b.id}" data-composition-id="${b.id}" data-composition-src="compositions/${b.id}.html" data-start="${b.start}" data-duration="${b.id === last.id ? +(b.dur + endDur + TAG).toFixed(2) : +(b.dur + b.tail).toFixed(2)}" data-track-index="${i % 2 ? 8 : 0}" data-track-kind="graphics" data-width="${W}" data-height="${H}" style="z-index:${i + 1}"></div>`).join("\n");

  writeFileSync(join(out, "index.html"), `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${W}, height=${H}" />
    <!-- ${meta} -->
    <script src="assets/vendor/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      /* 대표 12-16 최종 검사: 한글은 낱말 경계에서만 줄을 바꾸고(넘칠 때만 낱말 안에서), 두 줄 이상이면 줄 길이를 맞춘다 */
      * { word-break: keep-all; overflow-wrap: break-word; text-wrap: balance; }
      html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: #000; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${full}" data-width="${W}" data-height="${H}">
${hosts}
      <div id="brand" data-composition-id="brand" data-composition-src="compositions/brand.html" data-start="0" data-duration="${full}" data-track-index="1" data-track-kind="graphics" data-width="${W}" data-height="${H}" style="z-index:40"></div>
${endtagHtml(total)}
${bgmTag}
${audio}
${voAudio}${tagVo}
    </div>
    <script>
      window.__timelines["main"] = gsap.timeline({ paused: true });
      { const tl = window.__timelines["main"]; ${endtagTw(total)} }
    </script>
  </body>
</html>
`);

  // 글꼴: 쓰인 글자만
  const bodyKey = v3 && BODY[process.env.CRUISE_BODY_FONT || bodyFont] ? (process.env.CRUISE_BODY_FONT || bodyFont) : "noto";
  const FULL = join(KIT, "fonts", BODY[bodyKey]);
  const PY = process.env.PYTHON || `${process.env.LOCALAPPDATA}/Programs/Python/Python312/python.exe`;
  if (existsSync(FULL) && (process.env.PYTHON || existsSync(PY))) {
    writeFileSync(join(out, ".fonttext.txt"), Object.values(files).join("") + "0123456789" + BRAND.en);
    execFileSync(PY, ["-I", "-m", "fontTools.subset", FULL, `--text-file=${join(out, ".fonttext.txt")}`, `--output-file=${join(out, "assets/fonts/NotoSansKR-sub.ttf")}`, "--layout-features=*"]);
    if (v3) execFileSync(PY, ["-I", "-m", "fontTools.subset", join(KIT, "fonts", displayFile()), `--text-file=${join(out, ".fonttext.txt")}`, `--output-file=${join(out, "assets/fonts/Disp-sub.ttf")}`, "--layout-features=*"]);
  }
  // 그래픽 장면 글자 크기: 헤드리스 크롬으로 재서 장면 파일에 고정(렌더 때 다시 재지 않는다 → 매번 같은 화면)
  const gb = v3 ? [] : beats.filter((b) => b.gfx);
  if (gb.length) {
    let fitRes = {};
    for (let round = 0; round < 8; round++) {
      fitRes = measureFit(out, gb);
      const tight = gb.filter((b) => b.gfx.type === "route" && fitRes[b.id]?.fs == null);
      if (!tight.length) break;
      tight.forEach((b) => { b.mapShrink = +((b.mapShrink || 0) + 0.1).toFixed(2); });
    }
    beats.forEach((b, i) => { if (b.gfx) { b.fsFit = fitRes[b.id]?.fs || null; b.fitH = b.gfx.type === "route" ? null : fitRes[b.id]?.h || null; writeFileSync(join(out, "compositions", `${b.id}.html`), gfxBeatHtml(b, i, b.fsFit)); } });
    writeFileSync(join(out, "fit.json"), JSON.stringify(Object.fromEntries(gb.map((b) => [b.id, { fs: b.fsFit, panel_h: b.fitH || COL_B - COL_T, map_ratio: b.gfx.ratio || null }])), null, 1));
  }
  // v3: 줄바꿈·넘침·겹침은 kit/frames.mjs 가 완성 합성을 프레임마다 재서 본다(gate 9)
  const wrapRes = v3 ? { pass: true, skipped: "v3 — kit/frames.mjs 프레임 검사로", issues: [] } : auditWrap(out, beats, { caps, headline: badge ? (headline || []).slice(-1) : headline, endLine });
  console.log(`built ${total}s, ${beats.length} beats + end card, ${sfx.length + 1} audio clips, 줄바꿈 검사 ${wrapRes.pass ? "통과" : "문제 " + wrapRes.issues.length + "건"}`);
  return { wrap: wrapRes, design, font: dispKey, body_font: v3 ? bodyKey : "noto", endDur, total: full, tag: TAG, beats: beats.map((b) => ({ id: b.id, start: b.start, dur: b.dur, ...(b.reveal ? { reveal: b.reveal } : {}), say: b.say || "", texts: beatTexts(b), clips: [b.clip, ...(b.broll || [])].filter(Boolean).map((c) => String(c).split("/").pop()), ...(b.photo && !(b.broll || []).length ? { photo: String(b.photo).split("/").pop() } : {}), ...(b.reuse?.length ? { reuse: b.reuse.map((r) => `${r.clip.split("/").pop()}@${r.at}s${r.flip ? " 반전" : ""}`) } : {}) })), endLine }; // clips: gate 17·18(선사 불일치·반복)
}
