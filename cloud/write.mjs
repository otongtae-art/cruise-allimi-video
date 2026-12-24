// 자동 쓰기(2026-12-09) — 수집 결과로 오늘 만들 편의 정보 파일(data json) 하나를 쓴다. cruise-video.yml 매일 흐름의 첫 단계.
//   node cloud/write.mjs [--recs <recs-날짜.json>] [--date YYYY-MM-DD] [--out <파일>] [--format <포맷 id>] [--avoid <포맷 id,…>] [--no-gemini] [--no-ledger] [--keep]
//   --avoid: 같은 날 만들기 검사에서 보류된 포맷은 빼고 다시 쓴다(2026-12-14)
// 포맷 사양(formats/*.json)을 읽는 범용 엔진: 포맷마다 if 문을 두지 않고, 사양의
//   needs(필요한 사실 칸) → 수집 결과에서 주제(배 한 척 또는 여러 척 묶음)를 찾고
//   scenes(장면 말) → kit/formats.mjs SCENE_VOCAB 의 장면 종류로 바꿔 장면을 하나씩 만든다(훅 종류는 HOOK_VOCAB)
//   엔진이 못 그리는 장면·훅을 쓴 포맷, 수집 결과에 없는 사실 칸이 필요한 포맷은 건너뛰고 까닭을 로그에 남긴다
// 고르기: 같은 선사·같은 지역·같은 포맷이 3일 이어지지 않게 막은 뒤, 남은 포맷에서 톰슨 샘플링(kit/formats.mjs pickFormat)
// 규칙
//  - 사실 칸(배·날짜·항구·금액·환율·출처 주소·확인일)은 수집 원자료에서 그대로 옮긴다. 계산은 이 파일이 하고, 근거(hook_evidence)를 붙인다
//  - Gemini 는 대본 문장만 다듬는다(GEMINI_API_KEY 가 있을 때). 숫자·배 이름·항구가 원래 문장과 같아야 쓰고, 다르면 버린다
//  - 쓰고 나서 kit/brief.mjs·kit/lint-ko.mjs, 대본 165~240자를 통과해야 한다. 못 하면 다른 후보로(최대 3번). 그래도 안 되면 그날은 보류(종료 코드 3)
//  - 이미 다룬 배·출항일(장부 ledger/written.json 30일, 저장소 data/*.json)은 다시 주인공으로 쓰지 않는다
// 결과: 쓴 파일 경로를 표준 출력 마지막 줄과 $GITHUB_ENV(CRUISE_WRITTEN)에 남긴다
import { PORT_COUNTRY } from "../kit/gate.mjs";
import { bannedHits } from "../kit/vgate.mjs"; // 최종 검사(12-16)의 금지 문구를 쓰기에서 먼저 — 걸리면 그 후보를 버리고 다른 편
import { textsOf } from "../kit/lint-ko.mjs";
import { buildCaption } from "./instagram.mjs"; // 게시 때와 같은 캡션 검사를 쓰기에서 먼저(12-16, 읽기만)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { seoulNow, addDays } from "./due.mjs";
import { fareTag, cabinLabeled } from "../kit/templates.mjs";
import { interestOf, FIRST as FIRST_INTEREST } from "../kit/interest.mjs"; // 관심 이름(대장 12-23)
import { loadFormats, loadMetrics, percentiles, statsBy, pickFormat, rng, sceneKind, hookKind, drawable, optionalScene, fitsNights, loadTipItems, tipCosts, tipChecks, tipEntries } from "../kit/formats.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QUEUE = process.env.CRUISE_QUEUE || path.join(ROOT, "cloud", "queue");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes(k);
const log = (...a) => console.error("[write]", ...a);
const TODAY = arg("--date", seoulNow().date);
// 12-19 대장 결정 1(레퍼런스 16초·빠른 템포): 릴스 15~30초 → 장면 9개 이하, 대본 100~160자(띄어쓰기 포함 — 말 6.5자/초면 약 19초 + 알림·끝 화면 약 10초. 30초를 넘으면 자동 고치기가 빠르기를 올리고, 그래도 넘으면 장면을 뺀다)
const MAX_TRIES = 3, REUSE_DAYS = 30, SAY_MIN = 100, SAY_MAX = 160, SCENES_MAX = 9;
// 꿀팁은 주 2편까지(2026-12-10 대장: 출처 있는 숫자가 필요한 꿀팁은 ⑥ 일반 설명과 다름). 앞 6일 안에 꿀팁 편이 2편이면 그날은 꿀팁 포맷을 건너뛴다
const TIP_PER_WEEK = 2;
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

// ── 입력 ──
const stateDirs = [process.env.CRUISE_COLLECT_STATE, process.env.COLLECT_OUT, path.join(ROOT, "collect", "out"), path.join(ROOT, "collect", "state")].filter(Boolean);
function latestRecs() {
  if (arg("--recs")) return arg("--recs");
  const files = stateDirs.flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /^recs-\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => path.join(d, f)) : []));
  files.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
  return files.at(-1);
}
// 항구별 도착·출발 시각(수집 상태의 sailings.json, 같은 배·출항일)
function itineraryOf(c) {
  for (const d of stateDirs) {
    const s = readJson(path.join(d, "sailings.json"), null);
    const L = Array.isArray(s) ? s : s?.sailings || (s ? Object.values(s) : []);
    const hit = L.find((x) => x.ship === c.ship && x.depart_date === c.depart_date && (x.itinerary || []).some((i) => i.arrive || i.depart));
    if (hit) return hit.itinerary;
  }
  return null;
}
const ledF = path.join(QUEUE, "ledger", "written.json");
const ledger = readJson(ledF, []).filter((e) => e.date < TODAY).sort((a, b) => a.date.localeCompare(b.date));
function usedKeys() {
  const keys = new Set();
  for (const e of ledger) if (e.date >= addDays(TODAY, -REUSE_DAYS)) keys.add(`${e.ship}|${e.depart_date}`);
  // 12-16: 하루 2편인 날 저녁 편이 아침에 올린 편(같은 날 장부)을 그대로 다시 써서 저녁 칸이 비었음 → 오늘 이미 쓴 편의 배·출발일도 뺀다
  for (const e of readJson(ledF, []).filter((x) => x.date === TODAY)) { if (e.ship) keys.add(`${e.ship}|${e.depart_date}`); for (const k of e.ships || []) keys.add(k); }
  for (const f of fs.readdirSync(path.join(ROOT, "data")).filter((x) => x.endsWith(".json"))) {
    for (const s of readJson(path.join(ROOT, "data", f), {}).sailings || []) if (s.ship && s.depart_date) keys.add(`${s.ship}|${s.depart_date}`);
  }
  return keys;
}

// ── 글 도우미 ──
const hasBatchim = (w) => { const c = String(w).trim().slice(-1).charCodeAt(0); if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 !== 0; return /[013678]$/.test(w); };
const ro = (w) => { const c = String(w).trim().slice(-1).charCodeAt(0); if (c >= 0xac00 && c <= 0xd7a3) { const j = (c - 0xac00) % 28; return `${w}${j === 0 || j === 8 ? "로" : "으로"}`; } return `${w}로`; };
const back = (c) => (c.embark_port === c.disembark_port ? `떠난 ${ro("항구")} 다시 돌아오는 왕복이에요.` : `${ro(c.disembark_port)} 가서 내려요.`);
const ieyo = (w) => `${w}${hasBatchim(w) ? "이에요" : "예요"}`;
const ymd = (iso) => { const [y, m, d] = iso.split("-"); return { y: +y, m: +m, d: +d }; };
const md = (iso) => { const { m, d } = ymd(iso); return `${m}.${d}`; };
const usd = (n) => `US$${Number(n).toLocaleString("en-US")}`;
const comma = (n) => Number(n).toLocaleString("en-US");
const dot = (iso) => iso.replaceAll("-", ".");
function krwWords(won) { // 5% 안에 들게 만 원 단위, 안 되면 만·천 원
  const man = won / 1e4, r = Math.round(man);
  if (r >= 1 && Math.abs(r - man) / man <= 0.04) return { text: `${r}만 원`, claim: r * 1e4 };
  const m = Math.floor(man), c = Math.round((won - m * 1e4) / 1e3);
  if (c === 10) return { text: `${m + 1}만 원`, claim: (m + 1) * 1e4 };
  return { text: m ? `${m}만 ${c}천 원` : `${c}천 원`, claim: m * 1e4 + c * 1e3 };
}
// 12-19: 일정표 시각은 "4:00 PM" 처럼 AM/PM 이 붙어 온다 — 예전엔 PM 을 버려 오후 4시를 "오전 4시"로 읽었다. 24시 "16:00" 도 받는다
const clock = (t) => { const m = String(t).trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp])?\.?[Mm]?\.?$/); if (!m) throw new Error(`시각을 못 읽음: ${t}`); let h = +m[1]; const mi = +m[2], ap0 = m[3]?.toUpperCase(); if (ap0 === "P" && h < 12) h += 12; if (ap0 === "A" && h === 12) h = 0; const ap = h < 12 ? "오전" : "오후", hh = h % 12 || 12; return `${ap} ${hh}시${mi ? ` ${mi}분` : ""}`; };
const lineOf = (c) => (/princess|프린세스/i.test(`${c.line} ${c.ship}`) ? "Princess" : /msc/i.test(`${c.line} ${c.ship}`) ? "MSC" : c.line);
const PORT_REGION = [
  ["일본", /요코하마|도쿄|오사카|고베|후쿠오카|하카타|나가사키|가고시마|하코다테|니가타|오키나와|나하|고치|히로시마|시미즈|도바|와카야마|미야자키|구마모토|아오모리|가나자와|사카이미나토|마이즈루/],
  ["알래스카", /주노|케치칸|스캐그웨이|휘티어|시워드|앵커리지|싯카|아이시 스트레이트/],
  ["동남아", /싱가포르|방콕|람차방|푸켓|페낭|랑카위|호치민|푸미|다낭|찬메이|하롱|나트랑|코사무이|발리|마닐라/],
  ["지중해", /바르셀로나|로마|치비타베키아|나폴리|마르세유|제노바|베네치아|아테네|피레우스|산토리니|미코노스|두브로브니크|이스탄불|팔마|발레타/],
  ["카리브", /마이애미|포트로더데일|코수멜|나소|자메이카|오초 리오스|세인트 토머스|산후안|그랜드 케이맨|필립스버그|바베이도스/],
];
function regionOf(c) {
  if (c.korea_departure) return "한국 출발";
  const ports = (c.route || []).join(" ");
  const hit = PORT_REGION.map(([r, re]) => [r, (ports.match(new RegExp(re.source, "g")) || []).length]).sort((a, b) => b[1] - a[1])[0];
  return hit && hit[1] ? hit[0] : c.region || "기타";
}

