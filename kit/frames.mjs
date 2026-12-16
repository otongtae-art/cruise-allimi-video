// 프레임 검사(gate 9, 2026-12-09 대장 지시 C): 렌더 전 완성 합성(index.html + compositions/*.html)을 헤드리스 크롬에 펼쳐
// 1/15초마다 모든 타임라인을 그 시각으로 감고, 보이는 글자의 실제 상자를 잰다.
//  overlap   보이는 글자끼리 겹침(나타났다 사라지는 요소가 겹치는 순간 포함)
//  safe      인스타 릴스 UI 자리(위 220·아래 380·오른쪽 140)에 글자
//  box       글자가 자기 판(data-box) 밖으로 넘침, 또는 상자 가로 넘침
//  size      본문 56px 미만(작은 표지 data-label 은 40px 미만)
//  line      한 줄 14자 초과(띄어쓰기 빼고)
//  contrast  글자와 뒤 판의 명암비 4.5 미만, 또는 영상 위 글자에 판·테두리·그림자가 없음
//  hold      한 글자 상자가 멈춘 채 보이는 시간이 1.2초 미만
// 장면이 바뀌는 0.42초(앞 장면이 밀려나고 새 장면이 들어오는 동안)는 움직이는 중이라 그 두 장면의 글자는 재지 않는다.
// 사용: node kit/frames.mjs <편 폴더(index.html 있는 곳)> [판 이름]  → out/frames-<판>.json, 실패면 exit 1
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { UI3, TOK, TR3 } from "./v3.mjs";

const CHROME = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => p && existsSync(p));
export const RULES = { fps: 15, holdMin: 1.2, bodyMin: TOK.body, labelMin: TOK.labelMin, lineMax: 14, contrastMin: 4.5, ui: UI3, overlapPx: 16 };

