// 크루즈로그 그래픽 부품 — 영상 장면과 정리 카드가 같이 쓰는 표·목록·지도
// 크기는 전부 em 이라, 감싸는 상자의 font-size 만 바꾸면 영상(34px)과 카드(40px)에 똑같이 들어간다.
import { routeSvg } from "./geo.mjs";

export const C = { navy: "#0D3B4E", coral: "#C6482B", yellow: "#ffe14d", ink: "#0b0b0d", pale: "#e9f1f4", green: "#128a62", peach: "#f3a28f" };
// ── 한국어 줄바꿈 다듬기(2026-12-03 대장 디자인 검토 A)
// 화면에 나가는 글자는 전부 esc 를 지나므로 여기 한 곳에서:
//  · 배·선사·항구 이름 안의 띄어쓰기 → 줄바꿈 안 되는 공백(nbsp)
//  · 'N월 N일', '1인 1박' 같은 묶음 → nbsp
//  · ' → ', ' · ' 양쪽 → nbsp(줄이 '→'·'·' 로 끝나거나 시작하지 않게)
//  · 띄어쓰기 없는 'A·B', 'A→B' 낱말 → 통째로 한 줄(nowrap)
//  · 끝 낱말이 3자 이하면 앞 낱말에 붙여 마지막 줄 외톨이 방지
const NB = " ";
let NOBREAK = [];
export function setNoBreak(names) {
  NOBREAK = [...new Set((names || []).map((n) => String(n).trim()).filter((n) => /\s/.test(n)))].sort((a, b) => b.length - a.length);
}
export const noBreakNames = () => NOBREAK.slice();
export function shape(t) {
  let s = String(t ?? "");
  for (const n of NOBREAK) s = s.split(n).join(n.replace(/\s+/g, NB));
  s = s.replace(/(\d+월) (\d+일)/g, `$1${NB}$2`).replace(/(\d+인) (\d+박)/g, `$1${NB}$2`).replace(/(\d+박) (\d+일)/g, `$1${NB}$2`);
  s = s.replace(/ ([→·]) /g, `${NB}$1${NB}`);
  s = s.replace(/ \+ /g, ` +${NB}`); // '17㎡ + 발코니 4㎡' → 줄이 '+' 로 끝나지 않게
  s = s.replace(/(\S+) 수 (있|없)/g, `$1${NB}수${NB}$2`); // '다를 / 수 있어요' 방지
  // 끝 묶음(nbsp 로 붙은 덩어리)의 글자가 3자 이하인 동안 앞 낱말을 붙인다: '외 2회' → '…26 외 2회' 한 덩어리
  for (let k = 0; k < 3; k++) {
    const m = s.match(/ ([^ ]+)$/);
    if (!m || m[1].replace(/[\s \[\].,!?·→()]/g, "").length > 3) break;
    s = s.slice(0, m.index) + NB + m[1];
  }
  return s;
}
const rawEsc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
export const esc = (t) => rawEsc(shape(t)).replace(/[^\s\[\]<>]*[^\s\[\]<>·→][·→][^\s\[\]<>·→][^\s\[\]<>]*/g, (m) => `<span class="nw" style="white-space:nowrap">${m}</span>`);
// 강조 글자 아래 밑줄(영상에서는 그어지고, 카드에서는 그어진 채로) — 2026-12-05 '빨간 밑줄 증거'
const hl = (t) => esc(t).replace(/\[(.+?)\]/g, '<b class="g-hl">$1<i class="ul"></i></b>');
const CHECK = `<svg class="g-cb" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="5" fill="none" stroke="${C.yellow}" stroke-width="2.4"/><path class="ckp" d="M6.5 12.5l3.6 3.6 7.4-8" fill="none" stroke="${C.yellow}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0"/></svg>`;
const ICON = {
  yes: `<svg class="g-ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${C.green}"/><path d="M6.5 12.5l3.6 3.6 7.4-8" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  no: `<svg class="g-ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${C.coral}"/><path d="M7.5 7.5l9 9M16.5 7.5l-9 9" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/></svg>`,
};

// 알림 종 그림(이모지 대신, 2026-12-07 컨셉 '알림 도착'·'알림 딱지'·'알리미 카드'가 같이 쓴다)
export const bell = (s, color = "#fff") => `<svg class="bell" width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M12 2.6c-.8 0-1.4.6-1.4 1.4v.6C7.9 5.2 6.2 7.5 6.2 10.3v4.2L4.4 17v1h15.2v-1l-1.8-2.5v-4.2c0-2.8-1.7-5.1-4.4-5.7V4c0-.8-.6-1.4-1.4-1.4z" fill="${color}"/><path d="M9.6 19.2a2.4 2.4 0 0 0 4.8 0z" fill="${color}"/></svg>`;

export const GFX_CSS = `
.g{display:flex;flex-direction:column;gap:.45em;width:100%;color:#fff;word-break:keep-all}
.g div,.g span{text-wrap:balance}
.g-hl{color:${C.yellow};font-weight:900;position:relative}
.g-hl .ul{position:absolute;left:0;right:0;bottom:-.06em;height:.11em;background:currentColor;border-radius:.06em;transform-origin:0 50%}
.g-tr .g-hl,.g-box .g-hl,.g-fare .g-hl,.g-fact .g-hl,.g-dr .g-hl{color:${C.coral}}
.g-note{font-size:max(.84em,34px);color:rgba(255,255,255,.82);font-weight:600;line-height:1.35}
.g-ic{width:1.05em;height:1.05em;flex:none;vertical-align:-.16em}
.g-tb{display:grid;gap:.2em}
.g-tr{display:grid;grid-template-columns:var(--cols);background:#fff;color:${C.ink};border-radius:.32em;overflow:hidden}
.g-tr.h{background:transparent;color:${C.peach};font-weight:800;font-size:max(.84em,34px)}
.g-tr.h .g-tc{padding:.1em .5em;background:transparent!important;color:${C.peach}!important}
.g-tc{padding:.4em .5em;font-weight:700;line-height:1.28;display:flex;align-items:center}
.g-tr .g-tc:first-child{background:${C.pale};color:${C.navy};font-weight:900}
.g-dr{display:grid;grid-template-columns:var(--dw,5em) 1fr;gap:.5em;align-items:center;background:#fff;color:${C.ink};border-radius:.36em;padding:.34em .45em}
.g-dd{background:${C.coral};color:#fff;border-radius:.28em;text-align:center;font-weight:900;padding:.22em .1em;font-size:.9em;line-height:1.15}
.g-dn{background:${C.navy};color:#fff;border-radius:50%;width:1.7em;height:1.7em;display:flex;align-items:center;justify-content:center;font-weight:900;justify-self:center}
.g-dt{font-weight:800;line-height:1.25}
.g-ds{font-size:max(.84em,34px);color:#4a5a62;font-weight:600;line-height:1.3;margin-top:.08em}
.g-box{background:#fff;color:${C.ink};border-radius:.42em;padding:.5em .6em}
.g-bt{font-weight:900;font-size:.95em;margin-bottom:.3em;display:flex;gap:.35em;align-items:center}
.g-bt.yes{color:${C.green}} .g-bt.no{color:${C.coral}}
.g-bl{display:grid;grid-template-columns:1fr 1fr;gap:.18em .7em;font-weight:700;font-size:.92em;line-height:1.3}
.g-bl.one{grid-template-columns:1fr}
.g-fare{background:#fff;color:${C.ink};border-radius:.5em;padding:.55em .7em}
.g-amt{font-size:2.5em;font-weight:900;color:${C.navy};letter-spacing:-.04em;line-height:1.08}
.g-per{font-weight:800;color:${C.coral};font-size:.95em;line-height:1.3}
.g-fare.none{background:rgba(255,255,255,.1);border:2px solid rgba(255,255,255,.32)}
.g-fare.none>div{background:transparent}
.g-fare.none .g-per{color:#fff;font-weight:700;font-size:1em;line-height:1.4}
.g-chips{display:flex;flex-wrap:wrap;gap:.3em;margin-top:.45em}
.g-chip{background:${C.pale};color:${C.navy};border-radius:99em;padding:.16em .6em;font-weight:800;font-size:max(.84em,34px)}
.g-q{background:rgba(255,255,255,.12);border-left:.18em solid ${C.coral};padding:.4em .6em;font-weight:800;line-height:1.3;border-radius:.2em}
.g-a{font-size:1.85em;font-weight:900;color:${C.yellow};line-height:1.16;letter-spacing:-.03em}
.g-as{font-weight:700;line-height:1.38}
.g-facts{display:grid;grid-template-columns:1fr 1fr;gap:.3em}
.g-fact{background:#fff;color:${C.ink};border-radius:.4em;padding:.4em .55em}
.g-fv{font-size:1.6em;font-weight:900;color:${C.navy};letter-spacing:-.03em;line-height:1.1}
/* 흰 상자 안 글자에 바탕색을 직접 적는다: hyperframes check 가 화면 픽셀로 바탕을 재다가 상자 대신 남색을 읽어 '대비 1:1' 경고를 냈다(2026-12-02) */
.g-fact>div,.g-box>div,.g-dr .g-dt,.g-dr .g-ds,.g-fare>div{background:#fff}
.g-fv.long{font-size:1.12em;letter-spacing:-.02em;line-height:1.25}
.g-fl{font-size:max(.84em,34px);font-weight:700;color:#4a5a62;line-height:1.3}
.g-sz{display:grid;gap:.5em}
.g-szl{font-weight:800;display:flex;justify-content:space-between;align-items:baseline;gap:.5em}
.g-szv{font-weight:900;color:${C.yellow}}
.g-track{height:1.05em;background:rgba(255,255,255,.14);border-radius:.25em;overflow:hidden;margin-top:.15em}
.g-bar{height:100%;background:${C.coral};border-radius:.25em}
.g-bar.me{background:${C.yellow}}
.g-li{display:flex;gap:.45em;align-items:flex-start;background:rgba(255,255,255,.1);border-radius:.34em;padding:.36em .55em;font-weight:700;line-height:1.3}
.g-li b{color:${C.yellow};font-weight:900;flex:none}
.g-chain{font-weight:900;line-height:1.3;font-size:1.02em}
.g-chain i{font-style:normal;color:${C.peach};padding:0 .22em}
.g-map{display:block;width:100%;height:auto}
/* 알리미 카드(2026-12-07 컨셉 고정 장치 3): 배·언제·어디서·며칠·얼마부터·이런 분께 — 영상 끝 직전과 정리본 카드가 같은 모양 */
.g-al{background:#fff;color:${C.ink};border-radius:.5em;overflow:hidden;box-shadow:0 .3em 1em rgba(0,0,0,.35)}
.g-alh{display:flex;align-items:center;gap:.35em;background:${C.navy};color:#fff;font-weight:900;padding:.22em .5em;font-size:max(.92em,34px)}
.g-alh .bell{width:1.1em;height:1.1em;flex:none}
.g-alh .k{background:${C.yellow};color:${C.ink};border-radius:99em;padding:.04em .55em .1em;margin-left:auto;font-size:max(.84em,34px)}
.g-alr{display:grid;grid-template-columns:auto 1fr;align-items:stretch;border-top:2px solid #e3eaee}
.g-alr>div{background:#fff;padding:.2em .45em;line-height:1.18}
.g-alr .l{background:${C.pale};color:${C.navy};font-weight:900;display:flex;align-items:center;white-space:nowrap;min-width:3.4em}
.g-alr .v{font-weight:800}
.g-alr .v small{display:block;font-size:max(.8em,34px);font-weight:700;color:#4a5a62}
.g-alr.who .l{background:${C.yellow};color:${C.ink}} .g-alr.who .v{background:#fff8cc}
/* 2026-12-05 A-5 판 모양 더하기: 체크리스트 · 순위 막대 · 좌우 비교 */
.g-ck{align-items:center;background:rgba(255,255,255,.1);border:2px solid rgba(255,224,77,.35)}
.g-cb{width:1.15em;height:1.15em;flex:none}
.g-rk{display:inline-flex;align-items:center;justify-content:center;width:1.45em;height:1.45em;border-radius:.3em;background:${C.yellow};color:${C.ink};font-weight:900;margin-right:.35em;flex:none}
.g-rk.n2,.g-rk.n3,.g-rk.n4,.g-rk.n5{background:rgba(255,255,255,.18);color:#fff}
.g-szl>span:first-child{display:flex;align-items:center}
.g-vs{display:grid;grid-template-columns:1fr 1fr;gap:.4em;align-items:stretch}
.g-vc{background:#fff;color:${C.ink};border-radius:.42em;padding:.5em .5em .6em;display:flex;flex-direction:column;align-items:center;text-align:center;gap:.2em}
.g-vc.b{background:${C.navy};color:#fff;box-shadow:inset 0 0 0 3px ${C.yellow}}
.g-vc>div{background:inherit}
.g-vl{font-weight:800;font-size:max(.84em,34px);line-height:1.25}
.g-vv{font-size:1.9em;font-weight:900;letter-spacing:-.03em;line-height:1.05;color:${C.coral}}
.g-vc.b .g-vv{color:${C.yellow}}
.g-vsub{font-weight:700;font-size:max(.84em,34px);line-height:1.3;opacity:.85}
`;

// g: 장면 데이터, id: 화면 안에서 겹치지 않는 이름, base: 상자 폭(px, 지도 계산용)
// 돌려주는 것: html, anim(차례로 나타날 요소 수와 종류) — kit 이 움직임을, cards 가 정지 화면을 만든다
export function gfxHtml(g, id, base = 768) {
  let body = "", extra = {};
  // 메모는 " · " 마디마다 한 줄씩(환율 "1달러 1,317.3원" 같은 값이 줄 사이에서 갈리지 않게, 2026-12-09)
  const note = g.note ? `<div class="g-note r">${String(g.note).split(" · ").map((x) => `<span style="display:block">${hl(x)}</span>`).join("")}</div>` : "";
  switch (g.type) {
    case "table": {
      const n = (g.columns || g.rows[0]).length;
      // minmax(0,…): 줄마다 따로 된 격자라 글자 길이에 따라 칸 경계가 어긋났다(2026-12-03) → 칸 폭을 비율로만 고정
      const cols = (g.widths || (n === 2 ? [1, 1.7] : [1, ...Array(n - 1).fill(1.25)])).map((w) => `minmax(0,${w}fr)`).join(" ");
      const head = g.columns ? `<div class="g-tr h">${g.columns.map((c) => `<div class="g-tc"><span>${esc(c)}</span></div>`).join("")}</div>` : "";
      body = `<div class="g-tb" style="--cols:${cols}">${head}${g.rows.map((r) => `<div class="g-tr r">${r.map((c) => `<div class="g-tc"><span>${hl(c)}</span></div>`).join("")}</div>`).join("")}</div>`;
      break;
    }
    case "days":
      body = `<div class="g-tb" style="--dw:${g.dw || "5em"}">${g.rows.map((r) => `<div class="g-dr r"><div class="g-dd">${esc(r.d)}</div><div><div class="g-dt">${hl(r.t)}</div>${r.s ? `<div class="g-ds">${esc(r.s)}</div>` : ""}</div></div>`).join("")}</div>`;
      break;
    case "steps":
      body = `<div class="g-tb" style="--dw:1.9em">${g.rows.map((r, i) => `<div class="g-dr r"><div class="g-dn">${(g.start || 1) + i}</div><div><div class="g-dt">${hl(r.t)}</div>${r.s ? `<div class="g-ds">${esc(r.s)}</div>` : ""}</div></div>`).join("")}</div>`;
      break;
    case "incl": {
      const box = (k, o) => o && o.items?.length ? `<div class="g-box r"><div class="g-bt ${k}">${ICON[k]}${esc(o.title)}</div><div class="g-bl${o.one ? " one" : ""}">${o.items.map((t) => `<div>${esc(t)}</div>`).join("")}</div></div>` : "";
      body = box("yes", g.yes) + box("no", g.no);
      break;
    }
    case "fare":
      body = g.amount
        ? `<div class="g-fare r"><div class="g-amt">${esc(g.amount)}</div><div class="g-per">${esc(g.per || "")}</div><div class="g-chips">${(g.conds || []).map((c) => `<span class="g-chip">${esc(c)}</span>`).join("")}</div></div>`
        : `<div class="g-fare none r"><div class="g-per">${hl(g.none || "요금은 공식 페이지에서 날짜마다 달라요")}</div></div>`;
      break;
    case "qa":
      body = `${g.q ? `<div class="g-q r">${hl(g.q)}</div>` : ""}<div class="g-a r">${hl(g.a)}</div>${g.sub ? `<div class="g-as r">${hl(g.sub)}</div>` : ""}`;
      break;
    case "facts":
      // 값이 숫자가 아니라 긴 말(예: '주류·선상 봉사료·와이파이')이면 큰 숫자 크기로 쓰면 네 줄로 부서진다 → 한 단계 작게
      body = `<div class="g-facts"${g.items.length === 3 ? ' style="grid-template-columns:1fr"' : ""}>${g.items.map((f) => `<div class="g-fact r"><div class="g-fv${String(f.v).length > 8 ? " long" : ""}">${esc(f.v)}</div><div class="g-fl">${esc(f.l)}</div></div>`).join("")}</div>`;
      break;
    case "size": {
      const max = Math.max(...g.items.map((i) => i.v));
      // 순위 막대: g.rank 면 큰 순서로 1·2·3 표시(값이 큰 순서로 들어온 자료만)
      body = `<div class="g-sz">${g.items.map((it, k) => `<div class="r"><div class="g-szl"><span>${g.rank ? `<i class="g-rk n${k + 1}" style="font-style:normal">${k + 1}</i>` : ""}${esc(it.l)}</span><span class="g-szv">${esc(it.text)}</span></div><div class="g-track"><div class="g-bar${it.me ? " me" : ""} bar" style="width:${((it.v / max) * 100).toFixed(1)}%"></div></div></div>`).join("")}</div>`;
      break;
    }
    case "list":
      // 체크리스트(g.check): 예약 전에 확인할 것 — 네모 안 체크가 줄마다 그려진다
      body = g.items.map((t, i) => g.check ? `<div class="g-li g-ck r">${CHECK}<span>${hl(t)}</span></div>` : `<div class="g-li r">${g.numbered ? `<b>${i + 1}</b>` : `<b>·</b>`}<span>${hl(t)}</span></div>`).join("");
      break;
    case "vs":
      // 좌우 비교: 두 가지를 나란히(오른쪽 b 가 강조). { a: {l, v, s}, b: {l, v, s} }
      body = `<div class="g-vs">${["a", "b"].map((k) => `<div class="g-vc ${k} r"><div class="g-vl">${esc(g[k].l)}</div><div class="g-vv">${esc(g[k].v)}</div>${g[k].s ? `<div class="g-vsub">${hl(g[k].s)}</div>` : ""}</div>`).join("")}</div>`;
      break;
    case "route": {
      const h = Math.round(base * (g.ratio || 0.66));
      const m = routeSvg(g.stops, base, h, { id: `${id}-map`, colors: C });
      extra = { line: `#${id}-map-line`, len: m.len, omitted: m.omitted };
      const chain = g.chain === false ? "" : `<div class="g-chain r">${g.stops.map((s, i, a) => `<span style="white-space:nowrap">${esc(s.name)}${i < a.length - 1 ? "<i>→</i>" : ""}</span>`).join("<wbr>")}</div>`;
      // 이름표 자리가 없어 지도에서 이름을 뺀 항구는 아래에 적는다(항로 순서 줄이 있으면 거기 이미 다 나온다)
      const miss = g.chain === false && m.omitted.length ? `<div class="g-note r">지도에 이름을 못 적은 곳: ${m.omitted.map(esc).join(", ")}</div>` : "";
      body = `<div>${m.svg}</div>${chain}${miss}`;
      break;
    }
    case "allimi":
      // rows: [{k, v, s?, who?}] — 칸 이름은 데이터가 아니라 컨셉 고정(배·언제·어디서 출발·며칠·얼마부터·이런 분께)
      body = `<div class="g-al"><div class="g-alh r">${bell(28)}<span>${esc(g.head || "크루즈알리미 카드")}</span>${g.kind ? `<span class="k">${esc(g.kind)}</span>` : ""}</div>${g.rows.map((r) => `<div class="g-alr r${r.who ? " who" : ""}"><div class="l">${esc(r.k)}</div><div class="v">${hl(r.v)}${[].concat(r.s || []).map((t) => `<small>${String(t).split(" · ").map((x) => `<span style="white-space:nowrap">${esc(x)}</span>`).join(" · ")}</small>`).join("")}</div></div>`).join("")}</div>`;
      break;
    default:
      throw new Error(`모르는 그래픽 종류: ${g.type}`);
  }
  return { html: `<div class="g" id="${id}-g">${body}${note}</div>`, extra };
}

// 장면에 보이는 글자를 모은다(최종 검사에서 '화면 글자 = 검증된 대본' 대조에 쓴다)
export function gfxTexts(g) {
  const out = [];
  const walk = (v) => { if (typeof v === "string") out.push(v.replace(/\[|\]/g, "")); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => { if (!["type", "widths", "dw", "ratio", "lon", "lat", "v", "me", "one", "numbered", "start", "chain", "check", "rank", "who"].includes(k) || (k === "v" && typeof x === "string")) walk(x); }); };
  walk(g);
  return out;
}