// ── 출처 ──
const FX_SRC = {
  "fx-ecb": (b) => ({ id: "fx-ecb", name: "유럽중앙은행(ECB) 기준환율 — 원화·달러 교차 계산", short: "유럽중앙은행 기준환율", url: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html", checked_at: b.date, official_kind: "government", quote: `1달러 ${comma(b.rate)}원(${b.date}, EUR 기준 교차)` }),
  "exim-usd": (b) => ({ id: "exim-usd", name: "한국수출입은행 — 환율정보(매매기준율)", short: "한국수출입은행", url: "https://www.koreaexim.go.kr/wg/HPHKWG057M01", checked_at: b.date, official_kind: "government", quote: `USD 매매기준율 ${comma(b.rate)}(${b.date})` }),
};
// 수집기(collect/adapters/korea_info.mjs SOURCES.wiki_icn)와 같은 출처
const ACCESS_SRC = { "wiki-icn": (c) => ({ id: "wiki-icn", name: "위키백과 Incheon International Airport — Airlines and destinations", short: "위키백과(인천공항 취항지)", url: "https://en.wikipedia.org/wiki/Incheon_International_Airport#Airlines_and_destinations", checked_at: c.access.direct_checked_at || c.checked_at, official_kind: "reference", quote: c.access.direct_text }) };
function mainSource(c, k) {
  const id = `${c.src}-${k}`;
  if (c.src === "ick") return { id, name: `MSC 공식 파트너 ICK — ${c.ship} ${c.depart_date}`, short: "MSC 공식 파트너(ICK)", url: c.url, checked_at: c.checked_at, official_kind: "cruise_line_kr_agent", partner_basis: /인천/.test(c.embark_port || "") ? undefined : c.partner_basis, /* 2027-06 인천 출발 벨리시마 전세선은 롯데관광개발 계약(정보수집 12-12) — ICK 근거로 쓰지 않음. 비어 있으면 make 사전 검사에서 멈춤 */ quote: c.fare.basis };
  if (c.src === "princess") return { id, name: `Princess Cruises 공식 — ${c.ship} ${c.depart_date}`, short: "프린세스 크루즈 공식", url: c.url, checked_at: c.checked_at, official_kind: "cruise_line", quote: c.fare.basis };
  return { id, name: `${c.line} — ${c.ship} ${c.depart_date}`, short: c.line, url: c.url, checked_at: c.checked_at, official_kind: "cruise_line", quote: c.fare.basis };
}

// ── 후보 하나를 계산해 둔 모양으로 ──
function prep(c, k) {
  const fare = c.fare, fxb = c.krw_basis, n = c.nights;
  const ends = new Set([c.embark_port, c.disembark_port]);
  const calls = [...new Set(c.route.filter((p) => !ends.has(p)))];
  const won = fare.amount * fxb.rate;
  const drop = (c.hook_evidence || []).find((h) => /^price_drop/.test(h.kind) && h.latest === fare.amount && h.currency === "USD") || null;
  const dropKrw = drop ? krwWords(drop.diff * fxb.rate) : null;
  const tip = +((fare.not_included || []).join(" ").match(/팁\(1일 \$(\d+)\)/) || [])[1] || 0;
  const accessOk = !!(c.access?.direct_text && ACCESS_SRC[c.access.direct_src] && ACCESS_SRC[c.access.direct_src](c).official_kind !== "reference"); // 12-14: 위키백과(reference)는 만들기 사전 검사에서 막혀 편 전체가 보류됨 → 공식 출처가 없으면 가는 길 장면·직항 문구를 안 씀
  const fit = (c.fits || []).find((f) => accessOk || !/직항|비행기로/.test(f)) || "크루즈를 처음 타 보는 분";
  const tag = fareTag(fare), fareOk = /부터 · \S+ \S+ 1인 · /.test(tag) && /세금·팁 (포함|별도)$|세금 (포함|별도) · 팁 (포함|별도)$/.test(tag) && fare.price_kind === "from";
  const cabinWord = cabinLabeled(fare) ? fare.cabin : "방 등급 미표기";
  return { c, k, ...ymd(c.depart_date), n, fare, fxb, calls, fareOk, fareWhy: fareOk ? null : `요금 꼬리표 조건 미달(price_kind=${fare.price_kind}, ${tag})`, cabinWord, ports: new Set(c.route).size, won, total: Math.round(won / 1e4) * 1e4,
    perDay: krwWords(won / n), taxWord: fare.tax_included ? "세금 포함" : "세금 별도", drop: drop && dropKrw?.claim >= 1e4 ? drop : null, dropKrw, tip, fit, accessOk,
    line: lineOf(c), region: regionOf(c), src: mainSource(c, k), key: `${c.ship}|${c.depart_date}` };
}

// ── 질문형(faq) 질문 창고: 답은 모두 그 일정의 사실에서 계산 ──
const QUESTIONS = [
  { id: "no-flight", title: "비행기 없이 크루즈?", ok: (p) => p.c.korea_departure,
    hook: (p) => `${p.n}박 크루즈, 비행기 없이 탈 수 있을까요?`, num: (p) => `${p.n}박`,
    answer: (p) => `네, ${p.c.embark_port}에서 바로 타는 일정이 있어요. ${back(p.c)}`,
    big: (p) => `${p.c.embark_port}에서 바로`, fact: (p) => `${p.c.ship} ${p.c.depart_date} ${p.c.embark_port} 출발·${p.c.disembark_port} 도착` },
  { id: "per-day", title: "크루즈 하루 값은?", ok: () => true,
    hook: (p) => `${p.n}박 크루즈, 하루에 얼마쯤 들까요?`, num: (p) => `${p.n}박`,
    answer: (p) => `1인 기준 하루 약 ${p.perDay.text}꼴이에요. ${p.fare.occupancy}, ${p.cabinWord} 기준이에요.`,
    big: (p) => `하루 약 ${p.perDay.text}`, calc: true, fact: (p) => `US$${p.fare.amount} ÷ ${p.n}박` },
  { id: "short", title: "처음엔 짧게 탈 수 있나요?", ok: (p) => p.n <= 5,
    hook: (p) => `${p.n}박짜리 크루즈, 처음 타기 괜찮을까요?`, num: (p) => `${p.n}박`,
    answer: (p) => `${p.n}박이면 짧은 편이에요. 들르는 항구는 ${p.calls.length}곳이고 바다 위에서 ${p.c.sea_days || 0}일을 보내요.`,
    big: (p) => `${p.n}박 · 항구 ${p.calls.length}곳`, fact: (p) => `${p.c.ship} ${p.c.depart_date} ${p.n}박, 항구 ${p.calls.length}곳` },
];

// ── 사실 칸(needs) → 주제 찾기 ──
const groupSize = (f) => (f.scenes || []).filter((s) => sceneKind(s) === "item").length;
const needArgs = (f) => (f.needs || []).map((x) => { const [k, n] = x.split(":"); return { k, n: +n || 0 }; });
const UNSUPPORTED = { compare_source: "수집 결과에 비교 금액(호텔·제주 여행 등) 출처가 없음", new_ship: "수집 결과에 새 배 첫 출항 정보가 없음" };
const pn = (p) => p.won / p.n;
function budgetGroups(P, size) {
  const out = [], seen = new Set();
  for (const a of P) {
    const near = P.filter((b) => Math.abs(pn(b) - pn(a)) / pn(a) <= 0.2).sort((x, y) => Math.abs(pn(x) - pn(a)) - Math.abs(pn(y) - pn(a)));
    const pick = []; for (const b of near) if (!pick.some((x) => x.c.ship === b.c.ship)) pick.push(b);
    if (pick.length < size) continue;
    const g = pick.slice(0, size).sort((x, y) => pn(x) - pn(y)), id = g.map((x) => x.key).sort().join("+");
    if (!seen.has(id)) { seen.add(id); out.push({ items: g, label: null }); }
  }
  return out;
}
// 2026-12-14 대장: TOP3 에 같은 배는 한 번만(싼 순서는 그대로, 다음 후보로 채움)
const distinctShips = (sorted, size) => { const g = []; for (const q of sorted) if (!g.some((x) => x.c.ship === q.c.ship) && g.length < size) g.push(q); return g; };
const regionWord = (r) => (r === "한국 출발" ? "한국 출발" : `${r}`);
function monthGroups(P, size) {
  // 2026-12-14 대장: 훅에 연도·지역("2027년 6월 유럽 크루즈 TOP3"). 묶음도 연도·월·지역으로(지역이 섞인 'n월 TOP3' 없음)
  const by = {}; for (const p of P) if (p.region && p.region !== "기타") (by[`${p.c.depart_date.slice(0, 7)}|${p.region}`] ||= []).push(p);
  const keys = Object.keys(by).sort(), out = [];
  const take = (list, label) => { const g = distinctShips([...list].sort((x, y) => pn(x) - pn(y)), size); if (g.length >= size) out.push({ items: g, label }); };
  for (const k of keys) { const [ym, r] = k.split("|"); take(by[k], `${ym.slice(0, 4)}년 ${+ym.slice(5)}월 ${regionWord(r)}`); }
  if (!out.length) for (let i = 0; i + 1 < keys.length; i++) { // 한 달에 모자라면 같은 지역의 붙은 두 달
    const [a, ra] = keys[i].split("|"), [b, rb] = (keys[i + 1] || "").split("|"); if (ra !== rb || addDays(`${a}-01`, 32).slice(0, 7) !== b) continue;
    take([...by[keys[i]], ...by[keys[i + 1]]], `${a.slice(0, 4)}년 ${+a.slice(5)}~${+b.slice(5)}월 ${regionWord(ra)}`);
  }
  return out;
}
// 싼 순 TOP N(2026-12-12): 같은 지역(항로의 항구로 정함) 일정을 1인 요금(US$) 싼 순으로
function cheapGroups(P, size) {
  const by = {}; for (const p of P) if (p.region && p.region !== "기타") (by[p.region] ||= []).push(p);
  const out = [];
  for (const [r, list] of Object.entries(by)) {
    const sorted = [...list].sort((a, b) => a.fare.amount - b.fare.amount), pick = [];
    pick.push(...distinctShips(sorted, size)); // 1인 요금 싼 순, 같은 배는 한 번(대장 12-14)
    const ys = [...new Set(pick.map((q) => q.y))].sort(), yr = ys.length > 1 ? `${ys[0]}~${ys.at(-1)}년` : `${ys[0]}년`; // 훅에 연도(대장 12-14)
    if (pick.length >= size) out.push({ items: pick.sort((a, b) => a.fare.amount - b.fare.amount), label: `${yr} ${r === "한국 출발" ? "한국 출발" : `${r} 크루즈`}` });
  }
  return out;
}
// 배 크기 숫자의 출처: 일정 페이지가 아니라 배 자료 파일(ship_facts.src_file)의 출처. ctx.extraSrc 에 한 번만 넣는다
function shipSrcId(ctx, q) {
  const sd = readJson(path.join(ROOT, q.c.ship_facts.src_file), null), ss = sd?.sources?.find((y) => /ship/.test(y.id)) || sd?.sources?.[0];
  if (!ss) throw new Error(`${q.c.ship}: 배 크기 출처(${q.c.ship_facts.src_file})가 없음`);
  const sid = /ship/.test(ss.id) ? ss.id : `ship-${ss.id}`; if (!ctx.extraSrc.some((x) => x.id === sid)) ctx.extraSrc.push({ ...ss, id: sid });
  return sid;
}
// 배 크기 비교(2026-12-12): 수집 결과의 ship_facts(총톤수·승객, 출처 파일) 가 있는 서로 다른 배 N척
// 2026-12-16 레퍼런스 포맷 주제: ship_hype(배 자료 파일이 있는 배, 배마다 1인 최저 일정) / korea_deal(한국 출발) / same_ship_dates:N(같은 배·같은 박수, 출발일만 다른 N개)
const sdOf = (p) => (p.c.ship_facts?.src_file ? readJson(path.join(ROOT, p.c.ship_facts.src_file), null) : null);
function whoOf(p) {
  const port = p.c.embark_port.replace(/\s*\(.*\)/, "");
  if (p.c.korea_departure) return { word: "효도 여행", why: `비행기 없이 ${port}에서 바로`, say: `효도 여행으로 좋아요. 비행기 없이 ${port}에서 바로 타요.` };
  if (p.n >= 7) return { word: "신혼여행", why: p.calls.length ? `${p.n}박 · 항구 ${p.calls.length}곳` : `${p.n}박 바다 위 일정`, say: p.calls.length ? `신혼여행으로 좋아요. ${p.n}박 동안 항구 ${p.calls.length}곳에 들러요.` : `신혼여행으로 좋아요. ${p.n}박 동안 바다 위에서 쉬어요.` };
  return { word: "첫 크루즈", why: `${p.n}박 짧은 일정`, say: `첫 크루즈로 좋아요. ${p.n}박이라 짧게 다녀와요.` };
}
function refSubjects(na) {
  const krOk = (p) => p.src?.official_kind !== "cruise_line_kr_agent" || ["url", "partner", "operator_evidence", "checked_at"].every((k) => p.src?.partner_basis?.[k]);
  const pool = PS.filter((p) => p.fareOk && krOk(p)), has = (k) => na.some((x) => x.k === k);
  if (has("ship_hype") || has("korea_deal")) {
    const best = new Map();
    for (const p of pool) {
      if (has("korea_deal") && !p.c.korea_departure) continue;
      const sd = sdOf(p);
      if (has("ship_hype") && !(sd?.gross_tonnage && sd?.length_m && sd?.passengers)) continue;
      const o = best.get(p.c.ship);
      if (!o || p.fare.amount < o.fare.amount) best.set(p.c.ship, { ...p, sd });
    }
    return [...best.values()].sort((a, b) => a.won - b.won).map((q) => ({ items: [q] }));
  }
  const n = na.find((x) => x.k === "same_ship_dates")?.n || 3, g = new Map();
  for (const p of pool) {
    const key = `${p.c.ship}|${p.n}|${p.fxb.rate}|${p.c.embark_port}|${p.c.disembark_port}|${p.calls.join(">")}`, m = g.get(key) || new Map(); g.set(key, m); // 같은 일정(출발·도착 항구, 들르는 항구 순서)만 — 날짜만 다른 것
    const o = m.get(p.c.depart_date); if (!o || p.fare.amount < o.fare.amount) m.set(p.c.depart_date, p);
  }
  const out = [];
  for (const m of g.values()) {
    const a = [...m.values()].sort((x, y) => x.fare.amount - y.fare.amount);
    if (a.length < n) continue;
    const lo = a[0], hi = a.at(-1), mid = a.slice(1, -1).slice(0, n - 2);
    if (krwWords((hi.fare.amount - lo.fare.amount) * lo.fxb.rate).claim < 2e4) continue;
    out.push({ items: [lo, ...[...mid, hi].sort((x, y) => x.c.depart_date.localeCompare(y.c.depart_date))], label: lo.c.ship, spread: hi.fare.amount / lo.fare.amount });
  }
  return out.sort((a, b) => b.spread - a.spread);
}
function sizeGroups(P, size) {
  // 2026-12-12 대장: 비교는 총톤수·길이가 기본. 승객 수는 같은 선사끼리만(MSC는 최대 정원, 나머지는 2인 1실 기준이라 다름)
  const ships = new Map();
  const krOk = (p) => p.src?.official_kind !== "cruise_line_kr_agent" || ["url", "partner", "operator_evidence", "checked_at"].every((k) => p.src?.partner_basis?.[k]); // make 사전 검사(한국 판매사 근거)에서 멈추는 일정은 대표로 쓰지 않음
  for (const p of P) { const f = p.c.ship_facts; if (!f?.gross_tonnage || !f?.src_file || ships.has(p.c.ship) || !krOk(p)) continue; const sd = readJson(path.join(ROOT, f.src_file), null); if (!sd?.gross_tonnage || !sd?.length_m) continue; ships.set(p.c.ship, { ...p, sd }); }
  const byT = (a, b) => b.sd.gross_tonnage - a.sd.gross_tonnage, all = [...ships.values()].sort(byT), out = [];
  const lines = new Map(); for (const q of all) lines.set(q.c.line, [...(lines.get(q.c.line) || []), q]);
  // 크기가 거의 같은 배만 모이면 비교가 안 된다 → 가장 큰 배·가운데·가장 작은 배로 고르게 뽑는다
  const spread = (g) => (g.length <= size ? g : Array.from({ length: size }, (_, k) => g[Math.round((k * (g.length - 1)) / (size - 1))]));
  for (const g of lines.values()) if (g.length >= size) out.push({ items: spread(g), label: "배 크기", sameLine: true });
  if (all.length >= size && new Set(spread(all).map((q) => q.c.line)).size > 1) out.push({ items: spread(all), label: "배 크기", sameLine: false });
  return out;
}
const shipYear = (q) => (/프린세스/.test(q.sd.line || q.c.line || "") && q.sd.in_service_year ? q.sd.in_service_year : null); // 첫 운항 연도는 프린세스만(카니발은 빈칸)
// 포맷 하나 → 쓸 수 있는 주제 목록과 못 쓰는 까닭
function subjectsFor(f, P, used) {
  const why = [], na = needArgs(f), size = groupSize(f);
  for (const { k } of na) if (UNSUPPORTED[k]) why.push(`${k}: ${UNSUPPORTED[k]}`);
  if (why.length) return { subjects: [], why };
  let subjects;
  const budget = na.find((x) => x.k === "compare_budget"), month = na.find((x) => x.k === "month_departures"), cheap = na.find((x) => x.k === "cheap_departures"), shipSize = na.find((x) => x.k === "ship_size"), refK = na.some((x) => ["ship_hype", "korea_deal", "same_ship_dates"].includes(x.k));
  const sizeN = (f.scenes || []).filter((x) => sceneKind(x) === "size").length;
  if (shipSize) { subjects = sizeGroups(PS, Math.max(shipSize.n, sizeN)); if (!subjects.length) why.push(`같은 선사에서 배 크기(총톤수·승객, 출처 파일)가 있는 서로 다른 배 ${Math.max(shipSize.n, sizeN)}척이 수집 결과에 없음`); }
  else if (refK) { subjects = refSubjects(na); if (!subjects.length) why.push(na.some((x) => x.k === "korea_deal") ? "요금 꼬리표를 통과한 한국 출발 일정이 없음" : na.some((x) => x.k === "ship_hype") ? "배 자료 파일(총톤수·길이·승객)이 있는 배의 일정이 없음" : "같은 배·같은 박수에 출발일만 다른 일정(1인 2만 원 이상 차이)이 없음"); }
  else if (cheap) { subjects = cheapGroups(P, Math.max(cheap.n, size)); if (!subjects.length) why.push(`같은 지역 일정 ${Math.max(cheap.n, size)}개가 없음`); }
  else if (size || budget || month) {
    const need = Math.max(size, budget?.n || 0, month?.n || 0);
    if (!size) return { subjects: [], why: ["여러 척이 필요한 사실 칸인데 '배 N'·'N위' 장면이 없음"] };
    subjects = month ? monthGroups(P, need) : budgetGroups(P, need);
    if (month && budget) subjects = subjects.filter((s) => budgetGroups(s.items, need).length);
    if (!subjects.length) why.push(month ? `한 달(또는 붙은 두 달) 안 출발 ${need}개가 없음` : `1박 가격 ±20% 안 배 ${need}척이 없음`);
  } else subjects = P.map((p) => ({ items: [p] }));
  const has = (k) => na.some((x) => x.k === k);
  if (has("faq")) subjects = subjects.flatMap((s) => QUESTIONS.filter((q) => q.ok(s.items[0])).map((q) => ({ ...s, question: q })));
  const test = { schedule: (s) => s.items.every((p) => p.c.route?.length && p.fare.amount && p.c.depart_date),
    fare_nights: (s) => s.items.every((p) => p.fare.amount && p.n),
    itinerary_ports: (s, n) => s.items.every((p) => p.ports >= n),
    price_drop: (s) => !!s.items[0].drop,
    price_history: (s, n) => (s.items[0].c.price_history?.days_recorded || 0) >= n,
    compare_budget: () => true, month_departures: () => true, faq: (s) => !!s.question, cheap_departures: () => true, ship_size: () => true, cheapest_per_day: () => true,
    ship_hype: (s) => !!s.items[0].sd, korea_deal: (s) => !!s.items[0].c.korea_departure, same_ship_dates: (s, n) => s.items.length >= n };
  const before = subjects.length;
  for (const { k, n } of na) { if (!test[k]) { why.push(`모르는 사실 칸: ${k}`); return { subjects: [], why }; } subjects = subjects.filter((s) => test[k](s, n)); }
  if (before && !subjects.length) why.push(`사실 칸 ${f.needs.join(", ")} 을 모두 채운 후보가 없음`);
  if (has("cheapest_per_day")) subjects.sort((a, b) => pn(a.items[0]) - pn(b.items[0]));
  // 요금 꼬리표 조건(gate 3번)을 못 넘는 일정이 든 주제는 렌더 전에 뺀다
  const nf = subjects.length; const badF = new Set(subjects.flatMap((s) => s.items.filter((q) => !q.fareOk).map((q) => q.fareWhy.split(",")[0])));
  subjects = subjects.filter((s) => s.items.every((q) => q.fareOk));
  if (nf && !subjects.length) why.push(...badF);
  // 이미 다룬 일정은 주인공으로 쓰지 않음(묶음은 같은 묶음만 막음)
  const n0 = subjects.length;
  if (!flag("--allow-used")) subjects = subjects.filter((s) => (s.items.length === 1 ? !used.has(s.items[0].key) : !ledger.some((e) => e.date >= addDays(TODAY, -REUSE_DAYS) && e.format === f.id && [...(e.ships || [])].sort().join("+") === s.items.map((x) => x.key).sort().join("+"))));
  if (n0 && !subjects.length) why.push("쓸 만한 후보를 이미 30일 안에 다뤘음");
  return { subjects, why };
}

// ── 3일 연속 막기: 바로 앞 2편이 같은 값이면 오늘은 그 값을 막는다 ──
function blocked() {
  const last2 = ledger.slice(-2), out = {};
  for (const k of ["format", "line", "region"]) out[k] = last2.length === 2 && last2[0][k] && last2[0][k] === last2[1][k] ? last2[0][k] : null;
  return out;
}

// ── 장면 만들기(장면 종류마다 하나) ──
// ctx: { f, s(주제), lead, ev(근거 모음), facts, extraSrc, needShipLine(배·날짜 장면이 따로 없나) }
const BROLL = [["sea-travel-ship.mp4", "ship-night-sea.mp4"], ["deck-aerial-wake.mp4", "ship-night-calm.mp4"], ["sunset-sea.mp4", "wake-blue.mp4"], ["deck-view-sea.mp4", "sea-travel-ship.mp4"]];
const B = {
  hook(ctx, line) {
    const own = hookKind(line), h = B.hookPick(ctx, line), hk = h._kind || own, its = ctx.s.items || []; delete h._kind;
    const q = hk === "month" || hk === "cheap" ? its[0] : hk === "budget" ? its[Math.floor(its.length / 2)] : hk === "size" || hk === "gap" || hk === "ports" ? null : ctx.lead;
    if (q && /원|US\$|달러/.test(String(h.num || "")) && !q.fare.tax_included && ![].concat(h.num_sub || []).some((x) => /세금 별도/.test(x)))
      h.num_sub = [...[].concat(h.num_sub || []), "세금 별도"]; // 대장 12-14: 세금 별도 선사는 훅 숫자 아래 작게
    if (ctx.afterHook) { const a = ctx.afterHook; delete ctx.afterHook; return [h, a]; } // 12-19 훅 다음 '하룻밤 값' 장면
    return h;
  },
  // 훅 고르기(2026-12-14 대표 "후킹할 거 진행", 대장 전달): 포맷 본래 훅 + 다른 첫 문장 후보를 만들고
  // 점수(숫자 크기·의외성·손실 회피·비교 충격, 각 0~3)로 1등을 쓴다. 근거(ev)·사실(facts)은 1등 것만 남겨 gate 4-1 이 그대로 본다.
  // 후보와 점수는 video.hook_pick 에 남아 manifest·장부로 간다(훅 유형별 성과 쌓기)
  hookPick(ctx, line) {
    const own = hookKind(line), its = ctx.s.items || [], p = ctx.lead;
    const won = (t) => Number(String(t).replace(/[^\d]/g, "")) * (/만/.test(t) ? 1e4 : 1); // "약 11만 원" → 110000
    const lv = (x, steps) => steps.filter((t) => x >= t).length; // 계단 점수 0~3
    const cands = [];
    const tryMake = (kind, fn, score) => {
      const sub = { ...ctx, ev: [], facts: [] };
      try { const h = fn(sub); if (h) cands.push({ kind, h, ev: sub.ev, facts: sub.facts, score: score(h) }); } catch { /* 근거 없는 후보는 버림 */ }
    };
    const pdScore = (q) => ({ size: lv(q.perDay.claim, [1e5, 3e5, 1e6]), surprise: q.perDay.claim <= 1e5 ? 3 : q.perDay.claim <= 1.3e5 ? 2 : q.perDay.claim <= 1.8e5 ? 1 : 0, loss: 0, compare: 0 });
    const dropScore = (q) => ({ size: lv(q.dropKrw.claim, [1e5, 3e5, 1e6]), surprise: 1, loss: 3, compare: lv(q.drop.diff / q.drop.from, [0.05, 0.1, 0.2]) });
    if (own === "month" || own === "cheap") {
      const N = its.length, tail = own === "month" ? `${ctx.s.label} 크루즈 TOP${N}예요.` : `${ctx.s.label} 싼 순서 ${KO_N[N]} 곳이에요.`;
      const ratio = own === "cheap" ? its[1].fare.amount / its[0].fare.amount - 1 : 0;
      tryMake(own, (c) => B.hook0(c, line), (h) => own === "month" ? pdScore(its[0]) : { size: lv(its[0].fare.amount * its[0].fxb.rate, [3e5, 1e6, 3e6]), surprise: its[0].fare.amount * its[0].fxb.rate <= 1e6 ? 2 : 1, loss: 0, compare: lv(ratio, [0.05, 0.15, 0.3]) });
      // 1박 값 차이(같은 묶음 1위와 끝 순위): 모르고 고르면 그만큼 더 냄
      const hi = [...its].sort((a, b) => pn(b) - pn(a))[0], lo = [...its].sort((a, b) => pn(a) - pn(b))[0], gap = krwWords(pn(hi) - pn(lo));
      if (gap.claim >= 2e4) tryMake("gap", (c) => {
        c.ev.push({ kind: "비교 충격", claim: `1박 값 약 ${gap.text} 차이`, fact: its.map((q) => `${q.c.ship} ${q.c.depart_date} ${q.n}박 1인 ${usd(q.fare.amount)}(1박 약 ${q.perDay.text})`).join(", "), compare: { target: `${hi.c.ship} ${hi.c.depart_date}`, amount: hi.fare.amount, currency: "USD", src: hi.src.id },
          calc: { usd: [lo.fare.amount, hi.fare.amount], rate: lo.fxb.rate, divide_by: [lo.n, hi.n], claim_krw: gap.claim }, src: [lo.src.id, hi.src.id, ctx.fx.id] });
        c.facts.push({ id: "f-gap", label: `1박 값 차이(${lo.c.ship} · ${hi.c.ship}, 1인 요금 ÷ 박수 × 1달러 ${lo.fxb.rate}원)`, text: `1박 약 ${gap.text} 차이`, value: gap.claim, src: lo.src.id });
        const base = B.hook0({ ...c, ev: [], facts: [] }, line); // 화면 틀(제목·알림 줄)은 본래 훅 것
        return { ...base, num: gap.text, num_badge: "1박 차이", num_arrow: undefined, num_sub: [`${lo.c.ship} · ${hi.c.ship}`, `1달러 ${comma(lo.fxb.rate)}원 · ${dot(lo.fxb.date)} 기준`], say: `1박 값이 최대 약 ${gap.text} 차이 나요. ${tail}` };
      }, () => ({ size: lv(gap.claim, [1e5, 3e5, 1e6]), surprise: 1, loss: 2, compare: lv((pn(hi) - pn(lo)) / pn(lo), [0.15, 0.3, 0.5]) }));
      // 값이 내린 배가 있으면(손실 회피)
      const dq = its.find((q) => q.drop);
      if (dq) tryMake("drop", (c) => { const h = B.hook0({ ...c, lead: dq }, "가격 내림"), o = B.hook0({ ...c, ev: [], facts: [] }, line); return { ...h, alert: o.alert, num_title: o.num_title, say: `${dq.c.ship}, 1인 약 ${dq.dropKrw.text} 내렸어요. ${tail}` }; }, () => dropScore(dq));
    } else if (["drop", "best", "wow"].includes(own)) {
      tryMake(own, (c) => B.hook0(c, line), () => (own === "drop" || (own === "best" && p.drop) ? dropScore(p) : pdScore(p)));
      if (p.drop && own === "wow") tryMake("drop", (c) => B.hook0(c, "가격 내림"), () => dropScore(p));
      if (own !== "best") tryMake("best", (c) => B.hook0({ ...c, lead: { ...p, drop: null } }, "가장 센 숫자"), () => pdScore(p));
      tryMake("deal", (c) => B.hook0(c, "1인 가격"), () => ({ size: lv(p.total, [3e5, 1e6, 3e6]), surprise: p.total <= 5e5 ? 3 : p.total <= 1e6 ? 2 : 1, loss: 0, compare: 0 })); // 2026-12-16 공통 규칙(레퍼런스 릴스)
      if (p.calls.length >= 5) tryMake("ports", (c) => B.hook0(c, "항구 N곳"), () => ({ size: 0, surprise: lv(p.calls.length, [5, 7, 9]), loss: 0, compare: 0 }));
    }
    if (!cands.length || cands[0].kind !== own) { // 다른 포맷(꿀팁·크기·묶음 등)이나 본래 훅이 근거가 없으면 예전대로
      const h = B.hook0(ctx, line); ctx.hookPick = { chosen: own, candidates: [{ kind: own, say: h.say, total: null }] }; return h;
    }
    const tot = (c) => Object.values(c.score).reduce((a, b) => a + b, 0);
    const best = cands.reduce((a, c) => (tot(c) > tot(a) ? c : a), cands[0]); // 같으면 본래 훅(맨 앞)
    ctx.ev.push(...best.ev); ctx.facts.push(...best.facts);
    const mine = cands.find((c) => c.kind === own); // 본래 훅의 사실 줄은 뒤 장면이 쓰기도 해서 같이 남김(사실이니 해 없음)
    if (mine && mine !== best) for (const f of mine.facts) if (!ctx.facts.some((x) => x.id === f.id)) ctx.facts.push(f);
    ctx.hookPick = { chosen: best.kind, own, candidates: cands.map((c) => ({ kind: c.kind, say: c.h.say, num: c.h.num, score: c.score, total: tot(c) })) };
    return { ...best.h, _kind: best.kind };
  },
  hook0(ctx, line) {
    const { lead: p } = ctx, hk = hookKind(line);
    const base = { use: "hook", alert: { kind: ctx.alertKind, line: p.c.ship, sub: `${p.y}.${p.m}.${p.d} ${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발` }, clip: "deck-horizon.mp4", dur: 3.4 };
    const perDayEv = (q) => ctx.ev.push({ kind: "숫자 충격", claim: `하루로 치면 약 ${q.perDay.text}`, calc: { usd: q.fare.amount, rate: q.fxb.rate, divide_by: q.n, claim_krw: q.perDay.claim }, src: [q.src.id, ctx.fx.id], note: `US$${q.fare.amount} × ${q.fxb.rate}원 ÷ ${q.n}박` });
    const fxSub = (q) => `1달러 ${comma(q.fxb.rate)}원 · ${dot(q.fxb.date)} 기준`;
    if (hk === "drop" || (hk === "best" && p.drop)) {
      const d = p.drop; if (!d) throw new Error("가격이 내린 근거 없음");
      ctx.ev.push({ kind: "가격 기록", claim: `${md(d.from_date)}보다 1인 약 ${p.dropKrw.text} 내렸어요`, record_since: d.since,
        price_history: [{ date: d.from_date, amount: d.from, src: p.src.id }, { date: d.latest_date, amount: d.latest, src: p.src.id }],
        calc: { usd: d.diff, rate: p.fxb.rate, divide_by: 1, claim_krw: p.dropKrw.claim }, src: [p.src.id, ctx.fx.id], file: p.c.price_history?.file, note: `${cabinLabeled({ cabin: d.cabin }) ? d.cabin : "방 등급 미표기"} ${p.fare.occupancy} 1인. US$${d.diff} × ${p.fxb.rate}원(${p.fxb.date})` });
      ctx.facts.push({ id: "f-drop", label: `${md(d.from_date)}보다(${cabinLabeled({ cabin: d.cabin }) ? d.cabin : "방 등급 미표기"})`, text: `US$${d.diff} 내림(${usd(d.from)} → ${comma(d.latest)})`, value: d.diff, src: p.src.id });
      ctx.facts.push({ id: `f-drop-krw-${p.k}`, label: `${md(d.from_date)}보다 내린 폭(1달러 ${p.fxb.rate}원)`, text: `1인 약 ${p.dropKrw.text} 내림`, value: p.dropKrw.claim, src: p.src.id });
      // 가격 기록에서 지금이 가장 쌀 때만 '역대 최저'(12-16 대표 허용). 수집기가 history 나 lowest 를 주면 쓴다
      const rec = Array.isArray(d.history) && d.history.length >= 2 ? d.latest <= Math.min(...d.history.map((h) => h.amount)) : d.lowest === true && d.from > d.latest;
      if (rec) ctx.ev.push({ kind: "역대 최저", claim: "기록상 가장 싼 값", record_since: d.since, price_history: (Array.isArray(d.history) && d.history.length >= 2 ? d.history.map((h) => ({ date: h.date, amount: h.amount, src: p.src.id })) : [{ date: d.from_date, amount: d.from, src: p.src.id }, { date: d.latest_date, amount: d.latest, src: p.src.id }]), src: p.src.id, file: p.c.price_history?.file });
      return { ...base, num_title: `${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발 ${p.n}박 크루즈`, num: p.dropKrw.text, num_arrow: "down", num_badge: rec ? "역대 최저" : "내렸어요", num_sub: [`${usd(d.from)} → ${comma(d.latest)}`, `${md(d.from_date)} → ${md(d.latest_date)}, 1인 기준`],
        say: `1인 약 ${p.dropKrw.text} 내렸어요. ${ctx.where(p)} ${p.n}박 크루즈예요.` };
    }
    if (hk === "best") { perDayEv(p); return { ...base, num_title: `${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발 ${p.n}박 크루즈`, num: p.perDay.text, num_badge: "하루에", num_sub: [`1인 ${usd(p.fare.amount)} ÷ ${p.n}박`, fxSub(p)], say: `하루 약 ${p.perDay.text}꼴이에요. ${ctx.where(p)} ${p.n}박 크루즈예요.` }; }
    if (hk === "budget") {
      const its = ctx.s.items, mid = its[Math.floor(its.length / 2)];
      perDayEv(mid);
      return { ...base, alert: { ...base.alert, line: `배 ${its.length}척 비교`, sub: `1박 약 ${krwWords(pn(its[0])).text.replace(" 원", "")}~${krwWords(pn(its.at(-1))).text}` }, num_title: `같은 돈, 다른 배 ${its.length}척`, num: mid.perDay.text, num_badge: "1박에", num_sub: [`${mid.c.ship} 1인 ${usd(mid.fare.amount)} ÷ ${mid.n}박`, fxSub(mid)],
        say: `1박 약 ${mid.perDay.text} 안팎인 배 ${KO_N[its.length]} 척이에요.` }; // 12-14: 245자 → 240자 안
    }
    if (hk === "month") {
      const lo = ctx.s.items[0], N = ctx.s.items.length; perDayEv(lo);
      return { ...base, alert: { ...base.alert, line: `${ctx.s.label} TOP${N}`, sub: "1박 값 낮은 순" }, num_title: `${ctx.s.label} 크루즈 TOP${N}`, num: lo.perDay.text, num_badge: "1박 최저", num_sub: [`${lo.c.ship} 1인 ${usd(lo.fare.amount)} ÷ ${lo.n}박`, fxSub(lo)],
        say: `1박 최저 약 ${lo.perDay.text}, ${ctx.s.label} 크루즈 TOP${N}예요.` };
    }
    if (hk === "cheap") {
      const lo = ctx.s.items[0], N = ctx.s.items.length;
      ctx.ev.push({ kind: "비교 충격", claim: `${ctx.s.label} 싼 순 1위 1인 ${usd(lo.fare.amount)}부터`, fact: ctx.s.items.map((q, k) => `${k + 1}위 ${q.c.ship} ${q.c.depart_date} ${q.n}박 1인 ${usd(q.fare.amount)}부터(${q.taxWord})`).join(", "), compare: { target: `2위 ${ctx.s.items[1].c.ship} ${ctx.s.items[1].c.depart_date}`, amount: ctx.s.items[1].fare.amount, currency: "USD", src: ctx.s.items[1].src.id }, src: ctx.s.items.map((q) => q.src.id) });
      return { ...base, alert: { ...base.alert, line: `${ctx.s.label} 싼 순 TOP${N}`, sub: "1인 요금 낮은 순" }, num_title: `${ctx.s.label} 싼 순 TOP${N}`, num: usd(lo.fare.amount), num_badge: "1위", num_sub: [`1위 ${lo.c.ship} · ${lo.n}박`],
        say: `${comma(lo.fare.amount)}달러부터, ${ctx.s.label} 싼 순서 ${KO_N[N]} 곳이에요.` }; // 말은 TOP3 대신 우리말(읽는 시간 대비 글자 수)
    }
    if (hk === "wow") { // 놀라운 숫자 하나: 모은 일정 중 1박 값이 가장 낮은 것
      perDayEv(p); ctx.facts.push({ id: "f-pd-lead", label: `${p.c.ship} ${p.c.depart_date} 1박 값(1인 요금 ÷ ${p.n}박 × 1달러 ${p.fxb.rate}원)`, text: `1박 약 ${p.perDay.text}`, value: p.perDay.claim, src: p.src.id });
      return { ...base, num_title: `${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발 ${p.n}박 크루즈`, num: `1박 ${p.perDay.text.replace(/^약 /, "")}?`, num_badge: "하루에", num_sub: [fxSub(p)],
        say: `하루 약 ${p.perDay.text}, ${p.c.ship} ${p.n}박 요금을 박수로 나눈 값이에요.` };
    }
    if (hk === "size") {
      const its = ctx.s.items, big = its[0], sm = its.at(-1);
      ctx.ev.push({ kind: "비교 충격", claim: `배 크기 ${comma(big.sd.gross_tonnage)}톤 대 ${comma(sm.sd.gross_tonnage)}톤`, fact: its.map((q) => `${q.c.ship} 배 크기 ${comma(q.sd.gross_tonnage)}톤 · 길이 ${q.sd.length_m}m`).join(", "), compare: { target: `${sm.c.ship} 배 크기`, amount: sm.sd.gross_tonnage, src: shipSrcId(ctx, sm) }, src: its.map((q) => shipSrcId(ctx, q)) });
      return { ...base, alert: { ...base.alert, line: `배 ${its.length}척 크기`, sub: "배 크기 · 길이" }, num_title: `${big.c.ship} 배 크기`, num: `${comma(big.sd.gross_tonnage)}톤`, num_sub: [`길이 ${big.sd.length_m}m`],
        say: `${comma(big.sd.gross_tonnage)}톤, ${big.c.ship}의 배 크기예요.` };
    }
    if (hk === "ports") {
      if (!p.calls.length) throw new Error("들르는 항구 없음");
      // 12-19 대표 "대본을 더 재밌고 와닿게, 자랑과 후킹" + "16박에 900달러 미친 가격": 1인 1박 원화 10만 원 미만이거나 값이 내렸으면 감탄 훅,
      //   바로 다음 장면에 하룻밤 값(1인 요금 ÷ 박수 × 환율)을 터뜨린다(B.hook 이 [훅, 하룻밤] 두 장면으로 펼침)
      if (p.perDay.claim < 1e5 || p.drop) {
        const per = p.fare.amount * p.fxb.rate / p.n, band = Math.floor(per / 1e4);
        ctx.ev.push({ kind: "감탄", claim: `${p.n}박에 ${comma(p.fare.amount)}달러, 미친 가격`, calc: { usd: p.fare.amount, rate: p.fxb.rate, divide_by: p.n, claim_krw: Math.round(per), per_night_krw: Math.round(per) }, dropped: !!p.drop, src: [p.src.id, ctx.fx.id] });
        ctx.ev.push({ kind: "반전", claim: `항구 ${p.calls.length}곳 · ${p.n}박`, fact: `${p.c.ship} ${p.c.depart_date} 일정표의 들르는 항구 ${p.calls.length}곳: ${p.calls.join(", ")}`, src: p.src.id });
        ctx.facts.push({ id: "f-pernight", label: `하룻밤 값(1인 ${usd(p.fare.amount)} ÷ ${p.n}박 × 1달러 ${comma(p.fxb.rate)}원)`, text: `하룻밤 약 ${krwWords(per).text}(${band}만 원대)`, value: Math.round(per), src: ctx.fx.id });
        ctx.afterHook = { use: "v3", src: p.src.id, enter: ["stamp", "rise"], broll: BROLL[2], say: `하룻밤 ${band}만 원대예요.`,
          chunks: [{ label: "하룻밤", big: `[${band}만 원대]`, max: 150, sub: [`1인 ${usd(p.fare.amount)} ÷ ${p.n}박`, fxSub(p)] }] };
        return { ...base, num_title: `${p.n}박에`, num: `${comma(p.fare.amount)}달러`, num_badge: "미친 가격", num_sub: [`${p.c.ship} · ${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발`, p.taxWord],
          say: `${p.n}박에 ${comma(p.fare.amount)}달러? 미친 가격이에요.` };
      }
      ctx.ev.push({ kind: "반전", claim: `항구 ${p.calls.length}곳 · ${p.n}박`, fact: `${p.c.ship} ${p.c.depart_date} 일정표의 들르는 항구 ${p.calls.length}곳: ${p.calls.join(", ")}`, src: p.src.id });
      return { ...base, num_title: `${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발 ${p.n}박`, num: `${p.calls.length}곳`, num_badge: "항구", num_sub: [p.calls.slice(0, 3).join(" · ") + (p.calls.length > 3 ? " …" : ""), `${p.n}박 · ${p.c.ship}`],
        say: `항구 ${p.calls.length}곳에 들르는 ${p.n}박 크루즈예요. ${p.m}월 ${p.d}일에 떠나요.` };
    }
    // 2026-12-16 레퍼런스 릴스(레퍼런스_릴스_2026-12-16.md): 큰 글씨 두 줄(출발지·배) + '1인 약 OO만 원?!'. 금액은 이 일정의 확인된 1인 시작 요금 × 환율
    if (hk === "deal") {
      ctx.ev.push({ kind: "숫자 충격", claim: `1인 약 ${p.total / 1e4}만 원`, calc: { usd: p.fare.amount, rate: p.fxb.rate, divide_by: 1, claim_krw: p.total }, src: [p.src.id, ctx.fx.id], note: `US${p.fare.amount} × ${p.fxb.rate}원` });
      // 12-16 대표 "최저가와 같은 후킹": 이 일정의 가장 싼 방 '…부터' 값이면 '최저가' 배지(근거: 최저 요금)
      const low = p.fare.price_kind === "from";
      if (low) ctx.ev.push({ kind: "최저 요금", claim: `최저가 1인 ${usd(p.fare.amount)}부터`, amount: p.fare.amount, price_kind: "from", src: p.src.id, note: "이 일정의 가장 싼 방 시작 요금" });
      return { ...base, num_title: `${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발 ${p.c.ship}`, num: `약 ${p.total / 1e4}만 원?!`, num_badge: low ? "최저가" : "1인", num_sub: [`1인 ${usd(p.fare.amount)}부터 · ${p.n}박`, fxSub(p)],
        say: `${low ? "최저가 " : ""}1인 약 ${p.total / 1e4}만 원, ${p.c.ship} ${p.n}박이에요.` };
    }
    // 같은 배·같은 박수, 출발일만 다른 일정 사이의 1인 요금 차이(우리가 모은 가격으로만)
    if (hk === "dategap") {
      const its = ctx.s.items, lo = [...its].sort((a, b) => a.fare.amount - b.fare.amount)[0], hi = [...its].sort((a, b) => b.fare.amount - a.fare.amount)[0];
      const gap = krwWords((hi.fare.amount - lo.fare.amount) * lo.fxb.rate);
      ctx.ev.push({ kind: "비교 충격", claim: `날짜만 바꿔도 1인 약 ${gap.text} 차이`, fact: its.map((q) => `${q.c.ship} ${q.c.depart_date} ${q.n}박 1인 ${usd(q.fare.amount)}부터`).join(", "),
        compare: { target: `${hi.c.ship} ${hi.c.depart_date}`, amount: hi.fare.amount, currency: "USD", src: hi.src.id }, calc: { usd: [lo.fare.amount, hi.fare.amount], rate: lo.fxb.rate, claim_krw: gap.claim }, src: [lo.src.id, hi.src.id, ctx.fx.id] });
      ctx.facts.push({ id: "f-dategap", label: `같은 배·같은 ${lo.n}박, 출발일만 다름(1인 요금 차이 × 1달러 ${lo.fxb.rate}원)`, text: `1인 약 ${gap.text} 차이`, value: gap.claim, src: lo.src.id });
      return { ...base, alert: { ...base.alert, line: `${lo.c.ship} 날짜 비교`, sub: `${lo.n}박 · 출발일 ${its.length}개` }, num_title: `${lo.c.ship} 날짜만 바꾸면`, num: `약 ${gap.text}?!`, num_badge: "1인 차이",
        num_sub: [`${usd(lo.fare.amount)} ~ ${usd(hi.fare.amount)} · ${lo.n}박`, fxSub(lo)], say: `1인 약 ${gap.text} 차이, 같은 ${lo.c.ship} ${lo.n}박인데 날짜만 달라요.` };
    }
    if (hk === "question") {
      const q = ctx.s.question;
      if (q.calc) perDayEv(p); else ctx.ev.push({ kind: "반전", claim: q.title, fact: q.fact(p), src: p.src.id });
      return { ...base, num_title: q.title, num: q.num(p), num_badge: "질문", num_sub: [p.c.ship, `${p.y}.${p.m}.${p.d} ${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발`], say: q.hook(p) };
    }
    throw new Error(`훅 종류를 모름: ${line}`);
  },
  shipdate(ctx) {
    const p = ctx.lead;
    return { use: "v3", src: p.src.id, enter: ["stamp", "rise"], broll: BROLL[0], say: `배는 ${p.c.ship}, ${p.y}년 ${p.m}월 ${p.d}일에 떠나요.`,
      chunks: [{ label: "어떤 배?", big: p.c.ship.replace(/ /, "\n"), max: 120, ...(p.c.ship_facts?.passengers && ctx.shipSrc ? { sub: `승객 ${comma(p.c.ship_facts.passengers)}명` } : {}) },
        { label: "언제 떠나요?", big: `${p.y}.${p.m}.${p.d}`, max: 110, sub: `${p.c.embark_port} 출발 · ${p.n}박` }] };
  },
  route(ctx, line) {
    const p = ctx.lead, timed = /시각/.test(line);
    const pre = ctx.needShipLine ? (ctx.hookKind === "ports" ? `배는 ${ieyo(p.c.ship)}. ` : `${p.c.ship}, ${p.m}월 ${p.d}일 출발이에요. `) : "";
    if (!p.calls.length) return { use: "v3", src: p.src.id, enter: ["stamp"], broll: BROLL[1], say: `${pre}항구에 들르지 않고 바다 위를 도는 일정이에요.`, chunks: [{ label: "어디 들러요?", big: "바다 위 일정", max: 130 }] };
    let say, stops;
    if (timed) {
      const it = itineraryOf(p.c);
      if (!it) throw new Error("항구 도착 시각(일정표)이 수집 상태에 없음");
      const at = (port) => it.find((x) => x.port === port && x.arrive);
      const first = p.calls.find((x) => at(x));
      if (!first) throw new Error("들르는 항구의 도착 시각이 없음");
      const rest = p.calls.filter((x) => x !== first);
      const dep = it.find((x) => x.port === p.c.embark_port && x.depart);
      say = `${pre}${dep ? `${p.c.embark_port}에서 ${clock(dep.depart)}에 떠나요. ` : ""}${first}엔 ${clock(at(first).arrive)}에 닿아요.${rest.length ? ` 이어서 ${rest.slice(0, 3).join(", ")}${rest.length > 3 ? " 등" : ""} 순서로 들러요.` : ""}`;
      stops = p.calls.slice(0, 6).map((x) => ({ name: x, ...(at(x) ? { tag: clock(at(x).arrive) } : {}), /* 12-19: 화면은 한국어 시각만 */ ...(p.c.korea_ports?.includes(x) ? { hi: true } : {}) }));
      ctx.facts.push({ id: "f-arrive", label: `${first} 도착`, text: `${at(first).date} ${clock(at(first).arrive)}`, src: p.src.id });
      // 12-19 대장: 대사·화면에 쓰는 시각은 모두 사실(facts)로 남긴다(출발 시각·항구마다 도착 시각) — facts 에 없는 값은 쓰지 않는다
      if (dep) ctx.facts.push({ id: "f-depart", label: `${p.c.embark_port} 출발`, text: `${dep.date || p.c.depart_date} ${clock(dep.depart)}`, src: p.src.id });
      for (const x of p.calls.slice(0, 6)) if (x !== first && at(x)) ctx.facts.push({ id: `f-arrive-${x}`, label: `${x} 도착`, text: `${at(x).date} ${clock(at(x).arrive)}`, src: p.src.id });
      // 12-19 대장 "같은 카드가 컷만 바뀌고 반복 → 줄마다 다른 볼거리": 항구마다 한 장면(그 항구 사진 전체 화면 + 항구 이름 크게).
      //   사진은 make.mjs 가 place{ko,en} 로 위키미디어에서 찾는다(kit/portphoto.mjs). 말·화면의 날짜·시각은 모두 일정표 값이고 사실(facts)로 남긴다
      if (p.calls.length >= 2) {
        const md = (iso) => { const [, mm, dd] = String(iso).split("-").map(Number); return `${mm}월 ${dd}일`; };
        const shown = p.calls.slice(0, ctx.portMax ?? 3), more = p.calls.length - shown.length, ord = ["첫", "두 번째", "세 번째"];
        // 일정표 항구 이름이 영어 그대로인 칸(예: "San Diego")은 같은 순서의 칸으로 맞춘다(바다 위·출발 항구 뺀 도착 칸 순서)
        const stopsIt = it.filter((y) => y.arrive && y.port !== p.c.embark_port);
        const rowOf = (x, k) => it.find((y) => y.port === x && y.date) || (stopsIt[k] && /^[A-Za-z]/.test(stopsIt[k].port) ? stopsIt[k] : null);
        const portScs = shown.map((x, k) => {
          const a = rowOf(x, k), arr = a?.arrive ? a : null, last = k === shown.length - 1;
          const day = a?.date ? md(a.date) : "", tm = arr ? clock(arr.arrive) : "";
          if (a?.date && (!arr || a.port !== x)) ctx.facts.push({ id: `f-call-${x}`, label: `${x} ${arr ? "도착" : "들르는 날"}`, text: `${a.date}${arr ? ` ${clock(arr.arrive)}` : ""}`, src: p.src.id });
          // 12-19 대표 "자랑": 나라 이름을 붙여 그림이 그려지게("멕시코 카보산루카스 찍고, 코스타리카 푼타레나스, 콜롬비아 카르타헤나까지 가요"). 나라는 지리 상식(PORT_COUNTRY), 앞 항구와 같으면 생략
          const ctry = PORT_COUNTRY[x] && PORT_COUNTRY[x] !== PORT_COUNTRY[shown[k - 1]] ? `${PORT_COUNTRY[x]} ` : "";
          const say = k === 0 ? `${ctry}${x} 찍고요.` : !last ? `${ctry}${x} 들르고요.` : more > 0 ? `${ctry}${x}까지, 모두 ${p.calls.length}곳 들러요.` : `${ctry}${x}까지 가요.`; // 12-19: 쉼표로 끝난 조각은 목소리가 말을 지어내서("찍고 요금해요") 줄마다 끝맺음
          return { use: "v3", src: p.src.id, enter: ["stamp"], broll: BROLL[1], say, place: { ko: x, en: a?.port_en || it.find((y) => y.port === x)?.port_en || null },
            chunks: [{ label: PORT_COUNTRY[x] || `${ord[k]} 항구`, big: x, max: 130, ...(day ? { sub: `${day}${tm ? ` ${tm}` : ""} 도착` } : {}) }] };
        });
        // 출발 장면(그 항구 사진): "9월 25일, 시애틀에서 떠나서" — 시각은 화면에만
        const depRow = it.find((y) => y.port === p.c.embark_port && y.depart);
        const departSc = { use: "v3", src: p.src.id, enter: ["stamp"], broll: BROLL[0], say: `${pre}${p.m}월 ${p.d}일, ${p.c.embark_port.replace(/\s*\(.*\)/, "")}에서 떠나요.`,
          place: { ko: p.c.embark_port, en: depRow?.port_en || it[0]?.port_en || null },
          chunks: [{ label: "출발", big: p.c.embark_port.replace(/\s*\(.*\)/, ""), max: 130, sub: `${p.m}월 ${p.d}일${depRow ? ` ${clock(depRow.depart)}` : ""} 출발` }] };
        return [departSc, ...portScs];
      }
    } else {
      const list = p.calls.length <= 3 ? p.calls.join(", ") : `${p.calls.slice(0, 2).join(", ")} 등`;
      say = pre + (p.calls.length === 1 ? `${p.calls[0]}에 들러요.${p.c.sea_days ? ` 바다 위에서 ${p.c.sea_days}일을 보내요.` : ""}` : `${list}에 들러요. 항구는 모두 ${p.calls.length}곳이에요.`);
      stops = p.calls.slice(0, 6).map((x) => ({ name: x, ...(p.c.korea_ports?.includes(x) ? { hi: true, tag: "한국" } : {}) }));
    }
    return { use: "v3", src: p.src.id, enter: ["stamp"], broll: BROLL[1], say, chunks: [{ label: "어디 들러요?", big: `항구 [${p.calls.length}곳]`, max: 130 }], route: { stops } };
  },
  price(ctx, line) {
    const p = ctx.lead, showDrop = p.drop && (/내린 폭/.test(line) || ctx.hookKind === "drop");
    // 12-19 대표 '값 공개(펀치라인)': 자랑 다음에 값을 터뜨린다. 원화·하루 값은 화면에(말은 짧게)
    let say = showDrop ? `방값만 1인 ${comma(p.fare.amount)}달러, 하루로 치면 약 ${ieyo(p.perDay.text)}.` : `방값만 1인 ${comma(p.fare.amount)}달러, ${p.fare.tax_included ? "세금까지 포함이에요" : "세금은 따로예요"}.`;
    if (p.tip) say += ` 선상팁은 하루 ${p.tip}달러씩 따로 내요.`;
    return { use: "v3", src: p.src.id, enter: ["stamp", "rise"], broll: BROLL[2], say,
      chunks: [{ label: "얼마예요?", big: usd(p.fare.amount), wheel: true, max: 150, sub: `1인부터 · ${p.taxWord}` },
        showDrop ? { big: `하루 약 ${p.perDay.text}`, mark: true, max: 96, sub: [`원화로 약 ${p.total / 1e4}만 원`, `1달러 ${comma(p.fxb.rate)}원 · ${dot(p.fxb.date)} 기준`] }
          : { big: `원화로 약 ${p.total / 1e4}만 원`, mark: true, max: 96, sub: [`1달러 ${comma(p.fxb.rate)}원 · ${dot(p.fxb.date)} 기준`] }] };
  },
  access(ctx) {
    const p = ctx.lead;
    if (p.c.korea_departure) return { use: "v3", src: p.src.id, enter: ["slide"], broll: BROLL[3], say: `비행기 없이 ${p.c.embark_port}에서 바로 타요. ${back(p.c)}`,
      chunks: [{ label: "어떻게 가요?", big: `${p.c.embark_port}에서 바로`, max: 110, sub: "비행기 없이" }] };
    if (!p.accessOk) throw new Error("가는 길(인천 직항 여부) 출처가 없음");
    const a = p.c.access, s = ACCESS_SRC[a.direct_src](p.c); ctx.extraSrc.push(s);
    ctx.facts.push({ id: "f-access", label: `인천 → ${a.gateway_city}`, text: a.direct_from_icn ? "직항 있음" : "직항 없음(경유)", src: s.id });
    const td = a.time_diff_text === "시차 없음" ? "시차는 없어요." : `시간은 ${a.time_diff_text.replace("늦음", "늦어요").replace("빠름", "빨라요")}.`;
    return { use: "v3", src: s.id, enter: ["slide"], broll: BROLL[3],
      say: `${a.gateway_city}까지는 인천에서 ${a.direct_from_icn ? "직항이 있어요" : "직항이 없어 갈아타요"}. ${td}`,
      chunks: [{ label: "어떻게 가요?", big: `인천 → ${a.gateway_city}`, max: 110, sub: a.direct_from_icn ? "직항 있음" : "직항 없음(경유)" }] };
  },
  item(ctx, line) {
    const its = ctx.s.items, rank = /위$/.test(line), i = +line.match(/\d/)[0], q = its[i - 1];
    if (!q) throw new Error(`${line}: 묶음에 ${i}번째 배가 없음`);
    const head = rank ? `${i}위는` : i === 1 ? "먼저" : i === its.length ? "끝으로" : "다음은"; // 12-14: 첫째·둘째 대신(기계적 순서), 대본도 짧게
    const showFx = !ctx.fxShown; ctx.fxShown = true; // 환율 줄은 처음 나오는 칸에만
    if (!ctx.facts.some((x) => x.id === `f-pd-${q.k}`)) ctx.facts.push({ id: `f-pd-${q.k}`, label: `${q.c.ship} ${q.c.depart_date} 1박 값(1인 요금 ÷ ${q.n}박 × 1달러 ${q.fxb.rate}원)`, text: `1박 약 ${q.perDay.text}`, value: q.perDay.claim, src: q.src.id });
    return { use: "v3", src: q.src.id, enter: ["stamp", "rise"], broll: BROLL[i % 4],
      say: `${head} ${q.c.ship}, ${q.m}월 ${q.d}일에 떠나요. ${q.n}박에 한 명 ${comma(q.fare.amount)}달러부터예요.`,
      chunks: [{ label: rank ? `${i}위` : `배 ${i}`, big: q.c.ship.replace(/ /, "\n"), max: 120, sub: `${q.m}.${q.d} ${q.c.embark_port.replace(/\s*\(.*\)/, "")} 출발 · ${q.n}박` }, // 괄호 뺌(12-16: 로마(치비타베키아) 16자로 프레임 줄 검사 보류)
        { big: `1박 약 ${q.perDay.text}`, mark: true, max: 96, sub: [`1인 ${usd(q.fare.amount)}부터 · ${q.taxWord}`, ...(showFx ? [`1달러 ${comma(q.fxb.rate)}원 · ${dot(q.fxb.date)} 기준`] : [])] }] };
  },
  // 크기 N: 배 한 척의 승객·총톤수 + 가장 큰 배 대비 막대
  size(ctx, line) {
    const its = ctx.s.items, i = +line.match(/\d/)[0], q = its[i - 1];
    if (!q) throw new Error(`${line}: 묶음에 ${i}번째 배가 없음`);
    const sd = q.sd, max = Math.max(...its.map((x) => x.sd.gross_tonnage)), yr = shipYear(q), pax = ctx.s.sameLine && sd.passengers; // 승객 수는 같은 선사 묶음에서만
    const sid = shipSrcId(ctx, q); // 크기 숫자의 출처는 배 자료 파일(일정 페이지 아님)
    ctx.facts.push({ id: `f-size-${q.k}`, label: `${q.c.ship} 배 크기·길이${pax ? "·승객" : ""}${yr ? "·첫 운항" : ""}`, text: [`${comma(sd.gross_tonnage)}톤`, `${sd.length_m}m`, pax ? `${comma(sd.passengers)}명` : "", yr ? `${yr}년` : ""].filter(Boolean).join(" · "), value: sd.gross_tonnage, src: sid });
    const second = pax ? `길이는 ${sd.length_m}미터이고, 승객 ${comma(sd.passengers)}명이 타요.` : yr ? `길이는 ${sd.length_m}미터, ${yr}년에 처음 운항했어요.` : `길이는 ${sd.length_m}미터예요.`;
    return { use: "v3", src: sid, enter: ["stamp", "rise"], broll: BROLL[i % 4],
      say: `${i === 1 ? "가장 큰 배는" : i === its.length ? "끝으로" : "다음은"} ${q.c.ship}, 배 크기 ${comma(sd.gross_tonnage)}톤이에요. ${second}`,
      chunks: [{ label: q.c.ship, big: `${comma(sd.gross_tonnage)}톤`, max: 150, sub: [[`길이 ${sd.length_m}m`, pax ? `승객 ${comma(sd.passengers)}명` : "", yr ? `첫 운항 ${yr}` : ""].filter(Boolean).join(" · ")], bar: +(sd.gross_tonnage / max).toFixed(3) }] };
  },
  criteria(ctx) {
    const its = ctx.s.items, dup = new Set(its.map((x) => x.c.ship)).size < its.length;
    const nm = (q) => (dup ? `${q.m}월 ${q.d}일` : q.c.ship);
    const most = [...its].sort((a, b) => b.calls.length - a.calls.length)[0], short = [...its].sort((a, b) => a.n - b.n || a.won - b.won)[0], cheap = its[0];
    const b = short !== most ? short : cheap !== most ? cheap : its.at(-1);
    const say = `항구를 많이 보려면 ${nm(most)}, ${b === short ? "짧게 타려면" : "값을 아끼려면"} ${ieyo(nm(b))}.`;
    return { use: "v3", src: most.src.id, enter: ["slide"], broll: BROLL[3], say,
      chunks: [{ label: "어떻게 골라요?", big: `항구 ${most.calls.length}곳`, max: 110, sub: `${nm(most)} · ${most.n}박` }, { big: b === short ? `${b.n}박` : `1박 약 ${b.perDay.text}`, mark: true, max: 96, sub: [nm(b)] }] };
  },
  answer(ctx) {
    const p = ctx.lead, q = ctx.s.question;
    return { use: "v3", src: p.src.id, enter: ["stamp", "rise"], broll: BROLL[2], say: q.answer(p), chunks: [{ label: "답", big: q.big(p), max: 110, sub: q.calc ? [`${p.c.ship} · ${p.n}박`, `1달러 ${comma(p.fxb.rate)}원 · ${dot(p.fxb.date)} 기준`] : `${p.c.ship} · ${p.n}박` }] };
  },
  example(ctx) {
    const p = ctx.lead;
    const list = p.calls.length <= 3 ? p.calls.join(", ") : `${p.calls.slice(0, 2).join(", ")} 등`;
    let say = `예를 들면 ${p.c.ship}, ${p.m}월 ${p.d}일 ${p.c.embark_port}에서 떠나는 ${p.n}박이에요.${p.calls.length ? ` ${list}에 들러요.` : ""} 1인 ${comma(p.fare.amount)}달러부터, ${ieyo(p.taxWord)}.`;
    if (p.tip) say += ` 선상팁은 하루 ${p.tip}달러예요.`;
    return { use: "v3", src: p.src.id, enter: ["stamp", "rise"], broll: BROLL[0], say,
      chunks: [{ label: "실제 일정", big: p.c.ship.replace(/ /, "\n"), max: 120, sub: `${p.y}.${p.m}.${p.d} ${p.c.embark_port} 출발 · ${p.n}박` }, { big: usd(p.fare.amount), wheel: true, max: 150, sub: `1인부터 · ${p.taxWord}` }] };
  },
  // 2026-12-16 레퍼런스 포맷 장면 ─ 배 숫자 N: 배 자료 파일(data/ship-*.json, 선사 공식)의 숫자 하나씩. 비유는 우리 자료로 계산되는 것만(승객 몇 명당 승무원 1명)
  shipnum(ctx, line) {
    const p = ctx.lead, sd = p.sd || sdOf(p), i = +line.match(/\d/)[0], ship = p.c.ship;
    if (!sd) throw new Error(`${ship}: 배 자료 파일이 없음`);
    const sid = shipSrcId(ctx, p), paxWord = /MSC/.test(`${p.c.line} ${ship}`) ? "최대 승객" : "승객", ratio = sd.crew && sd.passengers ? Math.round(sd.passengers / sd.crew) : 0;
    const N = [
      sd.gross_tonnage && sd.length_m && { id: "f-sn-size", label: `${ship} 배 크기·길이`, text: `${comma(sd.gross_tonnage)}톤 · ${sd.length_m}m`, value: sd.gross_tonnage,
        say: `배 크기 ${comma(sd.gross_tonnage)}톤, 길이는 ${sd.length_m}미터예요.`, ch: { label: "얼마나 커요?", big: `${comma(sd.gross_tonnage)}톤`, sub: `길이 ${sd.length_m}m` } },
      sd.passengers && { id: "f-sn-pax", label: `${ship} ${paxWord}`, text: `${comma(sd.passengers)}명`, value: sd.passengers,
        say: `${paxWord} ${comma(sd.passengers)}명이 함께 타는 배예요.`, ch: { label: "몇 명 타요?", big: `${comma(sd.passengers)}명`, sub: paxWord } },
      ratio >= 1 && { id: "f-sn-crew", label: `${ship} 승무원(${paxWord} ÷ 승무원)`, text: `${comma(sd.crew)}명 · ${paxWord} 약 ${ratio}명당 1명`, value: sd.crew,
        say: `승무원은 ${comma(sd.crew)}명, 승객 약 ${ratio}명에 한 명꼴이에요.`, ch: { label: "승무원은?", big: `${comma(sd.crew)}명`, sub: `승객 약 ${ratio}명당 1명` } },
    ].filter(Boolean);
    const x = N[i - 1]; if (!x) throw new Error(`${line}: ${ship} 배 숫자 ${i}번째가 자료에 없음`);
    ctx.facts.push({ id: x.id, label: x.label, text: x.text, value: x.value, src: sid });
    return { use: "v3", src: sid, enter: [["stamp", "rise", "slide"][(i - 1) % 3]], broll: BROLL[i % 4], say: x.say, chunks: [{ ...x.ch, max: 150 }] };
  },
  // 누구에게 한 단어 + 그 까닭이 되는 이 일정의 사실 하나
  who(ctx) {
    const p = ctx.lead, w = whoOf(p);
    ctx.facts.push({ id: "f-who", label: `누구에게(${w.word})`, text: w.why, src: p.src.id });
    return { use: "v3", src: p.src.id, enter: ["stamp", "rise"], broll: BROLL[3], say: w.say, chunks: [{ label: "누구에게?", big: w.word, max: 130, sub: w.why }] };
  },
  // 증거 표: 같은 배·같은 박수의 출발일별 1인 요금(우리가 모은 공식 가격) + 가장 낮은 줄에 빨간 동그라미
  evidence(ctx) {
    const its = [...ctx.s.items].sort((a, b) => a.c.depart_date.localeCompare(b.c.depart_date)), lo = [...its].sort((a, b) => a.fare.amount - b.fare.amount)[0];
    for (const q of its) if (!ctx.facts.some((x) => x.id === `f-krw-${q.k}`)) ctx.facts.push({ id: `f-krw-${q.k}`, label: `${q.c.ship} ${q.c.depart_date} 원화(1달러 ${comma(q.fxb.rate)}원)`, text: `1인 약 ${q.total / 1e4}만 원`, value: q.total / 1e4, src: ctx.fx.id });
    return { use: "v3", src: lo.src.id, enter: ["rise"], broll: BROLL[2], say: `${lo.m}월 ${lo.d}일 출발이 1인 ${comma(lo.fare.amount)}달러로 가장 낮아요.`,
      chunks: [{ label: `${lo.c.ship} · ${lo.n}박`, big: "출발일별 1인 요금", max: 80 }], table: { head: ["출발", "1인", "원화(약)"], rows: its.map((q) => [`${q.m}.${q.d}`, usd(q.fare.amount), `${q.total / 1e4}만 원`]), hi: its.indexOf(lo), hiCol: 1 } };
  },
  allimi(ctx) {
    const p = ctx.lead;
    // 레퍼런스 포맷은 끝 장면을 행동 한 줄로(설명은 캡션·일정 페이지로)
    if (/^ref-/.test(ctx.f.id)) return { use: "allimi", src: p.src.id, broll: ["deck-view-sea.mp4", "sunset-sea.mp4"], dur: 4.2, say: "일정 정리는 댓글에 '크루즈'라고 남겨 주세요." };
    return { use: "allimi", src: p.src.id, broll: ["deck-view-sea.mp4", "sunset-sea.mp4"], dur: 1.7, say: `${p.y}년 ${p.m}월 ${p.d}일 ${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발, 1인 ${comma(p.fare.amount)}달러부터예요.` }; // 12-19 대표 틀 4) 끝 — 카드 대사는 날짜·출발지·값 요약(대장: 장면마다 구체적 사실): 카드는 끝 안내 목소리(card.last_say "일정 전부는 댓글에 '크루즈'!") 동안 보임 // 12-19 대장: "~하고 싶은 분" 같은 데이터에 없는 일반 문구는 안 씀
  },
};

// ── 꿀팁 포맷(사양 kind "tip", 2026-12-10) ──
// 사실은 data/tips(kit/formats.mjs loadTipItems)의 공식 출처 칸만 쓴다. 사실 칸이 모자라면 그 포맷은 건너뛴다(일반론으로 채우지 않음)
const num2 = (x) => (Number.isInteger(+x) ? comma(+x) : String(+(+x).toFixed(2)));
const money = (x) => `${num2(x)}달러`;
const srcLines = () => []; // v4(2026-12-12 대장 결정 5): 장면마다 출처를 붙이지 않는다. 끝 카드 한 줄(allimi.foot)·설명란·정리본에만
const gwa = (w) => { const ch = String(w).trim().at(-1).charCodeAt(0) - 0xac00; return ch >= 0 && ch < 11172 && ch % 28 ? "과" : "와"; };
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")}${gwa(xs.at(-2))} ${xs.at(-1)}`);
const eun = (w) => `${w}${hasBatchim(w) ? "은" : "는"}`;
const iga = (w) => `${w}${hasBatchim(w) ? "이" : "가"}`;
const KO_N = ["", "한", "두", "세", "네", "다섯"];
const KOREA_PORTS = /^(부산|인천|제주|속초|여수|포항|동해|울산)$/; // 한국 여권으로 입국 준비가 필요 없는 곳
const CUR = { USD: ["달러", "US$"], CAD: ["캐나다 달러", "CA$"], GBP: ["파운드", "£"], EUR: ["유로", "€"], AUD: ["호주 달러", "A$"], JPY: ["엔", "¥"] };
const curWord = (e) => CUR[e.currency]?.[0] || e.currency, curSym = (e) => CUR[e.currency]?.[1] || `${e.currency} `;
const sameLine = (line, p) => !!line && `${p.c.line} ${p.c.ship} ${p.line}`.toLowerCase().includes(String(line).toLowerCase());
// 요금이 없어도 되는 일정 모양(꿀팁의 '실제 일정 예시')
function lite(c, k) {
  const ends = new Set([c.embark_port, c.disembark_port]);
  return { c, k, ...ymd(c.depart_date), n: c.nights, calls: [...new Set(c.route.filter((x) => !ends.has(x)))], line: lineOf(c), region: regionOf(c), key: `${c.ship}|${c.depart_date}`,
    src: { ...mainSource({ ...c, fare: { basis: c.fare?.basis || `${c.ship} ${c.depart_date} ${c.nights}박 일정` } }, k) } };
}
// ── 경고형·질문형(2026-12-12 대장, 화면 v4) ──
// 경고형: 숫자 사실 하나를 '하면 안 되는 것' 한 줄로. 사실에 없는 숫자(한도+1 같은)는 만들지 않는다 — 숫자는 아래 줄의 사실 값만
const WARN = {
  embarkation: (t) => (t.label === "짐 부치기 마감" ? "짐 부치기 마감 넘기기" : null),
  luggage: (t) => (t.unit === "개" ? "가방 한도 넘게 싸기" : null),
  dress_code: (t) => (t.value > 0 ? "정장 빼고 짐 싸기" : null),
  age: (t) => (t.unit === "세" ? `${num2(t.value)}세 안 됐는데 술 시키기` : null),
  wine: () => "와인 한도 넘게 들고 타기",
  drink_package: (t) => (t.unit === "잔" ? "패키지 잔 수 넘게 시키기" : null),
};
// 질문형: 숫자 사실 하나를 묻는 말로. 첫 화면 큰 글자는 '몇 개?'처럼 묻는 말, 답은 둘째 장면
const QA = {
  drink_package: (t, L) => (t.unit === "잔" ? { t1: `${L} 음료 패키지`, num: "무제한?", ask: `${L} 음료 패키지, 술은 무제한일까요?`, short: "술은 무제한?" } : null),
  luggage: (t, L) => (t.unit === "개" ? { t1: `${L} 가방 한 사람`, num: "몇 개?", ask: `${L} 가방은 한 사람 몇 개까지 될까요?`, short: "가방은 몇 개?" } : null),
  dress_code: (t, L) => ({ t1: `${L} 정장 입는 밤`, num: "몇 번?", ask: `${L} 정장 입는 밤은 몇 번일까요?`, short: "정장의 밤은?" }),
  age: (t, L) => (t.unit === "세" ? { t1: `${L} 술은`, num: "몇 살부터?", ask: `${L}에서 술은 몇 살부터 마실 수 있을까요?`, short: "술은 몇 살부터?" } : null),
  wine: (t, L) => ({ t1: `${L} 와인 들고 타기`, num: "몇 병?", ask: `${L}에 와인은 몇 병까지 들고 탈 수 있을까요?`, short: "와인은 몇 병?" }),
  outlet: (t, L) => ({ t1: `${L} 방 콘센트`, num: "몇 V?", ask: `${L} 방 콘센트는 몇 볼트일까요?`, short: "콘센트는?" }),
};
const ORD = ["", "첫째", "둘째", "셋째", "넷째", "다섯째"];
// 숫자 비중이 큰 포맷(순위·싼 순)은 1.08배: 2026-12-12 cheap-top3 클라우드 렌더가 말 속도 5.24자/초로 보류됨
const SPEED_OF = (f) => ((f.scenes || []).filter((x) => /^[1-5]위$|^배 [1-5]$/.test(x)).length >= 3 ? 1.08 : 1);
// 레이아웃 변형(대장 12-12, 유튜브 반복 콘텐츠 정책): 같은 포맷을 최근 30일에 몇 번 썼는지로 a(가운데)·b(왼쪽)·c(흰 카드)를 돌린다
const layoutFor = (fid) => "abc"[ledger.filter((e) => e.format === fid && e.date >= addDays(TODAY, -30)).length % 3];
const TB = {
  hook(ctx, line) {
    const s = ctx.s, hk = hookKind(line), p = s.items[0];
    const base = { use: "hook", clip: "deck-horizon.mp4", dur: 3.4 };
    const alert = (l, sub) => ({ kind: ctx.alertKind, line: l, sub });
    // 대장 12-10: 꿀팁 훅의 첫 숫자는 '요금에 안 들어 있는데 내야 하는 돈'의 총액을 원화로(1인, 둘이면). 환율·기준일은 화면에
    const fxb = ctx.fxb, won = (usd) => krwWords(usd * fxb.rate), fxSub = `1달러 ${comma(fxb.rate)}원 · ${dot(fxb.date)} 기준`;
    const krwEv = (usd, w, claim, src) => ctx.ev.push({ kind: "숫자 충격", claim, calc: { usd, rate: fxb.rate, divide_by: 1, claim_krw: w.claim }, src: [...[].concat(src), ctx.fx.id], note: `US$${num2(usd)} × ${fxb.rate}원(${fxb.date})` });
    const totalHook = (items, n, src, who) => { // items: [{amount}] 를 n박, 1인·2인
      const t1 = +items.reduce((a, c) => a + c.amount * n, 0).toFixed(2), t2 = +(t1 * 2).toFixed(2), w1 = won(t1), w2 = won(t2);
      ctx.ev.push({ kind: "숫자 충격", claim: `${who} ${n}박 1인 US$${num2(t1)}`, calc: { op: "sumprod", terms: items.map((c) => [c.amount, n]), claim: t1, unit: "USD" }, src });
      ctx.ev.push({ kind: "숫자 충격", claim: `${who} ${n}박 2인 US$${num2(t2)}`, calc: { op: "sumprod", terms: items.map((c) => [c.amount, n * 2]), claim: t2, unit: "USD" }, src });
      krwEv(t1, w1, `${who} ${n}박 1인 약 ${w1.text}`, src); krwEv(t2, w2, `${who} ${n}박 2인 약 ${w2.text}`, src);
      ctx.fxUsed = true;
      // 화면·목소리에 나온 계산 숫자는 기획표 사실로도 남긴다(make 최종 검사: 화면 숫자가 data 에 있어야 함)
      ctx.facts.push({ id: `f-krw1-${ctx.facts.length}`, label: `${who} ${n}박 1인(1달러 ${comma(fxb.rate)}원, ${fxb.date})`, text: `US$${num2(t1)} · 약 ${w1.text}`, value: w1.claim / 1e4, src: [].concat(src)[0] },
        { id: `f-krw2-${ctx.facts.length}`, label: `${who} ${n}박 둘이면`, text: `US$${num2(t2)} · 약 ${w2.text}`, value: w2.claim / 1e4, src: [].concat(src)[0] });
      ctx.pair = { t1, t2, w1, w2, n, items, src: [].concat(src)[0] };
      return { t1, t2, w1, w2 };
    };
    if (hk === "cost") {
      const c = s.costs[0]; if (!p) throw new Error("예로 들 일정 없음");
      const labels = s.costs.map((x) => x.label), T = totalHook(s.costs, p.n, [...s.costs.map((x) => x.src.id), p.src.id], `${s.line_ko} ${labels.join("+")}`);
      return { ...base, alert: alert(`${s.line_ko} ${p.n}박`, "1인 기준"), num_title: `${s.line_ko} ${p.n}박 추가 경비` /* 12-16 대표: '숨은 비용' 같은 불리한 말 금지(kit/videogate/rules.json) */, num: `약 ${T.w1.text}`, num_badge: "1인 따로", num_sub: [labels.join(" + "), fxSub],
        say: `약 ${T.w1.text}, ${s.line_ko} ${p.n}박이면 ${andList(labels)}만 한 사람 이만큼 따로 내요.` };
      const tot = +(c.amount * p.n).toFixed(2);
      ctx.ev.push({ kind: "숫자 충격", claim: `${s.line_ko} ${p.n}박이면 ${c.label} 1인 US$${num2(tot)}`, calc: { op: "sumprod", terms: [[c.amount, p.n]], claim: tot, unit: "USD" }, src: [c.src.id, p.src.id], note: `US$${num2(c.amount)} × ${p.n}박(${c.basis})` });
      return { ...base, alert: alert(`${s.line_ko} ${p.n}박`, `${c.label} · 1인 기준`), num_title: `${s.line_ko} ${p.n}박, ${c.label}만`, num: `US$${num2(tot)}`, num_badge: "따로 내요", num_sub: [`하루 US$${num2(c.amount)} × ${p.n}박`, ...srcLines(c)],
        say: `${money(tot)}, ${s.line_ko} ${p.n}박이면 ${c.label}만 이만큼 따로 내요. 한 명이 하루 ${money(c.amount)}씩이에요.` };
    }
    if (hk === "compare") {
      const g = s.groups[0], hi = [...g.rows].sort((a, b) => b.amount - a.amount)[0], lo = [...g.rows].sort((a, b) => a.amount - b.amount)[0], gap = +(hi.amount - lo.amount).toFixed(2);
      if (!(gap > 0)) throw new Error(`${g.label}: 선사 사이 차이가 없음`);
      ctx.ev.push({ kind: "반전", claim: `${g.label} 하루 ${hi.line_ko} US$${num2(hi.amount)} · ${lo.line_ko} US$${num2(lo.amount)}`, fact: g.rows.map((r) => `${r.line_ko} ${g.label} 1인 1박 US$${num2(r.amount)}(${r.basis})`).join(", "), src: g.rows.map((r) => r.src.id) });
      // '선사별 합계 N박' 장면이 있으면 훅도 N박 합계 차이로(하루 1달러보다 7박 7달러가 셈)
      const N = +((ctx.f.scenes.find((x) => sceneKind(x) === "compare_total") || "").match(/(\d+)박/) || [])[1] || 0;
      const NN = N || 7, gapN = +(gap * NN).toFixed(2), bigGap = gapN * fxb.rate >= 2e4 || gapN / (hi.amount * NN) >= 0.1;
      if (!bigGap) {
        const T = totalHook([hi], NN, [hi.src.id], `${hi.line_ko} ${g.label}`);
        return { ...base, alert: alert(`${g.label} 선사 ${g.rows.length}곳`, `1인 · ${NN}박 기준`), num_title: `${NN}박이면 ${g.label}만`, num: `약 ${T.w1.text}`, num_badge: `${hi.line_ko} 1인`, num_sub: [`US$${num2(hi.amount)} × ${NN}박`, fxSub],
          say: `약 ${T.w1.text}, ${NN}박이면 ${hi.line_ko} ${g.label}만 한 사람 이만큼 따로 내요.` };
      }
      if (N) {
        const gT = +(gap * N).toFixed(2);
        ctx.ev.push({ kind: "숫자 충격", claim: `${N}박이면 ${g.label} 차이 US$${num2(gT)}`, calc: { op: "sumprod", terms: [[hi.amount, N], [lo.amount, -N]], claim: gT, unit: "USD" }, src: [hi.src.id, lo.src.id] });
        return { ...base, alert: alert(`${g.label} 선사 ${g.rows.length}곳`, `1인 · ${N}박 기준`), num_title: `${g.label}, 선사마다 다른 값`, num: `US$${num2(gT)}`, num_badge: `${N}박 차이`, num_sub: [`하루 ${hi.line_ko} US$${num2(hi.amount)} · ${lo.line_ko} US$${num2(lo.amount)}`, "1인 기준"],
          say: `${money(gT)}, ${N}박이면 ${g.label}만 선사에 따라 이만큼 달라져요. 한 사람 기준이에요.` };
      }
      return { ...base, alert: alert(`${g.label} 선사 ${g.rows.length}곳`, "1인 하루 기준"), num_title: `${g.label}, 선사마다 다른 값`, num: `US$${num2(gap)}`, num_badge: "하루 차이", num_sub: [`${hi.line_ko} US$${num2(hi.amount)} · ${lo.line_ko} US$${num2(lo.amount)}`, "1인 1박 기준"],
        say: `${money(gap)}, ${g.label}만 봐도 선사에 따라 하루 이만큼 차이 나요.` };
    }
    if (hk === "entry") {
      if (!p) throw new Error("예로 들 일정 없음");
      const es = s.entries, allUsd = es.every((e) => e.currency === "USD"), tot = allUsd ? +es.reduce((a, e) => a + e.amount, 0).toFixed(2) : 0;
      if (tot > 0) {
        ctx.ev.push({ kind: "숫자 충격", claim: `${p.c.ship} 일정 입국 준비 1인 US$${num2(tot)}`, calc: { op: "sumprod", terms: es.map((e) => [e.amount, 1]), claim: tot, unit: "USD" }, src: es.map((e) => e.src.id), note: es.map((e) => `${e.country} ${e.need} US$${num2(e.amount)}`).join(" + ") });
        return { ...base, alert: alert(`${p.c.ship} · ${p.n}박`, "한국 여권 · 1인 기준"), num_title: `${p.c.ship} 일정, 입국 준비`, num: `US$${num2(tot)}`, num_badge: "미리 내요", num_sub: [es.map((e) => e.need).join(" + "), `${p.y}.${p.m}.${p.d} ${p.c.embark_port} 출발`],
          say: `${money(tot)}, ${p.c.ship} 일정에 한국 여권으로 미리 내는 돈이에요.` };
      }
      ctx.ev.push({ kind: "반전", claim: `${p.c.ship} 일정 기항국 ${es.length}곳`, fact: es.map((e) => `${e.country}: ${e.need}(${e.basis})`).join(", "), src: es.map((e) => e.src.id) });
      return { ...base, alert: alert(`${p.c.ship} · ${p.n}박`, "한국 여권 기준"), num_title: `${p.c.ship} 일정, 입국 준비`, num: `${es.length}개 나라`, num_badge: "들러요", num_sub: [es.map((e) => e.country).join(" · "), `${p.y}.${p.m}.${p.d} ${p.c.embark_port} 출발`],
        say: `${es.length}개 나라, ${p.c.ship} 일정에서 한국 여권으로 들르는 곳이에요.` };
    }
    if (hk === "warn") {
      const N = s.checks.length;
      ctx.ev.push({ kind: "반전", claim: s.checks.map((c) => WARN[c.id](c)).join(" · "), fact: s.checks.map((c) => c.say).join(" "), src: s.checks.map((c) => c.src.id) });
      return { ...base, alert: alert(`${s.line_ko} 타기 전`, `${s.nights}박 기준`), num_title: `${s.line_ko} 타기 전 절대 하면 안 되는`, num: `${KO_N[N]} 가지`, num_sub: [`${s.line_ko} ${s.nights}박 일정 기준`],
        say: `${KO_N[N]} 가지, ${s.line_ko} 타기 전에 절대 하면 안 되는 것만 골랐어요.` };
    }
    if (hk === "qa") {
      const c = s.checks[0], q = QA[c.id](c, s.line_ko);
      ctx.ev.push({ kind: "반전", claim: q.ask, fact: c.say, src: c.src.id });
      return { ...base, alert: alert(`${s.line_ko} 질문`, `${s.nights}박 기준`), num_title: q.t1, num: q.num, num_sub: [`${s.line_ko} ${s.nights}박 일정 기준`], say: q.ask };
    }
    if (hk === "check") {
      const c = s.checks[0];
      if (s.tipCost) {
        const NN = s.nights || 7, t = s.tipCost, T = totalHook([t], NN, [t.src.id], `${s.line_ko} ${t.label}`);
        ctx.ev.push({ kind: "반전", claim: `${c.label} ${num2(c.value)}${c.unit}`, fact: c.say, src: c.src.id });
        return { ...base, alert: alert(`${s.line_ko} 탑승 전`, `${t.label} ${NN}박 · 1인 기준`), num_title: `${s.line_ko} 탑승 전 ${s.checks.length}가지`, num: `약 ${T.w1.text}`, num_badge: `${NN}박 ${t.label}`, num_sub: [`US$${num2(t.amount)} × ${NN}박`, fxSub],
          say: `약 ${T.w1.text}, ${s.line_ko} ${NN}박이면 ${t.label}만 한 사람 이만큼 따로 내요.` };
      }
      ctx.ev.push({ kind: "반전", claim: `${c.label} ${num2(c.value)}${c.unit}`, fact: c.say, src: c.src.id });
      return { ...base, alert: alert(`${s.line_ko} 탑승 전`, `숫자 ${KO_N[s.checks.length]} 가지`), num_title: `${s.line_ko} 탑승 전 ${s.checks.length}가지`, num: `${num2(c.value)}${c.unit}`, num_badge: c.label, num_sub: srcLines(c),
        say: `${num2(c.value)}${c.unit}, ${s.line_ko} 배를 타기 전에 알아 둘 숫자예요. ${KO_N[s.checks.length]} 가지만 볼게요.` };
    }
    throw new Error(`꿀팁 훅 종류를 모름: ${line}`);
  },
  cost(ctx, line) {
    const i = +line.match(/\d/)[0], c = ctx.s.costs[i - 1], p = ctx.s.items[0];
    if (!c) throw new Error(`${line}: ${i}번째 비용 칸이 없음`);
    const tot = p ? +(c.amount * p.n).toFixed(2) : null;
    if (p) ctx.facts.push({ id: `f-cost-${c.id}`, label: `${c.label} ${p.n}박(1인)`, text: `US$${num2(tot)}`, value: tot, src: c.src.id });
    return { use: "v3", src: c.src.id, enter: ["stamp", "rise"], broll: BROLL[i % 4],
      say: `${eun(c.label)} 하루 ${money(c.amount)}예요.${p ? ` ${p.n}박이면 ${money(tot)}예요.` : ""}`,
      // 노란 작은 표지(.lb)는 줄바꿈이 안 돼 판 너비를 넘을 수 있다 → 4글자 넘는 이름은 아래 설명 줄로(frames box 검사)
      chunks: [{ ...(c.label.replace(/\s/g, "").length <= 4 ? { label: c.label } : {}), big: `하루 US$${num2(c.amount)}`, max: 110, sub: c.label.replace(/\s/g, "").length <= 4 ? ["1인 1박 기준", ...srcLines(c)] : [c.label, "1인 1박 기준"] }, ...(p ? [{ big: `${p.n}박 US$${num2(tot)}`, mark: true, max: 96, sub: [`1인 · ${p.n}박 기준`] }] : [])] };
  },
  compare(ctx, line) {
    const i = +line.match(/\d/)[0], g = ctx.s.groups[i - 1];
    if (!g) throw new Error(`${line}: ${i}번째 비교 항목이 없음`);
    const r = g.rows, hi = [...r].sort((a, b) => b.amount - a.amount)[0], lo = [...r].sort((a, b) => a.amount - b.amount)[0];
    const pairs = []; for (let k = 0; k < r.length; k += 2) pairs.push(r.slice(k, k + 2));
    const gap = +(hi.amount - lo.amount).toFixed(2);
    const say = pairs.map((pr, k) => `${k ? eun(pr[0].line_ko) : `${eun(g.label)} 하루 ${pr[0].line_ko}`} ${money(pr[0].amount)}${pr[1] ? `, ${pr[1].line_ko} ${money(pr[1].amount)}` : ""}예요.`).join(" ") + (gap > 0 ? ` ${eun(lo.line_ko)} ${hi.line_ko}보다 하루 ${money(gap)} 덜 들어요.` : "") /* 12-16 대표: '비싸요' 대신 덜 드는 쪽으로 */;
    return { use: "v3", src: hi.src.id, enter: ["stamp"], broll: BROLL[(i + 1) % 4], say,
      chunks: [{ label: `${g.label} · 1인 하루`, big: `차이 US$${num2(+(hi.amount - lo.amount).toFixed(2))}`, max: 110 }],
      route: { plain: true, stops: r.map((x) => ({ name: x.line_ko, tag: `US$${num2(x.amount)}`, ...(x === hi ? { hi: true } : {}) })) } };
  },
  entry(ctx, line) {
    const i = +line.match(/\d/)[0], e = ctx.s.entries[i - 1];
    if (!e) throw new Error(`${line}: ${i}번째 나라가 없음`);
    const say = e.amount > 0 ? `${eun(e.country)} ${iga(e.need)} 있어야 해요. 비용은 ${num2(e.amount)}${curWord(e)}이고 ${e.apply_name}에서 신청해요.`
      : `${eun(e.country)} ${ieyo(e.need)}. 돈은 안 들어요.${/없이/.test(e.apply_name) ? "" : ` ${e.apply_name}에서 신청해요.`}`;
    return { use: "v3", src: e.src.id, enter: ["stamp", "rise"], broll: BROLL[i % 4], say,
      chunks: [{ label: e.country, big: e.need, max: 120, sub: [e.amount > 0 ? `1인 ${curSym(e)}${num2(e.amount)}` : "비용 없음", e.by || e.apply_url || e.apply_name].filter(Boolean) }] };
  },
  // 경고 N: 하면 안 되는 것 한 줄 + 그 근거 사실(정보수집이 쓴 문장 그대로)
  warn(ctx, line) {
    const i = +line.match(/\d/)[0], c = ctx.s.checks[i - 1];
    if (!c) throw new Error(`${line}: ${i}번째 사실이 없음`);
    const dont = WARN[c.id](c), N = ctx.s.checks.length;
    // 첫째·둘째·셋째 줄세우기는 lint S2(기계적 순서)에 걸린다 → 먼저 / …도 / 끝으로 …도
    const head = i === 1 ? `먼저 ${eun(dont)}` : i === N ? `끝으로 ${dont}도` : `${dont}도`;
    return { use: "v3", src: c.src.id, enter: ["stamp", "rise"], broll: BROLL[i % 4], say: `${head} 안 돼요. ${c.say}`,
      chunks: [{ label: `절대 ${i}`, big: dont.replace(/ (?=\S+$)/, "\n"), max: 110, sub: [`${c.label} ${c.pre || ""}${num2(c.value)}${c.unit}`] }] };
  },
  // 답 1(훅 질문의 답) / 질문 N(묻고 바로 답)
  qa(ctx, line) {
    const i = +line.match(/\d/)[0], c = ctx.s.checks[i - 1];
    if (!c) throw new Error(`${line}: ${i}번째 사실이 없음`);
    const q = QA[c.id](c, ctx.s.line_ko);
    return { use: "v3", src: c.src.id, enter: ["stamp", "rise"], broll: BROLL[i % 4], say: i === 1 ? c.say : `${q.ask} ${c.say}`,
      chunks: [{ label: i === 1 ? "답" : q.short, big: `${c.pre || ""}${num2(c.value)}${c.unit}`, max: 150, sub: [c.label] }] };
  },
  // 표 한 장: 선사 × 항목(1인 하루) 한 장에. 금액만 강조색
  table(ctx) {
    const g = ctx.s.groups, rows = g[0].rows.map((r, k) => [r.line_ko, ...g.map((x) => `US$${num2(x.rows[k].amount)}`)]);
    const hi = [...g[0].rows].sort((a, b) => b.amount - a.amount)[0], lo = [...g[0].rows].sort((a, b) => a.amount - b.amount)[0];
    return { use: "v3", src: hi.src.id, enter: ["rise"], broll: BROLL[2],
      say: `한 장으로 보면, ${eun(g[0].label)} 하루 ${hi.line_ko} ${money(hi.amount)}, ${lo.line_ko} ${money(lo.amount)}예요.`,
      chunks: [{ label: "1인 하루 기준", big: `${g.map((x) => x.label).join(" · ")} 비교표`, max: 80 }], table: { head: ["선사", ...g.map((x) => x.label)], rows } };
  },
  // 훅 바로 뒤 '둘이면 합계' 장면(대장 12-10): 둘이 가면 원화 + 포맷마다 한 문장
  pair(ctx) {
    const P = ctx.pair; if (!P) throw new Error("둘이면 장면: 훅에 원화 합계가 없음");
    const s = ctx.s, fxb = ctx.fxb, fxSub = `1달러 ${comma(fxb.rate)}원 · ${dot(fxb.date)} 기준`;
    return { use: "v3", src: P.src, enter: ["stamp", "rise"], broll: BROLL[1], say: `둘이 가면 약 ${P.w2.text}이에요.`,
      chunks: [{ label: "둘이면", big: `약 ${P.w2.text}`, max: 120, sub: [`US$${num2(P.t2)} · ${P.n}박`, fxSub] }] };
  },
  check(ctx, line) {
    const i = +line.match(/\d/)[0], c = ctx.s.checks[i - 1], N = ctx.s.checks.length;
    if (!c) throw new Error(`${line}: ${i}번째 숫자 사실이 없음`);
    // 말: 몇째인지 + 항목 이름 + 정보수집이 쓴 숫자 문장(say, 있으면 say2 한 문장 더)
    return { use: "v3", src: c.src.id, enter: ["stamp", "rise"], broll: BROLL[i % 4], say: `${i === 1 ? "먼저" : i === N ? "끝으로" : "다음은"} ${ieyo(c.label)}. ${c.say}${c.say2 ? ` ${c.say2}` : ""}`,
      chunks: [{ label: c.label, big: `${num2(c.value)}${c.unit}`, max: 130, sub: c.pre ? [`${c.pre.trim()} 기준`, ...srcLines(c)] : srcLines(c) }] };
  },
  example(ctx) {
    const s = ctx.s, p = s.items[0]; if (!p) throw new Error("예로 들 일정 없음");
    const list = p.calls.length <= 3 ? p.calls.join(", ") : `${p.calls.slice(0, 2).join(", ")} 등`;
    let say = `예를 들면 ${p.c.ship}, ${p.m}월 ${p.d}일 ${p.c.embark_port}에서 떠나는 ${p.n}박이에요.`, second;
    if (s.costs) {
      const sum = +s.costs.reduce((a, c) => a + c.amount * p.n, 0).toFixed(2);
      ctx.ev.push({ kind: "숫자 충격", claim: `${p.c.ship} ${p.n}박 ${s.costs.map((c) => c.label).join("·")} 1인 US$${num2(sum)}`, calc: { op: "sumprod", terms: s.costs.map((c) => [c.amount, p.n]), claim: sum, unit: "USD" }, src: [...s.costs.map((c) => c.src.id), p.src.id] });
      ctx.facts.push({ id: "f-sum", label: `${p.c.ship} ${p.n}박 따로 내는 돈(1인)`, text: `${s.costs.map((c) => c.label).join("·")} 합계 US$${num2(sum)}`, value: sum, src: s.costs[0].src.id });
      say += ` 이 일정이면 ${KO_N[s.costs.length]} 가지만 더해도 한 명에 ${money(sum)}예요.`;
      second = { big: `합계 US$${num2(sum)}`, mark: true, max: 96, sub: [`${s.costs.map((c) => c.label).join(" + ")}`, "기준 · 1인"] }; // 대장 12-10: 더한 항목을 화면에(줄바꿈 되게 띄어 씀)
    } else {
      if (p.calls.length) say += ` ${list}에 들러요.`;
      second = { big: s.entries.map((e) => e.need).join(" + "), mark: true, max: 96, sub: [s.entries.map((e) => e.country).join(" · ")] };
    }
    return { use: "v3", src: p.src.id, enter: ["stamp", "rise"], broll: BROLL[0], say,
      chunks: [{ label: "실제 일정", big: p.c.ship.replace(/ /, "\n"), max: 120, sub: `${p.y}.${p.m}.${p.d} ${p.c.embark_port} 출발 · ${p.n}박` }, second] };
  },
  compare_total(ctx, line) {
    const N = +line.match(/(\d+)박/)[1], g = ctx.s.groups[0];
    const r = g.rows.map((x) => ({ ...x, tot: +(x.amount * N).toFixed(2) })), hi = [...r].sort((a, b) => b.tot - a.tot)[0], lo = [...r].sort((a, b) => a.tot - b.tot)[0];
    for (const x of r) ctx.ev.push({ kind: "숫자 충격", claim: `${x.line_ko} ${N}박 ${g.label} US$${num2(x.tot)}`, calc: { op: "sumprod", terms: [[x.amount, N]], claim: x.tot, unit: "USD" }, src: x.src.id });
    const say = `${N}박이면 ${g.label}만 ${eun(r[0].line_ko)} ${money(r[0].tot)}예요. ` + r.slice(1).map((x) => `${eun(x.line_ko)} ${money(x.tot)}예요.`).join(" ");
    // 둘이 가면(한 방 2인) 차이도 같이: 계산은 sumprod 로 gate 가 다시 확인
    const d1 = +(hi.tot - lo.tot).toFixed(2), d2 = +(d1 * 2).toFixed(2);
    for (const x of r) ctx.facts.push({ id: `f-tot-${x.line}`, label: `${x.line_ko} ${g.label} ${N}박(1인)`, text: `US$${num2(x.tot)}`, value: x.tot, src: x.src.id });
    ctx.ev.push({ kind: "숫자 충격", claim: `둘이 가면 ${N}박 ${g.label} 차이 US$${num2(d2)}`, calc: { op: "sumprod", terms: [[hi.amount, N * 2], [lo.amount, -N * 2]], claim: d2, unit: "USD" }, src: [hi.src.id, lo.src.id] });
    if (d1 > 0) ctx.facts.push({ id: "f-gap2", label: `둘이 가면 ${N}박 ${g.label} 차이`, text: `US$${num2(d2)}`, value: d2, src: hi.src.id });
    const say2 = d1 > 0 ? ` 둘이 가면 차이가 ${money(d2)}로 커져요.` : "";
    return { use: "v3", src: hi.src.id, enter: ["stamp"], broll: BROLL[3], say: say + say2,
      chunks: [{ label: `${g.label} · 1인 ${N}박`, big: `차이 US$${num2(+(hi.tot - lo.tot).toFixed(2))}`, max: 110 }],
      route: { plain: true, stops: r.map((x) => ({ name: x.line_ko, tag: `US$${num2(x.tot)}`, ...(x === hi ? { hi: true } : {}) })) } };
  },
  allimi(ctx) {
    const s = ctx.s, what = s.costs ? `${s.line_ko} 비용 ${s.costs.length}가지` : s.groups ? `${s.groups[0].rows.map((x) => x.line_ko).join("·")} ${s.groups.map((x) => x.label).join("·")} 비교` : s.entries ? `나라 ${s.entries.length}곳 준비물` : `숫자 ${KO_N[s.checks.length + (s.tipCost ? 1 : 0)]} 개`;
    return { use: "allimi", src: ctx.tipItems[0].src.id, broll: ["deck-view-sea.mp4", "sunset-sea.mp4"], dur: 4.2, say: `${what}, 카드에 모아 뒀어요.` };
  },
};
// 포맷 사실 칸 → 꿀팁 주제
const TIP_NEEDS = ["tip_cost", "tip_compare", "entry", "checklist", "tip_sailing", "warn", "qa"];
function tipSubjects(f, T, S) {
  const na = needArgs(f), why = [], kinds = f.scenes.map(sceneKind), cnt = (k) => kinds.filter((x) => x === k).length;
  for (const { k } of na) if (!TIP_NEEDS.includes(k)) return { subjects: [], why: [`꿀팁 포맷이 모르는 사실 칸: ${k}`] };
  const need = (k) => na.find((x) => x.k === k), needSail = !!need("tip_sailing") || kinds.includes("example");
  const costs = tipCosts(T), checks = tipChecks(T), entries = tipEntries(T);
  const lines = [...new Set([...costs, ...checks].map((t) => t.line))];
  const sailsOf = (L) => S.filter((p) => !L || sameLine(L, p)).sort((a, b) => Math.abs(a.n - 7) - Math.abs(b.n - 7) || a.c.depart_date.localeCompare(b.c.depart_date)).slice(0, 5);
  let subjects = [];
  // 꼭 있어야 하는 장면 수(끝에 "?" 가 없는 것)와 넣을 수 있는 장면 수
  const req = (k) => f.scenes.filter((x) => sceneKind(x) === k && !optionalScene(x)).length;
  if (need("tip_cost")) {
    const n = Math.max(need("tip_cost").n, req("cost") + 1), most = cnt("cost") + 1; // 훅이 첫 비용
    for (const L of lines) {
      const cs = costs.filter((t) => t.line === L).sort((a, b) => (b.id === "gratuity") - (a.id === "gratuity"));
      if (cs.length < n) { why.push(`${L}: 1박 비용 ${cs.length}개(${n}개 필요)`); continue; }
      const sails = needSail ? sailsOf(L) : [null];
      if (!sails.length) { why.push(`${L}: 예로 들 ${L} 일정이 수집 결과에 없음`); continue; }
      for (const p of sails) subjects.push({ tip: true, line: L, line_ko: cs[0].line_ko, costs: cs.slice(0, most), items: p ? [p] : [], key: `${f.id}|${L}|${p?.key || ""}` });
    }
  }
  if (need("tip_compare")) {
    // 열 수 = 그 항목의 사실이 있는 선사 수(n~3곳). 항목은 꼭 필요한 수(req)부터 넣을 수 있는 수(cnt)까지, 같은 선사들에 다 있는 것만
    const n = need("tip_compare").n, g = Math.max(1, req("compare")), gMax = Math.max(g, cnt("compare")), m = {};
    for (const c of costs) ((m[c.id] ||= {})[c.line] ||= c);
    const linesOf = (id) => Object.keys(m[id]);
    const ids = Object.keys(m).filter((id) => linesOf(id).length >= n).sort((a, b) => (b === "gratuity") - (a === "gratuity") || linesOf(b).length - linesOf(a).length);
    for (const a of ids) {
      const pick = [a]; let Ls = linesOf(a).slice(0, 3);
      for (const b of ids) if (!pick.includes(b) && pick.length < gMax) { const common = Ls.filter((L) => m[b][L]); if (common.length >= n && (common.length === Ls.length || pick.length < g)) { pick.push(b); Ls = common; } }
      if (pick.length < g) continue;
      subjects.push({ tip: true, line: null, line_ko: null, groups: pick.map((id) => ({ id, label: m[id][Ls[0]].label, rows: Ls.map((L) => m[id][L]) })), items: [], key: `${f.id}|${pick.join("+")}|${Ls.join("+")}` });
    }
    if (!subjects.length) why.push(`선사 ${n}곳 이상에 같이 있는 1박 비용 항목 ${g}개가 없음`);
  }
  if (need("entry")) {
    const n = Math.max(need("entry").n, cnt("entry"));
    // 그 일정의 항구(타는 곳·내리는 곳 포함, 한국 제외)가 모두 어느 나라 입국 사실에 들어 있어야 한다. 모르는 항구가 하나라도 있으면 그 일정은 쓰지 않음(빠진 나라를 숨기지 않기)
    const abroad = entries.filter((e) => e.country !== "한국");
    for (const p of S) {
      const ports = [...new Set(p.c.route)].filter((x) => !KOREA_PORTS.test(x) && x !== "바다 위");
      const unknown = ports.filter((x) => !abroad.some((e) => e.ports.includes(x)));
      if (unknown.length) continue;
      // 비행기로 들어가는 나라(타는 곳·내리는 곳이 그 나라)와 배로만 들르는 나라를 나눈다.
      // 배로만 들르면 need_ship·fee_ship 칸을 쓰고, 그 칸이 없는데 need 에 조건(괄호)이 붙어 있으면 그 일정은 쓰지 않는다(예: 캐나다 eTA 는 비행기로 들어갈 때만)
      const es = []; let bad = false;
      for (const x of ports) {
        const e = abroad.find((y) => y.ports.includes(x)); if (!e || es.some((y) => y.key === e.key)) continue;
        const fly = e.ports.includes(p.c.embark_port) || e.ports.includes(p.c.disembark_port);
        if (!fly && e.need_ship) es.push({ ...e, need: e.need_ship, amount: typeof e.fee_ship === "number" ? e.fee_ship : 0, apply_name: e.apply_name_ship || (e.fee_ship ? e.apply_name : "신청 없이"), by: "배로 들를 때" });
        else if (!fly && /\(/.test(e.need)) bad = true;
        else es.push({ ...e, need: e.need.replace(/\s*\(.*?\)\s*/g, ""), by: fly ? "비행기로 들어갈 때" : "" });
      }
      if (!bad && es.length >= n && es.length <= cnt("entry")) subjects.push({ tip: true, line: p.line, line_ko: null, entries: es, items: [p], key: `${f.id}|${p.key}` });
    }
    if (!subjects.length) why.push(`기항국 ${n}곳의 입국 사실이 모두 있는 일정이 없음`);
  }
  if (need("checklist")) {
    const n = Math.max(need("checklist").n, cnt("check"));
    // 대장 12-10: 탑승 마감 시각, 짐 규정 수치, 드레스코드 횟수를 먼저. 나머지는 파일 순서
    const PRI = ["embarkation", "luggage", "dress_code"], pri = (t) => (PRI.includes(t.id) ? PRI.indexOf(t.id) : 9);
    // 대장 12-10: 체크 숫자는 훅과 같은 일정 길이(7박) 기준. 일정 길이 조건이 붙은 사실은 7박에 맞는 것만, 한 항목에 하나(조건이 맞는 것 먼저)
    const NN = 7;
    const pickFit = (A) => { const m = new Map(); for (const t of A.filter((x) => fitsNights(x, NN)).sort((a, b) => !!b.days - !!a.days)) if (!m.has(t.id)) m.set(t.id, t); return [...m.values()]; };
    for (const L of lines) { const cs = pickFit(checks.filter((t) => t.line === L)).sort((a, b) => pri(a) - pri(b)); if (cs.length >= n) subjects.push({ tip: true, line: L, line_ko: cs[0].line_ko, nights: NN, checks: cs.slice(0, n), tipCost: costs.find((t) => t.line === L && t.id === "gratuity" && fitsNights(t, NN)) || null, items: [], key: `${f.id}|${L}|${cs.slice(0, n).map((x) => x.id).join("+")}` }); else why.push(`${L}: 숫자 사실 ${cs.length}개(${n}개 필요)`); }
  }
  if (need("warn") || need("qa")) {
    const mode = need("warn") ? "warn" : "qa", MAP = mode === "warn" ? WARN : QA, NN = 7;
    const n = Math.max(need(mode).n, req(mode)), most = Math.max(n, cnt(mode));
    const pickFit = (A) => { const m = new Map(); for (const t of A.filter((x) => fitsNights(x, NN)).sort((a, b) => !!b.days - !!a.days)) if (!m.has(t.id)) m.set(t.id, t); return [...m.values()]; };
    const PRI = mode === "qa" ? ["drink_package", "luggage", "dress_code", "wine", "age", "outlet"] : ["embarkation", "luggage", "dress_code", "drink_package", "wine", "age"];
    const pri = (t) => (PRI.includes(t.id) ? PRI.indexOf(t.id) : 9);
    for (const L of lines) {
      const cs = pickFit(checks.filter((t) => t.line === L)).filter((t) => MAP[t.id] && MAP[t.id](t, t.line_ko)).sort((a, b) => pri(a) - pri(b));
      if (cs.length >= n) subjects.push({ tip: true, mode, line: L, line_ko: cs[0].line_ko, nights: NN, checks: cs.slice(0, most), items: [], key: `${f.id}|${L}|${cs.slice(0, most).map((t) => t.id).join("+")}` });
      else why.push(`${L}: ${mode === "warn" ? "경고로 쓸" : "질문으로 쓸"} 숫자 사실 ${cs.length}개(${n}개 필요)`);
    }
  }
  if (!subjects.length && !why.length) why.push(`사실 칸 ${f.needs.join(", ")} 을 채운 꿀팁 자료(data/tips)가 없음`);
  const n0 = subjects.length;
  if (!flag("--allow-used")) subjects = subjects.filter((s) => !ledger.some((e) => e.date >= addDays(TODAY, -REUSE_DAYS) && e.format === f.id && (e.ships || []).includes(s.key)));
  if (n0 && !subjects.length) why.push("쓸 만한 꿀팁 주제를 이미 30일 안에 다뤘음");
  return { subjects, why };
}
function buildTip(f, s) {
  const kinds = f.scenes.map((x) => sceneKind(x)), p = s.items[0] || null;
  const tipItems = [...(s.costs || []), ...(s.groups || []).flatMap((g) => g.rows), ...(s.entries || []), ...(s.tipCost ? [s.tipCost] : []), ...(s.checks || [])];
  const fxb = (p?.c || S[0]?.c)?.krw_basis, fx = fxb && FX_SRC[fxb.src]?.(fxb);
  if (!fx) throw new Error("환율 출처 모름(수집 결과에 krw_basis 없음)");
  // "?" 장면: 사실 칸이 없어 못 그리면 빼고, 대본이 SAY_MAX 를 넘으면 뒤에서부터 뺀다(뺄 때마다 근거·사실을 처음부터 다시 만든다)
  const drop = new Set();
  let ctx, scenes;
  for (;;) {
    ctx = { f, s, lead: p, fxb, fx, ev: [], facts: [], extraSrc: [], alertKind: "꿀팁 알림", hookKind: hookKind(f.scenes[0]), tipItems };
    scenes = [];
    for (const [i, line] of f.scenes.entries()) {
      if (drop.has(i)) continue;
      const fn = TB[kinds[i]]; if (!fn) throw new Error(`꿀팁 엔진이 못 그리는 장면: ${line}`);
      try { scenes.push(fn(ctx, line)); } catch (e) { if (!optionalScene(line)) throw e; drop.add(i); }
    }
    const len = scenes.reduce((a, x) => a + x.say.length, 0);
    const opt = f.scenes.map((x, i) => i).filter((i) => optionalScene(f.scenes[i]) && !drop.has(i));
    if ((len <= SAY_MAX && scenes.length <= SCENES_MAX) || !opt.length) break;
    drop.add(opt.at(-1));
  }
  const val = (t) => (t.topic === "check" ? `${t.pre || ""}${num2(t.value)}${t.unit}` : t.topic === "entry" ? `${t.need} · ${t.amount > 0 ? `1인 ${curSym(t)}${num2(t.amount)}` : "비용 없음"}` : `1인 하루 US$${num2(t.amount)}`);
  const name = (t) => (t.topic === "entry" ? t.country : s.groups ? `${t.line_ko} ${t.label}` : t.label);
  const facts = [...tipItems.map((t) => ({ id: `f-${t.file}-${t.id}`, label: `${name(t)}(${t.basis})`, text: t.topic === "check" ? t.say : val(t), ...(t.amount != null ? { value: t.amount } : { value: t.value }), src: t.src.id })), ...ctx.facts];
  if (p) facts.push({ id: "f-ship", label: "배", text: p.c.ship, src: p.src.id }, { id: "f-date", label: "출발", text: `${p.y}.${p.m}.${p.d} ${p.c.embark_port} · ${p.n}박`, src: p.src.id });
  const srcMap = new Map(); for (const x of [...tipItems.map((t) => t.src), ...(p ? [p.src] : [])]) srcMap.set(x.id, x);
  if (ctx.fxUsed) srcMap.set(fx.id, fx);
  const sources = [...srcMap.values()];
  const checked = tipItems.map((t) => t.checked_at).sort().at(-1);
  const shorts = [...new Set(tipItems.map((t) => t.src.short))].join("·");
  const titleKey = scenes[0].num_title;
  const rows = s.groups
    ? s.groups[0].rows.map((r, k) => ({ k: r.line_ko, v: s.groups.map((g) => `${g.label} US$${num2(g.rows[k].amount)}`).join(" · "), s: [`1인 1박 · ${r.basis}`, `${dot(r.checked_at)} ${r.src.short}`], v3: s.groups.map((g) => `${g.label} [US$${num2(g.rows[k].amount)}]`) }))
    // 카드 왼쪽 칸은 폭이 좁다(약 194px): 긴 이름은 v3 카드에서 두 줄로 접힌다(kit/v3.mjs .k)
    : tipItems.map((t) => { const k = name(t); return { k, v: val(t), s: [t.basis, `${dot(t.checked_at)} ${t.src.short}`], v3: `[${val(t)}]` }; });
  const slug = `tip-${f.id.replace(/^tip-/, "")}-${s.line || (s.groups ? "lines" : "")}-${p ? p.c.depart_date : TODAY}`.replace(/[^\w가-힣-]/g, "").toLowerCase();
  const body = scenes.filter((x) => x.use !== "hook").map((x) => [x.say, ...(x.chunks || []).flatMap((c) => [c.big, c.sub].flat())].join(" ")).join(" ").replace(/\[|\]|\n/g, " ");
  const promise_keys = [s.line_ko, ...tipItems.map((t) => (t.topic === "entry" ? t.country : t.label)), p?.c.ship].filter((k) => k && body.includes(k));
  const lineEx = tipItems.map((t) => `${name(t)} ${val(t)}(${t.basis})`).join(", ");
  const data = {
    schema_version: 1, id: slug, kind: "tip", format: f.id, slug,
    auto: { written_at: new Date().toISOString(), by: "cloud/write.mjs", format_scenes: f.scenes, region: p?.region || "꿀팁", line: s.line || "여러 선사", tip_key: s.key },
    title: titleKey, summary: lineEx, status: "확인됨", checked_at: checked, recheck_due: addDays(TODAY, 7), scope_note: `${shorts} 기준(확인 ${dot(checked)})`, korea_departure: !!p?.c.korea_departure,
    sources, ...(p ? { line: p.c.line, ship: p.c.ship, depart_date: p.c.depart_date, nights: p.n, embark_port: p.c.embark_port, disembark_port: p.c.disembark_port,
      sailings: [{ line: p.c.line, ship: p.c.ship, depart_date: p.c.depart_date, nights: p.n, embark_port: p.c.embark_port, disembark_port: p.c.disembark_port, route: p.c.route, src: p.src.id }] } : {}),
    fares: [], ...(ctx.fxUsed ? { krw_basis: { rate: fxb.rate, rate_date: fxb.date, src: fx.id } } : {}), ...(!p && s.nights ? { tip_nights: s.nights } : {}),
    tip_items: tipItems.map((t) => ({ id: t.id, topic: t.topic, ...(t.days ? { days: t.days } : {}), line: t.line, ...(t.line_ko ? { line_ko: t.line_ko } : {}), label: t.label, country: t.country, need: t.need, amount: t.amount, value: t.value, unit: t.unit, currency: t.currency, per: t.per, basis: t.basis, src: t.src.id, checked_at: t.checked_at })),
    facts,
    allimi: { kind: "꿀팁 알림", columns: ["항목", "금액", "기준", "출처일"], rows, foot: [shorts, `${dot(checked)} 확인`] }, // 출처 줄(대장 12-10)
    video: { template: "schedule", badge: "꿀팁 알림", design: "v4", layout: layoutFor(f.id), clip_scope: { lines: [...new Set([...tipItems.map((t) => t.line_ko || t.line), p?.c.line, p?.c.ship].filter(Boolean))], places: p ? [...new Set(p.c.route)] : [] }, font: "blackhan", body_font: "pretendard", speed: SPEED_OF(f), stock: { clip: "deck-horizon.mp4" }, headline: ["", titleKey],
      end_line: "이런 꿀팁 받으려면 구독, 정리본은 설명란", end_say: "정리본은 설명란에 있어요.", hook_evidence: ctx.ev, scenes },
    // 표지 3줄(대장 12-12): ① 선사+주제 ② 날짜·출발 항구·박수(일정이 없으면 박수 기준·확인일) ③ 핵심 숫자
    card: { dm: DM_ON, cover_kicker: `꿀팁 알림 · ${s.line_ko || "선사 비교"}`, cover_title: titleKey, cover_sub: `${shorts} 기준 · ${dot(checked)}`,
      cover_lines: [s.groups ? `${s.groups[0].rows.map((r) => r.line_ko).join("·")} ${s.groups.map((g) => g.label).join("·")} 비교` : titleKey.replace(/\[|\]/g, ""), p ? `${p.y}.${p.m}.${p.d} ${p.c.embark_port} 출발 ${p.n}박` : `${s.nights || 7}박 기준 · ${dot(checked)} 확인`, /만 원/.test(scenes[0].num) ? `1인 ${scenes[0].num}` : `${scenes[0].num_badge || ""} ${scenes[0].num}`.trim()],
      last_line: "이런 꿀팁 받으려면 팔로우, 일정 정리는 댓글에 '크루즈'", last_say: "일정 전부는 댓글에 '크루즈'!" },
    posts: {
      youtube_title: `${titleKey} #크루즈꿀팁`,
      youtube_description: `꿀팁 알림 · ${shorts} 기준(확인 ${dot(checked)}).\n${tipItems.map((t) => `${name(t)}: ${t.topic === "check" ? t.say : val(t)}(${t.basis})`).join("\n")}${p ? `\n예시 일정: ${p.c.ship} ${p.y}년 ${p.m}월 ${p.d}일 ${p.c.embark_port} 출발 ${p.n}박` : ""}\n출처: ${[...new Set(sources.map((x) => new URL(x.url).hostname))].join(", ")}`,
      // 12-15 게시 보류(캡션 첫 줄에 구체적 사실 없음) → 숫자가 든 사실 하나를 붙인다(콘텐츠_기준: 무엇이 얼마)
      instagram_first_line: `${titleKey.replace(/\[|\]/g, "")}, ${(tipItems.map((t) => `${name(t)} ${val(t)}`.trim()).find((x) => /\d/.test(x) && x.length <= 30)) || lineEx}`,
      instagram_caption: `${lineEx}.`, // 12-16 대표: 게시글에 출처 문장 빼기
      instagram_hashtags: ["크루즈", "크루즈여행", "크루즈꿀팁"],
    },
    brief: {
      type: 6, type_name: `처음 타는 사람 질문 / 포맷 ${f.name}`, promise: `${titleKey}, 항목·금액·기준까지`, promise_keys,
      facts: facts.map((x) => ({ text: `${x.label}: ${x.text}`, src: x.src })),
      example: p ? `${p.c.ship} ${p.y}년 ${p.m}월 ${p.d}일 ${p.c.embark_port} 출발 ${p.n}박` : lineEx,
      empty: [], end: "정리본(알리미 카드: 항목·금액·기준·출처일) — 댓글 '정리본' → DM",
    },
  };
  return { data, names: [...new Set([s.line_ko, p?.c.ship, ...(p?.c.route || []), ...tipItems.flatMap((t) => [t.line_ko, t.country, t.need, t.label])].filter(Boolean))] };
}

// 카드 '이런 분께' 두 줄(가운데 가까운 띄어쓰기)
function splitTwo(t) {
  if (t.replace(/\s/g, "").length <= 8 || !t.includes(" ")) return t;
  let best = 0, cost = 1e9;
  // 긴 줄이 가장 짧아지는 띄어쓰기에서 자른다(2026-12-14: 가운데 글자 기준으로 자르면 "바르셀로나까지 직항으로 / 가고 싶은 분"처럼 윗줄이 판 밖으로 넘침)
  const w = (x) => x.replace(/\s/g, "").length;
  for (let i = 0; i < t.length; i++) if (t[i] === " ") { const c = Math.max(w(t.slice(0, i)), w(t.slice(i + 1))) * 100 + Math.abs(i - t.length / 2); if (c < cost) { cost = c; best = i; } }
  return [t.slice(0, best), t.slice(best + 1)];
}

// ── 포맷 + 주제 → 정보 파일 ──
// '이런 분께'(대장 12-14): 일정의 실제 특징(항구 수·박수·1박 값·출발 달·한국 출발·직항)에서 고르고, 같은 종류는 3일 안에 다시 쓰지 않음
function fitOf(p) {
  const recent = new Set(ledger.filter((e) => e.date >= addDays(TODAY, -3) && e.fit_kind).map((e) => e.fit_kind));
  const C = [
    p.c.korea_departure && ["korea", `비행기 없이 ${p.c.embark_port}에서 타고 싶은 분`],
    p.calls.length >= 4 && ["ports", `항구 ${p.calls.length}곳을 한 번에 들르고 싶은 분`],
    p.n <= 5 && ["short", `${p.n}박으로 짧게 다녀오고 싶은 분`],
    p.n >= 10 && ["long", `${p.n}박 동안 넉넉하게 쉬고 싶은 분`],
    // 1박 원화 값은 뺌: 원화를 말하면 화면에 환율 줄이 있어야 하는데(gate 4) 끝 카드에는 없음
    ["month", `${p.m}월에 떠나고 싶은 분`],
    ...(p.c.fits || []).filter((x) => p.accessOk || !/직항|비행기로/.test(x)).map((x) => ["fits:" + x.replace(/[^가-힣 ]/g, "").replace(/^\S+까지 /, ""), x]),
  ].filter(Boolean);
  const [kind, text] = C.find(([k]) => !recent.has(k)) || C[0];
  return { kind, text };
}
// 캡션 본문(12-16): 이모지 요약 카드(📅·✔️·💰)는 cloud/instagram.mjs buildCaption 이 정보 파일에서 만든다(인스타 세션 452d79e). 여기서는 카드에 없는 것만 — 배 크기·원화
const captionLine = (q, krw) => { const sd = q.sd || sdOf(q); return `${q.c.ship} ${q.m}월 ${q.d}일 출발${sd?.gross_tonnage ? `, 배 크기 ${comma(sd.gross_tonnage)}톤` : ""}${krw ? `, 원화로 1인 약 ${q.total / 1e4}만 원` : ""}.`; };
function build(f, s, opt = {}) {
  const lead = s.items[0], fxb = lead.fxb, fx = FX_SRC[fxb.src]?.(fxb);
  { const ft = fitOf(lead); lead.fit = ft.text; lead.fitKind = ft.kind; }
  if (!fx) throw new Error(`환율 출처 모름: ${fxb.src}`);
  if (s.items.some((q) => q.fxb.rate !== fxb.rate)) throw new Error("묶음 안 환율이 서로 다름");
  const badFare = s.items.find((q) => !q.fareOk); if (badFare) throw new Error(`${badFare.c.ship} ${badFare.c.depart_date}: ${badFare.fareWhy}`);
  const kinds = f.scenes.map((x) => sceneKind(x));
  const hk = hookKind(f.scenes[0]);
  const alertKind = hk === "drop" || (hk === "best" && lead.drop) ? "가격 알림" : s.question ? "질문 알림" : s.items.length > 1 ? "비교 알림" : "추천 알림";
  const ctx = { f, s, lead, fx, ev: [], facts: [], extraSrc: [], alertKind, hookKind: hk, portMax: opt.portMax ?? 3,
    needShipLine: !kinds.some((k) => ["shipdate", "item", "example"].includes(k)) && !(kinds.includes("allimi") && !/^ref-/.test(f.id)), // 12-19: 알리미 카드 장면이 배 이름을 말함
    where: (p) => (p.c.korea_departure ? `${p.c.embark_port}에서 타는` : `${p.c.embark_port}에서 출발하는`) };
  const sd = lead.c.ship_facts?.src_file && readJson(path.join(ROOT, lead.c.ship_facts.src_file), null);
  const ss = sd?.sources?.find((y) => /ship/.test(y.id)) || sd?.sources?.[0];
  ctx.shipSrc = ss ? { ...ss, id: `ship-${ss.id}` } : null;
  const scenes0 = f.scenes.map((line, i) => { let sc; try { sc = B[kinds[i]](ctx, line); } catch (err) { if (optionalScene(line)) return null; throw err; } if (i === 0 && [].concat(sc.num_sub || []).some((x) => /1달러/.test(x))) ctx.fxShown = true; return sc; }); // '?' 장면은 못 그리면 뺌(12-14)
  // 12-19 대장 결정 1: 장면 9개·대본 SAY_MAX 를 넘으면 '?' 장면을 뒤에서부터 뺀다(꼭 있어야 하는 장면은 그대로)
  { const optIdx = f.scenes.map((l, i) => (optionalScene(l) && scenes0[i] ? i : -1)).filter((i) => i >= 0), live = () => scenes0.filter(Boolean).flat();
    while ((live().length > SCENES_MAX || live().reduce((n, x) => n + x.say.length, 0) > SAY_MAX) && optIdx.length) scenes0[optIdx.pop()] = null; }
  const scenes = scenes0.filter(Boolean).flat(); // 경로 장면은 항구마다 한 장면(배열)
  for (const q of s.items) {
    const tag = s.items.length > 1 ? `-${q.k}` : "";
    ctx.facts.push({ id: `f-ship${tag}`, label: "배", text: q.c.ship, src: q.src.id },
      { id: `f-date${tag}`, label: "출발", text: `${q.y}.${q.m}.${q.d} ${q.c.embark_port}`, src: q.src.id },
      { id: `f-fare${tag}`, label: `${q.cabinWord} ${q.fare.occupancy} 1인`, text: `${usd(q.fare.amount)}부터 · ${q.taxWord} · ${q.n}박`, value: q.fare.amount, src: q.src.id });
    if (q.tip) ctx.facts.push({ id: `f-tip${tag}`, label: "선상팁", text: `1인 1일 US$${q.tip} 따로`, value: q.tip, src: q.src.id });
  }
  ctx.facts.push({ id: "f-krw", label: `원화로(1달러 ${comma(fxb.rate)}원, ${fxb.date})`, text: `${lead.c.ship} 원화로 약 ${lead.total / 1e4}만 원`, value: lead.total / 1e4, src: fx.id });
  if (lead.calls.length) ctx.facts.push({ id: "f-ports", label: "들르는 항구", text: `${lead.calls.length}곳(${lead.calls.join(", ")})`, value: lead.calls.length, src: lead.src.id });
  if (lead.c.ship_facts?.passengers && ctx.shipSrc) ctx.facts.push({ id: "f-guests", label: `${lead.c.ship} 승객`, text: `${comma(lead.c.ship_facts.passengers)}명`, value: lead.c.ship_facts.passengers, src: ctx.shipSrc.id });
  const srcMap = new Map();
  for (const x of [...s.items.map((q) => q.src), fx, ...ctx.extraSrc, ...(ctx.shipSrc ? [ctx.shipSrc] : [])]) srcMap.set(x.id, x);
  const sources = [...srcMap.values()];
  const facts = ctx.facts.filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
  const p = lead, multi = s.items.length > 1;
  const krwOn = scenes.some((x) => /만 원/.test([x.say, x.num, ...(x.chunks || []).flatMap((c) => [c.big, c.sub].flat())].join(" "))); // 화면·말에 원화가 나오는 편만 캡션에도 원화
  const slug = `auto-${multi ? `${f.id}-${p.c.depart_date}` : `${String(p.c.ship_en || p.c.ship).replace(/\s+/g, "-")}-${p.c.depart_date}`}`.replace(/[^\w가-힣-]/g, "").toLowerCase();
  const titleKey = multi || s.question ? scenes[0].num_title : `${p.c.embark_port} 출발 ${p.n}박`;
  const brType = s.question ? 6 : p.drop && hk !== "budget" && hk !== "month" ? 4 : 1;
  const body = scenes.filter((x) => x.use !== "hook").map((x) => [x.say, ...(x.chunks || []).flatMap((c) => [c.big, c.sub].flat())].join(" ")).join(" ").replace(/\[|\]|\n/g, " ");
  const promise_keys = [p.c.ship, p.c.embark_port, `${p.n}박`, comma(p.fare.amount)].filter((k) => body.includes(k));
  const shortSet = [...new Set(s.items.map((q) => q.src.short))], shorts = shortSet.length > 1 ? "각 선사 공식" : shortSet[0]; // 끝 카드 한 줄이 넘치지 않게(선사 여럿이면 묶어서)
  const data = {
    schema_version: 1, id: `pck-${slug.replace(/^auto-/, "")}`, kind: "schedule", format: f.id, slug,
    auto: { written_at: new Date().toISOString(), by: "cloud/write.mjs", format_scenes: f.scenes, region: p.region, line: p.line, ...(s.question ? { question: s.question.id } : {}) },
    title: multi ? `${titleKey}, ${[...new Set(s.items.map((q) => q.c.ship))].join(", ")}` : `${titleKey}, ${p.c.ship}`,
    summary: s.items.map((q) => `${q.c.ship} ${q.y}.${q.m}.${q.d} ${q.c.embark_port} 출발 ${q.n}박 1인 ${usd(q.fare.amount)}부터(${q.taxWord})`).join(" / "),
    status: "확인됨", checked_at: p.c.checked_at, recheck_due: addDays(TODAY, 7), scope_note: `${shorts} 기준`, korea_departure: !!p.c.korea_departure,
    sources, line: p.c.line, ship: p.c.ship, depart_date: p.c.depart_date, nights: p.n, embark_port: p.c.embark_port, disembark_port: p.c.disembark_port,
    sailings: s.items.map((q) => ({ line: q.c.line, ship: q.c.ship, depart_date: q.c.depart_date, nights: q.n, embark_port: q.c.embark_port, disembark_port: q.c.disembark_port, route: q.c.route, src: q.src.id })),
    fares: s.items.map((q) => ({ ...q.fare, source: q.src.id, krw_approx: { amount: q.total, rate: q.fxb.rate, rate_date: q.fxb.date, src: fx.id } })),
    facts,
    allimi: { kind: ctx.alertKind, rows: [
      { k: "배", v: p.c.ship, v3: p.c.ship },
      { k: "언제", v: `${p.y}.${p.m}.${p.d} 출발`, v3: `${p.y}.${p.m}.${p.d} 출발` },
      { k: "어디서", v: `${p.c.embark_port} 출발`, v3: `${p.c.embark_port.replace(/\s*\(.*\)/, "")} 출발` }, // 카드 칸에서는 괄호 설명(올랜도 등)을 뺌(칸 넘침)
      { k: "며칠", v: `[${p.n}박]${p.calls.length ? ` · 항구 ${p.calls.length}곳` : ""}`, v3: `[${p.n}박]${p.calls.length ? ` · 항구 ${p.calls.length}곳` : ""}` },
      { k: "얼마부터", v: `1인 [${usd(p.fare.amount)}]부터`, s: `${p.fare.occupancy} · ${p.taxWord}`, v3: `1인 [${usd(p.fare.amount)}]부터` },
    ], foot: [shorts, `${dot(p.c.checked_at)} 확인`] }, // 출처는 끝 카드 한 줄만(v4)
    video: {
      template: "schedule", badge: ctx.alertKind, design: "v4", layout: layoutFor(f.id), clip_scope: { lines: [...new Set(s.items.flatMap((q) => [q.c.line, q.c.ship]))], places: [...new Set(s.items.flatMap((q) => q.c.route))] }, // 대장 12-14(kit/clips.mjs) font: "blackhan", body_font: "pretendard", speed: SPEED_OF(f),
      stock: { clip: "deck-horizon.mp4" }, headline: ["", titleKey],
      end_line: "이런 알림 받으려면 구독, 정리본은 설명란", end_say: "정리본은 설명란에 있어요.",
      hook_evidence: ctx.ev, hook_pick: ctx.hookPick, scenes,
    },
    // 표지 3줄(대장 12-12): ① 배 이름 ② 날짜·출발 항구·박수 ③ 핵심 숫자(가격이 내렸으면 ▼인하폭, 아니면 1인 US$부터)
    card: { dm: DM_ON, cover_lines: [p.c.ship, `${p.y}.${p.m}.${p.d} ${p.c.embark_port} 출발 ${p.n}박`, hk === "wow" ? `1박 ${p.perDay.text}` : p.drop && (hk === "drop" || hk === "best") ? `1인 ▼약 ${p.dropKrw.text} 내림` : `1인 ${usd(p.fare.amount)}부터`], cover_kicker: `${ctx.alertKind} · ${p.y}년 ${p.m}월`, cover_title: multi || s.question ? titleKey : `${p.c.embark_port} 출발 [${p.n}박]`, cover_sub: `${p.c.ship} · 1인 ${usd(p.fare.amount)}부터(${p.fare.occupancy}, ${p.taxWord})`,
      last_line: "일정 전부는 댓글에 '크루즈'", last_say: "일정 전부는 댓글에 '크루즈'!" }, // 12-19 대표 틀 4) 끝
    posts: {
      youtube_title: `${multi || s.question ? titleKey : `${titleKey} ${p.c.ship}`}, 1인 ${usd(p.fare.amount)}부터 #크루즈`,
      youtube_description: `${ctx.alertKind} · ${shorts} 기준(확인 ${dot(p.c.checked_at)}).\n${s.items.map((q) => `${q.c.ship} ${q.y}년 ${q.m}월 ${q.d}일 ${q.c.embark_port} 출발 ${q.n}박, ${q.cabinWord} ${q.fare.occupancy} 1인 ${usd(q.fare.amount)}부터(${q.taxWord})`).join("\n")}\n${scenes.some((x) => /만 원/.test(x.say)) ? `원화는 1달러 ${comma(fxb.rate)}원(${fx.short} ${fxb.date}) 기준.\n` : ""}출처: ${[...new Set(sources.map((x) => new URL(x.url).hostname))].join(", ")}`,
      instagram_first_line: hk === "dategap" ? `${p.c.ship} ${p.n}박, 날짜만 바꿔도 1인 ${String(scenes[0].num).replace(/\?!$/, "")} 차이` : multi || s.question || !krwOn ? `${scenes[0].num_title}, ${p.c.ship} ${p.y}년 ${p.m}월 ${p.d}일 ${p.c.embark_port} 출발 ${p.n}박`
        : `1인 약 ${p.total / 1e4}만 원 ${p.n}박 ${p.c.embark_port.replace(/\s*\(.*\)/, "")}${p.calls.length ? `→${p.calls[0]}` : " 출발"} ${p.c.ship}`, // 12-16 공통 규칙: 첫 줄은 1인 금액·박수·항로·배
      instagram_caption: s.items.slice(0, 3).map((q) => captionLine(q, krwOn)).join("\n") + (krwOn ? `\n\n원화는 1달러 ${comma(fxb.rate)}원(${fxb.date}) 기준.` : ""), // 12-16: 카드는 buildCaption, 여기는 덧붙임. 출처 문장은 대표 지시로 뺌
      instagram_hashtags: ["크루즈", "크루즈여행", p.c.korea_departure ? "부산크루즈" : "해외크루즈"],
    },
    brief: {
      type: brType, type_name: `${{ 1: "새 일정·추천", 4: "가격·특가", 6: "질문형" }[brType]} / 포맷 ${f.name}`, promise: `${titleKey}, 배·날짜·항구·가격까지`, promise_keys,
      facts: facts.map((x) => ({ text: `${x.label}: ${x.text}`, src: x.src })),
      example: `${p.c.ship} ${p.y}년 ${p.m}월 ${p.d}일 ${p.c.embark_port} 출발 ${p.n}박, 1인 ${usd(p.fare.amount)}부터`,
      empty: [], end: "정리본(알리미 카드와 같은 모양) — 댓글 '정리본' → DM",
    },
  };
  return { data, names: [...new Set(s.items.flatMap((q) => [q.c.ship, ...q.c.route]))] };
}

// ── Gemini 다듬기(문장만). 숫자·이름이 하나라도 바뀌면 버린다 ──
const keyTokens = (s, names) => [...(s.match(/\d[\d,.]*/g) || []), ...names.filter((n) => s.includes(n))].sort().join("|");
async function polish(say, names) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || flag("--no-gemini")) return { say, used: false, why: key ? "끔" : "키 없음" };
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const prompt = `다음은 크루즈 알림 짧은 영상의 내레이션 ${say.length}줄입니다. 줄마다 더 자연스러운 한국어 구어체(~요체)로 다듬어 주세요.
규칙: 숫자·날짜·금액·배 이름·항구 이름은 한 글자도 바꾸거나 빼거나 더하지 마세요. 새 사실을 더하지 마세요. 줄 수와 순서를 지키고, 줄마다 길이는 원래보다 길지 않게. '역대급·최저가·마감 임박' 같은 과장은 쓰지 마세요. 첫 줄은 원래처럼 숫자로 시작하세요.
JSON 배열(문자열 ${say.length}개)로만 답하세요.
${JSON.stringify(say)}`;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.4 } }) });
    const j = await r.json();
    const out = JSON.parse((j.candidates?.[0]?.content?.parts || []).map((x) => x.text || "").join("").trim() || "null");
    if (!Array.isArray(out) || out.length !== say.length) return { say, used: false, why: `모양이 다름(${r.status})` };
    const head = (t) => t.slice(0, 14).replace(/[^\d]/g, "");
    const kept = say.map((s, i) => {
      const t = String(out[i] || "").trim();
      const ok = t && keyTokens(t, names) === keyTokens(s, names) && t.length <= s.length + 6 && t.length >= s.length * 0.85 && (i > 0 || (head(s) && head(t).startsWith(head(s))));
      return ok ? t : s;
    });
    return { say: kept, used: true, changed: kept.filter((t, i) => t !== say[i]).length };
  } catch (e) { return { say, used: false, why: String(e.message).slice(0, 120) }; }
}