const tpl = (html) => {
  const m = html.match(/<template>([\s\S]*)<\/template>/);
  const inner = m ? m[1] : html;
  return {
    css: [...inner.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((x) => x[1]).join("\n"),
    js: [...inner.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((x) => x[1]).join("\n"),
    body: inner.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<script>[\s\S]*?<\/script>/g, ""),
  };
};

export function auditFrames(ep, label = "main") {
  if (!CHROME) return { pass: false, skipped: "크롬 없음", issues: [] };
  const index = readFileSync(join(ep, "index.html"), "utf8");
  const total = +index.match(/data-composition-id="main"[^>]*data-duration="([\d.]+)"/)[1];
  const hosts = [...index.matchAll(/<div id="([\w-]+)" data-composition-id="[\w-]+" data-composition-src="compositions\/([\w-]+)\.html" data-start="([\d.]+)" data-duration="([\d.]+)"[^>]*style="z-index:(\d+)"/g)]
    .map((m) => ({ id: m[1], file: m[2], start: +m[3], dur: +m[4], z: +m[5] }));
  const scenes = hosts.filter((h) => h.id !== "brand").sort((a, b) => a.start - b.start);
  // 장면별로 글자를 재는 구간: 앞 장면 꼬리(새 장면이 덮는 중)와 새 장면 들어오는 0.42초를 뺀다
  scenes.forEach((h, k) => { h.from = k === 0 ? 0 : TR3; const nx = scenes[k + 1]; h.to = nx ? nx.start - h.start : h.dur; });
  const parts = hosts.map((h) => {
    const t = tpl(readFileSync(join(ep, "compositions", `${h.file}.html`), "utf8"));
    const rid = `R-${h.id}`;
    return {
      ...h,
      css: t.css.replace(/#root\b/g, `#${rid}`),
      body: t.body.replace(/<div id="root"/, `<div id="${rid}"`).replace(/(<video[^>]*?)\ssrc="/g, '$1 data-src="'),
      js: `(function(){ ${t.js} })();`,
    };
  });
  const html = `<!doctype html><html><head><meta charset="utf-8"><base href="${pathToFileURL(ep).href}/">
<script src="assets/vendor/gsap.min.js"></script>
<style>*{margin:0;padding:0;box-sizing:border-box} *{word-break:keep-all;overflow-wrap:break-word;text-wrap:balance} html,body{width:1080px;height:1920px;overflow:hidden;background:#000} .host{position:absolute;left:0;top:0;width:1080px;height:1920px}
${parts.map((p) => p.css).join("\n")}</style></head><body>
${parts.map((p) => `<div id="H-${p.id}" class="host" style="z-index:${p.z}">${p.body}</div>`).join("\n")}
<pre id="frames-out">wait</pre>
<script>window.__timelines = {};</script>
${parts.map((p) => `<script>${p.js}</script>`).join("\n")}
<script>
const HOSTS = ${JSON.stringify(parts.map((p) => ({ id: p.id, start: p.start, dur: p.dur, from: p.from ?? 0, to: p.to ?? p.dur, brand: p.id === "brand" })))};
const R = ${JSON.stringify(RULES)}, TOTAL = ${total};
document.fonts.ready.then(() => {
  const issues = [], seen = new Set();
  const add = (rule, t, a, msg, b) => { const k = rule + "|" + (a?.k ?? "") + "|" + (b?.k ?? "") + "|" + msg.replace(/[\\d.]+/g, "#"); if (seen.has(k)) return; seen.add(k); issues.push({ rule, t: +t.toFixed(2), text: a?.text || "", other: b?.text || "", msg }); };
  const ownText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  // 글자 요소(자기 글자를 가진 가장 안쪽이 아니어도 됨 — 자기 글자 마디만 잰다)
  const leaves = [];
  for (const h of HOSTS) {
    const host = document.getElementById("H-" + h.id);
    host.querySelectorAll("*").forEach((e) => { if (e.closest("pre,script,style,[data-roll],[data-credit]") || !ownText(e)) return; /* 굴러 지나가는 숫자는 재지 않음(마지막 숫자만). data-credit = 사진 출처 한 줄(12-16, CC 조건이라 작게 둠) */ leaves.push({ el: e, h, k: leaves.length, text: e.textContent.replace(/\\s+/g, " ").trim().slice(0, 40), run: 0, best: 0, last: null, seenAt: null, once: false }); });
  }
  const clips = [...document.querySelectorAll(".host .clip[data-start]")].map((e) => ({ e, h: HOSTS.find((h) => e.closest("#H-" + h.id)), s: +e.dataset.start, d: +e.dataset.duration }));
  const opac = (e) => { let o = 1; for (let x = e; x && !x.classList?.contains("host"); x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === "none" || cs.visibility === "hidden") return 0; o *= +cs.opacity; } return o; };
  const clipBox = (e) => { let b = { l: -1e9, t: -1e9, r: 1e9, b: 1e9 }; for (let x = e.parentElement; x && !x.classList.contains("host"); x = x.parentElement) { const cs = getComputedStyle(x); if (cs.overflow !== "visible" || cs.overflowX !== "visible") { const r = x.getBoundingClientRect(); b = { l: Math.max(b.l, r.left), t: Math.max(b.t, r.top), r: Math.min(b.r, r.right), b: Math.min(b.b, r.bottom) }; } } return b; };
  const textRects = (e) => { const out = []; const cb = clipBox(e); const fs = parseFloat(getComputedStyle(e).fontSize) || 16; /* 범위 상자는 글꼴 전체 높이(1.45em)라 줄 간격 1.3에서 서로 겹친다 → 글자 모양 높이(위 0.22em ~ 1.30em)로 줄여 잰다 */ for (const n of e.childNodes) { if (n.nodeType !== 3 || !n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const r of rg.getClientRects()) { const gt = r.height > fs * 1.15 ? r.top + fs * 0.22 : r.top, gb = r.height > fs * 1.15 ? Math.min(r.bottom, r.top + fs * 1.3) : r.bottom; const x = { l: Math.max(r.left, cb.l), t: Math.max(gt, cb.t), r: Math.min(r.right, cb.r), b: Math.min(gb, cb.b) }; if (x.r - x.l > 1 && x.b - x.t > 1) out.push(x); } } return out; };
  const inter = (a, b) => { const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t); return w > 2 && h > 2 ? w * h : 0; }; /* 2px 이하로 맞닿는 것(옆 글자 여백)은 겹침이 아님 */
  const rgb = (s) => { const m = s.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const v = m[1].split(",").map((x) => parseFloat(x)); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const over = (c, base) => ({ r: c.r * c.a + base * (1 - c.a), g: c.g * c.a + base * (1 - c.a), b: c.b * c.a + base * (1 - c.a) });
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  function onceChecks(L, t) {
    const e = L.el, cs = getComputedStyle(e);
    const fz = parseFloat(cs.fontSize), isLabel = !!e.closest("[data-label]");
    if (fz < (isLabel ? R.labelMin : R.bodyMin) - 0.5) add("size", t, L, (isLabel ? "작은 표지 " : "본문 ") + fz.toFixed(0) + "px (" + (isLabel ? R.labelMin : R.bodyMin) + "px 미만)");
    // 줄마다 글자 수(띄어쓰기 빼고)
    const lines = []; for (const n of e.childNodes) { if (n.nodeType !== 3) continue; for (let i = 0; i < n.textContent.length; i++) { const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + 1); const r = rg.getClientRects()[0]; if (!r) continue; const y = r.top + r.height / 2; let ln = lines.find((l) => Math.abs(l.y - y) < r.height * 0.5); if (!ln) { ln = { y, t: "" }; lines.push(ln); } ln.t += n.textContent[i]; } }
    for (const l of lines) { const c = l.t.replace(/\\s/g, "").length; if (c > R.lineMax) add("line", t, L, "한 줄 " + c + "자: " + l.t.trim()); }
    // 명암비: 가장 가까운 판(배경 불투명도 0.5 이상)과 비교. 판이 없으면 테두리·그림자가 있어야 함
    const col = rgb(cs.color); let bg = null;
    for (let x = e; x && !x.classList.contains("host"); x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c && c.a >= 0.5) { bg = c; break; } }
    if (col && bg) { const worst = Math.min(ratio(over(col, 0), over(bg, 0)), ratio(over(col, 255), over(bg, 255))); if (worst < R.contrastMin) add("contrast", t, L, "명암비 " + worst.toFixed(2)); }
    else if (col) { const stroke = parseFloat(cs.webkitTextStrokeWidth || "0"); if (stroke < 3 && (!cs.textShadow || cs.textShadow === "none")) add("contrast", t, L, "영상 위 글자에 판·테두리·그림자 없음"); }
  }
  const step = 1 / R.fps;
  for (let t = 0; t < TOTAL - 1e-6; t += step) {
    for (const h of HOSTS) {
      const loc = t - h.start, on = loc >= 0 && loc < h.dur;
      document.getElementById("H-" + h.id).style.display = on ? "" : "none";
      if (on && window.__timelines[h.id]) window.__timelines[h.id].seek(Math.max(0, loc), false);
    }
    for (const c of clips) { const loc = t - c.h.start; c.e.style.display = loc >= c.s && loc < c.s + c.d ? "" : "none"; }
    const vis = [];
    for (const L of leaves) {
      const h = L.h, loc = t - h.start;
      const inWin = loc >= 0 && loc < h.dur && (h.brand || (loc >= h.from && loc < h.to));
      let rects = [], o = 0;
      if (inWin) { o = opac(L.el); if (o > 0.15) rects = textRects(L.el); }
      if (!rects.length) { if (L.run) L.best = Math.max(L.best, L.run); L.run = 0; L.last = null; continue; }
      vis.push({ L, rects });
      const r0 = rects[0];
      const still = L.last && o > 0.9 && Math.abs(L.last.l - r0.l) < 1.5 && Math.abs(L.last.t - r0.t) < 1.5 && Math.abs((L.last.r - L.last.l) - (r0.r - r0.l)) < 1.5;
      L.run = still ? L.run + step : (o > 0.9 ? step : 0); L.best = Math.max(L.best, L.run); L.last = o > 0.9 ? r0 : null;
      if (o > 0.95 && !L.once) { L.once = true; onceChecks(L, t); }
      // 안전 구역
      for (const r of rects) { if (r.t < R.ui.top - 0.5 || r.b > R.ui.bottom + 0.5 || r.r > R.ui.right + 0.5 || r.l < R.ui.left - 0.5) add("safe", t, L, "UI 자리 침범 " + [r.l, r.t, r.r, r.b].map(Math.round).join(",")); }
      // 판 밖으로 넘침
      const box = L.el.closest("[data-box]");
      if (box) { const b = box.getBoundingClientRect(); for (const r of rects) if (r.l < b.left - 2 || r.r > b.right + 2 || r.t < b.top - 2 || r.b > b.bottom + 2) add("box", t, L, "판 밖으로 넘침"); }
      if (L.el.clientWidth && L.el.scrollWidth > L.el.clientWidth + 1 && getComputedStyle(L.el).overflow === "visible") add("box", t, L, "상자 가로 넘침 " + L.el.scrollWidth + ">" + L.el.clientWidth);
    }
    // 겹침: 서로 조상·자손이 아닌 글자끼리
    for (let a = 0; a < vis.length; a++) for (let b = a + 1; b < vis.length; b++) {
      const A = vis[a], B = vis[b];
      if (A.L.el.contains(B.L.el) || B.L.el.contains(A.L.el)) continue;
      let s = 0; for (const x of A.rects) for (const y of B.rects) s += inter(x, y);
      if (s > R.overlapPx) add("overlap", t, A.L, "겹침 " + Math.round(s) + "px²", B.L);
    }
  }
  for (const L of leaves) { L.best = Math.max(L.best, L.run); if (L.once && L.best + 1e-6 < R.holdMin) add("hold", 0, L, "멈춰 보이는 시간 " + L.best.toFixed(2) + "초"); }
  document.getElementById("frames-out").textContent = JSON.stringify({ frames: Math.round(TOTAL * R.fps), leaves: leaves.filter((l) => l.once).length, issues });
});
</script></body></html>`;
  mkdirSync(join(ep, "out"), { recursive: true });
  const page = join(ep, "out", `.frames-${label}.html`); // 편 폴더 뿌리에 두면 hyperframes 가 두 번째 진입점으로 착각한다
  writeFileSync(page, html);
  const dom = execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--allow-file-access-from-files", "--virtual-time-budget=120000", "--window-size=1080,1920", "--dump-dom", pathToFileURL(page).href], { maxBuffer: 1 << 28, timeout: 600000 }).toString();
  const m = dom.match(/<pre id="frames-out">([^<]*)<\/pre>/);
  let res;
  try { res = JSON.parse(m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')); } catch { res = { error: "검사 결과를 못 읽음", raw: m?.[1]?.slice(0, 200) }; }
  const out = { label, checked_at: new Date().toISOString(), rules: RULES, transitions_skipped_s: TR3, total_s: total, ...res, pass: !!res.issues && res.issues.length === 0 };
  out.count = res.issues ? res.issues.reduce((a, x) => ((a[x.rule] = (a[x.rule] || 0) + 1), a), {}) : null;
  mkdirSync(join(ep, "out"), { recursive: true });
  writeFileSync(join(ep, "out", `frames-${label}.json`), JSON.stringify(out, null, 1));
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [ep, label = "main"] = process.argv.slice(2);
  const r = auditFrames(resolve(ep), label);
  console.log(`프레임 검사(${label}) ${r.pass ? "통과" : "실패"} — 글자 ${r.leaves ?? "?"}개, 프레임 ${r.frames ?? "?"}개, 문제 ${JSON.stringify(r.count)}`);
  for (const x of (r.issues || []).slice(0, 40)) console.log(`  [${x.rule}] ${x.t}s ${x.text}${x.other ? " ↔ " + x.other : ""} — ${x.msg}`);
  if (!r.pass) process.exit(1);
}
