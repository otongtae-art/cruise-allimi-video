// 포맷 실험 자동화(포맷실험_자동화.md, 2026-12-09 대표 지시)
//  - 포맷 창고: formats/<id>.json  상태 후보 → 시험중 → 주력 / 쉬는중 / 탈락
//  - 성적: metrics/<날짜>.json — 인스타 세션 publisher/format_metrics.py 가 쓰는 형식 그대로 읽기만 한다
//      { date, platform, score_version, posts:[{ ig_media_id, data_id, format, checkpoint:"h24"|"h72", reach, saved, shares,
//        jeongribon_comments, completion_rate, score, ... }], runs:[...] }
//    게시물마다 h72 가 있으면 h72, 없으면 h24 숫자를 쓴다. format 이 formats/ 의 id 와 같아야 그 포맷 성적이 된다
//    (편 data.json 의 맨 위 "format" 칸 → 수집기가 그대로 옮김)
//  - 고르기: 톰슨 샘플링. 주력 약 70% / 시험중 약 30%, 새 포맷은 3편까지 무조건 시험. 지금 데이터로 못 만드는 포맷은 건너뜀
//  - 승격·탈락(주 1회 status): 3편 이상 + 포맷 평균이 위쪽 절반 → 주력, 5편 이상 + 아래 20% → 탈락, 탈락 30일 뒤 한 번 재시험
//  - 주제(배·지역·가격대)도 같은 방식으로 따로 점수
// 명령:
//   node kit/formats.mjs pick   [--date YYYY-MM-DD] [--metrics DIR]   다음 편 포맷(+주제) 하나
//   node kit/formats.mjs status [--date ...] [--metrics DIR] [--write]  승격·탈락 계산(--write 면 formats/ 에 적음)
//   node kit/formats.mjs report [--date ...] [--metrics DIR]            주간보고/<날짜>.md
//   node kit/formats.mjs check  <formats/x.json>                        후보 자동 검사(통과하면 시험중으로)
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { BANNED, HYPE } from "./gate.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const FORMATS_DIR = join(ROOT, "formats");
export const RULES = { mainShare: 0.7, minTrial: 3, promoteMin: 3, dropMin: 5, dropPct: 0.2, retestDays: 30, windowDays: 60, durMin: 30, durMax: 40 };
export const STATUSES = ["후보", "시험중", "주력", "쉬는중", "탈락"];
// 훅 글꼴 변수(대장 12-09): 주력은 대표가 고른 blackhan, 나머지는 시험(gate 9 프레임 검사를 통과한 글꼴만 — kit/v3.mjs DISPLAY 의 wf·lh 계수)
export const HOOK_FONTS = { main: "blackhan", trial: ["gmarket", "ssurround"] };
const HOOK_KINDS = ["가격 기록", "마감", "남은 자리", "비교 충격", "숫자 충격", "반전"];
// 쓰기 엔진(cloud/write.mjs)이 그릴 줄 아는 장면 말(2026-12-09). 포맷 scenes 의 줄마다 이 중 하나에 맞아야 하고, 못 맞추면 그 포맷은 탈락
export const SCENE_VOCAB = [
  ["hook", /^훅\s*:/],                       // 첫 장면(알림 카드 + 큰 숫자)
  ["shipdate", /^배·출발일|^배와 출발일/],    // 배 이름 + 출발 날짜
  ["route", /항구 경로|경로 그리기/],          // 들르는 항구(줄에 '시각'이 있으면 도착 시각까지)
  ["price", /^(지금 )?가격/],                  // 요금(굴러 올라가기) + 원화
  ["access", /^가는 길/],                      // 한국 출발이면 '바로 타요', 아니면 인천 직항 여부
  ["item", /^배 ?[1-5]$|^[1-5]위$/],          // 여러 척 비교의 한 척
  ["criteria", /^고르는 기준/],                // 비교한 배들 중 무엇을 고를지 한 줄
  ["answer", /^짧은 답/],                      // 질문형의 숫자 답
  ["example", /^실제 일정 예시/],              // 질문형의 실제 배·일정
  ["allimi", /^알리미 카드/],                  // 끝 앞 알리미 카드
  // 꿀팁 포맷(kind "tip", 2026-12-10): data/tips 의 공식 출처 사실만 쓴다
  ["cost", /^숨은 비용 [1-5]$/],               // 1박 단가 × 박수(팁·음료·와이파이)
  ["compare", /^선사별 비교 [1-5]$/],          // 같은 항목을 사실이 있는 선사 2~3곳으로
  ["compare_total", /^선사별 합계 \d+박$/],
  ["pair", /^둘이면 합계$/],                    // 훅의 1인 원화 합계를 둘이면으로(훅 바로 뒤, 2026-12-10)     // 비교 1 의 항목을 N박으로 곱한 선사별 합계
  ["entry", /^입국 준비 [1-5]$/],              // 기항국 하나: 필요한 것·비용·신청처
  ["check", /^체크 [1-5]$/],                   // 숫자가 있는 탑승 전 사실 하나
  // 2026-12-12 새 포맷(화면 v4)
  ["warn", /^경고 [1-5]$/],                    // 꿀팁 경고형: 하면 안 되는 것 한 줄 + 근거 사실
  ["qa", /^답 1$|^질문 [2-5]$/],               // 꿀팁 질문형: 훅 질문의 답 / 묻고 바로 답
  ["table", /^표 한 장$/],                     // 꿀팁 표 한 장: 선사 × 항목
  ["size", /^크기 [1-5]$/],                    // 배 크기 비교: 승객·총톤수 + 막대
  // 2026-12-16 레퍼런스 릴스 3편(레퍼런스_릴스_2026-12-16.md)
  ["shipnum", /^배 숫자 [1-3]$/],               // 배 숫자 하나(크기·길이·승객/승무원) — data/ship-*.json 공식 제원만
  ["who", /^누구에게/],                         // 누구에게 한 단어 + 그 이유 사실 하나
  ["evidence", /^증거 표$/],                    // 같은 배 날짜 3개 가격 표 + 가장 싼 줄에 빨간 동그라미
];
// 훅 줄의 말 → 훅 종류
export const HOOK_VOCAB = [
  ["deal", /1인 가격/],          // 2026-12-16: 큰 글씨 두 줄(출발지·배) + 1인 OO만 원?!
  ["dategap", /날짜 차이/],       // 2026-12-16: 같은 배, 날짜만 바꿔도 1인 N만 원 차이?!
  ["drop", /−|내린|내림/],
  ["budget", /같은 돈/],
  ["month", /이번 달|1박 최저/],
  ["ports", /항구 N곳/],
  ["warn", /절대 하면 안 되는/],
  ["qa", /질문 하나/],
  ["cheap", /싼 순/],
  ["wow", /놀라운 숫자/],
  ["size", /배 크기/],
  ["question", /질문/],
  ["best", /가장 센 숫자/],
  ["cost", /숨은 비용 합계/],
  ["compare", /선사 차이/],
  ["entry", /입국 비용/],
  ["check", /탑승 전 3가지/],
];
// 장면 말 끝의 "?" 는 있으면 넣고 없으면 빼는 장면(사실 칸이 모자라거나 대본이 길면 뺌, 2026-12-10)
export const optionalScene = (s) => /\?$/.test(String(s || "").trim());
export const sceneKind = (s) => SCENE_VOCAB.find(([, re]) => re.test(String(s || "").trim().replace(/\?$/, "")))?.[0] || null;
export const hookKind = (s) => HOOK_VOCAB.find(([, re]) => re.test(String(s || "")))?.[0] || null;
export function drawable(f) {
  const bad = [];
  for (const s of f.scenes || []) { const k = sceneKind(s); if (!k) bad.push(`엔진이 못 그리는 장면: ${s}`); else if (k === "hook" && !hookKind(s)) bad.push(`엔진이 모르는 훅: ${s}`); }
  // 꿀팁(kind "tip") 장면·훅과 일정 장면·훅은 서로 다른 엔진이 그린다. 섞으면 못 그림
  const TIP_SCENES = ["cost", "compare", "compare_total", "pair", "entry", "check", "warn", "qa", "table"], TIP_ONLY_OK = ["hook", "example", "allimi", ...TIP_SCENES];
  const tip = f.kind === "tip", hk = hookKind(f.scenes?.[0]);
  for (const s of f.scenes || []) { const k = sceneKind(s); if (!k) continue; if (!tip && TIP_SCENES.includes(k)) bad.push(`꿀팁 장면은 kind "tip" 포맷에만: ${s}`); if (tip && !TIP_ONLY_OK.includes(k)) bad.push(`꿀팁 포맷이 못 그리는 장면: ${s}`); }
  if (hk && tip !== TIP_SCENES.includes(hk)) bad.push(`훅 '${f.scenes[0]}' 은 ${tip ? "꿀팁 포맷에서 못 씀" : "꿀팁 포맷 전용"}`);
  if (sceneKind(f.scenes?.[0]) !== "hook") bad.push("첫 장면이 훅이 아님");
  if (sceneKind(f.scenes?.at(-1)) !== "allimi") bad.push("끝 장면이 알리미 카드가 아님");
  return bad;
}
const NEED_RE = /^(schedule|fare_nights|price_drop|compare_source|faq|new_ship|tip_sailing|cheapest_per_day|(itinerary_ports|price_history|compare_budget|month_departures|tip_cost|tip_compare|entry|checklist|warn|qa|cheap_departures|ship_size|same_ship_dates):\d+|ship_hype|korea_deal)$/;