function checkFile(file) {
  // 12-16: 최종 검사(kit/vgate.mjs)와 같은 금지 문구를 대사·화면·올릴 글에서 먼저 본다(출처 메모는 빼고)
  const vg = (() => { try { const h = bannedHits(textsOf(JSON.parse(fs.readFileSync(path.resolve(ROOT, file), "utf8"))).filter((x) => ["say", "screen", "post"].includes(x.kind))); return { k: "최종 검사 금지 문구", ok: !h.length, out: h.slice(0, 3).map((x) => `${x.where}: ${x.text}`).join(" / ") }; } catch (e) { return { k: "최종 검사 금지 문구", ok: false, out: String(e.message).slice(0, 120) }; } })();
  return [vg, ...["kit/brief.mjs", "kit/lint-ko.mjs"].map((k) => {
    try { execFileSync("node", [k, file], { cwd: ROOT, stdio: "pipe" }); return { k, ok: true }; }
    catch (e) { return { k, ok: false, out: String(e.stdout || "").split("\n").filter((l) => /보류|S1|빠짐|없음|안 나옴|^\s*-\s/.test(l)).slice(0, 4).join(" / ") }; }
  })];
}

// ── 실행 ──
// 예약함(12-16 대표 결정): 클로드 세션이 직접 기획·대본·장면을 쓰고 클라우드 렌더 화면까지 확인한 편을 reserve/<날짜>.json 에 넣어 둔다.
//   그날 쓰기 칸이 오면 예약을 먼저 본다 — 있으면 자동으로 쓰지 않고 그 정보 파일을 그대로 CRUISE_WRITTEN 으로 넘긴다
//   (그 뒤는 자동 편과 같은 길: 보관함 data/·저녁 칸 planned → 만들기·최소 검사 → 릴리스 → 게시·ledger → 댓글 '크루즈' DM·/v/<slug>).
//   예약이 검사(brief·lint·캡션)에 걸리거나 이미 올린 편이면 로그를 남기고 평소처럼 자동으로 쓴다. 형식은 reserve/README.md
// 12-22 대표 "클로드가 만든 완성 편 먼저, 하나도 없을 때만 클라우드 자동 편" — 순서는 cloud/reserve.mjs:
//   ① 오늘 날짜 예약 ② 날짜 없는 완성 편 보관함 reserve/ready/*.json(번호 순) ③ 바뀌어 남은 자동 편(이미 만든 영상) ④ 새 자동 편(아래).
//   출발일이 지났거나 요금이 현재 자료와 다른 편·검사에 걸린 편은 건너뛰고 알림(queue/alerts/<날짜>.json → cloud/alert.mjs).
if (!arg("--format") && !flag("--no-reserve")) {
  const R = await import("./reserve.mjs");
  const dayQ = readJson(path.join(QUEUE, `${TODAY}.json`), []);
  const used = R.usedFiles({ queue: QUEUE, today: TODAY }), fares = R.currentFares({ root: ROOT }), skipped = [];
  for (const c of R.candidates({ root: ROOT, today: TODAY })) {
    let why = R.whyNot(c, { root: ROOT, today: TODAY, used, fares, dayFiles: new Set(dayQ.map((e) => e.data_file)) });
    const df = String(c.rv?.data_file || ""), abs = path.join(ROOT, df);
    if (!why) {
      const data = readJson(abs, {});
      const problems = [...checkFile(abs).filter((x) => !x.ok).map((x) => `${x.k} ${x.out}`), ...buildCaption(data).problems];
      if (!data.slug) problems.push("slug 칸 없음(/v/<slug> 페이지·DM 링크에 필요)");
      if (problems.length) why = problems.join(" / ").slice(0, 300);
    }
    if (why) { if (!(c.src === "box" && /^(이미 쓴 편|쓸 수 있는 날이 지남)/.test(why))) skipped.push({ file: c.file, why }); log(`예약 편을 못 씀(${c.file} → ${df}): ${why}`); continue; }
    const data = readJson(abs, {}), rv = c.rv;
    if (!flag("--no-ledger")) {
      const all = readJson(ledF, []);
      all.push({ date: TODAY, format: data.format, reserved: true, reserve_src: c.file, line: data.line, ship: data.ship, depart_date: data.depart_date, ships: (data.sailings || []).map((x) => `${x.ship}|${x.depart_date}`), data_file: df });
      fs.mkdirSync(path.dirname(ledF), { recursive: true });
      fs.writeFileSync(ledF, JSON.stringify(all, null, 1) + "\n");
    }
    if (!flag("--no-ledger")) R.noteSkipped({ queue: QUEUE, today: TODAY, skipped });
    log(`${c.src === "date" ? "오늘 예약" : "완성 편 보관함"} 편을 씀: ${df} (${c.file} · ${rv.by || "?"}${rv.note ? " · " + String(rv.note).slice(0, 80) : ""})`);
    // 영상 컷 출처(12-23 대장): 저작자 표시가 조건인 컷의 출처가 data/credits/video-clips.json 에 없으면 경고만(게시는 막지 않음)
    try { const CC = await import("../kit/clipcredits.mjs"); for (const w of CC.missingFor(data)) log(`경고: ${w}`); } catch (e) { log(`경고: 영상 출처 목록 확인 못 함(${e.message})`); }
    if (process.env.GITHUB_ENV) fs.appendFileSync(process.env.GITHUB_ENV, `CRUISE_WRITTEN=${df}\nCRUISE_RESERVED=${c.file}\n`);
    console.log(df);
    process.exit(0);
  }
  if (!flag("--no-ledger")) R.noteSkipped({ queue: QUEUE, today: TODAY, skipped });
  // ③ 바뀌어 남은 자동 편(영상이 이미 릴리스에 있음) — 새로 쓰지 않고 그대로 다시 씀
  const ru = R.reusable({ root: ROOT, queue: QUEUE, today: TODAY, used });
  if (ru && !dayQ.some((e) => e.data_file === ru.entry.data_file)) {
    log(`바뀌어 남은 자동 편을 다시 씀: ${ru.entry.data_file} (${ru.date} · 릴리스 ${ru.entry.release})`);
    if (process.env.GITHUB_ENV) fs.appendFileSync(process.env.GITHUB_ENV, `CRUISE_WRITTEN=${ru.entry.data_file}\nCRUISE_REUSED=${ru.date}#${ru.index}\n`);
    console.log(ru.entry.data_file);
    process.exit(0);
  }
}
const recsFile = latestRecs();
if (!recsFile) { log("수집 결과(recs-*.json)가 없어요 — 그날은 보류"); process.exit(3); }
const recs = readJson(recsFile, {});
const used = usedKeys();
const P = Object.values(recs.regions || {}).flat()
  .filter((c) => c.fare?.currency === "USD" && c.fare?.amount && c.krw_basis?.rate && c.nights > 0 && c.route?.length)
  .map((c, i) => prep(c, i + 1))
  // 12-14: 한국 판매사 근거(partner_basis)가 빈 일정은 만들기 사전 검사에서 막혀 편 전체가 보류됨 → 모든 포맷에서 미리 뺌(예: 인천 출발 벨리시마 전세선)
  .filter((p) => p.src?.official_kind !== "cruise_line_kr_agent" || ["url", "partner", "operator_evidence", "checked_at"].every((k) => p.src?.partner_basis?.[k]));
