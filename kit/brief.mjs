// 콘텐츠 기준(2026-12-07 대표 지적, 콘텐츠_기준.md) 검사 — 만들기 전에 부른다. 하나라도 걸리면 그 편은 보류.
//  - 기획표(data.brief, 기준 3장)가 있는가: 종류 ①~⑥, 한 줄 약속, 알려 줄 사실 3개 이상(각각 출처), 끝 안내
//  - 종류별 "반드시 들어갈 것"(기준 2장): ④ 금액, ⑤ 한국 일정, ⑥ 실제 배·일정 예시
//  - 장면마다 구체적인 사실 하나 이상(기준 1장): 숫자, 또는 이 편 데이터의 배·항구·포함 항목 이름
//  - 훅이 약속한 것은 영상에서 준다(기준 3장): brief.promise_keys 가 훅이 아닌 장면의 말·화면에 나오는가
//  - 칸이 비어 뺀 장면이 핵심 칸이면 보류(기준 1장): ④ 인데 요금 장면을 뺐다 등
import { plan } from "./templates.mjs";
import { beatTexts } from "./kit.mjs";

export const KNOWN_PLACES = ["부산", "인천", "제주", "상하이", "도쿄", "지룽", "톈진", "나가사키", "오사카", "가고시마", "속초", "여수", "김포", "하네다", "나리타", "요코하마"];

// 이 편 데이터에 나오는 이름들(배·선사·항구·포함 항목)
function namesOf(data) {
  const out = new Set(KNOWN_PLACES);
  const add = (v) => { if (typeof v === "string" && v.trim().length >= 2) out.add(v.replace(/\[|\]/g, "").trim()); };
  for (const k of ["ship", "name_ko", "name_en", "line", "embark_port", "disembark_port"]) add(data[k]);
  for (const s of data.sailings || []) { add(s.ship); add(s.embark_port); add(s.disembark_port); (s.route || []).forEach(add); }
  for (const x of data.itinerary || []) add(x.port);
  for (const x of [...(data.included || []), ...(data.not_included || [])]) add(x.text || x);
  for (const t of data.tip_items || []) { add(t.line); add(t.country); add(t.need); } // 꿀팁: 선사·나라·필요한 것(항목 이름은 일반 낱말이라 넣지 않음)
  return [...out];
}

export function checkBrief(data) {
  const out = [];
  const b = data.brief;
  const ids = new Set((data.sources || []).map((s) => s.id));
  if (!b) return ["기획표(brief) 없음 — 콘텐츠_기준.md 3장"];
  if (![1, 2, 3, 4, 5, 6].includes(b.type)) out.push(`기획표 종류가 ①~⑥ 이 아님: ${b.type}`);
  if (!b.promise) out.push("기획표에 한 줄 약속(promise) 없음");
  if (!b.end) out.push("기획표에 끝 안내(end) 없음");
  const facts = (b.facts || []).filter((f) => f.text && f.src);
  if (facts.length < 3) out.push(`알려 줄 사실이 ${facts.length}개 — 3개 미만이면 만들지 않음`);
  for (const f of b.facts || []) if (!ids.has(f.src)) out.push(`기획표 사실의 출처가 없음: ${f.src} ← ${f.text}`);
  // 종류별 반드시 들어갈 것
  const amounts = (data.fares || []).filter((f) => f.amount != null);
  if (b.type === 4 && !amounts.length) out.push("④ 가격·특가인데 금액이 없음 — 이 종류로 만들지 않음");
  if (b.type === 5 && !(data.korea_calls?.some((k) => k.date) || data.sailings?.length)) out.push("⑤ 배 소개인데 한국에서 탈 수 있는 일정(날짜·항구)이 없음");
  if (b.type === 6 && !b.example) out.push("⑥ 질문형인데 실제 배·일정 예시(brief.example)가 없음");
  if (b.type === 1 && !(data.sailings?.length || data.depart_date)) out.push("① 새 일정인데 일정(배·날짜·항구) 칸이 없음");
  const p = plan(data);
  if (b.type === 4 && p.dropped.some((x) => /fare/.test(x))) out.push("④ 가격인데 요금 장면을 뺐음 — 핵심 칸이 비어 보류");
  // 장면마다 구체적 사실
  const names = namesOf(data);
  const concrete = (t) => /\d/.test(t) || names.some((n) => t.includes(n));
  // v3 장면(bt.v3: 말 + chunks·경로 화면 글자)도 본문으로 본다(2026-12-10: 전에는 v3 장면이 이 검사와 훅 약속 검사에서 빠져 있었음)
  const v3Texts = (bt) => (bt.v3 ? [...(bt.v3.chunks || []).flatMap((c) => [c.label, c.big, c.sub].flat()), ...(bt.v3.route?.stops || []).flatMap((s) => [s.name, s.tag])].filter(Boolean).map((x) => String(x).replace(/\n/g, " ")) : []);
  const isBody = (bt) => bt.gfx || bt.v3;
  p.beats.forEach((bt, i) => {
    if (!isBody(bt)) return; // 훅(자료화면 장면)은 약속을 거는 자리라 따로 보지 않는다
    const all = [bt.say || "", ...beatTexts(bt), ...v3Texts(bt)].join(" ");
    if (!concrete(all)) out.push(`장면${i + 1}에 구체적인 사실(숫자·배·항구·항목)이 없음: ${String(bt.say || "").slice(0, 40)}`);
  });
  // 훅 약속
  const body = p.beats.filter(isBody).map((bt) => [bt.say || "", ...beatTexts(bt), ...v3Texts(bt)].join(" ")).join(" ").replace(/\[|\]/g, "");
  for (const k of b.promise_keys || []) if (!body.includes(k)) out.push(`훅 약속 '${k}' 이 영상 본문에 안 나옴`);
  return out;
}

if (process.argv[1] && process.argv[1].endsWith("brief.mjs")) {
  const { readFileSync } = await import("node:fs");
  let bad = 0;
  for (const f of process.argv.slice(2)) {
    const d = JSON.parse(readFileSync(f, "utf8"));
    const r = checkBrief(d);
    console.log(`## ${f} → ${r.length ? "보류" : "통과"} (${d.brief?.type_name || "기획표 없음"})`);
    r.forEach((x) => console.log("  - " + x));
    bad += r.length;
  }
  process.exit(bad ? 1 : 0);
}
