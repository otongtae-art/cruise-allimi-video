// "대충 만든 티" 검사 8개(영상_품질기획_2026-12-21.md 4번, 대장 12-21). 기준을 낮추지 않고 더하는 검사.
// 적용: index.html 뿌리에 data-q3(새 형식 A·B·C)인 편. 대표가 형식을 고른 뒤 자동 틀에도 붙인다(기획 7번 — 그 전에 옛 형식 자동 편을 막지 않으려고).
// 같은 검사를 스킬 video-gate/gate.py 에도 넣었다(파이썬, 같은 표시를 읽음).
//   1 무음 0.5초 넘는 구간 0번(첫 소리~꼬리표, -40dB) + 문장 사이 빈틈 0.5초 이하
//   2 문장 끝-컷 일치 80% 이상(문장 끝 ±0.15초 안에 새 컷이 시작)
//   3 같은 그림 2.7초 초과 0번(계속 움직이는 지도·영상 컷은 제외)
//   4 0초 프레임에 글자(0초에 보이는 글자 요소), 첫 말 0.3초 안
//   5 글꼴 2종 이하 · 글자 색 3개 이하(흰·강조 1·가격 1, 무채색 제외 유채색 2개) · 자막 자리 1곳
//   6 같은 모양 카드 2번 연속 금지(data-card 순서)
//   7 숫자 없는 문장 2개 연속 금지
//   8 뒤집기("그런데", role=flip) 1번(본문 40~55% 지점) · 끝 고르기 질문(role=ask) 1번 · 4초 안 예고(role=tease, "끝에")
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const attrs = (tag) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const els = (html, cls) => [...html.matchAll(new RegExp(`<[a-z]+[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`, "g"))].map((m) => attrs(m[0]));
const chroma = (c) => { const m = c.match(/^#([0-9a-f]{6})$/i); if (!m) return false; const v = parseInt(m[1], 16), r = v >> 16, g = (v >> 8) & 255, b = v & 255; return Math.max(r, g, b) - Math.min(r, g, b) > 40; };

export function isQ3(html) { return /<div[^>]*id="root"[^>]*data-q3=/.test(html); }

export function qcheck(html, mp4) {
  const fails = [], info = {};
  const sents = els(html, "sent").map((a) => ({ role: a["data-role"], say: (a["data-say"] || "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<"), start: +a["data-start"], end: +a["data-start"] + +a["data-duration"] })).sort((a, b) => a.start - b.start);
  const cuts = els(html, "cut").map((a) => ({ img: a["data-img"], moving: a["data-moving"] === "1", start: +a["data-start"], dur: +a["data-duration"] })).sort((a, b) => a.start - b.start);
  const tagAt = +((html.match(/id="endtag"[^>]*data-start="([\d.]+)"/) || [])[1] || 0);
  if (!sents.length) return { fails: ["새 형식 표시(.sent)가 없음 — kit/q3.mjs 로 만든 편이 아님"], info };
  const body = tagAt || sents.at(-1).end;
  // 1 무음
  if (mp4 && existsSync(mp4)) {
    const txt = String(spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", mp4, "-af", "silencedetect=n=-40dB:d=0.5", "-f", "null", "-"], { encoding: "utf8" }).stderr || "");
    const st = [...txt.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]), en = [...txt.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
    st.forEach((s, i) => { const e = Math.min(en[i] ?? Infinity, body); if (s >= 0.05 && s < body - 0.05 && e - s > 0.5) fails.push(`1 무음 ${s.toFixed(2)}~${e.toFixed(2)}초(${(e - s).toFixed(2)}초 > 0.5초)`); });
  }
  // 문장 사이 빈틈은 목소리 파일 길이로(바탕 소리가 깔려도 말 빈틈은 따로 잰다): 표지의 data-vo 가 없으면 생략
  // 2 문장 끝-컷 일치
  const ends = sents.slice(0, -1).map((s) => s.end);
  const hitEnd = ends.filter((e) => cuts.some((c) => Math.abs(c.start - e) <= 0.15)).length;
  info.cut_align = ends.length ? +(hitEnd / ends.length).toFixed(2) : 1;
  if (info.cut_align < 0.8) fails.push(`2 문장 끝-컷 일치 ${(info.cut_align * 100).toFixed(0)}% < 80%`);
  // 3 같은 그림 2.7초 초과
  for (const c of cuts) if (!c.moving && c.dur > 2.7 + 1e-3) fails.push(`3 같은 그림 ${c.dur.toFixed(2)}초 > 2.7초: ${c.img} (${c.start}초)`);
  // 4 0초 글자 · 첫 말
  const zeroText = [...html.matchAll(/<div[^>]*class="clip[^"]*"[^>]*data-start="0"[^>]*>([\s\S]*?)<\/div>/g)].some((m) => /[가-힣0-9]/.test(m[1].replace(/<[^>]+>/g, "")));
  if (!zeroText) fails.push("4 0초 프레임에 글자가 없음");
  if (sents[0].start > 0.3) fails.push(`4 첫 말이 ${sents[0].start}초(0.3초 안이어야)`);
  // 5 글꼴·색·자막 자리
  const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || "";
  const fonts = new Set([...css.matchAll(/@font-face\{font-family:"?([^";]+)"?/g)].map((m) => m[1]));
  info.fonts = [...fonts];
  if (fonts.size > 2) fails.push(`5 글꼴 ${fonts.size}종 > 2: ${[...fonts].join(", ")}`);
  const txtColors = new Set([...css.matchAll(/(?:^|[;{\s])color:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1].toUpperCase()).filter(chroma));
  info.text_colors = [...txtColors];
  if (txtColors.size > 2) fails.push(`5 유채색 글자 색 ${txtColors.size}개 > 2(흰·강조·가격): ${[...txtColors].join(", ")}`);
  const subTops = new Set([...html.matchAll(/<div[^>]*class="clip sub"[^>]*>/g)].map((m) => (m[0].match(/style="[^"]*top:\s*([\d.]+)px/) || [])[1] || "css"));
  if (subTops.size > 1) fails.push(`5 자막 자리 ${subTops.size}곳(1곳이어야)`);
  // 6 같은 모양 카드 연속
  const cards = [...html.matchAll(/<div[^>]*data-card="([^"]+)"[^>]*data-start="([\d.]+)"/g)].map((m) => ({ kind: m[1], at: +m[2] })).sort((a, b) => a.at - b.at);
  info.cards = cards.map((c) => c.kind);
  cards.forEach((c, i) => { if (i && c.kind === cards[i - 1].kind) fails.push(`6 같은 모양 카드 2번 연속: ${c.kind}(${cards[i - 1].at}·${c.at}초)`); });
  // 7 숫자 없는 문장 연속
  sents.forEach((s, i) => { if (i && !/\d/.test(s.say) && !/\d/.test(sents[i - 1].say)) fails.push(`7 숫자 없는 문장 2개 연속: "${sents[i - 1].say}" / "${s.say}"`); });
  // 8 뒤집기·끝 질문·예고
  const flips = sents.filter((s) => s.role === "flip"), asks = sents.filter((s) => s.role === "ask"), teases = sents.filter((s) => s.role === "tease");
  if (flips.length !== 1) fails.push(`8 뒤집기 ${flips.length}번(1번이어야)`);
  else { const mid = (flips[0].start + flips[0].end) / 2 / body; info.flip_at = +mid.toFixed(2); if (mid < 0.4 || mid > 0.55) fails.push(`8 뒤집기 위치 ${(mid * 100).toFixed(0)}%(40~55%)`); if (!/그런데|근데|대신|하지만/.test(flips[0].say)) fails.push(`8 뒤집기 문장에 "그런데"가 없음: ${flips[0].say}`); }
  if (asks.length !== 1) fails.push(`8 끝 고르기 질문 ${asks.length}번(1번이어야)`);
  else if (asks[0].start < body * 0.75 || !/\?|어느|어디|뭐가|어떤/.test(asks[0].say)) fails.push(`8 끝 고르기 질문이 끝에 없거나 질문이 아님: ${asks[0].say}`);
  if (!teases.length || teases[0].start > 4.0 || !/끝에/.test(teases[0].say)) fails.push(`8 4초 안 "○○은 끝에" 예고 없음`);
  // 문장 사이 빈틈(표지 시각): 다음 문장 시작 - 이 문장 목소리 끝(data-vo 있을 때)
  const gaps = [...html.matchAll(/class="clip sent"[^>]*data-vo="([\d.]+)"[^>]*data-start="([\d.]+)"/g)].map((m) => ({ vo: +m[1], start: +m[2] })).sort((a, b) => a.start - b.start);
  gaps.forEach((g, i) => { if (i < gaps.length - 1) { const gap = gaps[i + 1].start - (g.start + g.vo); if (gap > 0.5) fails.push(`1 말 빈틈 ${gap.toFixed(2)}초 > 0.5초(${g.start}초 문장 뒤)`); } });
  return { fails, info };
}

// node kit/qcheck.mjs <편 폴더> [mp4]
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readdirSync } from "node:fs";
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ep = resolve(process.argv[2]); const mp = process.argv[3] || (readdirSync(join(ep, "out")).filter((x) => /-reels\.mp4$/.test(x)).map((x) => join(ep, "out", x))[0]);
  const r = qcheck(readFileSync(join(ep, "index.html"), "utf8"), mp);
  console.log(JSON.stringify(r.info)); for (const f of r.fails) console.log(" FAIL", f);
  console.log(r.fails.length ? "== 대충 만든 티 검사: FAIL" : "== 대충 만든 티 검사: PASS"); process.exit(r.fails.length ? 1 : 0);
}