const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const seoulToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());

// ── 포맷 창고
export function loadFormats(dir = FORMATS_DIR) {
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => ({ ...readJson(join(dir, f)), _file: join(dir, f) }));
}
const saveFormat = (f) => { const { _file, ...o } = f; writeFileSync(_file, JSON.stringify(o, null, 2) + "\n"); };

// ── 성적 읽기
export function loadMetrics(dir, { until, days = RULES.windowDays } = {}) {
  if (!dir || !existsSync(dir)) return [];
  const from = until ? addDays(until, -days) : "0000";
  const best = new Map(); // 게시물마다 h72 우선
  for (const f of readdirSync(dir).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort()) {
    const day = f.slice(0, 10);
    if (day < from || (until && day > until)) continue;
    let doc; try { doc = readJson(join(dir, f)); } catch { continue; }
    for (const p of doc.posts || []) {
      if (!p || p.score == null || !p.ig_media_id) continue;
      const old = best.get(p.ig_media_id);
      if (!old || (p.checkpoint === "h72" && old.checkpoint !== "h72")) best.set(p.ig_media_id, { ...p, _day: day, _published: String(p.published_at || day).slice(0, 10) });
    }
  }
  return [...best.values()];
}

// 점수 → 0~1(모든 게시물 안에서의 순위). 팔로워 수가 늘어 점수 크기가 바뀌어도 비교가 덜 흔들린다
export function percentiles(posts) {
  const s = posts.map((p) => p.score).sort((a, b) => a - b), n = s.length;
  return posts.map((p) => {
    if (n < 2) return { ...p, pct: 0.5 };
    let lo = 0; while (lo < n && s[lo] < p.score) lo++;
    let hi = lo; while (hi < n && s[hi] === p.score) hi++;
    return { ...p, pct: ((lo + hi - 1) / 2) / (n - 1) };
  });
}