const blk = blocked();
// 배를 고르는 포맷(배 크기 비교)은 recs.pool 까지 본다(2026-12-12 정보수집: regions 는 지역마다 상위 3개뿐이라 비스타·베네치아가 빠짐).
// pool 항목을 regions 모양으로 맞춘다: 요금 칸은 pool 의 값 그대로, 환율은 recs.fx, 가는 길은 같은 출발 항구의 regions 일정에서. 배 크기는 data/ship-*.json 에서 바로 붙인다
const SHIP_FILES = Object.fromEntries(fs.readdirSync(path.join(ROOT, "data")).filter((f) => /^ship-.*\.json$/.test(f)).map((f) => [readJson(path.join(ROOT, "data", f), {}).name_ko, `data/${f}`]).filter(([k]) => k));
const withShip = (c) => (c.ship_facts?.src_file || !SHIP_FILES[c.ship] ? c : { ...c, ship_facts: { ...(() => { const d = readJson(path.join(ROOT, SHIP_FILES[c.ship]), {}); return { gross_tonnage: d.gross_tonnage, passengers: d.passengers }; })(), src_file: SHIP_FILES[c.ship] } });
const R0 = Object.values(recs.regions || {}).flat();
const PS = (() => {
  const have = new Set(R0.map((c) => `${c.ship}|${c.depart_date}`)), usd = recs.fx?.per?.USD;
  const fromPool = (recs.pool || []).filter((c) => SHIP_FILES[c.ship] && !have.has(`${c.ship}|${c.depart_date}`) && (c.fare?.currency || c.currency) === "USD" && (c.fare?.amount || c.amount) && (c.krw_basis?.rate || usd) && c.nights > 0 && c.route?.length && c.url)
    .map((c) => (c.fare && c.krw_basis ? { ...c, access: c.access || R0.find((x) => x.embark_port === c.embark_port && x.access)?.access || null, ports_count: c.ports_count ?? new Set(c.route).size - 1, fits: c.fits || [] } : { ...c, fare: { amount: c.amount, currency: "USD", per: "1인", occupancy: c.occupancy, cabin: c.cabin, tax_included: c.tax_included, checked_at: c.checked_at, source: c.src, price_kind: c.price_kind },
      krw_basis: { rate: usd, date: recs.fx.date, src: "fx-ecb" }, access: R0.find((x) => x.embark_port === c.embark_port && x.access)?.access || null, ports_count: new Set(c.route).size - 1, fits: [] }));
  return [...R0, ...fromPool].map(withShip).filter((c) => c.fare?.currency === "USD" && c.fare?.amount && c.krw_basis?.rate && c.nights > 0 && c.route?.length).map((c, i) => prep(c, 1000 + i));
})();
// 꿀팁용: 요금이 없어도 되는 일정(예로 들 실제 일정)과 data/tips 사실
const S = Object.values(recs.regions || {}).flat().filter((c) => c.ship && c.depart_date && c.nights > 0 && c.route?.length && c.url).map((c, i) => lite(c, i + 1));
const TIPS = loadTipItems();
const tipRecent = ledger.filter((e) => e.kind === "tip" && e.date >= addDays(TODAY, -6)).length;
log(`수집 결과 ${path.basename(recsFile)} · 후보 ${P.length}개 · 이미 다룬 일정 ${used.size}개 · 꿀팁 사실 ${TIPS.length}개 · 3일 연속 막기 ${JSON.stringify(blk)}`);

