// 디자인 v3 (2026-12-09 대표 피드백 "가독성·효과·겹침·후킹" → 대장 지시 A~E)
//  - 한 장면 정보 덩어리 최대 2개, 한 줄 최대 14자, 본문 56px 이상(칸 이름 같은 작은 표지는 data-label, 40px 이상)
//  - 간격 체계 하나(TOK): 줄 간격 1.3, 칸 안쪽 32px, 칸 사이 24px
//  - 인스타 릴스 UI 안전 구역: 위 220, 아래 380(=1540까지), 오른쪽 140(=940까지)에는 글자를 두지 않는다
//  - 영상 위 글자는 늘 어두운 판(data-box) 위에. 자막이 나오는 장면의 판은 덩어리 2개까지만, 알리미 카드 장면은 자막을 끈다
//  - 첫 장면: 0초 첫 프레임부터 가장 센 숫자 하나를 화면 폭 가득(도장 찍히듯) + 알림 카드(띵)
//  - 효과: 숫자 굴러 올라가기(number-wheel 방식), 도장(펀치 스케일 + 흔들림), 장면 전환 휩, 형광펜 칠하기(marker-highlight 방식), 경로 그려지기
//    (hyperframes-registry 의 number-wheel·marker-highlight·whip-pan-cut 을 이 장면 합성에 맞게 옮김)
//  - 글자는 나타난 뒤 1.2초 이상 멈춰 있다(검사: kit/frames.mjs)
import { C, esc, bell } from "./gfx.mjs";
import { photoOf, photoCredit } from "./photos.mjs";
import { kindStyle } from "./allimi.mjs";