export function statsBy(posts, keyOf, since = {}) {
  const out = {};
  for (const p of posts) {
    const k = keyOf(p); if (!k) continue;
    if (since[k] && p._published < since[k]) continue; // 재시험은 재시험 날부터 다시 센다
    const o = (out[k] ||= { n: 0, sum: 0, pctSum: 0 });
    o.n++; o.sum += p.score; o.pctSum += p.pct;
  }
  for (const o of Object.values(out)) { o.mean = +(o.sum / o.n).toFixed(2); o.pctMean = +(o.pctSum / o.n).toFixed(3); o.alpha = 1 + o.pctSum; o.beta = 1 + o.n - o.pctSum; }
  return out;
}

// ── 꿀팁 사실(data/tips/<선사>.json, 정보수집이 쌓음. 칸 설명은 data/tips/README.md)
//    verified(공식 페이지에서 근거 문구를 다시 찾음) 또는 manual(사람이 확인) 이고, 주소·확인일이 있는 것만 쓴다
export function loadTipItems(dir = process.env.CRUISE_TIPS_DIR || join(ROOT, "data", "tips")) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith("_")).flatMap((file) => {
    let d; try { d = readJson(join(dir, file)); } catch { return []; }
    const base = file.replace(/\.json$/, "");
    // 선사: 파일의 id(carnival·princess·msc)로 수집 일정과 맞춘다. 입국 파일(entry)은 선사 없음
    const lineKey = base === "entry" ? null : d.id || base, lineKo = lineKey ? (d.line_ko || String(d.line || lineKey).replace(/\s*크루즈$/, "")) : null;
    const seen = new Set();
    return (d.items || []).filter((it) => (it.verified === true || it.manual === true) && it.id && /^https:\/\//.test(it.url || "") && /^\d{4}-\d{2}-\d{2}$/.test(it.checked_at || "")).flatMap((it) => {
      const t = normTip(it); if (!t) return [];
      // 일정 길이 조건(예: '5일 이하', '6일 이상', '3~5일')이 붙은 사실은 조건마다 따로 둔다. 고를 때 편의 박수에 맞는 것만(fitsNights)
      t.days = t.days || daysOf(it.fact_ko) || daysOf(it.say);
      const k = `${t.topic}|${t.key}|${t.days ? `${t.days.min}-${t.days.max}` : ""}`; if (seen.has(k)) return []; seen.add(k); // 같은 항목·같은 조건이 여럿이면 앞(일반 방 등 기본) 하나
      const line = lineKey, line_ko = lineKo;
      return [{ ...t, orig_id: it.id, id: t.key, file: base, line, line_ko, src: { id: `tip-${it.id}`, name: `${it.source_name || line_ko || "공식"} — ${t.label || t.country || it.topic_ko || it.id}`, short: it.source_short || (line_ko ? `${line_ko} 공식` : it.source_name || "공식"), url: it.url, checked_at: it.checked_at, official_kind: it.official_kind || (line ? "cruise_line" : "government"), quote: it.quote_en || it.fact_ko || "" } }];
    });
  });
}
// 정보수집 칸(topic=분류, topic_ko, fact_ko, value, unit) → 쓰기 엔진 칸(cost / check / entry)
//  - cost : value 숫자 + unit "USD/인/일"·"USD/일" → 1인 1일 단가
//  - check: value 숫자 + say(~요체 한 문장, 숫자 포함, 업계 용어 없이) 가 있을 때만
//  - entry: country + need + ports(그 나라 항구 한국어 이름) + fee(숫자, 없으면 0) + apply_name 이 있는 요약 칸만
const TIP_LABEL = { gratuity: "팁", drink_package: "음료 패키지", wifi: "와이파이", dress_code: "정장의 밤", luggage: "가방", embarkation: "탑승", age: "나이" };
// 일정 길이 조건 읽기(항해 '일' 기준. N박 일정은 N+1일). 없으면 null
export function daysOf(text) {
  const s = String(text || "");
  let m = s.match(/(\d+)\s*~\s*(\d+)\s*일/); if (m) return { min: +m[1], max: +m[2] };
  m = s.match(/(\d+)\s*일\s*이하/); if (m) return { min: 1, max: +m[1] };
  m = s.match(/(\d+)\s*일\s*이상/); if (m) return { min: +m[1], max: 999 };
  m = s.match(/(\d+)\s*박\s*이하/); if (m) return { min: 1, max: +m[1] + 1 };
  m = s.match(/(\d+)\s*박\s*이상/); if (m) return { min: +m[1] + 1, max: 999 };
  return null;
}
export const fitsNights = (t, n) => !t.days || (n + 1 >= t.days.min && n + 1 <= t.days.max);
// 같은 topic 안에서도 무엇의 숫자인지 다른 사실은 표제·앞말을 따로 둔다(2026-12-10 대장: '탑승 2시간 전'은 틀림, 짐 부치기 마감임).
// 정보수집이 label_ko·value_pre 를 주면 그것을 쓴다
const CHECK_WORDS = [[/짐\s*부치기/, { label: "짐 부치기 마감", pre: "배 떠나기 " }], [/온라인\s*체크인/, { label: "온라인 체크인 마감" }]];
function checkWords(it) {
  if (it.label_ko) return { label: it.label_ko, ...(it.value_pre ? { pre: it.value_pre } : {}) };
  const hit = CHECK_WORDS.find(([re]) => re.test(`${it.fact_ko || ""} ${it.say || ""}`));
  return hit ? hit[1] : {};
}
const TIP_UNIT = { "회": "번", "개/인": "개", "개": "개", "분": "분", "세": "세", "kg": "kg", "잔/24시간": "잔" };
const COUNTRY_KO = { US: "미국", CA: "캐나다", JP: "일본", CN: "중국", TW: "대만", AU: "호주", NZ: "뉴질랜드", GB: "영국", UK: "영국", EU: "유럽(솅겐)", MX: "멕시코", KR: "한국" };
function normTip(it) {
  const label = it.label || TIP_LABEL[it.topic] || String(it.topic_ko || "").replace(/\(.*?\)/g, "").trim();
  if (["cost", "check", "entry"].includes(it.topic)) return { ...it, key: it.key || it.id }; // 엔진 칸으로 바로 쓴 것
  // "그 밖의 ○○"(topic …_other)는 대표 항목 대신 쓰이지 않게 비용 칸으로 쓰지 않는다(정보수집 12-10)
  if (!/_other$/.test(it.topic) && typeof it.value === "number" && /^USD\/(인\/)?일$/.test(it.unit || "") && it.value > 0)
    return { ...it, topic: "cost", key: it.topic, label, amount: it.value, currency: "USD", per: "person_night", basis: it.basis || it.fact_ko };
  if (it.need && Array.isArray(it.ports) && it.ports.length && it.apply_name)
    return { ...it, topic: "entry", key: it.country || it.topic, country: it.country_ko || COUNTRY_KO[it.country] || it.country, amount: typeof it.fee === "number" ? it.fee : 0, currency: it.fee_currency || "USD", basis: it.basis || it.fact_ko };
  if (typeof it.value === "number" && /\d/.test(it.say || ""))
    return { ...it, topic: "check", key: it.topic, label, unit: TIP_UNIT[it.unit] ?? it.unit, basis: it.basis || it.fact_ko, ...checkWords(it) };
  return null;
}
export const tipCosts = (T) => T.filter((t) => t.topic === "cost" && t.line && t.per === "person_night" && t.currency === "USD" && t.amount > 0 && t.label);
export const tipChecks = (T) => T.filter((t) => t.topic === "check" && t.line && typeof t.value === "number" && t.unit && t.label && /\d/.test(t.say || ""));
export const tipEntries = (T) => T.filter((t) => t.topic === "entry" && t.country && t.need && typeof t.amount === "number" && t.currency && t.apply_name && (t.ports || []).length);
const byLine = (A) => { const m = {}; for (const a of A) (m[a.line] ||= []).push(a); return m; };