// 댓글 DM(cloud/comment-dm.on)이 켜졌을 때만 '정리본' 편으로 쓴다. 꺼져 있으면 끝 안내·캡션이 프로필 링크를 가리킨다(2026-12-14)
// 2026-12-14: 첫 DM 이 실제로 가면(cruise-comments 가 보관함 state/dm.json ok:true 를 남김) 자동으로 켜진다 — 사람 손 없이
const DM_ON = fs.existsSync(path.join(ROOT, "cloud", "comment-dm.on")) || (() => { try { return JSON.parse(fs.readFileSync(path.join(QUEUE, "state", "dm.json"), "utf8")).ok === true; } catch { return false; } })();
const only = arg("--format");
const avoid = String(arg("--avoid", "") || "").split(",").filter(Boolean);
// 12-16: 오늘 보관함에 이미 만들었거나 올린 편의 포맷도 뺀다(하루 2편인 날 같은 포맷·같은 편 반복 방지)
for (const e of readJson(path.join(QUEUE, `${TODAY}.json`), [])) if (e.format && e.status !== "held" && !avoid.includes(e.format)) avoid.push(e.format);
const formats = loadFormats().filter((f) => ["주력", "시험중"].includes(f.status) || (only && f.id === only && f.status === "후보")); // 후보는 --format 으로 이름을 댄 수동 실행에서만(자동 고르기에는 안 들어감)
const live = [];
for (const f of formats) {
  if (only && f.id !== only) continue;
  if (!only && avoid.includes(f.id)) { log(`건너뜀 ${f.id}: 오늘 만들기 검사에서 보류된 포맷`); continue; }
  const bad = drawable(f);
  if (bad.length) { log(`건너뜀 ${f.id}: ${bad.join(" / ")}`); continue; }
  if (blk.format === f.id && !only) { log(`건너뜀 ${f.id}: 앞 2편이 같은 포맷`); continue; }
  const tip = f.kind === "tip";
  if (tip && !only && tipRecent >= TIP_PER_WEEK) { log(`건너뜀 ${f.id}: 꿀팁은 주 ${TIP_PER_WEEK}편(앞 6일 안에 ${tipRecent}편)`); continue; }
  const { subjects, why } = tip ? tipSubjects(f, TIPS, S) : subjectsFor(f, P, used);
  // 3일 연속 막기(선사·지역): 주인공 기준
  const lineOfS = (s) => s.line ?? s.items[0]?.line, regionOfS = (s) => s.items[0]?.region || (tip ? "꿀팁" : null);
  const kept = subjects.filter((s) => only || ((!blk.line || lineOfS(s) !== blk.line) && (!blk.region || regionOfS(s) !== blk.region)));
  if (subjects.length && !kept.length) why.push(`앞 2편과 같은 선사(${blk.line})·지역(${blk.region})만 남음`);
  if (!kept.length) { log(`건너뜀 ${f.id}: ${why.join(" / ")}`); continue; }
  // 주제 순서: 가격 내림 → 한국 출발 → 1박 가격 낮은 것
  if (!tip) kept.sort((a, b) => (!!b.items[0].drop - !!a.items[0].drop) || (!!b.items[0].c.korea_departure - !!a.items[0].c.korea_departure) || (pn(a.items[0]) - pn(b.items[0])));
  live.push({ f, subjects: kept });
}
if (!live.length) { log("쓸 수 있는 포맷이 없어 오늘은 보류"); process.exit(3); }
log(`쓸 수 있는 포맷: ${live.map((x) => `${x.f.id}(주제 ${x.subjects.length})`).join(", ")}`);

