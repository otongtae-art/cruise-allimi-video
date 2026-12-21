// 최소 검사(2026-12-09 대장 지시): 로컬·러너에서 같은 코드로 돈다. 하나라도 걸리면 그 편은 보류(게시 단계로 안 넘김).
// 크루즈봇 검사기(verifier)와 별개로, 이 저장소만으로 도는 마지막 문지기다.
//  1) 금지 문구(콘텐츠_기준.md 4장) — 대본·화면 글자(자막)·카드·올릴 글 전부
//  2) 기획표 사실 3개 이상
//  3) 요금 꼬리표 형식("US$…부터 · 2인 1실 1인 · 세금·팁 별도")
//  3-1) 센 훅(콘텐츠_기준.md 4-1): "역대급·최저가·다시 없는…" 같은 말은 video.hook_evidence 에 그 종류의 근거 칸이 있을 때만. 없으면 보류
//       (2026-12-09: 예전 '최저가' 전면 금지를 이 규칙으로 바꿈). 근거 칸마다 종류별 필수 항목을 보고, 숫자 충격은 계산을 다시 해 본다
//  9) 프레임 검사(kit/frames.mjs): 판마다(쇼츠·릴스) 글자 겹침·UI 자리·판 넘침·글자 크기·줄 길이·명암비·멈춤 1.2초 — out/frames-<판>.json 이 있고 통과
//  11) 자막 끊김: 렌더된 자막 마디가 연결어미·조사(…면·…를·…부터)로 끝나면 실패 — kit/v3.mjs CAP_OPEN_END
//  10) v3 훅: 첫 장면 0초에 숫자(num)가 있고, 첫 목소리가 그 숫자로 시작하고, hook_evidence 가 하나 이상
//  4) 원화 환산을 말하면 환율·기준일이 화면 글자에 있음
//  5) 출처마다 https 주소·확인 날짜, 사실·장면이 가리키는 출처가 실제로 있음
//  7) 나라별 항구 수 문구("일본 항구 5곳")가 일정과 맞음  8) 배 이름을 다루는 편에 다른 배가 알아보이는 자료화면 없음
//  16) 릴스 표지 3줄: 배 이름·선사명 + 숫자, 3:4 가운데 잘림 안
//  15) 경고(보류 아님): 화면 변화 없는 구간 4.5초 초과
//  14) 끝 화면 2.5초 이하(판마다, manifest.checks.<판>.end_s)
//  13) 조건부 사실: 꿀팁의 '5일 이하/6일 이상' 같은 일정 길이 조건이 이 편의 박수와 맞음(2026-12-10)
//  12) 정보 없는 장면: 알리미 카드 말고 모든 장면의 말에 숫자나 이 편의 고유 이름(배·항구·선사·나라·서류)이 있어야 함(2026-12-10)
//  19) 최종 검사(kit/vgate.mjs, 대표 12-16): 줄바꿈·간격·배치·금지 문구·첫 화면 훅·검은 화면·소리 — out/vgate-<판>.json PASS
//  6) 길이 30~40초(쇼츠·릴스 두 판 모두), 말 속도 5.5~7.0자/초(대본 글자 수, 띄어쓰기 포함 ÷ 목소리 길이. 2026-12-09 대장: 배속 없는 1.0 묶음 합성 A안 기준)
// 사용: node kit/gate.mjs <data.json> <편 폴더 이름>   → episodes/<편>/out/gate.json, 실패면 exit 1
import { clipOk, clipWhy, CLIPS } from "./clips.mjs";
import { photoOf, registerPhotos } from "./photos.mjs";
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { CAP_OPEN_END } from "./v3.mjs";
import { join, dirname, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { qcheck, isQ3 } from "./qcheck.mjs";
import { fileURLToPath } from "node:url";
import { check as ledgerCheck } from "./assetledger.mjs";
import { fareTag, coverLines, capScenes } from "./templates.mjs";
import { KNOWN_PLACES } from "./brief.mjs";
import { daysOf } from "./formats.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// 12-19 대장 결정 1: 릴스판 15~30초(레퍼런스 16초·대표가 원한 빠른 템포에 맞춤, 30초 넘으면 보류 → 자동 고치기가 장면을 줄임). 유튜브판 DUR_YT
export const DUR = { reels: [15, 30], youtube: [15, 40] }; // 유튜브판도 15~40초(12-19 대장: 같은 편이라 사실상 둘 다 30초 이하)
export const LIMITS = { minFacts: 3, durMin: 30, durMax: 40, rateMin: 5.5, rateMax: 7.0, gap: 0.35, voiceMin: 0.75 };
// 근거 없이는 못 쓰는 센 말 → 필요한 근거 종류
export const HYPE = [
  // 12-16 대표 "최저가와 같은 후킹이 있어야지": 최저가 = 그 일정의 가장 싼 방 '…부터' 값(요금 칸에 같은 금액·price_kind from),
  //   역대급·역대 최저 = 가격 기록(2번 이상)에서 지금 값이 가장 쌀 때. '100% 보장·무조건'은 계속 금지(kit/videogate/rules.json)
  [/역대\s?(급|최저)/, "역대 최저"],
  [/최저가/, "최저 요금"],
  [/제일\s?싸|가장\s?싸|지금이\s?제일|내렸어요|떨어졌어요|가격\s?하락/, "가격 기록"],
  [/다시\s?(없는|안\s?와)|마감\s?(임박|직전)|곧\s?끝|지나면\s?끝/, "마감"],
  [/(자리|방)\s?(얼마\s?안|거의|마감)|매진\s?직전|남은\s?자리/, "남은 자리"],
  // 12-19 대표 "16박에 900달러 미친 가격 이런 거": 감탄은 1인 1박 원화 10만 원 미만이거나 가격이 내렸을 때만(콘텐츠_기준.md 4-1)
  [/미친\s?가격|가격\s?실화|이게\s?된다고/, "감탄"],
];
// hook_evidence 종류별로 꼭 있어야 하는 칸
export const EVIDENCE = {
  "가격 기록": (e) => Array.isArray(e.price_history) && (!e.file || existsSync(e.file)) && e.price_history.filter((p) => p.date && p.amount != null && p.src).length >= 2 && !!e.record_since,
  "역대 최저": (e) => EVIDENCE["가격 기록"](e) && e.price_history.at(-1).amount <= Math.min(...e.price_history.map((p) => p.amount)),
  "최저 요금": (e) => !!e.src && e.amount != null && e.price_kind === "from",
  "마감": (e) => /^\d{4}-\d{2}-\d{2}$/.test(e.deadline || "") && !!e.src,
  "남은 자리": (e) => !!e.capture_date && !!e.src && !!e.availability,
  "비교 충격": (e) => !!e.compare?.target && e.compare?.amount != null && !!e.compare?.src && !!e.src,
  "숫자 충격": (e) => !!e.src && !!e.calc,
  "반전": (e) => !!e.fact && !!e.src,
  "감탄": (e) => !!e.src && !!e.calc && (e.calc.per_night_krw < 1e5 || e.dropped === true),
};
export const BANNED = [
  "뺐어요", "확인이 안 돼서", "지도에서 뺐어요", "안 적혀 있어서",
  "예약할 때 확인", "한 번 더 확인", "직접 확인", "이것만 확인", "이것도 확인",
  "마다 달라요", "다를 수 있어요", "상황에 따라", "참고하세요",
];

// 기항지 나라(검사 7). 새 항구가 나오면 여기에 더한다
export const PORT_COUNTRY = {
  부산: "한국", 인천: "한국", 제주: "한국", 속초: "한국", 여수: "한국",
  요코하마: "일본", 도쿄: "일본", 하코다테: "일본", 니가타: "일본", 나가사키: "일본", 가고시마: "일본", 오사카: "일본", 오타루: "일본",
  사카이미나토: "일본", 가나자와: "일본", 후쿠오카: "일본", 고베: "일본", 시미즈: "일본", 오키나와: "일본", 나하: "일본", 아오모리: "일본", 마이즈루: "일본",
  상하이: "중국", 톈진: "중국", 칭다오: "중국", 지룽: "대만", 블라디보스토크: "러시아",
  // 12-19 미주·카리브·알래스카·유럽 자주 나오는 항구(지리 상식 — 대본 '자랑' 줄에서 나라 이름을 붙임)
  카보산루카스: "멕시코", 엔세나다: "멕시코", 마사틀란: "멕시코", 푸에르토바야르타: "멕시코", 코수멜: "멕시코", 코스타마야: "멕시코", 프로그레소: "멕시코",
  푼타레나스: "코스타리카", 푸에르토리몬: "코스타리카", 카르타헤나: "콜롬비아", 콜론: "파나마", 벨리즈시티: "벨리즈", 로아탄: "온두라스",
  나소: "바하마", 프리포트: "바하마", 킹스턴: "자메이카", 오초리오스: "자메이카", 몬테고베이: "자메이카", 산후안: "푸에르토리코", 아루바: "아루바", 퀴라소: "퀴라소",
  세인트토머스: "미국령 버진아일랜드", 필립스버그: "신트마르턴", 그랜드케이맨: "케이맨 제도", 브리지타운: "바베이도스",
  주노: "미국", 케치칸: "미국", 스캐그웨이: "미국", 시트카: "미국", 호놀룰루: "미국", 로스앤젤레스: "미국", 샌디에이고: "미국", 샌프란시스코: "미국", 시애틀: "미국", 키웨스트: "미국", 빅토리아: "캐나다", 밴쿠버: "캐나다",
  바르셀로나: "스페인", 마르세유: "프랑스", 제노바: "이탈리아", 나폴리: "이탈리아", 치비타베키아: "이탈리아", 피레우스: "그리스", 산토리니: "그리스", 미코노스: "그리스", 두브로브니크: "크로아티아", 코토르: "몬테네그로",
};
// 배가 알아보이는 자료화면(검사 8). 값 = 그 배 이름(모르면 ""). 2026-12-09 화면을 직접 보고 정함.
// 이 목록에 없는 클립(바다·항적·갑판·항구·도시)은 배가 특정되지 않는다.
export const SHIP_CLIPS = {
  "anthem-docked.mp4": "앤썸 오브 더 시즈", "msc-splendida-sea.mp4": "MSC 스플렌디다", "ship-blue-day.mp4": "유토피아 오브 더 시즈",
  "ship-cloudy.mp4": "", "ship-open-sea.mp4": "", "ship-sunrise-harbor.mp4": "", "ship-dusk-lit.mp4": "",
  "ship-aerial-dock.mp4": "", "ship-pool-mountain.mp4": "",
};
const flat = (v) => (v == null ? [] : Array.isArray(v) ? v.flatMap(flat) : typeof v === "object" ? Object.values(v).flatMap(flat) : [String(v)]);

export function gate(data, manifest, voDurations, frameFiles = {}, capTexts = [], vgateFiles) {
  const fails = [];
  const v0 = data.video || {}, v = { ...v0, scenes: capScenes(v0.scenes || [], data) }, card = data.card || {}; // 12-19: 만든 영상과 같은 장면(장면 수 제한 뒤)으로 잰다
  const speech = [...(v.scenes || []).map((s) => s.say), v.end_say, card.last_say].filter(Boolean);
  const screen = [
    ...(manifest?.beats || []).flatMap((b) => b.texts || []),
    ...flat(v.headline), v.end_line, card.cover_kicker, card.cover_title, card.cover_sub, card.last_line,
    ...(v.scenes || []).flatMap((s) => [s.title, s.sub, s.note, s.big, s.big_sub, s.q, s.a, s.alert?.line, s.alert?.sub]),
    // 훅 숫자 판·v3 글자 칸도 화면 글자(manifest 없이 data 만 볼 때도 원화 환율 표기를 찾게, 2026-12-10)
    ...(v.scenes || []).flatMap((s) => [s.num_title, s.num, s.num_badge, ...[].concat(s.num_sub || []), ...(s.chunks || []).flatMap((c) => [c.label, c.big, ...[].concat(c.sub || [])])]),
    ...(data.allimi?.rows || []).flatMap((r) => [r.k, r.v, ...[].concat(r.s || [])]),
  ].filter(Boolean).map(String);
  const posts = flat(data.posts);
  const all = [...speech, ...screen, ...posts];

  // 1) 금지 문구
  for (const t of all) for (const b of BANNED) if (t.includes(b)) fails.push(`금지 문구 '${b}': ${t.slice(0, 60)}`);
  // 2) 기획표 사실
  const nFacts = (data.brief?.facts || []).length;
  if (nFacts < LIMITS.minFacts) fails.push(`기획표 사실 ${nFacts}개(${LIMITS.minFacts}개 이상 필요)`);
  // 13) 조건부 사실(2026-12-10 대장): '5일 이하'·'6일 이상'처럼 일정 길이 조건이 붙은 꿀팁 사실은 이 편의 박수(N박 = N+1일)에 맞아야 한다.
  //     tip_items 의 days 칸과, 목소리에 나온 'N일 이하/이상' 말을 둘 다 본다
  if (data.kind === "tip") {
    const n = data.nights ?? data.tip_nights;
    const fit = (d) => n != null && n + 1 >= d.min && n + 1 <= d.max;
    for (const t of data.tip_items || []) if (t.days && !fit(t.days)) fails.push(`조건부 사실이 편의 박수와 안 맞음: ${t.label || t.id} ${t.days.min}~${t.days.max}일 vs ${n ?? "박수 없음"}박`);
    for (const sc of v.scenes || []) { const d = daysOf(sc.say); if (d && !fit(d)) fails.push(`목소리의 일정 길이 조건이 편의 박수와 안 맞음(${n ?? "박수 없음"}박): ${String(sc.say).slice(0, 60)}`); }
  }
  // 3) 요금 형식 + 최저가
  for (const f of data.fares || []) {
    const tag = fareTag(f);
    const ok = /부터 · \S+ \S+ 1인 · /.test(tag) && /세금·팁 (포함|별도)$|세금 (포함|별도) · 팁 (포함|별도)$/.test(tag) && f.price_kind === "from";
    if (!ok) fails.push(`요금 꼬리표 형식이 아님: ${tag}`);
  }
  // 3-1) 센 훅 근거
  const ev = [].concat(v.hook_evidence || []);
  const srcIds = new Set((data.sources || []).map((s) => s.id));
  for (const e of ev) {
    const chk = EVIDENCE[e.kind];
    if (!chk) { fails.push(`hook_evidence 종류를 모름: ${e.kind}`); continue; }
    if (!chk(e)) fails.push(`hook_evidence '${e.kind}' 근거 칸이 모자람: ${e.claim || ""}`);
    for (const s of [].concat(e.src || [], e.compare?.src || [])) if (s && !srcIds.has(s)) fails.push(`hook_evidence 가 없는 출처를 가리킴: ${s}`);
    if (e.kind === "최저 요금" && !(data.fares || []).some((f) => f.amount === e.amount && f.price_kind === "from")) fails.push(`최저가 근거 금액 ${e.amount} 가 요금 칸('…부터')에 없음`);
    // 숫자 충격: calc = { usd, rate, divide_by, claim_krw } → usd×rate÷divide_by 가 claim_krw 와 5% 안
    if (e.calc?.op === "sumprod") { // 꿀팁: Σ(단가 × 횟수) = claim, 단가는 tip_items 의 금액이어야 한다(2026-12-10)
      const c = e.calc, got = (c.terms || []).reduce((a, [x, y]) => a + x * y, 0);
      if (!(c.terms || []).length || Math.abs(got - c.claim) > Math.max(0.01, got * 0.005)) fails.push(`숫자 충격 계산이 안 맞음: ${(c.terms || []).map(([x, y]) => `${x}×${y}`).join("+")}=${+got.toFixed(2)} vs ${c.claim}`);
      for (const [x] of c.terms || []) if (!(data.tip_items || []).some((t) => t.amount === x)) fails.push(`숫자 충격의 단가 ${x} 가 꿀팁 사실(tip_items)에 없음`);
    } else if (e.calc) { // 계산이 붙은 근거는 모두 다시 계산(숫자 충격·가격 기록의 원화 환산)
      const c = e.calc, got = (c.usd * c.rate) / (c.divide_by || 1);
      if (!(c.claim_krw > 0) || Math.abs(got - c.claim_krw) / got > 0.05) fails.push(`숫자 충격 계산이 안 맞음: ${c.usd}×${c.rate}÷${c.divide_by || 1}=${Math.round(got)} vs ${c.claim_krw}`);
      const fare = (data.fares || []).find((f) => f.amount === c.usd);
      // 꿀팁: 원화로 바꾼 금액은 같은 편의 sumprod 합계(gate 가 위에서 다시 계산)이거나 tip_items 의 금액이어야 한다
      const tipOk = data.kind === "tip" && (ev.some((x) => x.calc?.op === "sumprod" && x.calc.claim === c.usd) || (data.tip_items || []).some((t) => t.amount === c.usd));
      if (e.kind === "숫자 충격" && !fare && !tipOk) fails.push(`숫자 충격의 금액 ${c.usd} 가 요금 칸에 없음`);
      const kr = (data.fares || []).find((f) => f.krw_approx)?.krw_approx || data.krw_basis;
      if (kr && kr.rate !== c.rate) fails.push(`숫자 충격 환율 ${c.rate} 이 요금 칸 환율 ${kr.rate} 과 다름`);
    }
  }
  for (const t of all) for (const [re, need] of HYPE) if (re.test(t) && !ev.some((e) => e.kind === need && EVIDENCE[need](e))) fails.push(`근거 없는 센 말(필요: hook_evidence '${need}'): ${t.slice(0, 60)}`);
  // 12-19 감탄은 실제 숫자 바로 옆에만: 감탄이 든 문장에 숫자가 없으면 보류("미친 가격이에요."만 따로 쓰면 걸림 — 같은 줄의 앞 문장에 숫자가 있으면 됨)
  for (const t of all) for (const m of String(t).matchAll(/[^.!?\n]*(?:[.!?]|$)/g)) if (/미친\s?가격|가격\s?실화|이게\s?된다고/.test(m[0]) && !(/^\s*(미친\s?가격|가격\s?실화|이게\s?된다고)[?!]*\s*$/.test(m[0]) && /\d/.test(String(v.scenes?.[0]?.num || "")))) { /* 훅 숫자 옆 딱지("미친 가격")는 화면에서 숫자와 같이 보임 */ const prev = String(t).slice(0, m.index); if (!/\d/.test(m[0]) && !/\d[^.!\n]*[?]\s*$/.test(prev)) fails.push(`숫자 없는 감탄: ${m[0].trim().slice(0, 40)}`); }
  // 4) 원화 환산
  const saysKrw = all.some((t) => /원화|약 ?[\d,.]+ ?만 ?원/.test(t));
  if (saysKrw) {
    const hasRate = screen.some((t) => /1달러 [\d,.]+원/.test(t)), hasDate = screen.some((t) => /20\d\d\.\d{1,2}\.\d{1,2}/.test(t) && /1달러/.test(t));
    const k = (data.fares || []).find((f) => f.krw_approx)?.krw_approx || data.krw_basis; // 꿀팁은 요금 칸이 없어 krw_basis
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
  if (!manifest?.checks && !(dur >= LIMITS.durMin && dur <= LIMITS.durMax)) fails.push(`길이 ${dur}초(${LIMITS.durMin}~${LIMITS.durMax}초)`); // 판별 길이가 없을 때만(예전 편)
  // 14) 끝 화면(2026-12-10 대장): 멈춘 끝 화면이 2.5초를 넘으면 보류(v3 는 kit 가 2초로 만든다)
  for (const [k, c] of Object.entries(manifest?.checks || {})) if (c?.end_s != null && c.end_s > 2.5) fails.push(`${k} 판 끝 화면 ${c.end_s}초(2.5초 이하)`);
  for (const [k, c] of Object.entries(manifest?.checks || {})) { const [lo, hi] = DUR[k] || [LIMITS.durMin, LIMITS.durMax]; if (c?.duration_s != null && !(c.duration_s >= lo && c.duration_s <= hi)) fails.push(`${k} 판 길이 ${c.duration_s}초(${lo}~${hi}초)`); }
  // 말 속도는 목소리 비교 때 기준값(A안 5.7)을 잰 방식과 같게: 띄어쓰기 뺀 글자 ÷ (줄 목소리 길이 합 + 줄 사이 쉼 0.35초)
  // (2026-12-09 ep-f: 띄어쓰기 포함 ÷ 쉼 뺀 길이로 재서 8.14 가 나와 잘못 보류. 같은 방식으로 견본 A 장면 = 5.43, ep-f = 6.03)
  const chars = (v.scenes || []).reduce((a, s) => a + (s.say || "").replace(/\s/g, "").length, 0);
  const voList = (voDurations || []).filter((x) => x > 0);
  const voSec = voList.reduce((a, b) => a + b, 0) + LIMITS.gap * Math.max(0, voList.length - 1);
  const rate = voSec ? +(chars / voSec).toFixed(2) : null;
  if (!(rate >= LIMITS.rateMin && rate <= LIMITS.rateMax)) fails.push(`말 속도 ${rate}자/초(띄어쓰기 뺀 글자 ÷ 쉼 포함 목소리, ${LIMITS.rateMin}~${LIMITS.rateMax})`);
  // 6-1) 목소리가 대본과 다른 줄(받아 적기 유사도 0.75 밑 또는 숫자 틀림) — 자동 게시라 사람이 들어 볼 수 없으니 보류
  for (const [id, r] of Object.entries(manifest?.voice || {})) if (r && (r.similarity < LIMITS.voiceMin || r.wrong_numbers?.length)) fails.push(`목소리가 대본과 다름(${id}, 유사도 ${r.similarity}${r.wrong_numbers?.length ? `, 숫자 ${r.wrong_numbers.join("/")}` : ""}): 들림 "${String(r.heard || "").slice(0, 40)}"`);
  // 7) 나라 검사: "일본 항구 5곳"처럼 나라+항구 수를 말하면 일정의 기항지(출발·도착 항구·바다 위 제외) 나라별 수와 맞아야 한다
  //    (2026-12-09 ep-f: 부산이 들어간 5곳을 "일본 항구 5곳"이라고 씀)
  const it = data.itinerary || [];
  const ends = new Set([data.embark_port, data.disembark_port, it[0]?.port, it.at(-1)?.port].filter(Boolean));
  const calls = [...new Set(it.map((x) => x.port).filter((p) => p && p !== "바다 위" && !ends.has(p)))];
  const unknown = calls.filter((p) => !PORT_COUNTRY[p]);
  if (unknown.length) fails.push(`나라를 모르는 항구(kit/gate.mjs PORT_COUNTRY 에 추가): ${unknown.join(", ")}`);
  const byCountry = {};
  for (const p of calls) if (PORT_COUNTRY[p]) byCountry[PORT_COUNTRY[p]] = (byCountry[PORT_COUNTRY[p]] || 0) + 1;
  for (const t of all) for (const m of t.matchAll(/(일본|한국|중국|대만)\s*(?:항구|기항지)\s*(\d+)\s*곳/g)) {
    if ((byCountry[m[1]] || 0) !== +m[2]) fails.push(`나라별 항구 수가 일정과 다름: '${m[0]}' (일정: ${JSON.stringify(byCountry)})`);
  }
  // 8) 배 이름을 다루는 편에 다른 배가 알아보이는 자료화면을 쓰지 않는다(그 배로 오해함, 콘텐츠 기준 1장 '사실').
  //    그 배 자체의 영상이 아니면 바다·항적·항구처럼 배가 특정되지 않는 장면만 쓴다.
  if (data.ship) {
    const used = new Set([...(manifest?.stock?.clips || []), v.stock?.clip, ...(v.scenes || []).flatMap((s) => [s.clip, ...(s.broll || [])])].filter(Boolean).map((c) => c.split("/").pop()));
    for (const c of used) if (c in SHIP_CLIPS && SHIP_CLIPS[c] !== data.ship) fails.push(`다른 배가 알아보이는 자료화면: ${c}${SHIP_CLIPS[c] ? `(${SHIP_CLIPS[c]})` : ""} — 이 편의 배는 ${data.ship}`);
  }
  // 12) 정보 없는 장면(2026-12-10 대장: 일반론 문장은 걸리게). 알리미 카드를 뺀 모든 장면의 말에
  //     숫자, 또는 이 편 데이터의 고유 이름(배·항구·선사·나라·필요한 서류)이 하나 이상 있어야 한다. "팁은 미리 알아 두세요" 같은 말은 보류
  const NAMES = [data.ship, data.embark_port, data.disembark_port, data.line, ...(data.sailings || []).flatMap((s) => [s.ship, s.line, s.embark_port, s.disembark_port, ...(s.route || [])]),
    ...(data.itinerary || []).map((x) => x.port), ...(data.tip_items || []).flatMap((t) => [t.line, t.country, t.need]), ...Object.keys(PORT_COUNTRY), ...KNOWN_PLACES, "카니발", "프린세스", "MSC", "엠에스씨", "로열캐리비안", "로얄캐리비안", "셀러브리티", "노르웨이지안", "코스타"]
    .filter((x) => typeof x === "string" && x.trim().length >= 2);
  const KO_COUNT = /(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s?(가지|곳|척|번|개|명|박|일|시간)/; // "네 가지"처럼 말로 쓴 수
  for (const [i, s] of (v.scenes || []).entries()) {
    if (s.use === "allimi") continue;
    const t = String(s.say || "");
    if (!/\d/.test(t) && !KO_COUNT.test(t) && !NAMES.some((n) => t.includes(n))) fails.push(`정보 없는 장면 ${i + 1}(숫자·배·항구·선사·나라 이름이 없음): ${t.slice(0, 40)}`);
  }
  // 11) 자막 끊김(2026-12-09): 자막 마디가 연결어미·조사로 끝나면 실패(문장·구 단위로만 나눈다)
  for (const [i, t] of (capTexts || []).entries()) if (CAP_OPEN_END.test(t.replace(/[,.]$/, "").trim())) fails.push(`자막 ${i + 1}번이 문장 중간에서 끊김: "${t}"`);
  // 9) 프레임 검사 결과(판마다)
  const frames = {};
  for (const k of Object.keys(manifest?.checks || { youtube: 1 })) {
    const f = frameFiles?.[k];
    if (!f) { fails.push(`프레임 검사 결과 없음(${k}) — kit/frames.mjs`); continue; }
    frames[k] = { pass: f.pass, count: f.count };
    if (!f.pass) fails.push(`프레임 검사 실패(${k}): ${JSON.stringify(f.count || f.error)}`);
  }
  // 10) v3 훅
  if (v.design === "v3" || v.design === "v4") {
    const h = (v.scenes || [])[0] || {};
    if (!h.num) fails.push("v3 첫 장면에 숫자(num)가 없음");
    if (!ev.length) fails.push("v3: hook_evidence 가 없음(콘텐츠_기준.md 4-1)");
    const digits = (t) => String(t || "").replace(/[^\d]/g, "");
    if (h.num && !digits(String(h.say || "").slice(0, 14)).includes(digits(h.num).slice(0, 2))) fails.push(`첫 목소리가 훅 숫자(${h.num})로 시작하지 않음: ${String(h.say || "").slice(0, 20)}`);
  }
  // 15) 경고만(보류 아님, 2026-12-10 대장): 화면 변화 없는 구간이 4.5초를 넘는 장면. 장면 안 변화는 manifest.beats[].reveal(보조 줄 등장 시각)
  const warns = [];
  for (const b of manifest?.beats || []) {
    const still = b.reveal ? Math.max(b.reveal, b.dur - b.reveal) : b.dur;
    if (still > 4.5) warns.push(`화면 변화 없는 구간 ${still.toFixed(1)}초(${b.id}, 4.5초 넘음): ${String(b.say || "").slice(0, 40)}`);
  }
  // 16) 릴스 표지(2026-12-12 대장): 3줄 중 첫 줄에 배 이름이나 선사명, 숫자 1개 이상, 글자 상자는 프로필 격자 3:4 가운데 잘림 안(여백 60px)
  {
    const rc5 = (manifest?.covers || []).find((c) => c.design === "v5" && /reels-cover\.jpg$/.test(c.file || ""));
    const L = rc5 ? null : coverLines(data);
    const names = [data.ship, ...(data.sailings || []).map((x) => x.ship), ...(data.tip_items || []).map((t) => t.line_ko)].filter(Boolean);
    if (rc5) { // v5 표지(12-17): 배 이름·선사명과 숫자가 표지 글에 있어야 하고, 배치는 표지 검사(vgate-covers)가 본다
      if (names.length && !names.some((n) => rc5.text.includes(n))) fails.push(`표지에 배 이름·선사명이 없음: ${rc5.text.slice(0, 80)}`);
      if (!/\d/.test(rc5.text)) fails.push(`표지에 숫자가 없음: ${rc5.text.slice(0, 80)}`);
      if (manifest.cover_check && manifest.cover_check.result !== "PASS") fails.push(`표지 검사 실패(FAIL ${manifest.cover_check.fails}) — out/vgate-covers.json`);
    } else if (!L) (data.ship || data.kind === "tip" ? fails : warns).push("릴스 표지 3줄 재료 없음(card.cover_lines 또는 배·일정·요금 칸)");
    else {
      if (!names.some((n) => String(L[0]).includes(n))) fails.push(`표지 첫 줄에 배 이름·선사명이 없음: ${L[0]}`);
      if (!L.some((x) => /\d/.test(x))) fails.push(`표지에 숫자가 없음: ${L.join(" / ")}`);
    }
    const rc = (manifest?.covers || []).find((c) => /reels-cover\.jpg$/.test(c.file || ""));
    if (rc?.box && rc.crop) {
      const [cx0, cy0, cx1, cy1] = rc.crop, [x0, y0, x1, y1] = rc.box, m = 60;
      if (x0 < cx0 + m || y0 < cy0 + m || x1 > cx1 - m || y1 > cy1 - m) fails.push(`표지 글자가 3:4 잘림 안전 영역 밖: [${rc.box}] / 잘림 [${rc.crop}]`);
    } else if (manifest?.covers?.length && L && !rc5) fails.push("표지 글자 상자 좌표가 manifest 에 없음(3:4 검사 못 함)");
  }
  // 17) 선사 불일치 클립(2026-12-14 대장): 배 이름·선사가 나오는 편에는 그 선사 화면이나 배가 특정되지 않는 바다·항구(일정 항구)만. 표지 사진도 같음
  // 18) 같은 배경 클립을 한 편 안에서 두 번 쓰지 않음. 둘 다 video.clip_scope 가 있는 편(2026-12-14 이후 쓰기 엔진)만 본다
  const scope = data.video?.clip_scope;
  if (scope && manifest?.beats) {
    const seen = new Map();
    for (const b of manifest.beats) for (const c of b.clips || []) {
      if (!clipOk(c, scope)) fails.push(`선사 불일치 클립 ${b.id}: ${c} — ${clipWhy(c, scope)}`);
      if (seen.has(c) && seen.get(c) !== b.id + "#") fails.push(`배경 클립 반복: ${c}(${seen.get(c)} · ${b.id})`);
      seen.set(c, b.id);
    }
    const cc = (manifest.covers || []).find((c) => c.clip);
    if (cc && !clipOk(cc.clip, scope)) fails.push(`선사 불일치 표지 사진: ${cc.clip} — ${clipWhy(cc.clip, scope)}`);
  }
  // 19) 최종 검사(대표 12-16 "최종 테스트까지 진행해야 영상이 끝나는 거야", kit/vgate.mjs): 렌더된 판마다 out/vgate-<판>.json 이 있고 PASS. 결과를 넘겨받은 경우(CLI)만 본다
  if (vgateFiles) for (const k of ["pre-youtube", "pre-reels"]) { const v = vgateFiles[k]; if (v && v.result !== "PASS") fails.push(`렌더 전 사전검사 실패(${k.slice(4)}): ` + v.fails.slice(0, 4).map((x) => `${x.check} ${x.text ? "「" + String(x.text).slice(0, 30) + "」" : x.why}`).join(" / ")); } // 12-17 대표 "이딴 일 없도록 못박아"
  if (vgateFiles && (manifest?.covers || []).some((c) => c.design === "v5")) { const v = vgateFiles.covers; if (!v) fails.push("표지 검사 결과 없음 — kit/vgate.mjs coverCheck"); else if (v.result !== "PASS") fails.push("표지 검사 실패: " + v.fails.slice(0, 4).map((x) => `${x.where} ${x.check} ${x.text ? "「" + String(x.text).slice(0, 30) + "」" : x.why}`).join(" / ")); }
  if (vgateFiles) for (const k of Object.keys(manifest?.checks || { youtube: 1 })) {
    const v = vgateFiles[k];
    if (!v) { fails.push(`최종 검사 결과 없음(${k}) — kit/vgate.mjs`); continue; }
    if (v.result !== "PASS") fails.push(`최종 검사 실패(${k}): ` + v.fails.slice(0, 4).map((x) => `${x.check} ${x.text ? "「" + String(x.text).slice(0, 30) + "」" : x.why}`).join(" / ") + (v.fails.length > 4 ? ` 외 ${v.fails.length - 4}건` : ""));
  }
  return { pass: !fails.length, fails, warns, measured: { duration_s: dur, chars, voice_s: +voSec.toFixed(2), rate, facts: nFacts, frames }, limits: LIMITS };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dataFile, ep] = process.argv.slice(2);
  if (!dataFile || !ep) { console.error("사용: node kit/gate.mjs <data.json> <편 폴더>"); process.exit(2); }
  const data = JSON.parse(readFileSync(resolve(dataFile), "utf8"));
  const EP = join(ROOT, "episodes", ep);
  const mf = join(EP, "out", "manifest.json");
  const manifest = existsSync(mf) ? JSON.parse(readFileSync(mf, "utf8")) : null;
  const durs = capScenes(data.video?.scenes || [], data).map((_, i) => {
    const f = join(EP, "assets", "vo", `b${i + 1}.wav`);
    try { return +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString(); } catch { return 0; }
  });
  const frameFiles = {};
  for (const k of ["youtube", "reels"]) { const f = join(EP, "out", `frames-${k}.json`); if (existsSync(f)) frameFiles[k] = JSON.parse(readFileSync(f, "utf8")); }
  // 렌더에 들어간 자막 글자(compositions 안 .ct)
  const capTexts = [];
  const compDir = join(EP, "compositions");
  if (existsSync(compDir)) for (const f of readdirSync(compDir).filter((x) => x.endsWith(".html"))) for (const m of readFileSync(join(compDir, f), "utf8").matchAll(/class="ct"[^>]*>(.*?)<\/span>/g)) capTexts.push(m[1].replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/&nbsp;| /g, " ").replace(/&amp;/g, "&").trim());
  const vgateFiles = {};
  for (const k of ["youtube", "reels", "covers", "pre-youtube", "pre-reels"]) { const f = join(EP, "out", `vgate-${k}.json`); if (existsSync(f)) vgateFiles[k] = JSON.parse(readFileSync(f, "utf8")); }
  const r = gate(data, manifest, durs, frameFiles, capTexts, vgateFiles);
  // 12-21 품질 기획 4번 "대충 만든 티" 검사 8개(kit/qcheck.mjs) — 새 형식(뿌리 class q3) 편에 적용. 기준을 더하는 변경
  { const ih = join(EP, "index.html"); if (existsSync(ih) && isQ3(readFileSync(ih, "utf8"))) { const mp = readdirSync(join(EP, "out")).find((x) => /-reels\.mp4$/.test(x)); const q = qcheck(readFileSync(ih, "utf8"), mp ? join(EP, "out", mp) : null); for (const f of q.fails) { r.fails.push(`대충 만든 티 ${f}`); r.pass = false; } } }
  // 12-19 대표 "소리 없이 너무 긴 구간"(대장): 죽은 구간 — 첫 소리부터 끝 꼬리표 시작까지 소리(대사·효과음)가 0.8초 넘게 없으면 보류.
  //   ffmpeg silencedetect -40dB 로 판마다 잰다. 기준을 높이는 변경(낮추지 않음). 자동 고치기는 그 장면을 줄인다(kit/autofix.mjs)
  if (manifest?.beats?.length && existsSync(join(EP, "out"))) {
    const lb = manifest.beats.at(-1), endAt = +(lb.start + lb.dur).toFixed(2);
    for (const f of readdirSync(join(EP, "out")).filter((x) => x.endsWith(".mp4") && !/master|preview/.test(x))) {
      const key = /-reels\.mp4$/.test(f) ? "reels" : "youtube";
      const txt = String(spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", join(EP, "out", f), "-af", "silencedetect=n=-40dB:d=0.8", "-f", "null", "-"], { encoding: "utf8" }).stderr || ""); // 결과는 stderr 로 나옴
      const starts = [...txt.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]), ends = [...txt.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
      for (const [i, st] of starts.entries()) {
        const en = ends[i] ?? Infinity;
        if (st < 0.05 || st >= endAt - 0.05) continue; // 맨 앞(첫 소리 전)·끝 꼬리표 뒤는 빼고
        const d = +(Math.min(en, endAt) - st).toFixed(2);
        if (d > 0.8) { r.fails.push(`${key} 판 죽은 구간 ${st.toFixed(2)}~${Math.min(en, endAt).toFixed(2)}초(${d}초 소리 없음 > 0.8초)`); r.pass = false; }
      }
    }
  }
  // 말=장면(대표 2026-12-19 "글과 영상이 안 맞는다", 12-19 클라우드 CLIP 설치 허락): 자료화면이 깔린 장면마다 그 장면의 말과 화면(CLIPS.see)을 CLIP 으로 맞춰 본다.
  // 화면↔장면 설명 순위·대사 낱말 대응표는 kit/videogate/scenematch.py(rules.json scene_match). 도구가 없거나 못 돌면 보류(FAIL). CRUISE_SCENEMATCH=0 이면 건너뜀(로컬 시험용)
  const reelsMp4 = existsSync(join(EP, "out")) ? readdirSync(join(EP, "out")).find((x) => /-reels\.mp4$/.test(x)) : null;
  if (manifest?.beats?.length && reelsMp4 && process.env.CRUISE_SCENEMATCH !== "0") {
    // 한 장면에 클립이 여럿이면 설명을 이어 붙이고(두 항구를 말하는 줄), 위키미디어 배 사진 장면은 사진 종류로 설명한다
    registerPhotos(manifest.port_photos); // 12-19 항구 사진(위키미디어에서 찾은 것)
    const photoSee = (f) => { const p = photoOf(f); return p ? (p.see || (p.kind === "onboard" ? "inside a cruise ship" : "a large cruise ship exterior")) : ""; };
    const cuts = manifest.beats.map((b) => ({ start: b.start, dur: b.dur, text: b.say || "", see: [...(b.clips || []), ...(b.reuse || []).map((x) => (x?.clip ? String(x.clip).split("/").pop() : String(x).split("@")[0]))].map((c) => CLIPS[c]?.see).filter(Boolean).join("; ") || (b.photo ? photoSee(b.photo) : "") })).filter((c) => c.see && c.text && c.dur > 0.4);
    const cf = join(EP, "out", "scene-cuts.json"), jf = join(EP, "out", "scenematch.json");
    writeFileSync(cf, JSON.stringify({ crop: null, cuts }, null, 1));
    const PY = process.env.PYTHON || (process.platform === "win32" ? `${process.env.LOCALAPPDATA}/Programs/Python/Python312/python.exe` : "python3");
    try { execFileSync(PY, [join(ROOT, "kit", "videogate", "scenematch.py"), "--cuts", cf, join(EP, "out", reelsMp4), "--json", jf], { stdio: "inherit" }); }
    catch { /* FAIL 이면 1 로 끝남 — 아래에서 json 으로 판정 */ }
    let sm = null; try { sm = JSON.parse(readFileSync(jf, "utf8")); } catch {}
    if (!sm) { r.fails.push("말=장면 검사를 못 돌림(sentence-transformers·CLIP 모델 확인)"); r.pass = false; }
    else if (!sm.pass) { r.fails.push(`말=장면 불일치: ${sm.rows.filter((x) => x.fail).map((x) => `${x.t}s "${x.text}" ↔ ${x.see}(순위 ${x.rank}/${x.of})`).slice(0, 4).join(" / ")}`); r.pass = false; }
    r.measured = { ...(r.measured || {}), scene_match: sm ? `${sm.rows.filter((x) => !x.fail).length}/${sm.rows.length}` : "실행 못 함" };
  }
  // 소재 반복(대표 12-19 "같은 영상 반복"): 클라우드 자동 편은 소재 창고가 넓어질 때까지 경고만(대장 12-19). 이 PC 제작편은 video-gate 에서 FAIL
  try { const lr = ledgerCheck(EP); if (!lr.pass) (r.warns ||= []).push(`소재 반복(경고): ${lr.fails.slice(0, 3).join(" / ")}`); } catch (e) { (r.warns ||= []).push(`소재 장부 검사 못 함: ${String(e.message).slice(0, 80)}`); }
  if (manifest) writeFileSync(join(EP, "out", "gate.json"), JSON.stringify({ checked_at: new Date().toISOString(), ...r }, null, 1));
  console.log(`최소 검사 ${r.pass ? "통과" : "보류"} — ${JSON.stringify(r.measured)}`);
  for (const f of r.fails) console.log("  - " + f);
  for (const w of r.warns || []) console.log("  ! 경고: " + w);
  if (!r.pass) process.exit(1);
}