// ── 지금 데이터로 그 포맷을 만들 수 있나(필요한 사실 칸이 실제로 있나)
export function factPool(root = ROOT) {
  const data = readdirSync(join(root, "data")).filter((f) => f.endsWith(".json")).map((f) => { try { return readJson(join(root, "data", f)); } catch { return null; } }).filter(Boolean);
  const phDir = join(root, "data", "price-history");
  const hist = existsSync(phDir) ? readdirSync(phDir).filter((f) => f.endsWith(".jsonl")).map((f) => ({
    file: f,
    rows: readFileSync(join(phDir, f), "utf8").split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean),
  })) : [];
  return { data, hist, tips: loadTipItems(join(root, "data", "tips")) };
}
export function needMet(need, pool) {
  const [k, nRaw] = need.split(":"), n = +nRaw || 0;
  const sched = pool.data.filter((d) => d.kind === "schedule");
  const sailings = pool.hist.map((h) => {
    const r = h.rows.filter((x) => x.amount != null && !x.sold_out);
    const last = r.at(-1);
    return last ? { file: h.file, ship: last.ship, depart: last.depart_date, nights: last.nights, perNight: last.amount / (last.nights || 1), days: new Set(h.rows.map((x) => x.observed)).size, rows: r } : null;
  }).filter(Boolean);
  switch (k) {
    case "schedule": return sched.some((d) => (d.fares || []).length && (d.itinerary || []).length);
    case "fare_nights": return pool.data.some((d) => (d.fares || []).some((f) => f.amount) && d.nights) || sailings.some((s) => s.nights);
    case "itinerary_ports": return pool.data.some((d) => (d.itinerary || []).filter((x) => x.port && x.port !== "바다 위").length >= n);
    case "price_history": return sailings.some((s) => s.days >= n);
    case "price_drop": return sailings.some((s) => { // 같은 방 종류의 최근 두 날짜 가격이 내림
      const byCabin = {}; for (const r of s.rows) (byCabin[r.cabin] ||= []).push(r);
      return Object.values(byCabin).some((a) => a.length >= 2 && a.at(-1).amount < a.at(-2).amount && a.at(-1).observed !== a.at(-2).observed);
    });
    case "compare_budget": { // 서로 다른 배 n척이 1박 가격 ±20% 안
      const ok = sailings.filter((s) => s.nights);
      return ok.some((a) => new Set(ok.filter((b) => Math.abs(b.perNight - a.perNight) / a.perNight <= 0.2).map((b) => b.ship)).size >= n);
    }
    case "month_departures": { const m = {}; for (const s of sailings) if (s.depart) (m[s.depart.slice(0, 7)] ||= new Set()).add(s.file); return Object.values(m).some((x) => x.size >= n); }
    // 비교 금액은 data 의 compare 칸에 { label:"제주 3박 호텔", amount, currency, src } 로 적힌 것만(출처 이름만 보고 판단하지 않음)
    case "compare_source": return pool.data.some((d) => (d.compare || []).some((c) => c.amount != null && c.src && (d.sources || []).some((s) => s.id === c.src)));
    case "faq": return pool.data.some((d) => d.kind === "guide" && d.question);
    case "new_ship": return pool.data.some((d) => d.kind === "ship" && (d.maiden_voyage || d.first_sailing));
    // 꿀팁(data/tips): 선사 한 곳의 1박 비용 n개 / 같은 항목이 선사 n곳 / 입국 n개 나라 / 선사 한 곳의 숫자 사실 n개
    case "tip_cost": return Object.values(byLine(tipCosts(pool.tips || []))).some((a) => a.length >= n);
    case "tip_compare": { const m = {}; for (const c of tipCosts(pool.tips || [])) (m[c.id] ||= new Set()).add(c.line); return Object.values(m).some((s) => s.size >= n); }
    case "entry": return new Set(tipEntries(pool.tips || []).map((e) => e.country)).size >= n;
    case "checklist": return Object.values(byLine(tipChecks(pool.tips || []))).some((a) => a.length >= n);
    case "tip_sailing": return sched.length > 0 || sailings.length > 0;
    // 2026-12-12 새 포맷: 쓰기 엔진(cloud/write.mjs)이 수집 결과로 다시 정확히 본다. 여기서는 창고에 재료가 있는지만
    case "warn": case "qa": return Object.values(byLine(tipChecks(pool.tips || []))).some((a) => a.length >= n);
    case "cheap_departures": return sailings.length >= n;
    case "cheapest_per_day": return sailings.some((s) => s.nights);
    // 2026-12-16 레퍼런스 포맷: 쓰기 엔진이 수집 결과로 다시 정확히 본다
    case "ship_hype": return pool.data.some((d) => d.kind === "ship" && d.gross_tonnage && d.length_m) || sailings.length > 0;
    case "korea_deal": return sailings.length > 0 || sched.length > 0;
    case "same_ship_dates": { const m = {}; for (const s of sailings) (m[s.ship] ||= new Set()).add(s.depart); return Object.values(m).some((x) => x.size >= n) || sailings.length > 0; }
    case "ship_size": return new Set(pool.data.filter((d) => d.kind === "ship" && d.gross_tonnage && d.passengers).map((d) => d.name_ko || d.id)).size >= n;
    default: return false;
  }
}
export const eligible = (f, pool) => (f.needs || []).every((x) => needMet(x, pool));