const metricsDir = process.env.CRUISE_METRICS_DIR || path.join(ROOT, "metrics");
const posts = percentiles(loadMetrics(metricsDir, { until: TODAY }));
const since = Object.fromEntries(formats.filter((f) => f.retested_at).map((f) => [f.id, f.retested_at]));
const stats = statsBy(posts, (x) => x.format, since);
const r = rng(`write-${TODAY}${avoid.length ? "-" + avoid.join("+") : ""}`);
let done = null;
for (let t = 0; t < MAX_TRIES && live.length; t++) {
  const pick = pickFormat(live.map((x) => ({ ...x.f, needs: [] })), stats, { data: [], hist: [] }, r);
  const slot = live.find((x) => x.f.id === pick?.id) || live[0];
  const s = slot.subjects.shift();
  if (!slot.subjects.length) live.splice(live.indexOf(slot), 1);
  const who = s.tip ? s.key : s.items.map((q) => `${q.c.ship} ${q.c.depart_date}`).join(" + ") + (s.question ? ` [질문 ${s.question.id}]` : "");
  try {
    let { data, names } = s.tip ? buildTip(slot.f, s) : build(slot.f, s);
    // 12-19: 항구 장면(항구마다 한 장면)이 대본을 SAY_MAX 넘게 하면 항구 2곳만 장면으로, 나머지는 "모두 N곳" 한마디로
    if (!s.tip && data.video.scenes.reduce((a, x) => a + x.say.length, 0) > SAY_MAX && data.video.scenes.filter((x) => x.place).length > 2) ({ data, names } = build(slot.f, s, { portMax: 2 }));
    const tpl = data.video.scenes.map((x) => x.say);
    let p = await polish(tpl, names);
    const len = (a) => a.reduce((n, x) => n + x.length, 0);
    if (p.used && (len(p.say) < SAY_MIN || len(p.say) > SAY_MAX) && len(tpl) >= SAY_MIN && len(tpl) <= SAY_MAX) p = { say: tpl, used: false, why: `다듬은 대본 ${len(p.say)}자가 길이 밖이라 뼈대 문장을 씀` };
    data.video.scenes.forEach((x, k) => { x.say = p.say[k]; });
    data.auto.gemini = p.used ? { changed: p.changed ?? 0 } : { skipped: p.why };
    data.auto.pick = pick ? { why: pick.why, side: pick.side, draw: pick.draw } : null;
    { // 캡션 검사(게시 단계와 같은 함수) — 12-15 꿀팁 편이 게시 때 처음 걸려 하루가 비었음
      let cap = buildCaption(data);
      if (cap.problems.some((x) => /첫 줄/.test(x))) {
        const head = String(data.posts.instagram_first_line || data.title || "").split(",")[0];
        for (const f of (data.facts || []).map((x) => x.text).filter((x) => /\d/.test(x) && x.length <= 30)) {
          data.posts.instagram_first_line = `${head}, ${f}`; cap = buildCaption(data);
          if (!cap.problems.some((x) => /첫 줄/.test(x))) { log(`캡션 첫 줄 다시 씀: ${data.posts.instagram_first_line}`); break; }
        }
      }
      if (cap.problems.length) throw new Error(`캡션 검사 보류: ${cap.problems.join(" / ")}`);
    }
    const out = arg("--out", path.join(ROOT, "data", `${data.slug}.json`));
    data.interest ||= interestOf(data) || FIRST_INTEREST; // 자동 편도 관심 이름을 채운다
    fs.writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
    const chk = checkFile(out), chars = data.video.scenes.reduce((a, x) => a + x.say.length, 0);
    const lenOk = chars >= SAY_MIN && chars <= SAY_MAX;
    log(`시도 ${t + 1}: ${slot.f.id} · ${who} · 대본 ${chars}자${lenOk ? "" : `(${SAY_MIN}~${SAY_MAX} 밖)`} · ${chk.map((x) => `${x.k.split("/")[1]} ${x.ok ? "통과" : "보류 " + x.out}`).join(", ")} · Gemini ${p.used ? `${p.changed}줄 다듬음` : p.why}`);
    if (chk.every((x) => x.ok) && lenOk) { done = { out, s, f: slot.f }; break; }
    if (!flag("--keep")) fs.rmSync(out, { force: true });
  } catch (e) { log(`시도 ${t + 1} 실패: ${slot.f.id} · ${who} — ${String(e.message).slice(0, 200)}`); }
}
if (!done) { log(`${MAX_TRIES}번 안에 통과한 후보가 없어 오늘은 보류`); process.exit(3); }
const lead = done.s.items?.[0] || {}; // 꿀팁 표 같은 형식은 배 목록(items)이 없다 — 12-15 아침 tip-table 이 여기서 멈춤
if (!flag("--no-ledger")) {
  const all = readJson(ledF, []);
  all.push({ date: TODAY, format: done.f.id, layout: readJson(done.out, {}).video?.layout, fit_kind: done.s.items?.[0]?.fitKind, hook_kind: readJson(done.out, {}).video?.hook_pick?.chosen, line: lead.line ?? done.s.line, region: lead.region, ship: lead.c?.ship, depart_date: lead.c?.depart_date, ships: (done.s.items || []).map((q) => q.key), data_file: path.relative(ROOT, done.out).replace(/\\/g, "/") });
  fs.mkdirSync(path.dirname(ledF), { recursive: true });
  fs.writeFileSync(ledF, JSON.stringify(all, null, 1) + "\n");
}
const rel = path.relative(ROOT, done.out).replace(/\\/g, "/");
if (process.env.GITHUB_ENV) fs.appendFileSync(process.env.GITHUB_ENV, `CRUISE_WRITTEN=${rel}\n`);
console.log(rel);