export const W = 1080, H = 1920;
export const SAFE3 = { l: 140, r: 940, t: 240, b: 1540 }; // 오른쪽 140·위 220·아래 380 을 비우고 가운데 정렬(540 기준 좌우 400)
export const UI3 = { top: 220, bottom: 1540, right: 940, left: 60 }; // 검사 기준(글자가 이 밖으로 나가면 실패)
export const TOK = { lh: 1.3, pad: 32, gap: 24, radius: 28, body: 56, label: 44, labelMin: 40, cap: 58, plate: "rgba(7,26,36,.9)", plateHi: "rgba(7,26,36,.94)" };
// 12-19 대장: 화면에는 한국어만 — "8:00 AM"·"16:00" 같은 시각 꼬리표는 "오전 8시"로(정보 파일이 예전 모양이어도)
const koTime = (t) => { const m = String(t ?? "").trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp])?\.?[Mm]?\.?$/); if (!m) return t; let h = +m[1]; const mi = +m[2], ap = m[3]?.toUpperCase(); if (ap === "P" && h < 12) h += 12; if (ap === "A" && h === 12) h = 0; return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}시${mi ? ` ${mi}분` : ""}`; };
const COL = SAFE3.r - SAFE3.l; // 800
const ZONE = { t: 400, b: 1290 }; // 정보 판 자리(위 딱지 240~320, 아래 자막 1330~1520 과 떨어짐)
export const CAPZ = { t: 1330, b: 1520 };
export const TR3 = 0.42;
// 제목·훅 숫자용 굵은 한글 글꼴(전부 OFL 1.1, kit/fonts/LICENSES.md). data.video.font 로 고른다
export const DISPLAY = {
  blackhan: { file: "BlackHanSans-Regular.ttf", name: "Black Han Sans", wf: 1.02, lh: 1.12 },
  dohyeon: { file: "DoHyeon-Regular.ttf", name: "Do Hyeon", wf: 1.0, lh: 1.12 },
  jua: { file: "Jua-Regular.ttf", name: "Jua", wf: 1.0, lh: 1.12 },
  gmarket: { file: "GmarketSansTTFBold.ttf", name: "Gmarket Sans Bold", wf: 1.13, lh: 1.12 },
  ssurround: { file: "Cafe24Ssurround-v2.0.ttf", name: "Cafe24 Ssurround", wf: 1.12, lh: 1.32 }, // 글자 몸통이 위아래로 큼(ascent .92 + descent .38)
};
let DISP = "blackhan";
// ── 디자인 v4(2026-12-12 대표 승인 "ㄱㄱ", 영상작업/화면세팅_벤치마크_2026-12-12.md) ──
//  v3 와 같은 합성·검사(프레임 검사·gate)를 쓰고 모양만 바꾼다: 남색/검정 바탕 + 흰 글자, 가격만 노랑, 경고 단어 하나만 빨강,
//  글자 테두리 대신 그림자, 첫 화면은 제목 두 줄 + 큰 숫자(카운트업) + 작은 한 줄, 장면 출처 없음(끝 카드 한 줄), 배경 1.6초마다 바뀌고 천천히 확대.
//  같은 포맷이 이어지면 레이아웃 a(가운데)·b(왼쪽 정렬)·c(흰 카드)를 돌려 쓴다(data.video.layout, 유튜브 반복 콘텐츠 정책)
export const PAL4 = { navy: "#0B1F3A", y: "#FFD400", r: "#E53935", card: "#F7F7F5", coral: "#C62828", ink: "#0B1F3A" };
let STY = "v3", LAY = "a";
export const setStyle = (s, layout) => { STY = s === "v4" ? "v4" : "v3"; LAY = ["a", "b", "c"].includes(layout) ? layout : "a"; return STY; };
export const isV4 = () => STY === "v4";
const Y = () => (isV4() ? (LAY === "c" ? PAL4.coral : PAL4.y) : C.yellow); // 흰 카드(c)에서는 진한 산호
export const setDisplay = (k) => { if (k && DISPLAY[k]) DISP = k; return DISP; };
export const displayFile = () => DISPLAY[DISP].file;
// 글꼴별 계수: wf = fontTools 로 잰 글자 폭 ÷ widthEm 어림의 최댓값, lh = 줄 높이(글자 몸통 ascent+descent 반영)
const DF = () => DISPLAY[DISP];
// 본문 글꼴(OFL): 화면 CSS 이름은 그대로 "Noto Sans KR"(자리 이름)이고 kit.mjs 가 잘라 넣는 원본 파일만 바뀐다
export const BODY = { noto: "NotoSansKR-VF.ttf", pretendard: "PretendardVariable.ttf" };
const FONT = `@font-face{font-family:"Noto Sans KR";src:url('assets/fonts/NotoSansKR-sub.ttf');font-weight:100 900}@font-face{font-family:"Disp";src:url('assets/fonts/Disp-sub.ttf')}`;
const INK = "#071a24", RED = "#c62f22";
const BASE0 = `${FONT}
  #root{position:absolute;inset:0;font-family:"Noto Sans KR",sans-serif;overflow:hidden;color:#fff;line-height:${TOK.lh}}
  .pl{background:${TOK.plate};border-radius:${TOK.radius}px;padding:${TOK.pad}px;display:flex;flex-direction:column;align-items:center;gap:${Math.round(TOK.gap / 2)}px;box-shadow:0 18px 44px rgba(0,0,0,.35)}
  .lb{font-size:${TOK.label}px;font-weight:800;color:${C.yellow};letter-spacing:-1px;line-height:${TOK.lh};white-space:nowrap}
  .bg{font-family:"Disp","Noto Sans KR",sans-serif;font-weight:400;color:#fff;letter-spacing:-.02em;line-height:var(--dlh);white-space:nowrap;text-align:center;-webkit-text-stroke:.06em ${INK};paint-order:stroke fill}
  .dp{font-family:"Disp","Noto Sans KR",sans-serif;font-weight:400;letter-spacing:-.02em;line-height:var(--dlh);white-space:nowrap;text-align:center;-webkit-text-stroke:.1em ${INK};paint-order:stroke fill;text-shadow:0 .06em 0 ${INK}}
  .bg .y{color:${C.yellow}} .bg .r{color:#ff6b57}
  .sb{font-size:${TOK.body}px;font-weight:700;color:#fff;letter-spacing:-1px;line-height:${TOK.lh};text-align:center}
  .sb span{display:block;white-space:nowrap}
  .wd{display:inline-block;height:calc(var(--dlh) * 1em);overflow:hidden;vertical-align:top} .ws{display:flex;flex-direction:column} .ws span{display:block;height:calc(var(--dlh) * 1em);line-height:calc(var(--dlh) * 1em)}
  .mk{position:relative;display:inline-block;isolation:isolate} .mk svg{position:absolute;left:-.12em;top:.08em;width:calc(100% + .24em);height:1em;overflow:visible;z-index:-1}
  .mk b{position:relative;font-weight:inherit}`;

// 고른 제목 글꼴의 줄 높이를 #root 변수(--dlh)로
const V4CSS = () => {
  const c = LAY === "c";
  return `
  .pl{background:${c ? PAL4.card : "rgba(11,31,58,.9)"};box-shadow:0 18px 44px rgba(0,0,0,.32);color:${c ? PAL4.ink : "#fff"}}
  .lb{color:${c ? "#44546a" : "rgba(255,255,255,.82)"};letter-spacing:-.5px}
  .bg{color:${c ? PAL4.ink : "#fff"};-webkit-text-stroke:0;text-shadow:${c ? "none" : "0 6px 16px rgba(0,0,0,.5)"}}
  .bg .y,.bg.pr{color:${c ? PAL4.coral : PAL4.y}} .bg .r{color:${PAL4.r}}
  .dp{-webkit-text-stroke:0;text-shadow:0 8px 18px rgba(0,0,0,.55)}
  .sb{color:${c ? "#26364a" : "#fff"}}
  .mk svg{display:none} .mk b{color:${c ? PAL4.coral : PAL4.y}}
  ${LAY === "b" ? ".pl{align-items:flex-start;text-align:left} .pl .bg,.pl .sb{text-align:left}" : ""}`;
};
const base = () => BASE0 + `
  #root{--dlh:${DF().lh}}` + (isV4() ? V4CSS() : "");

// 글 폭 어림(em) — kit.mjs widthEm 과 같은 규칙
export function widthEm(t) {
  let w = 0;
  for (const ch of String(t).replace(/\[|\]/g, "")) {
    if (/[가-힣]/.test(ch)) w += 0.98; else if (/[0-9A-Za-z]/.test(ch)) w += 0.6; else if (ch === " " || ch === " ") w += 0.28; else if (/[~‘’'·!?,.()]/.test(ch)) w += 0.42; else w += 0.9;
    w -= 0.04;
  }
  return w;
}
const fitPx = (t, max, width) => Math.min(max, Math.floor(width / Math.max(1, widthEm(t))));
const dFit = (t, max, width) => Math.min(Math.round(max * 1.12 / DF().lh), Math.floor(width / Math.max(1, widthEm(t) * DF().wf)));
const hlY = (t) => esc(t).replace(/\[(.+?)\]/g, '<span class="y">$1</span>');
const lines = (t) => [].concat(t || []).flatMap((x) => String(x).split(" · ")).filter(Boolean);
const subHtml = (t) => (t ? `<div class="sb">${lines(t).map((x) => `<span>${esc(x)}</span>`).join("")}</div>` : "");
const media = (id, b, md) => b.img
  ? `<img id="${id}-m" src="assets/${b.img}" alt="" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover">`
  : `<video id="${id}-m" class="clip" data-start="0" data-duration="${md}" data-media-start="${b.from || 0}" muted playsinline src="assets/${b.clip}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover"></video>`;

// 숫자 굴러 올라가기: 숫자 자리마다 0~목표 숫자 띠를 만들고 띠를 위로 민다(띠 밖은 가려짐). 숫자 아닌 글자는 그대로
function wheel(t) {
  return [...String(t)].map((ch) => /\d/.test(ch)
    ? `<span class="wd"><span class="ws" data-d="${ch}">${Array.from({ length: +ch + 1 }, (_, k) => `<span data-layout-allow-occlusion${k < +ch ? " data-roll" : ""}>${k}</span>`).join("")}</span></span>`
    : `<span>${esc(ch)}</span>`).join("");
}
// 형광펜: 손으로 그은 듯한 굵은 빨간 줄(marker-highlight 의 highlight 모양). 흰 글자와 명암비 5 이상이 되게 진한 빨강
const MARK = `<svg viewBox="0 0 100 40" preserveAspectRatio="none"><path class="mkp" d="M 3 24 C 22 20.5, 47 25.5, 68 22.5 C 79 21, 90 23, 97 21.5" fill="none" stroke="#c62f22" stroke-opacity=".95" stroke-width="34" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/></svg>`;
const marked = (t) => `<span class="mk">${MARK}<b>${esc(t)}</b></span>`;

// 덩어리 하나: { label?, big, wheel?, mark?, color?, sub? }  big 은 '\n' 으로 줄을 나눌 수 있다
function chunkHtml(id, k, c, width) {
  const bl = String(c.big || "").split("\n");
  const px = c.size || Math.min(...bl.map((t) => dFit(t, c.max || 150, width - TOK.pad * 2)));
  const inner = bl.map((t) => c.wheel ? wheel(t) : c.mark ? marked(t) : hlY(t)).join("<br>");
  const pr = isV4() && (c.wheel || /US\$|만 원|달러|\d원/.test(String(c.big || ""))) ? " pr" : ""; // v4: 가격만 노랑
  const bar = c.bar ? `<div style="width:100%;height:26px;background:rgba(128,140,156,.35);border-radius:13px;overflow:hidden"><div class="bri" style="width:${Math.round(c.bar * 100)}%;height:100%;background:${Y()};border-radius:13px"></div></div>` : ""; // 배 크기 막대(가장 큰 배 = 100%)
  return { px, html: `<div id="${id}-c${k}" class="pl" data-box>${c.label ? `<div class="lb" data-label>${esc(c.label)}</div>` : ""}<div class="bg${pr}" style="font-size:${px}px${c.color ? `;color:${c.color}` : ""}${c.wheel ? ";letter-spacing:0" : ""}">${inner}</div>${bar}${subHtml(c.sub)}</div>` };
}

// 세로 경로(지도 대신 항로 순서를 선으로 그린다): 정류장마다 점, 강조할 곳은 빨간 점과 노란 글자. plain 이면 선 없이 목록만(꿀팁 선사 비교 3칸)
function routeHtml(id, r) {
  const stops = r.stops, rowH = Math.round(TOK.body * TOK.lh + 14);
  const h = rowH * stops.length;
  const svg = `<svg id="${id}-rt" width="56" height="${h}" viewBox="0 0 56 ${h}" style="flex:none"><path id="${id}-rl" d="M 28 ${rowH / 2} L 28 ${h - rowH / 2}" stroke="${r.plain ? "transparent" : Y()}" stroke-width="8" stroke-linecap="round" fill="none" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>${stops.map((s, k) => `<circle class="rd" cx="28" cy="${rowH / 2 + k * rowH}" r="${s.hi ? 17 : 12}" fill="${s.hi ? (isV4() ? PAL4.r : "#ff6b57") : "#fff"}" stroke="#0b0b0d" stroke-width="4"/>`).join("")}</svg>`;
  const names = `<div style="display:flex;flex-direction:column">${stops.map((s) => `<div class="rn" style="height:${rowH}px;display:flex;align-items:center;font-size:${TOK.body}px;font-weight:${s.hi ? 900 : 700};color:${s.hi ? Y() : isV4() && LAY === "c" ? PAL4.ink : "#fff"};white-space:nowrap">${esc(s.name)}${s.tag ? `<span data-label style="font-size:${TOK.label}px;font-weight:800;color:${LAY === "c" ? "#fff" : "#0b0b0d"};background:${Y()};border-radius:12px;padding:0 14px;margin-left:18px;line-height:${TOK.lh}">${esc(koTime(s.tag))}</span>` : ""}</div>`).join("")}</div>`;
  return `<div id="${id}-route" class="pl" data-box style="flex-direction:row;align-items:flex-start;gap:${TOK.gap}px">${svg}${names}</div>`;
}

// 표 한 장(꿀팁 표 포맷): 첫 칸은 이름, 나머지 칸은 금액(강조색)
function tableHtml(id, t) {
  const n = t.head.length;
  const head = t.head.map((h) => `<div data-label style="font-size:${TOK.label}px;font-weight:800;opacity:.78;white-space:nowrap">${esc(h)}</div>`).join("");
  // 12-16 증거 표: t.hi 줄의 t.hiCol 칸에 빨간 동그라미(레퍼런스 R2형 — 실제 가격 표에 표시)
  const isHi = (i, k) => t.hi === i && (t.hiCol || 1) === k; // 동그라미는 칸 자체의 그림자 테두리(상자 폭을 늘리지 않음)
  const rows = t.rows.map((r, i) => r.map((x, k) => (k ? `<div class="bg pr" style="font-size:${TOK.body + 8}px;line-height:${TOK.lh};text-align:left${isHi(i, k) ? ";padding:0 12px;border-radius:999px;box-shadow:0 0 0 7px rgba(229,50,45,0)" : ""}"${isHi(i, k) ? ` id="${id}-ring"` : ""}>${esc(x)}</div>` : `<div style="font-size:${TOK.body}px;font-weight:800;line-height:${TOK.lh};white-space:nowrap">${esc(x)}</div>`)).join("")).join("");
  return `<div id="${id}-tb" class="pl" data-box style="align-items:stretch"><div style="display:grid;grid-template-columns:repeat(${n},auto);column-gap:${TOK.gap * 2}px;row-gap:${TOK.gap / 2}px;align-items:center">${head}${rows}</div></div>`;
}
const wrap = (id, css, body, js) => `<template>
  <style>${css}</style>
  <div id="root" data-composition-id="${id}" data-width="${W}" data-height="${H}">${body}
  </div>
  <script>${js}
  </script>
</template>
`;
// 휩 전환: 새 장면이 오른쪽에서 빠르게 밀려 들어오고(맨 앞 0.34초), 장면 끝 꼬리(TR3)에서는 왼쪽으로 빠져나간다
const whipIn = (id) => `tl.fromTo("#${id}-tr", { x: ${W} }, { x: 0, duration: .34, ease: "power3.inOut" }, 0);
  tl.fromTo("#${id}-seam", { opacity: 1 }, { opacity: 0, duration: .34, ease: "power1.in" }, 0);`;
const whipOut = (id, at) => `tl.to("#${id}-tr", { x: -${Math.round(W * 0.4)}, duration: ${TR3}, ease: "power3.in" }, ${at});`;
const trWrap = (id, inner, on) => `
    <div id="${id}-tr" data-layout-allow-overflow style="position:absolute;inset:0;overflow:hidden;background:${isV4() ? "linear-gradient(180deg,#0B1F3A 0%,#12305a 100%)" : "#000"}${on ? ";box-shadow:-30px 0 50px rgba(0,0,0,.55)" : ""}">${inner}
    </div>${on ? `<div id="${id}-seam" data-layout-ignore style="position:absolute;left:0;top:0;width:10px;height:${H}px;background:${C.yellow};opacity:0"></div>` : ""}`;
const bgVideos = (id, b, md) => {
  if (!(b.broll || []).length && b.photo) { // 12-16: 그 배의 위키미디어 사진 — 높이를 화면보다 조금 크게 채우고 좌우로 천천히 이동 + 살짝 확대(켄번스). 출처(작가·라이선스)는 화면에 쓰지 않고 유튜브 설명란·홈페이지 /credits 에만(12-17 대표)
    const p = photoOf(b.photo), h = Math.round(H * 1.1), w = Math.round((p?.w || 3000) * h / (p?.h || 2200)), x0 = -Math.round((w - W) / 2), d = Math.min(Math.round((w - W) / 2) - 10, 260);
    const dir = (id.charCodeAt(id.length - 1) % 2) ? 1 : -1;
    return {
      html: `<div id="${id}-bgv" data-layout-ignore style="position:absolute;inset:0;overflow:hidden"><img id="${id}-ph" src="assets/bg/${b.photo.split("/").pop()}" alt="" style="position:absolute;left:${x0}px;top:${-Math.round((h - H) / 2)}px;width:${w}px;height:${h}px;max-width:none"></div>`
        /* 12-17 대표 "출처 뺴랬잖아 위키피디아 이런거 왜 들어있냐?": 사진 작가 줄은 화면에 그리지 않는다. 기록은 manifest.photos·유튜브 설명 '사진' 줄·홈페이지 사진 정보 */ + "",
      js: `tl.fromTo("#${id}-ph", { x: ${dir * d}, scale: 1.0 }, { x: ${-dir * d}, scale: 1.06, duration: ${md}, ease: "none" }, 0);`,
    };
  }
  if (!(b.broll || []).length && (b.reuse || []).length) { // 12-16: 남색 단색 장면 대신 바다 클립 다른 구간을 다시 씀(templates.mjs)
    const rs = b.reuse, n = rs.length, sg = +(md / n).toFixed(3);
    return {
      html: `<div id="${id}-bgv" data-layout-ignore style="position:absolute;inset:0;overflow:hidden">${rs.map((r, k) => `<div style="position:absolute;inset:0;${r.flip ? "transform:scaleX(-1)" : ""}"><video id="${id}-v${k}" class="clip" data-start="${(k * sg).toFixed(3)}" data-hf-media-start-basis="local" data-duration="${sg}" data-media-start="${Math.max(0, Math.min(r.at || 0, 3.7 - sg)).toFixed(2)}" muted playsinline src="assets/bg/${r.clip.split("/").pop()}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover"></video></div>`).join("")}</div>`,
      js: rs.map((r, k) => `tl.fromTo("#${id}-v${k}", { scale: ${k % 2 ? 1.0 : 1.16}, x: ${k % 2 ? -30 : 30} }, { scale: ${k % 2 ? 1.14 : 1.02}, x: 0, duration: ${sg}, ease: "none" }, ${(k * sg).toFixed(3)});`).join("\n  "),
    };
  }
  const broll = b.broll || [];
  const nSeg = broll.length ? (isV4() ? Math.min(broll.length, Math.max(1, Math.ceil(md / 1.6))) : Math.max(1, Math.ceil(md / 2.0))) : 0, /* v4: 같은 클립을 돌려 쓰지 않음(대장 12-14) */ seg = nSeg ? +(md / nSeg).toFixed(3) : 0;
  return {
    html: `<div id="${id}-bgv" data-layout-ignore style="position:absolute;inset:0;overflow:hidden">${Array.from({ length: nSeg }, (_, k) => broll[k % broll.length]).map((c, k) => `<video id="${id}-v${k}" class="clip" data-start="${(k * seg).toFixed(3)}" data-hf-media-start-basis="local" data-duration="${seg}" data-media-start="0" muted playsinline src="assets/bg/${c.split("/").pop()}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:cover"></video>`).join("")}</div>`,
    js: Array.from({ length: nSeg }).map((_, k) => { const [a, z] = isV4() && k % 2 ? [1.0, 1.07] : [1.08, 1.0]; return `tl.fromTo("#${id}-v${k}", { scale: ${a} }, { scale: ${z}, duration: ${seg}, ease: "none" }, ${(k * seg).toFixed(3)});`; }).join("\n  "),
  };
};
const SHADE = `background:linear-gradient(180deg,rgba(4,18,26,.55) 0%,rgba(4,18,26,.25) 30%,rgba(4,18,26,.3) 65%,rgba(4,18,26,.7) 100%)`;
// 장면 안 움직임: 덩어리마다 다른 들어오기(같은 등장을 반복하지 않는다), 간격은 뒤로 갈수록 짧게
const ENTER_JS = (sel, at, kind) => ({
  stamp: `tl.fromTo("${sel}", { opacity: 0, scale: 1.12, rotation: -3 }, { opacity: 1, scale: 1, rotation: 0, duration: .22, ease: "back.out(1.6)" }, ${at});`,
  rise: `tl.fromTo("${sel}", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: .3, ease: "power3.out" }, ${at});`,
  slide: `tl.fromTo("${sel}", { opacity: 0, x: -50 }, { opacity: 1, x: 0, duration: .3, ease: "power3.out" }, ${at});`,
}[kind]);

// ── 첫 장면: 알림 카드(띵) + 가장 센 숫자 하나. 숫자는 0초 첫 프레임부터 화면에 있다
export const ALERT_LAND3 = 0.4;
// v4 첫 화면: 제목 두 줄(블랙한산스) + 큰 숫자 하나(노랑, 0→목표 카운트업 0.5초 + 튐) + 작은 한 줄(환율·기준일 같은 조건). 알림 카드·딱지·근거 상자 없음
export function titleLines(t) {
  const s = String(t || "").replace(/\[|\]/g, "").trim(), sp = [...s.matchAll(/ /g)].map((m) => m.index);
  if (!sp.length || widthEm(s) <= 7) return [s];
  let best = sp[0], cost = Infinity;
  for (const i of sp) { const c = Math.abs(widthEm(s.slice(0, i)) - widthEm(s.slice(i + 1))); if (c < cost) { cost = c; best = i; } }
  return [s.slice(0, best), s.slice(best + 1)];
}
export const hookNote = (b) => { const ns = [].concat(b.numSub || []), tax = ns.find((x) => /^세금 별도$/.test(x)); const main = ns.find((x) => /1달러/.test(x)) || ns.find((x) => x !== tax) || ""; return [main, tax].filter(Boolean).join(" · "); }; // 세금 별도는 작은 줄 끝에(대장 12-14)
function hookV4(b) {
  const id = b.id, md = (b.mdur || b.dur) + (b.tail || 0);
  const num = String(b.num || ""), tl2 = titleLines(b.numTitle), note = hookNote(b);
  const tPx = Math.min(...tl2.map((t) => dFit(t, 124, COL - 20)));
  const numPx = dFit(num, 250, Math.round(COL / 1.07));
  // 12-19 컨셉 B: 첫 1초 알림 카드(남색·흰 글씨·종 + 종류 딱지 색). 카드가 위 240~ 자리를 쓰므로 숫자 자리를 아래로 내린다
  const a = b.alert, ks = a ? kindStyle(a.kind) || { bg: PAL4.y, fg: PAL4.navy } : null;
  const lnPx = a ? Math.max(TOK.labelMin, Math.min(TOK.body, Math.floor((COL - 2 * TOK.pad) / Math.max(1, widthEm(a.line || ""))))) : 0;
  const numTop = a ? 520 : ZONE.t;
  const css = `${base()}
  #${id}-nt{position:absolute;left:${SAFE3.l}px;top:${SAFE3.t}px;width:${COL}px;background:${PAL4.navy};color:#fff;border-radius:32px;padding:18px ${TOK.pad}px 22px;box-shadow:0 18px 50px rgba(0,0,0,.5),0 0 0 2px rgba(255,255,255,.18) inset;display:flex;flex-direction:column;gap:10px}
  #${id}-nt .top{display:flex;align-items:center;gap:12px;font-size:${TOK.labelMin}px;font-weight:800;color:rgba(255,255,255,.92);line-height:${TOK.lh};white-space:nowrap}
  #${id}-nt .top svg{width:42px;height:42px;flex:none}
  #${id}-nt .now{margin-left:auto;font-weight:700;color:rgba(255,255,255,.7)}
  #${id}-nt .kd{align-self:flex-start;background:${ks ? ks.bg : "#000"};color:${ks ? ks.fg : "#fff"};border-radius:99px;padding:0 22px 2px;font-size:${TOK.labelMin}px;font-weight:900;line-height:${TOK.lh};white-space:nowrap}
  #${id}-nt .ln{font-size:${lnPx}px;font-weight:900;letter-spacing:-1.5px;line-height:${TOK.lh};white-space:nowrap}
  #${id}-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(11,31,58,.62) 0%,rgba(11,31,58,.42) 40%,rgba(11,31,58,.52) 70%,rgba(11,31,58,.78) 100%)}
  #${id}-num{position:absolute;left:${SAFE3.l}px;width:${COL}px;top:${numTop}px;height:${ZONE.b - numTop}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${TOK.gap + 8}px}
  #${id}-tt{font-size:${tPx}px;color:#fff;text-align:center}
  #${id}-tt span{display:block}
  #${id}-nn{font-size:${numPx}px;color:${PAL4.y};line-height:calc(var(--dlh) - .1);letter-spacing:0}
  #${id}-no{font-size:${TOK.labelMin + 4}px;font-weight:700;color:rgba(255,255,255,.88);white-space:nowrap;text-shadow:0 3px 10px rgba(0,0,0,.6)}`;
  const body = `
    <div id="${id}-tr" style="position:absolute;inset:0;background:#000">
    <div id="${id}-frame" data-layout-allow-overflow style="position:absolute;inset:0;overflow:hidden"><div id="${id}-mw" style="position:absolute;inset:0">${media(id, b, md)}</div></div>
    <div id="${id}-shade"></div>
    ${a ? `<div id="${id}-nt" data-box data-fade="${id}">
      <div class="top" data-label>${bell(42, "#fff")}<span>크루즈알리미</span><span class="now">지금</span></div>
      <div class="kd" data-label>${esc(a.kind || "")}</div>
      <div class="ln">${esc(a.line || "")}</div>
    </div>` : ""}
    <div id="${id}-num" data-fade="${id}">
      <div id="${id}-tt" class="dp">${tl2.map((t) => `<span>${esc(t).replace(/절대|꼭/, (w) => `<b style="color:${PAL4.r};font-weight:inherit">${w}</b>`)}</span>`).join("")}</div>
      <div id="${id}-nn" class="dp">${wheel(num)}</div>
      ${note ? `<div id="${id}-no" data-label>${note.split(" · ").map((x) => `<div>${esc(x)}</div>`).join("")}</div>` : ""}
    </div>
    </div>`;
  const js = `
  const tl = gsap.timeline({ paused: true });
  tl.fromTo("#${id}-mw", { scale: 1.0 }, { scale: 1.08, duration: ${md}, ease: "none" }, 0);
  // 숫자 카운트업: 자리마다 0 → 목표 숫자로 굴러 올라가 0.5초에 멈추고, 끝에서 1.06배로 튀었다 돌아온다
  gsap.utils.toArray("#${id}-nn .ws").forEach((s, k) => { const d = +s.dataset.d; tl.fromTo(s, { y: 0 }, { y: -d * ${DF().lh} + "em", duration: .48, ease: "power2.out" }, k * .02); tl.fromTo(s.parentNode, { opacity: 0 }, { opacity: 1, duration: .1, ease: "none" }, .36 + k * .02); }); // 12-19 대장: 굴러가는 첫 순간 "US$000"·잘린 숫자가 안 보이게 — 자리마다 거의 다 굴러갔을 때 나타남
  tl.to("#${id}-nn", { scale: 1.06, duration: .08, ease: "power2.out" }, .5); tl.to("#${id}-nn", { scale: 1, duration: .16, ease: "power2.in" }, .58);
  if (document.querySelector("#${id}-nt")) { // 알림 카드: 위에서 내려와 ${ALERT_LAND3}초에 닿고(알림음) 살짝 눌렸다 돌아옴, 종이 흔들림
    tl.fromTo("#${id}-nt", { y: -18, opacity: 0 }, { y: 0, opacity: 1, duration: ${ALERT_LAND3 - 0.06}, ease: "power3.out" }, .06);
    tl.fromTo("#${id}-nt", { scale: 1 }, { scale: .97, duration: .07, yoyo: true, repeat: 1, ease: "power1.inOut" }, ${ALERT_LAND3});
    tl.fromTo("#${id}-nt .kd", { scale: .6, opacity: 0 }, { scale: 1, opacity: 1, duration: .26, ease: "back.out(2.4)", transformOrigin: "0% 50%" }, ${ALERT_LAND3 + 0.04});
    tl.fromTo("#${id}-nt .top svg", { rotation: -22 }, { rotation: 0, duration: .5, ease: "elastic.out(1.2,.35)", transformOrigin: "50% 10%" }, ${ALERT_LAND3 + 0.03}); }
  ${b.tail ? whipOut(id, b.dur) : ""}
  ${b.mdur && b.mdur > b.dur ? `tl.to('[data-fade="${id}"]', { opacity: 0, duration: .2 }, ${(b.dur - 0.05).toFixed(2)});` : ""}
  window.__timelines["${id}"] = tl;`;
  return wrap(id, css, body, js);
}
export function hookV3(b) {
  if (isV4()) return hookV4(b);
  const id = b.id, md = (b.mdur || b.dur) + (b.tail || 0), a = b.alert || {};
  const num = String(b.num || ""), numPx = dFit(num + (b.numArrow ? "가" : ""), 250, Math.round(COL / 1.08)); // 도장(1.07배)에서도 칸 폭 안. 화살표는 아래 빨간 딱지로
  const titlePx = dFit(b.numTitle || "", 88, COL - 40);
  // 내린 금액이 첫눈에 보이게 숫자 앞에 빨간 ▼ ("16만 원"이 가격으로 읽히지 않게 — 대장 12-09)
  const ARROW_N = `<svg viewBox="0 0 10 10" style="height:.62em;width:.62em;margin-right:.08em;flex:none"><path d="M.6 1.2H9.4L5 9.2Z" fill="#e8402f" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/></svg>`;
  const ARROW = `<svg viewBox="0 0 10 10"><path d="M.6 1.2H9.4L5 9.2Z" fill="#fff" stroke="${INK}" stroke-width="1.1" stroke-linejoin="round"/></svg>`;
  const css = `${base()}
  #${id}-shade{position:absolute;inset:0;${SHADE}}
  #${id}-nt{position:absolute;left:${SAFE3.l}px;top:${SAFE3.t}px;width:${COL}px;background:rgba(248,250,252,.97);color:${C.ink};border-radius:36px;padding:${TOK.pad - 8}px ${TOK.pad}px ${TOK.pad}px;box-shadow:0 18px 50px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:10px}
  #${id}-nt .top{display:flex;align-items:center;gap:14px;font-size:${TOK.labelMin}px;font-weight:800;color:#2f3c44;line-height:${TOK.lh}}
  #${id}-nt .now{margin-left:auto;font-weight:700;color:#55636b}
  #${id}-nt .kd{display:flex;align-items:center;gap:8px;background:${kindStyle(a.kind)?.bg || C.yellow};color:${kindStyle(a.kind)?.fg || C.ink};border-radius:99px;padding:0 18px 0 10px;font-size:${TOK.labelMin}px;font-weight:900;line-height:${TOK.lh}}
  #${id}-nt .kd svg{width:36px;height:36px}
  #${id}-nt .ln{font-size:${TOK.body}px;font-weight:900;letter-spacing:-1.5px;line-height:${TOK.lh};white-space:nowrap}
  #${id}-nt .sb2{font-size:${TOK.body}px;font-weight:700;color:#2f3c44;line-height:${TOK.lh};white-space:nowrap}
  #${id}-num{position:absolute;left:${SAFE3.l}px;width:${COL}px;top:540px;height:${ZONE.b - 540}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${TOK.gap}px}
  #${id}-tt{font-size:${titlePx}px;color:#fff}
  #${id}-nn{font-size:${numPx}px;color:${C.yellow};line-height:calc(var(--dlh) - .1);-webkit-text-stroke:.09em ${INK};text-shadow:.05em .07em 0 ${RED},0 .14em .3em rgba(0,0,0,.45);display:flex;align-items:center}
  #${id}-rb svg{height:.62em;width:.62em;margin-right:.18em;flex:none}
  #${id}-rb{background:${RED};color:#fff;font-family:"Disp","Noto Sans KR",sans-serif;font-size:76px;line-height:1.2;padding:4px 36px 8px;border-radius:16px;white-space:nowrap;box-shadow:0 10px 0 ${INK};display:flex;align-items:center;margin-bottom:12px} /* 12-17 사전검사: 아래 그림자 10px 때문에 밑 카드와 간격이 18px 아래로 붙던 것 */
  #${id}-num>*{flex:none}
  #${id}-ns{padding:${Math.round(TOK.pad * .6)}px ${TOK.pad}px;gap:0}`;
  const body = `
    <div id="${id}-tr" style="position:absolute;inset:0;background:#000">
    <div id="${id}-frame" data-layout-allow-overflow style="position:absolute;inset:0;overflow:hidden"><div id="${id}-mw" style="position:absolute;inset:0">${media(id, b, md)}</div></div>
    <div id="${id}-shade"></div>
    <div id="${id}-nt" data-box data-fade="${id}">
      <div class="top" data-label><span style="display:flex;width:52px;height:52px;border-radius:12px;overflow:hidden;flex:none">${b.markSvg || ""}</span><span>크루즈알리미</span><span class="kd">${bell(36, kindStyle(a.kind)?.fg || C.ink)}<span>${esc(a.kind || "")}</span></span><span class="now">지금</span></div>
      <div class="ln">${esc(a.line || "")}</div>${a.sub ? `
      <div class="sb2">${esc(a.sub)}</div>` : ""}
    </div>
    <div id="${id}-num" data-fade="${id}">
      ${b.numTitle ? `<div id="${id}-tt" class="dp">${esc(b.numTitle)}</div>` : ""}
      <div id="${id}-nn" class="dp">${b.numArrow === "down" ? ARROW_N : ""}<span>${esc(num)}</span></div>
      ${b.numBadge ? `<div id="${id}-rb" data-box><span>${esc(b.numBadge)}</span></div>` : ""}
      ${b.numSub || b.numLabel ? `<div id="${id}-ns" class="pl" data-box>${b.numLabel ? `<div class="lb" data-label>${esc(b.numLabel)}</div>` : ""}${subHtml(b.numSub)}</div>` : ""}
    </div>
    </div>`;
  const js = `
  const tl = gsap.timeline({ paused: true });
  tl.fromTo("#${id}-mw", { scale: 1.14 }, { scale: 1.0, duration: ${md}, ease: "power1.out" }, 0);
  // 숫자 도장: 0초부터 보이는 상태로 1.12배 → 1배로 찍히고, 찍히는 순간 짧게 흔들림
  // 0초 첫 프레임은 완성 화면(썸네일 겸용) → 바로 쿵 하고 한 번 튀었다 돌아온다(도장)
  tl.to("#${id}-nn", { scale: 1.07, duration: .07, ease: "power2.out" }, 0.02); tl.to("#${id}-nn", { scale: 1, duration: .2, ease: "back.out(2.4)" }, 0.09);
  
  if (document.querySelector("#${id}-rb")) { tl.set("#${id}-rb", { rotation: -4 }, 0); tl.to("#${id}-rb", { scale: 1.12, rotation: -7, duration: .07, ease: "power2.out" }, .14); tl.to("#${id}-rb", { scale: 1, rotation: -4, duration: .2, ease: "back.out(2.4)" }, .21); }
  tl.fromTo("#${id}-tr", { x: 0 }, { x: 10, duration: .035, yoyo: true, repeat: 3, ease: "none" }, .2);
  // 알림 카드: 위에서 떨어져 ${ALERT_LAND3}초에 닿는다(띵)
  tl.fromTo("#${id}-nt", { y: -18, opacity: 0 }, { y: 0, opacity: 1, duration: ${ALERT_LAND3 - 0.06}, ease: "power3.out" }, .06); // 위 UI 자리(220px)를 지나가지 않게 짧게 내려앉음
  tl.fromTo("#${id}-nt", { scale: 1 }, { scale: .97, duration: .07, yoyo: true, repeat: 1, ease: "power1.inOut" }, ${ALERT_LAND3});
  tl.fromTo("#${id}-nt .kd svg", { rotation: -22 }, { rotation: 0, duration: .5, ease: "elastic.out(1.2,.35)", transformOrigin: "50% 10%" }, ${ALERT_LAND3 + 0.03});
  ${b.tail ? whipOut(id, b.dur) : ""}
  ${b.mdur && b.mdur > b.dur ? `tl.to('[data-fade="${id}"]', { opacity: 0, duration: .2 }, ${(b.dur - 0.05).toFixed(2)});` : ""}
  window.__timelines["${id}"] = tl;`;
  return wrap(id, css, body, js);
}

// ── 정보 장면: 덩어리 1~2개(또는 경로 + 덩어리 1개). 뒤에는 자료화면
export function infoV3(b, i) {
  const id = b.id, md = (b.mdur || b.dur) + (b.tail || 0), v = b.v3;
  // 2026-12-10 대장: 말이 4초를 넘는 장면은 같은 장면 안에서 화면이 바뀐다 → 둘째 문장이 시작될 때(글자 비율로 어림) 보조 줄(.sb)이 나온다.
  // b.reveal 은 manifest 로 가서 gate 의 '화면 변화 없는 구간' 경고에 쓰인다
  const sents = String(b.say || "").split(/(?<=[.?!])\s+/).filter(Boolean), voD = b.vo?.dur || 0;
  b.reveal = voD > 4 && sents.length >= 2 ? +(0.12 + (voD * sents[0].length) / sents.join(" ").length).toFixed(2) : 0;
  const chunks = (v.chunks || []).slice(0, v.route || v.table ? 1 : 2);
  const parts = chunks.map((c, k) => chunkHtml(id, k, c, COL));
  const bg = bgVideos(id, b, md);
  const css = `${base()}
  #${id}-shade{position:absolute;inset:0;${SHADE}}
  #${id}-stack{position:absolute;left:${SAFE3.l}px;width:${COL}px;top:${ZONE.t}px;height:${ZONE.b - ZONE.t}px;display:flex;flex-direction:column;align-items:stretch;justify-content:center;gap:${TOK.gap}px}`;
  const route = v.route ? routeHtml(id, v.route) : "";
  const order = v.route && v.routeFirst ? [route, ...parts.map((p) => p.html)] : [...parts.map((p) => p.html), route, v.table ? tableHtml(id, v.table) : ""];
  const inner = `
    ${bg.html}
    <div id="${id}-shade" data-layout-ignore></div>
    <div id="${id}-stack" data-fade="${id}">${order.filter(Boolean).join("")}</div>`;
  const body = trWrap(id, inner, i > 0);
  const T = i > 0 ? 0.3 : 0;
  const kinds = v.enter || ["stamp", "rise"];
  const js = `
  const tl = gsap.timeline({ paused: true });
  ${i > 0 ? whipIn(id) : ""}
  ${bg.js}
  ${chunks.map((c, k) => ENTER_JS(`#${id}-c${k}`, (T + 0.05 + k * 0.32 * Math.pow(0.8, k)).toFixed(2), kinds[k] || "rise")).join("\n  ")}
  // 숫자 굴러 올라가기(띠를 위로): 자리마다 조금씩 늦게
  gsap.utils.toArray("#${id}-stack .ws").forEach((s, k) => { const d = +s.dataset.d; tl.fromTo(s, { y: 0 }, { y: -d * ${DF().lh} + "em", duration: .9, ease: "power3.out" }, ${(T + 0.12).toFixed(2)} + k * .05); tl.fromTo(s.parentNode, { opacity: 0 }, { opacity: 1, duration: .12, ease: "none" }, ${(T + 0.12).toFixed(2)} + .42 + k * .05); }); // 12-19 대장: "US$000" 첫 프레임 없앰
  // 형광펜 칠하기
  gsap.utils.toArray("#${id}-stack .mkp").forEach((p) => tl.fromTo(p, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: .5, ease: "power2.inOut" }, ${(T + 0.75).toFixed(2)}));
  ${v.route ? `tl.fromTo("#${id}-route", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: .3, ease: "power3.out" }, ${(T + (v.routeFirst ? 0.05 : 0.4)).toFixed(2)});
  // 경로 그려지기: 선이 위에서 아래로 내려가며 점이 하나씩 튄다
  const rdur = Math.min(${(b.dur * 0.55).toFixed(2)}, 2.4), rat = ${(T + (v.routeFirst ? 0.3 : 0.65)).toFixed(2)};
  tl.fromTo("#${id}-rl", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: rdur, ease: "none" }, rat);
  gsap.utils.toArray("#${id}-route .rd").forEach((d, k, all) => tl.fromTo(d, { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: .24, ease: "back.out(2.6)" }, rat + rdur * k / Math.max(1, all.length - 1)));` : ""}
  ${v.table ? `tl.fromTo("#${id}-tb", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: .3, ease: "power3.out" }, ${(T + 0.4).toFixed(2)});` : ""}
  ${v.table && v.table.hi != null ? `tl.fromTo("#${id}-ring", { boxShadow: "0 0 0 24px rgba(229,50,45,0)" }, { boxShadow: "0 0 0 7px rgba(229,50,45,1)", duration: .3, ease: "power3.out" }, ${(T + 1.0).toFixed(2)});` : ""}
  gsap.utils.toArray("#${id}-stack .bri").forEach((el) => tl.fromTo(el, { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: .9, ease: "power2.out" }, ${(T + 0.35).toFixed(2)})); // 막대가 자람
  ${b.reveal ? `tl.fromTo("#${id}-stack .sb", { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: .3, ease: "power3.out" }, ${b.reveal}); // 둘째 문장에 보조 줄` : ""}
  ${b.tail ? whipOut(id, b.dur) : ""}
  ${b.mdur && b.mdur > b.dur ? `tl.to('[data-fade="${id}"]', { opacity: 0, duration: .2 }, ${(b.dur - 0.05).toFixed(2)});` : ""}
  window.__timelines["${id}"] = tl;`;
  return wrap(id, css, body, js);
}

// ── 알리미 카드(컨셉 고정 장치 3): 칸 6개, 칸 이름은 작은 표지(44px), 값은 56px 한 줄. 이 장면은 자막을 끈다
export function allimiV3(b, i) {
  const id = b.id, md = (b.mdur || b.dur) + (b.tail || 0), g = b.gfx;
  const bg = bgVideos(id, b, md);
  const css = `${base()}
  #${id}-shade{position:absolute;inset:0;${SHADE}}
  #${id}-card{position:absolute;left:${SAFE3.l}px;width:${COL}px;top:${ZONE.t}px;background:${TOK.plateHi};border-radius:${TOK.radius + 6}px;padding:${TOK.pad}px;display:flex;flex-direction:column;gap:${TOK.gap - 8}px;box-shadow:0 22px 54px rgba(0,0,0,.45);border-top:10px solid ${C.yellow}}
  #${id}-card .hd{display:flex;align-items:center;gap:12px;font-size:${TOK.label}px;font-weight:900;color:${C.yellow};line-height:${TOK.lh};white-space:nowrap}
  #${id}-card .hd svg{width:40px;height:40px}
  #${id}-card .row{display:grid;grid-template-columns:${Math.round(TOK.label * 4.4)}px 1fr;column-gap:${TOK.gap}px;align-items:center;border-top:2px solid rgba(255,255,255,.14);padding-top:${TOK.gap - 8}px}
  #${id}-card .k{font-size:${TOK.labelMin}px;font-weight:800;color:${C.peach};line-height:${TOK.lh};letter-spacing:-1px;word-break:keep-all;overflow-wrap:normal;text-wrap:balance} /* 긴 칸 이름은 낱말 경계에서만, 두 줄 길이를 맞춰 접는다(짐 부치기 / 마감), 표지 최소 40px */
  #${id}-card .v{font-size:${TOK.body}px;font-weight:900;color:#fff;line-height:${TOK.lh};letter-spacing:-1.5px;white-space:nowrap}
  #${id}-card .v .y{color:${C.yellow}}
  #${id}-card .row.who{background:${C.yellow};border-radius:18px;padding:8px 16px;border-top:none;margin-top:6px}
  #${id}-card .row.who .k,#${id}-card .row.who .v{color:${C.ink}}
  #${id}-card .ft{font-size:${TOK.label}px;font-weight:700;color:rgba(255,255,255,.78);line-height:${TOK.lh};border-top:2px solid rgba(255,255,255,.14);padding-top:${TOK.gap - 8}px}
  #${id}-card .ft span{display:block;white-space:nowrap}${isV4() ? `
  #${id}-card{background:rgba(11,31,58,.95);border-top-color:${PAL4.y}}
  #${id}-card .hd{color:#fff} #${id}-card .k{color:rgba(255,255,255,.72)} #${id}-card .v .y{color:${PAL4.y}}
  #${id}-card .row.who{background:${PAL4.y}}
  #${id}-card .ft{font-size:${TOK.labelMin}px;color:rgba(255,255,255,.66)}` : ""}`;
  const rows = (g.rows || []).map((r) => `<div class="row${r.who ? " who" : ""}"><div class="k" data-label>${esc(r.k)}</div><div class="v">${Array.isArray(r.v3) ? r.v3.map((x) => `<span style="display:block">${hlY(x)}</span>`).join("") : hlY(r.v3 ?? r.v)}</div></div>`).join("");
  const inner = `
    ${bg.html}
    <div id="${id}-shade" data-layout-ignore></div>
    <div id="${id}-card" data-box data-fade="${id}"><div class="hd" data-label>${bell(40, C.yellow)}<span>크루즈알리미 카드</span></div>${rows}${"" /* 12-19 대장: 카드 아래 출처 줄(선사·확인 날짜)은 화면에 안 씀 — 템플릿 공통 */}</div>`; // 출처 줄(2026-12-10 대장: 카드 칸 규칙 항목·금액·기준·출처일)
  const body = trWrap(id, inner, i > 0);
  const T = i > 0 ? 0.3 : 0;
  const js = `
  const tl = gsap.timeline({ paused: true });
  ${i > 0 ? whipIn(id) : ""}
  ${bg.js}
  tl.fromTo("#${id}-card", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: .3, ease: "power3.out" }, ${(T + 0.02).toFixed(2)});
  gsap.utils.toArray("#${id}-card .row").forEach((el, k) => tl.fromTo(el, { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: .26, ease: "power3.out" }, ${(T + 0.2).toFixed(2)} + .16 * k * Math.pow(.9, k)));
  ${b.tail ? whipOut(id, b.dur) : ""}
  ${b.mdur && b.mdur > b.dur ? `tl.to('[data-fade="${id}"]', { opacity: 0, duration: .2 }, ${(b.dur - 0.05).toFixed(2)});` : ""}
  window.__timelines["${id}"] = tl;`;
  return wrap(id, css, body, js);
}

// ── 위 딱지(컨셉 고정 장치 2) + 자막 + 끝 화면
export function brandV3(total, endDur, endLine, { badge = "", caps = [], badgeFrom = 0, markSvg = "", markBig = "", brandName = "크루즈알리미", brandEn = "" } = {}) { // 12-19 대장: 화면에는 한국어만(영문 이름 줄 뺌)
  const endAt = +(total - endDur).toFixed(2);
  const endParts = /,\s/.test(endLine) ? endLine.split(/,\s*/) : [endLine];
  return `<template>
  <style>${FONT}
  #root{position:absolute;inset:0;font-family:"Noto Sans KR",sans-serif;pointer-events:none;line-height:${TOK.lh}}
  #bd{position:absolute;left:${SAFE3.l}px;top:${SAFE3.t}px;display:flex;align-items:center;gap:10px;background:${C.yellow};color:${C.ink};font-size:${TOK.label}px;font-weight:900;padding:2px 26px 4px 14px;border-radius:99px;white-space:nowrap;box-shadow:0 8px 20px rgba(0,0,0,.3)}
  #bd svg{width:42px;height:42px}
  .cap{position:absolute;left:${SAFE3.l}px;width:${COL}px;top:${CAPZ.t}px;height:${CAPZ.b - CAPZ.t}px;display:flex;align-items:center;justify-content:center;text-align:center}
  .cap .ct{display:inline-block;max-width:${COL}px;background:rgba(0,0,0,.84);border-radius:18px;padding:6px 26px 10px;font-size:${TOK.cap}px;font-weight:900;line-height:${TOK.lh};letter-spacing:-1.5px;color:#fff;word-break:keep-all;text-wrap:balance}
  #brand-end{position:absolute;inset:0;background:rgba(13,59,78,.94)}
  #brand-end .in{position:absolute;left:${SAFE3.l}px;width:${COL}px;top:${ZONE.t}px;height:${ZONE.b - ZONE.t}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${TOK.gap}px}
  #brand-end .big{display:flex;align-items:center;gap:20px}
  #brand-end .big .dot{width:110px;height:110px;display:flex;border-radius:24px;overflow:hidden;box-shadow:0 0 0 4px #fff}
  #brand-end .big .t{font-size:100px;font-weight:900;color:#fff;letter-spacing:-6px;line-height:1.1;white-space:nowrap}
  #brand-end .big .t span{display:inline-block}
  #brand-end .en{font-size:${TOK.labelMin}px;font-weight:800;color:${C.peach};letter-spacing:12px;white-space:nowrap}
  #brand-end .line{background:${C.yellow};color:${C.ink};border-radius:24px;padding:${TOK.pad - 8}px ${TOK.pad}px;font-size:${TOK.body}px;font-weight:900;letter-spacing:-1.5px;line-height:${TOK.lh};text-align:center;margin-top:${TOK.gap}px}
  #brand-end .line span{display:block;white-space:nowrap}${isV4() ? `
  #bd{background:${PAL4.navy};color:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.85)}${kindStyle(badge) ? `
  #bd{background:${kindStyle(badge).bg};color:${kindStyle(badge).fg}}` : ""}
  #brand-end{background:rgba(11,31,58,.96)} #brand-end .line{background:#fff;color:${PAL4.ink}}` : ""}
  </style>
  <div id="root" data-composition-id="brand" data-width="${W}" data-height="${H}">
    ${badge ? `<div id="bd" class="clip" data-start="${badgeFrom}" data-duration="${+(endAt - badgeFrom).toFixed(2)}" data-label>${bell(42, kindStyle(badge) ? kindStyle(badge).fg : isV4() ? "#fff" : C.ink)}<span>${esc(badge)}</span></div>` : ""}
${caps.map((c, k) => `    <div id="cap${k}" class="cap" style="opacity:0"><span class="ct" data-box>${capLines(c.t).map(esc).join("<br>")}</span></div>`).join("\n")}
    <div id="brand-end" class="clip" data-start="${endAt}" data-duration="${endDur}"><div class="in">
      <div class="big"><div class="dot">${markBig}</div><div class="t">${[...brandName].map((c) => `<span>${c}</span>`).join("")}</div></div>
      ${brandEn ? `<div class="en" data-label>${brandEn}</div>` : ""}
      <div class="line" data-box>${endParts.map((p) => `<span>${esc(p)}</span>`).join("")}</div>
    </div></div>
  </div>
  <script>
  const tl = gsap.timeline({ paused: true });
  ${badge ? `tl.fromTo("#bd", { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: .3, ease: "power3.out" }, ${badgeFrom});` : ""}
  ${caps.map((c, k) => `tl.fromTo("#cap${k}", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .1, ease: "power2.out" }, ${c.s}); tl.set("#cap${k}", { opacity: 0 }, ${+(c.s + c.d).toFixed(3)});`).join("\n  ")}
  tl.fromTo("#brand-end", { opacity: 0 }, { opacity: 1, duration: .22, ease: "power2.out" }, ${endAt});
  tl.fromTo("#brand-end .big .dot", { scale: .5, opacity: 0, rotation: -8 }, { scale: 1, opacity: 1, rotation: 0, duration: .4, ease: "back.out(2.2)" }, ${endAt + 0.05});
  gsap.utils.toArray("#brand-end .big .t span").forEach((el, k) => tl.fromTo(el, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: .3, ease: "back.out(1.8)" }, ${endAt + 0.14} + .06 * k * Math.pow(.85, k)));
  tl.fromTo("#brand-end .en", { opacity: 0 }, { opacity: 1, duration: .3 }, ${endAt + 0.3});
  tl.fromTo("#brand-end .line", { opacity: 0, clipPath: "inset(0% 50% 0% 50% round 24px)" }, { opacity: 1, clipPath: "inset(0% 0% 0% 0% round 24px)", duration: .4, ease: "power3.out" }, ${endAt + 0.36});
  window.__timelines["brand"] = tl;
  </script>
</template>
`;
}

// 자막 마디를 1.2초 이상 보이게 묶는다(같은 장면 안에서, 두 줄·줄당 14자까지)
// 자막이 끝나면 안 되는 꼴(연결어미·조사·관형형) — gate.mjs 도 같은 규칙으로 검사(2026-12-09 대장: "하루로 치면"에서 끊기지 않게)
export const CAP_OPEN_END = /(면|고|서|는데|인데|지만|며|면서|니까|려면|도록|은|는|을|를|이|가|에|에서|의|와|과|로|으로|까지|부터|보다|처럼|랑|하고|들르는|도는|가는|타는)$/;
const SENT_END = /(요|다|죠|까)$/;
const capLen = (t) => t.replace(/\s/g, "").length;
// 자막 두 줄 나누기: 14자 넘으면 가운데 가까운 띄어쓰기에서(열린 끝 뒤를 더 좋게) 줄을 나눈다 — 줄당 14자(gate 9 line)
export function capLines(t) {
  if (capLen(t) <= 14 || !t.includes(" ")) return [t];
  let best = -1, cost = Infinity;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== " ") continue;
    const a = t.slice(0, i), b = t.slice(i + 1);
    let c = Math.abs(capLen(a) - capLen(b)) + (capLen(a) > 14 || capLen(b) > 14 ? 100 : 0) - (/[,]$/.test(a) || SENT_END.test(a) ? 4 : CAP_OPEN_END.test(a) ? 2 : 0);
    if (/\d(만|천)?$/.test(a) && /^(원|달러|박|명|곳)/.test(b)) c += 100;
    if (c < cost) { cost = c; best = i; }
  }
  return [t.slice(0, best), t.slice(best + 1)];
}
// 시간 없이 글자만: 열린 끝으로 끝나는 마디는 뒤 마디와 합친다(26자까지)
export function capPhrases(chunks) {
  const out = [];
  for (const t of chunks) {
    const prev = out[out.length - 1];
    if (prev != null && CAP_OPEN_END.test(prev) && capLen(prev) + capLen(t) <= 26) out[out.length - 1] = prev + " " + t;
    else out.push(t);
  }
  return out;
}
export function capsV3(caps, beatOf) {
  const out = [];
  const len = capLen;
  for (const c of caps) {
    const prev = out[out.length - 1];
    const same = prev && beatOf(prev) === beatOf(c);
    // 1) 앞 마디가 열린 끝(…면·…를·…부터)이면 이어 붙인다 2) 짧은 마디끼리는 붙이되, 앞 마디가 문장 끝(…요·…다)이면 다음 문장과 섞지 않는다
    const open = same && CAP_OPEN_END.test(prev.t) && len(prev.t) + len(c.t) <= 26;
    const short = same && !SENT_END.test(prev.t) && !CAP_OPEN_END.test(c.t) && (prev.d < 1.2 || c.d < 1.2) && len(prev.t) + len(c.t) <= 26;
    if (open || short) { prev.t = `${prev.t} ${c.t}`; prev.d = +(c.s + c.d - prev.s).toFixed(3); }
    else out.push({ ...c });
  }
  // 그래도 1.2초가 안 되는 마디는 늘리고 뒤 마디를 그만큼 민다(같은 장면 안에서만, 말보다 조금 늦어질 수 있음)
  for (let k = 0; k < out.length; k++) {
    const c = out[k], nx = out[k + 1];
    if (c.d < 1.25) c.d = 1.25;
    if (nx && nx.s < c.s + c.d + 0.02) { const shift = c.s + c.d + 0.02 - nx.s; nx.s = +(nx.s + shift).toFixed(3); nx.d = +Math.max(0.4, nx.d - shift).toFixed(3); }
  }
  return out;
}