// 주제: data_id → data 파일 → 배·지역·가격대
export function topicOf(post, pool) {
  const d = pool.data.find((x) => x.id === post.data_id || x.slug === post.data_id);
  if (!d) return null;
  const fare = (d.fares || []).find((f) => f.amount);
  const perNight = fare && d.nights ? fare.amount / d.nights : null;
  const band = perNight == null ? null : perNight < 120 ? "1박 US$120 미만" : perNight < 200 ? "1박 US$120~200" : "1박 US$200 이상";
  const region = d.video?.region || d.region || ((d.itinerary || []).some((x) => /부산|제주|인천|속초/.test(x.port || "")) ? "한국 들름" : d.embark_port || null);
  return { ship: d.ship || d.name_ko || null, region, band };
}

// ── 톰슨 샘플링(씨앗 있는 난수: 같은 날 다시 돌려도 같은 답)
export function rng(seedText) {
  let h = 2166136261; for (const c of String(seedText)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gamma(k, r) { // Marsaglia–Tsang
  if (k < 1) return gamma(k + 1, r) * Math.pow(r(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x, v; do { const u1 = r() || 1e-12, u2 = r(); x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); v = 1 + c * x; } while (v <= 0);
    v = v * v * v; const u = r();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
const beta = (a, b, r) => { const x = gamma(a, r); return x / (x + gamma(b, r)); };

export function pickFormat(formats, stats, pool, r) {
  const ok = formats.filter((f) => (f.status === "주력" || f.status === "시험중") && eligible(f, pool));
  const main = ok.filter((f) => f.status === "주력"), trial = ok.filter((f) => f.status === "시험중");
  let side = r() < RULES.mainShare ? "주력" : "시험중";
  if (side === "주력" && !main.length) side = "시험중";
  if (side === "시험중" && !trial.length) side = "주력";
  let pool2 = side === "주력" ? main : trial;
  if (!pool2.length) return null;
  const fresh = pool2.filter((f) => (stats[f.id]?.n || 0) < RULES.minTrial);
  const why = side === "시험중" && fresh.length ? `새 포맷 ${RULES.minTrial}편 채우기` : "톰슨 샘플링";
  if (side === "시험중" && fresh.length) pool2 = fresh;
  let best = null;
  for (const f of pool2) { const s = stats[f.id] || { alpha: 1, beta: 1 }; const draw = beta(s.alpha, s.beta, r); if (!best || draw > best.draw) best = { id: f.id, name: f.name, status: f.status, draw: +draw.toFixed(3) }; }
  return { ...best, side, why };
}
// 훅 글꼴: 주력 70% / 시험 30%(시험 글꼴도 ${RULES.minTrial}편 먼저), 시험 쪽은 톰슨 샘플링. 성적은 편 data 의 video.font 로 잇는다
export function fontOf(post, pool) {
  const d = pool.data.find((x) => x.id === post.data_id || x.slug === post.data_id);
  return d ? d.video?.font || HOOK_FONTS.main : null;
}
export function pickFont(fontStats, r) {
  if (r() < RULES.mainShare) return { font: HOOK_FONTS.main, side: "주력" };
  const fresh = HOOK_FONTS.trial.filter((f) => (fontStats[f]?.n || 0) < RULES.minTrial);
  const cands = fresh.length ? fresh : [HOOK_FONTS.main, ...HOOK_FONTS.trial];
  let best = null;
  for (const f of cands) { const st = fontStats[f] || { alpha: 1, beta: 1 }; const d = beta(st.alpha, st.beta, r); if (!best || d > best.d) best = { f, d }; }
  return { font: best.f, side: "시험", why: fresh.length ? `새 글꼴 ${RULES.minTrial}편 채우기` : "톰슨 샘플링" };
}
export function pickTopic(topicStats, r) {
  const out = {};
  for (const [dim, st] of Object.entries(topicStats)) {
    let best = null; for (const [k, s] of Object.entries(st)) { const d = beta(s.alpha, s.beta, r); if (!best || d > best.d) best = { k, d }; }
    out[dim] = best?.k ?? null;
  }
  return out;
}

// ── 승격·탈락
export function decide(formats, stats, date) {
  const rated = formats.filter((f) => ["시험중", "주력"].includes(f.status) && (stats[f.id]?.n || 0) >= RULES.promoteMin);
  const order = rated.map((f) => stats[f.id].pctMean).sort((a, b) => a - b);
  const rankPct = (v) => (order.length < 2 ? 0.5 : order.filter((x) => x < v).length / (order.length - 1));
  const changes = [];
  for (const f of formats) {
    const s = stats[f.id], from = f.status;
    if (from === "탈락" && f.dropped_at && addDays(f.dropped_at, RULES.retestDays) <= date && !f.retested_at) {
      changes.push({ id: f.id, from, to: "시험중", why: `탈락 ${RULES.retestDays}일 지나 한 번 재시험`, set: { retested_at: date } });
      continue;
    }
    if (!s || !["시험중", "주력"].includes(from)) continue;
    const rp = rankPct(s.pctMean);
    if (s.n >= RULES.dropMin && order.length >= 3 && rp <= RULES.dropPct) changes.push({ id: f.id, from, to: "탈락", why: `${s.n}편, 평균 순위 ${Math.round(s.pctMean * 100)}%로 포맷 ${order.length}개 중 ${order.length - order.filter((x) => x < s.pctMean).length}등`, set: { dropped_at: date } });
    else if (from === "시험중" && s.n >= RULES.promoteMin && rp >= 0.5) changes.push({ id: f.id, from, to: "주력", why: `${s.n}편, 평균 순위 ${Math.round(s.pctMean * 100)}%로 포맷 ${order.length}개 중 ${order.length - order.filter((x) => x < s.pctMean).length}등`, set: { promoted_at: date } });
  }
  return changes;
}

// ── 후보 자동 검사(새 포맷 → 시험중)
export function checkCandidate(f, pool, known = []) {
  const fails = [];
  if (!/^[a-z0-9-]{3,40}$/.test(f.id || "")) fails.push("id 형식(영문 소문자·숫자·-)");
  if (known.some((k) => k.id === f.id && k._file !== f._file)) fails.push(`이미 있는 id: ${f.id}`);
  for (const k of ["name", "summary"]) if (!f[k]) fails.push(`${k} 없음`);
  if (!Array.isArray(f.needs) || !f.needs.length) fails.push("needs(필요한 사실 칸) 없음");
  for (const n of f.needs || []) { if (!NEED_RE.test(n)) fails.push(`모르는 사실 칸: ${n}`); else if (!needMet(n, pool)) fails.push(`지금 데이터에 없음: ${n}`); }
  for (const h of f.hook_kinds || []) if (!HOOK_KINDS.includes(h)) fails.push(`모르는 훅 종류: ${h}`);
  if (!(f.hook_kinds || []).length) fails.push("hook_kinds 없음");
  const sc = (f.scenes || []).join(" ");
  if ((f.scenes || []).length < 3 || (f.scenes || []).length > 7) fails.push("장면 수 3~7");
  if (!/알리미 카드/.test(sc)) fails.push("알리미 카드 장면이 없음(컨셉 장치)");
  for (const x of drawable(f)) fails.push(x);
  const d = f.duration_s || {};
  if (!(d.min >= RULES.durMin && d.max <= RULES.durMax && d.min <= d.max)) fails.push(`길이 ${RULES.durMin}~${RULES.durMax}초 밖`);
  const text = [f.name, f.summary, sc, f.hook_example || ""].join(" ");
  for (const b of BANNED) if (text.includes(b)) fails.push(`금지 문구: ${b}`);
  for (const [re, need] of HYPE) if (re.test(text) && !(f.hook_kinds || []).includes(need)) fails.push(`센 말에 맞는 근거 종류(${need})가 hook_kinds 에 없음`);
  if (/(채널|계정)\s*(화면|그대로|따라)|베끼/.test(text)) fails.push("다른 채널 화면 베끼기 표현");
  return { pass: !fails.length, fails };
}

// ── 보고서
export function weeklyReport({ date, formats, stats, posts, changes, candidates = [], share }) {
  const row = (f) => { const s = stats[f.id]; return `| ${f.name} (\`${f.id}\`) | ${f.status} | ${s?.n || 0} | ${s ? s.mean : "-"} | ${s ? Math.round(s.pctMean * 100) + "%" : "-"} | ${Math.round((share[f.id] || 0) * 100)}% |`; };
  const order = [...formats].sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || (stats[b.id]?.pctMean ?? -1) - (stats[a.id]?.pctMean ?? -1));
  return `# 주간보고 ${date}

최근 ${RULES.windowDays}일 게시물 ${posts.length}개(포맷 이름이 붙은 것 ${posts.filter((p) => p.format).length}개). 점수는 metrics/ 의 score(인스타 세션 점수 v1), 순위는 전체 게시물 안의 위치(0~100%).

## 포맷별 성적
| 포맷 | 상태 | 편수 | 평균 점수 | 평균 순위 | 다음 주 뽑힐 비율 |
|---|---|---|---|---|---|
${order.map(row).join("\n")}

## 승격·탈락
${changes.length ? changes.map((c) => `- ${c.id}: ${c.from} → ${c.to} (${c.why})`).join("\n") : "- 없음 (주력 승격은 3편 이상, 탈락은 5편 이상부터 판단)"}

## 새 후보
${candidates.length ? candidates.map((c) => `- ${c.name} (\`${c.id}\`): ${c.summary} → ${c.check.pass ? "검사 통과, 시험중" : "검사 실패: " + c.check.fails.join(", ")}`).join("\n") : "- 이번 주 새 후보 없음(kit/format-gen.mjs 를 안 돌렸거나 GEMINI_API_KEY 없음)"}

## 다음 주 비율
주력 약 ${Math.round(RULES.mainShare * 100)}% / 시험중 약 ${Math.round((1 - RULES.mainShare) * 100)}%. 새 포맷은 ${RULES.minTrial}편까지 먼저 뽑는다. 지금 데이터로 만들 수 없는 포맷은 건너뛴다.
`;
}

export function shareSim(formats, stats, pool, seed, n = 2000) {
  const r = rng(seed), cnt = {};
  for (let i = 0; i < n; i++) { const p = pickFormat(formats, stats, pool, r); if (p) cnt[p.id] = (cnt[p.id] || 0) + 1; }
  return Object.fromEntries(Object.entries(cnt).map(([k, v]) => [k, v / n]));
}

// ── CLI
function args() {
  const a = process.argv.slice(2), o = { cmd: a[0], rest: [] };
  for (let i = 1; i < a.length; i++) { if (a[i] === "--date") o.date = a[++i]; else if (a[i] === "--metrics") o.metrics = a[++i]; else if (a[i] === "--write") o.write = true; else o.rest.push(a[i]); }
  return o;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = args(), date = o.date || seoulToday();
  const metricsDir = o.metrics || process.env.CRUISE_METRICS_DIR || join(ROOT, "metrics");
  const formats = loadFormats(), pool = factPool();
  const posts = percentiles(loadMetrics(metricsDir, { until: date }));
  const since = Object.fromEntries(formats.filter((f) => f.retested_at).map((f) => [f.id, f.retested_at]));
  const stats = statsBy(posts, (p) => p.format, since);
  if (o.cmd === "pick") {
    const r = rng(`pick-${date}`);
    const f = pickFormat(formats, stats, pool, r);
    const tp = {}; for (const dim of ["ship", "region", "band"]) tp[dim] = statsBy(posts, (p) => topicOf(p, pool)?.[dim]);
    const res = { date, format: f, topic: pickTopic(tp, r), hook_font: pickFont(statsBy(posts, (p) => fontOf(p, pool)), r), metrics_posts: posts.length, skipped: formats.filter((x) => ["주력", "시험중"].includes(x.status) && !eligible(x, pool)).map((x) => x.id) };
    console.log(JSON.stringify(res, null, 2));
  } else if (o.cmd === "status") {
    const ch = decide(formats, stats, date);
    console.log(JSON.stringify({ date, stats, changes: ch }, null, 2));
    if (o.write) for (const c of ch) { const f = formats.find((x) => x.id === c.id); Object.assign(f, c.set, { status: c.to }); saveFormat(f); }
  } else if (o.cmd === "report") {
    const changes = decide(formats, stats, date);
    const candidates = formats.filter((f) => f.created && f.created >= addDays(date, -7) && f.origin?.startsWith("gemini")).map((f) => ({ ...f, check: f.check || checkCandidate(f, pool, formats) }));
    const md = weeklyReport({ date, formats, stats, posts, changes, candidates, share: shareSim(formats.map((f) => { const c = changes.find((x) => x.id === f.id); return c ? { ...f, status: c.to } : f; }), stats, pool, `share-${date}`) }); // 승격·탈락을 반영한 뒤의 비율
    const dir = join(ROOT, "주간보고"); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${date}.md`), md); console.log(`주간보고/${date}.md`);
  } else if (o.cmd === "check") {
    const file = resolve(o.rest[0] || ""); const f = { ...readJson(file), _file: file };
    const c = checkCandidate(f, pool, formats);
    console.log(JSON.stringify({ id: f.id, ...c }, null, 2));
    if (c.pass && f.status === "후보" && o.write) { f.status = "시험중"; f.checked_at = date; saveFormat(f); }
    process.exit(c.pass ? 0 : 1);
  } else {
    console.log("node kit/formats.mjs pick|status|report|check <파일> [--date YYYY-MM-DD] [--metrics DIR] [--write]");
    process.exit(2);
  }
}
