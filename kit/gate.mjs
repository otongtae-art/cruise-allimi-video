// 최소 검사(2026-12-09 대장 지시): 로컬·러너에서 같은 코드로 돈다. 하나라도 걸리면 그 편은 보류(게시 단계로 안 넘김).
// 크루즈봇 검사기(verifier)와 별개로, 이 저장소만으로 도는 마지막 문지기다.
//  1) 금지 문구(콘텐츠_기준.md 4장) — 대본·화면 글자(자막)·카드·올릴 글 전부
//  2) 기획표 사실 3개 이상
//  3) 요금 꼬리표 형식("US$…부터 · 2인 1실 1인 · 세금·팁 별도") + "최저가"가 어디에도 없음(요금 원문 칸 cabin·basis 는 제외)
//  4) 원화 환산을 말하면 환율·기준일이 화면 글자에 있음
//  5) 출처마다 https 주소·확인 날짜, 사실·장면이 가리키는 출처가 실제로 있음
//  6) 길이 30~40초, 말 속도 7.5~9.0자/초(대본 글자 수, 띄어쓰기 포함 ÷ 목소리 길이. 2026-12-09 대장 결정 — 받아 적기 대조 통과가 속도보다 먼저)
// 사용: node kit/gate.mjs <data.json> <편 폴더 이름>   → episodes/<편>/out/gate.json, 실패면 exit 1
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fareTag } from "./templates.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const LIMITS = { minFacts: 3, durMin: 30, durMax: 40, rateMin: 7.5, rateMax: 9.0 };
export const BANNED = [
  "뺐어요", "확인이 안 돼서", "지도에서 뺐어요", "안 적혀 있어서",
  "예약할 때 확인", "한 번 더 확인", "직접 확인", "이것만 확인", "이것도 확인",
  "마다 달라요", "다를 수 있어요", "상황에 따라", "참고하세요",
];

const flat = (v) => (v == null ? [] : Array.isArray(v) ? v.flatMap(flat) : typeof v === "object" ? Object.values(v).flatMap(flat) : [String(v)]);

export function gate(data, manifest, voDurations) {
  const fails = [];
  const v = data.video || {}, card = data.card || {};
  const speech = [...(v.scenes || []).map((s) => s.say), v.end_say, card.last_say].filter(Boolean);
  const screen = [
    ...(manifest?.beats || []).flatMap((b) => b.texts || []),
    ...flat(v.headline), v.end_line, card.cover_kicker, card.cover_title, card.cover_sub, card.last_line,
    ...(v.scenes || []).flatMap((s) => [s.title, s.sub, s.note, s.big, s.big_sub, s.q, s.a, s.alert?.line, s.alert?.sub]),
    ...(data.allimi?.rows || []).flatMap((r) => [r.k, r.v, r.s]),
  ].filter(Boolean).map(String);
  const posts = flat(data.posts);
  const all = [...speech, ...screen, ...posts];

  // 1) 금지 문구
  for (const t of all) for (const b of BANNED) if (t.includes(b)) fails.push(`금지 문구 '${b}': ${t.slice(0, 60)}`);
  // 2) 기획표 사실
  const nFacts = (data.brief?.facts || []).length;
  if (nFacts < LIMITS.minFacts) fails.push(`기획표 사실 ${nFacts}개(${LIMITS.minFacts}개 이상 필요)`);
  // 3) 요금 형식 + 최저가
  for (const f of data.fares || []) {
    const tag = fareTag(f);
    const ok = /부터 · \S+ \S+ 1인 · /.test(tag) && /세금·팁 (포함|별도)$|세금 (포함|별도) · 팁 (포함|별도)$/.test(tag) && f.price_kind === "from";
    if (!ok) fails.push(`요금 꼬리표 형식이 아님: ${tag}`);
  }
  for (const t of all) if (t.includes("최저가")) fails.push(`'최저가' 사용: ${t.slice(0, 60)}`);
  // 4) 원화 환산
  const saysKrw = all.some((t) => /원화|약 ?[\d,.]+ ?만 ?원/.test(t));
  if (saysKrw) {
    const hasRate = screen.some((t) => /1달러 [\d,.]+원/.test(t)), hasDate = screen.some((t) => /20\d\d\.\d{1,2}\.\d{1,2}/.test(t) && /1달러/.test(t));
    const k = (data.fares || []).find((f) => f.krw_approx)?.krw_approx;
    if (!hasRate || !hasDate) fails.push("원화 환산이 있는데 화면에 '1달러 ○원(기준일)'이 없음");
    if (!k?.rate || !k?.rate_date) fails.push("요금의 krw_approx 에 환율·기준일이 없음");
  }
  // 5) 출처
  const ids = new Set();
  for (const s of data.sources || []) {
    ids.add(s.id);
    if (!/^https:\/\//.test(s.url || "")) fails.push(`출처 ${s.id}: https 주소 없음`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.checked_at || "")) fails.push(`출처 ${s.id}: 확인 날짜 없음`);
  }
  if (!ids.size) fails.push("출처가 하나도 없음");
  const refs = [...(data.facts || []).map((f) => f.src), ...(data.brief?.facts || []).map((f) => f.src), ...(v.scenes || []).map((s) => s.src), ...(data.fares || []).map((f) => f.source)].filter(Boolean);
  for (const r of new Set(refs)) if (!ids.has(r)) fails.push(`없는 출처를 가리킴: ${r}`);
  // 6) 길이·말 속도
  const dur = manifest?.duration_s;
  if (!(dur >= LIMITS.durMin && dur <= LIMITS.durMax)) fails.push(`길이 ${dur}초(${LIMITS.durMin}~${LIMITS.durMax}초)`);
  const chars = (v.scenes || []).reduce((a, s) => a + (s.say || "").length, 0);
  const voSec = (voDurations || []).reduce((a, b) => a + b, 0);
  const rate = voSec ? +(chars / voSec).toFixed(2) : null;
  if (!(rate >= LIMITS.rateMin && rate <= LIMITS.rateMax)) fails.push(`말 속도 ${rate}자/초(${LIMITS.rateMin}~${LIMITS.rateMax})`);
  return { pass: !fails.length, fails, measured: { duration_s: dur, chars, voice_s: +voSec.toFixed(2), rate, facts: nFacts }, limits: LIMITS };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dataFile, ep] = process.argv.slice(2);
  if (!dataFile || !ep) { console.error("사용: node kit/gate.mjs <data.json> <편 폴더>"); process.exit(2); }
  const data = JSON.parse(readFileSync(resolve(dataFile), "utf8"));
  const EP = join(ROOT, "episodes", ep);
  const mf = join(EP, "out", "manifest.json");
  const manifest = existsSync(mf) ? JSON.parse(readFileSync(mf, "utf8")) : null;
  const durs = (data.video?.scenes || []).map((_, i) => {
    const f = join(EP, "assets", "vo", `b${i + 1}.wav`);
    try { return +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString(); } catch { return 0; }
  });
  const r = gate(data, manifest, durs);
  if (manifest) writeFileSync(join(EP, "out", "gate.json"), JSON.stringify({ checked_at: new Date().toISOString(), ...r }, null, 1));
  console.log(`최소 검사 ${r.pass ? "통과" : "보류"} — ${JSON.stringify(r.measured)}`);
  for (const f of r.fails) console.log("  - " + f);
  if (!r.pass) process.exit(1);
}
