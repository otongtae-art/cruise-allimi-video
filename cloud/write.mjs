// 자동 쓰기(2026-12-09) — 수집 결과로 오늘 만들 편의 정보 파일(data json) 하나를 쓴다. cruise-video.yml 매일 흐름의 첫 단계.
//   node cloud/write.mjs [--recs <recs-날짜.json>] [--date YYYY-MM-DD] [--out <파일>] [--no-gemini]
// 입력: 수집 결과 recs-*.json(CRUISE_COLLECT_STATE 폴더 또는 collect/out 에서 가장 최근 것), data/price-history(가격 기록·환율),
//       kit/formats.mjs 의 포맷(가격이 내렸으면 price-drop, 아니면 pick-alert)
// 규칙
//  - 사실 칸(배·날짜·항구·금액·환율·출처 주소·확인일)은 수집 원자료에서 그대로 옮긴다. 계산은 이 파일이 하고, 근거(hook_evidence)를 붙인다
//  - Gemini 는 대본 문장만 다듬는다(GEMINI_API_KEY 가 있을 때). 다듬은 문장은 숫자·배 이름·항구가 원래 문장과 같아야 쓰고, 다르면 버린다
//  - 쓰고 나서 kit/brief.mjs·kit/lint-ko.mjs 를 통과해야 한다. 못 하면 다음 후보로(최대 3번). 그래도 안 되면 그날은 보류(종료 코드 3)
//  - 이미 다룬 배·출항일(보관함 ledger/written.json 의 30일 안 기록, 저장소 data/*.json)은 다시 쓰지 않는다
// 결과: 쓴 파일 경로를 표준 출력 마지막 줄과 $GITHUB_ENV(CRUISE_WRITTEN)에 남긴다
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { seoulNow, addDays } from "./due.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QUEUE = process.env.CRUISE_QUEUE || path.join(ROOT, "cloud", "queue");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes(k);
const log = (...a) => console.error("[write]", ...a);
const TODAY = arg("--date", seoulNow().date);
const MAX_TRIES = 3, REUSE_DAYS = 30;

// ── 입력 ──
function latestRecs() {
  if (arg("--recs")) return arg("--recs");
  const dirs = [process.env.CRUISE_COLLECT_STATE, process.env.COLLECT_OUT, path.join(ROOT, "collect", "out")].filter(Boolean);
  const files = dirs.flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /^recs-\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => path.join(d, f)) : []));
  files.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
  return files.at(-1);
}
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

// 이미 다룬 일정: 보관함 장부(30일) + 저장소 정보 파일
function usedKeys() {
  const keys = new Set();
  for (const e of readJson(path.join(QUEUE, "ledger", "written.json"), [])) if (e.date >= addDays(TODAY, -REUSE_DAYS)) keys.add(`${e.ship}|${e.depart_date}`);
  for (const f of fs.readdirSync(path.join(ROOT, "data")).filter((x) => x.endsWith(".json"))) {
    const d = readJson(path.join(ROOT, "data", f), {});
    for (const s of d.sailings || []) if (s.ship && s.depart_date) keys.add(`${s.ship}|${s.depart_date}`);
  }
  return keys;
}

// ── 글 도우미 ──
const hasBatchim = (w) => { const c = String(w).trim().slice(-1).charCodeAt(0); if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 !== 0; return /[013678]$/.test(w); };
const ieyo = (w) => `${w}${hasBatchim(w) ? "이에요" : "예요"}`;
const md = (iso) => { const [, m, d] = iso.split("-"); return `${+m}.${+d}`; };
const ymd = (iso) => { const [y, m, d] = iso.split("-"); return { y: +y, m: +m, d: +d }; };
const usd = (n) => `US$${Number(n).toLocaleString("en-US")}`;
const comma = (n) => Number(n).toLocaleString("en-US");
// 원화 말하기: 5% 안에 들게 만 원 단위, 안 되면 만·천 원
function krwWords(won) {
  const man = won / 1e4, r = Math.round(man);
  if (r >= 1 && Math.abs(r - man) / man <= 0.04) return { text: `${r}만 원`, claim: r * 1e4 };
  const m = Math.floor(man), c = Math.round((won - m * 1e4) / 1e3);
  if (c === 10) return { text: `${m + 1}만 원`, claim: (m + 1) * 1e4 };
  return { text: m ? `${m}만 ${c}천 원` : `${c}천 원`, claim: m * 1e4 + c * 1e3 };
}

// ── 출처 ──
const FX_SRC = {
  "fx-ecb": (b) => ({ id: "fx-ecb", name: "유럽중앙은행(ECB) 기준환율 — 원화·달러 교차 계산", short: "유럽중앙은행 기준환율", url: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html", checked_at: b.date, official_kind: "government", quote: `1달러 ${comma(b.rate)}원(${b.date}, EUR 기준 교차)` }),
  "exim-usd": (b) => ({ id: "exim-usd", name: "한국수출입은행 — 환율정보(매매기준율)", short: "한국수출입은행", url: "https://www.koreaexim.go.kr/wg/HPHKWG057M01", checked_at: b.date, official_kind: "government", quote: `USD 매매기준율 ${comma(b.rate)}(${b.date})` }),
};
function mainSource(c) {
  if (c.src === "ick") return { id: "ick", name: "MSC 공식 파트너 ICK — 이벤트 안내", short: "MSC 공식 파트너(ICK)", url: c.url, checked_at: c.checked_at, official_kind: "cruise_line_kr_agent", quote: c.fare.basis };
  if (c.src === "princess") return { id: "princess", name: `Princess Cruises 공식 — ${c.ship}`, short: "프린세스 크루즈 공식", url: c.url, checked_at: c.checked_at, official_kind: "cruise_line", quote: c.fare.basis };
  return { id: c.src, name: c.src, short: c.src, url: c.url, checked_at: c.checked_at, official_kind: "cruise_line", quote: c.fare.basis };
}
function shipSource(c) {
  const f = c.ship_facts?.src_file && path.join(ROOT, c.ship_facts.src_file);
  const d = f && readJson(f, null);
  const s = d?.sources?.find((x) => /ship/.test(x.id)) || d?.sources?.[0];
  return s ? { ...s, id: `ship-${s.id}` } : null;
}

// ── 한 후보 → 정보 파일 ──
function build(c, fmt) {
  const fare = c.fare, src = mainSource(c), fxb = c.krw_basis, fx = FX_SRC[fxb.src]?.(fxb);
  if (!fx) throw new Error(`환율 출처 모름: ${fxb.src}`);
  const ends = new Set([c.embark_port, c.disembark_port]);
  const calls = [...new Set(c.route.filter((p) => !ends.has(p)))];
  const n = c.nights, { y, m, d } = ymd(c.depart_date);
  const total = Math.round((fare.amount * fxb.rate) / 1e4) * 1e4;
  const perDay = krwWords((fare.amount * fxb.rate) / n);
  const taxWord = fare.tax_included ? "세금 포함" : "세금 별도";
  const fxDay = fxb.date.replaceAll("-", ".");
  const drop = (c.hook_evidence || []).find((h) => /^price_drop/.test(h.kind) && h.latest === fare.amount && h.currency === "USD");
  const dropKrw = drop ? krwWords(drop.diff * fxb.rate) : null;
  const usePrice = drop && dropKrw && dropKrw.claim >= 1e4;
  const where = c.korea_departure ? `${c.embark_port}에서 타는` : `${c.embark_port}에서 출발하는`;
  const fit = (c.fits || []).find((f) => !/직항|비행기로/.test(f)) || "크루즈를 처음 타 보는 분";
  const shipSrc = shipSource(c);
  const sources = [src, fx, ...(shipSrc ? [shipSrc] : [])];
  const slug = `auto-${String(c.ship_en || c.ship).replace(/\s+/g, "-")}-${c.depart_date}`.replace(/[^\w가-힣-]/g, "").toLowerCase();
  const id = `pck-${slug.replace(/^auto-/, "")}`;
  const portList = calls.length <= 3 ? calls.join(", ") : `${calls.slice(0, 2).join(", ")} 등`;

  // 대본(뼈대) — 숫자·이름은 여기서만 정한다. 첫 줄은 훅 숫자로 시작(gate 10)
  const say = [];
  if (usePrice) say.push(`1인 약 ${dropKrw.text} 내렸어요. ${where} ${n}박 크루즈예요.`);
  else say.push(`하루 약 ${perDay.text}꼴이에요. ${where} ${n}박 크루즈예요.`);
  say.push(`배는 ${c.ship}, ${y}년 ${m}월 ${d}일에 떠나요.`);
  say.push(!calls.length ? `항구에 들르지 않고 바다 위를 도는 일정이에요.`
    : calls.length === 1 ? `${calls[0]}에 들러요.${c.sea_days ? ` 바다 위에서 ${c.sea_days}일을 보내요.` : ""}`
    : `${portList}에 들러요. 항구는 모두 ${calls.length}곳이에요.`);
  say.push(usePrice ? `지금 1인 ${comma(fare.amount)}달러부터, ${ieyo(taxWord)}. 하루로 치면 약 ${ieyo(perDay.text)}.` : `지금 1인 ${comma(fare.amount)}달러부터, ${ieyo(taxWord)}. 원화로는 총 약 ${total / 1e4}만 원이에요.`);
  // 팁: 요금 조건 원문에 '선상팁(1일 $N)'이 있으면 한 문장 더(같은 출처)
  const tip = +((fare.not_included || []).join(" ").match(/팁\(1일 \$(\d+)\)/) || [])[1] || 0;
  if (tip) say[3] += ` 선상팁은 하루 ${tip}달러씩 따로 내요.`;
  say.push(`${fit}께 맞아요.`);

  const hookEv = [];
  if (usePrice) {
    hookEv.push({ kind: "가격 기록", claim: `${md(drop.from_date)}보다 1인 약 ${dropKrw.text} 내렸어요`, record_since: drop.since,
      price_history: [{ date: drop.from_date, amount: drop.from, src: src.id }, { date: drop.latest_date, amount: drop.latest, src: src.id }],
      calc: { usd: drop.diff, rate: fxb.rate, divide_by: 1, claim_krw: dropKrw.claim }, src: [src.id, fx.id], file: c.price_history?.file,
      note: `${drop.cabin} ${fare.occupancy} 1인. US$${drop.diff} × ${fxb.rate}원(${fxb.date})` });
  }
  hookEv.push({ kind: "숫자 충격", claim: `하루로 치면 약 ${perDay.text}`, calc: { usd: fare.amount, rate: fxb.rate, divide_by: n, claim_krw: perDay.claim }, src: [src.id, fx.id],
    note: `US$${fare.amount} × ${fxb.rate}원 ÷ ${n}박` });

  const facts = [
    { id: "f-ship", label: "배", text: c.ship, src: src.id },
    { id: "f-date", label: "출발", text: `${y}.${m}.${d} ${c.embark_port}`, src: src.id },
    { id: "f-nights", label: "기간", text: `${n}박`, value: n, src: src.id },
    { id: "f-fare", label: `${fare.cabin} ${fare.occupancy} 1인`, text: `${usd(fare.amount)}부터 · ${taxWord}`, value: fare.amount, src: src.id },
    { id: "f-krw", label: `원화로(1달러 ${comma(fxb.rate)}원, ${fxb.date})`, text: `총 약 ${total / 1e4}만 원`, value: total / 1e4, src: fx.id },
    ...(tip ? [{ id: "f-tip", label: "선상팁", text: `1인 1일 US$${tip} 따로`, value: tip, src: src.id }] : []),
    ...(calls.length ? [{ id: "f-ports", label: "들르는 항구", text: `${calls.length}곳`, value: calls.length, src: src.id }] : []),
    ...(usePrice ? [{ id: "f-drop", label: `${md(drop.from_date)}보다(${drop.cabin})`, text: `US$${drop.diff} 내림(${usd(drop.from)} → ${comma(drop.latest)})`, value: drop.diff, src: src.id }] : []),
    ...(c.ship_facts?.passengers && shipSrc ? [{ id: "f-guests", label: `${c.ship} 승객`, text: `${comma(c.ship_facts.passengers)}명`, value: c.ship_facts.passengers, src: shipSrc.id }] : []),
  ];
  const alertKind = usePrice ? "가격 알림" : "추천 알림";
  const titleKey = `${c.embark_port} 출발 ${n}박`;
  const data = {
    schema_version: 1, id, kind: "schedule", format: fmt, slug, auto: { written_at: new Date().toISOString(), by: "cloud/write.mjs", recs_region: c.region },
    title: `${titleKey}, ${c.ship}`, summary: `${y}년 ${m}월 ${d}일 ${c.embark_port} 출발 ${n}박, ${fare.occupancy} 1인 ${usd(fare.amount)}부터(${taxWord})`,
    status: "확인됨", checked_at: c.checked_at, recheck_due: addDays(TODAY, 7), scope_note: `${src.short} 기준`, korea_departure: !!c.korea_departure,
    sources, line: c.line, ship: c.ship, depart_date: c.depart_date, nights: n, embark_port: c.embark_port, disembark_port: c.disembark_port,
    sailings: [{ line: c.line, ship: c.ship, depart_date: c.depart_date, nights: n, embark_port: c.embark_port, disembark_port: c.disembark_port, route: c.route, src: src.id }],
    fares: [{ ...fare, source: src.id, krw_approx: { amount: total, rate: fxb.rate, rate_date: fxb.date, src: fx.id } }],
    facts,
    allimi: { kind: alertKind, rows: [
      { k: "배", v: c.ship, v3: c.ship },
      { k: "언제", v: `${y}.${m}.${d} 출발`, v3: `${y}.${m}.${d} 출발` },
      { k: "어디서", v: `${c.embark_port} 출발`, v3: `${c.embark_port} 출발` },
      { k: "며칠", v: `[${n}박]${calls.length ? ` · 항구 ${calls.length}곳` : ""}`, v3: `[${n}박]${calls.length ? ` · 항구 ${calls.length}곳` : ""}` },
      { k: "얼마부터", v: `1인 [${usd(fare.amount)}]부터`, s: `${fare.occupancy} · ${taxWord}`, v3: `1인 [${usd(fare.amount)}]부터` },
      { k: "이런 분께", v: fit, who: true, v3: splitTwo(fit) },
    ] },
    video: {
      template: "schedule", badge: alertKind, design: "v3", font: "blackhan", body_font: "pretendard", speed: 1,
      stock: { clip: "deck-horizon.mp4" }, headline: ["", `${titleKey}`],
      end_line: "이런 알림 받으려면 구독, 정리본은 설명란", end_say: "이런 알림 받으려면 구독하세요. 정리본은 설명란에 있어요.",
      hook_evidence: hookEv,
      scenes: [
        { use: "hook", alert: { kind: alertKind, line: c.ship, sub: `${y}.${m}.${d} ${c.embark_port} 출발` }, clip: "deck-horizon.mp4", dur: 3.4,
          num_title: `${titleKey} 크루즈`,
          ...(usePrice ? { num: dropKrw.text, num_arrow: "down", num_badge: "내렸어요", num_sub: [`${usd(drop.from)} → ${comma(drop.latest)}`, `${md(drop.from_date)} → ${md(drop.latest_date)}, 1인 기준`] }
            : { num: perDay.text, num_badge: "하루에", num_sub: [`1인 ${usd(fare.amount)} ÷ ${n}박`, `1달러 ${comma(fxb.rate)}원 · ${fxDay} 기준`] }),
          say: say[0] },
        { use: "v3", src: src.id, enter: ["stamp", "rise"], broll: ["sea-travel-ship.mp4", "ship-night-sea.mp4"], say: say[1],
          chunks: [{ label: "어떤 배?", big: c.ship.replace(/ /, "\n"), max: 120, ...(c.ship_facts?.passengers && shipSrc ? { sub: `승객 ${comma(c.ship_facts.passengers)}명` } : {}) },
            { label: "언제 떠나요?", big: `${y}.${m}.${d}`, max: 110, sub: `${c.embark_port} 출발 · ${n}박` }] },
        { use: "v3", src: src.id, enter: ["stamp"], broll: ["deck-aerial-wake.mp4", "ship-night-calm.mp4"], say: say[2],
          chunks: [{ label: "어디 들러요?", big: calls.length ? `항구 [${calls.length}곳]` : "바다 위 일정", max: 130 }],
          ...(calls.length ? { route: { stops: calls.slice(0, 6).map((p) => ({ name: p, ...(c.korea_ports?.includes(p) ? { hi: true, tag: "한국" } : {}) })) } } : {}) },
        { use: "v3", src: src.id, enter: ["stamp", "rise"], broll: ["sunset-sea.mp4", "wake-blue.mp4"], say: say[3],
          chunks: [{ label: "얼마예요?", big: usd(fare.amount), wheel: true, max: 150, sub: `1인부터 · ${taxWord}` },
            usePrice ? { big: `하루 약 ${perDay.text}`, mark: true, max: 96, sub: [`총 약 ${total / 1e4}만 원`, `1달러 ${comma(fxb.rate)}원 · ${fxDay} 기준`] }
              : { big: `총 약 ${total / 1e4}만 원`, mark: true, max: 96, sub: [`1달러 ${comma(fxb.rate)}원`, `${fxDay} 기준`] }] },
        { use: "allimi", src: src.id, broll: ["deck-view-sea.mp4", "sunset-sea.mp4"], dur: 4.2, say: say.at(-1) },
      ],
    },
    card: { dm: true, cover_kicker: `${alertKind} · ${y}년 ${m}월`, cover_title: `${c.embark_port} 출발 [${n}박]`, cover_sub: `${c.ship} · 1인 ${usd(fare.amount)}부터(${fare.occupancy}, ${taxWord})`,
      last_line: "이런 알림 받으려면 팔로우, 정리본은 댓글에 '정리본'", last_say: "이런 알림 받으려면 팔로우하세요. 정리본은 댓글에 '정리본'이라고 남겨 주세요." },
    posts: {
      youtube_title: `${titleKey} ${c.ship}, 1인 ${usd(fare.amount)}부터 #크루즈`,
      youtube_description: `${alertKind} · ${src.short} 기준(확인 ${c.checked_at.replaceAll("-", ".")}).\n${c.ship} ${y}년 ${m}월 ${d}일 ${c.embark_port} 출발 ${n}박.${calls.length ? ` ${calls.join("·")}(항구 ${calls.length}곳).` : ""}\n${fare.cabin} ${fare.occupancy} 1인 ${usd(fare.amount)}부터, ${taxWord}. 원화 총 약 ${total / 1e4}만 원(1달러 ${comma(fxb.rate)}원, ${fx.short} ${fxb.date}).\n출처: ${sources.map((s) => new URL(s.url).hostname).join(", ")}`,
      instagram_first_line: `${c.ship} ${y}년 ${m}월 ${d}일 ${c.embark_port} 출발 ${n}박, 1인 ${usd(fare.amount)}부터`,
      instagram_caption: `${c.embark_port}에서 떠나는 ${n}박.${calls.length ? ` ${calls.join("·")}에 들러요.` : ""} ${fare.occupancy} 1인 ${usd(fare.amount)}부터(${taxWord}), 원화 총 약 ${total / 1e4}만 원. ${src.short} 기준(확인 ${c.checked_at.replaceAll("-", ".")}).`,
      instagram_hashtags: ["크루즈", "크루즈여행", c.korea_departure ? "부산크루즈" : "해외크루즈"],
    },
    brief: {
      type: 1, type_name: "새 일정·추천 하나(추천 알림)", promise: `${c.embark_port} 출발 ${n}박 크루즈 하나 — 배·날짜·항구·가격까지`,
      promise_keys: [c.embark_port, `${n}박`, comma(fare.amount), c.ship],
      facts: facts.map((f) => ({ text: `${f.label}: ${f.text}`, src: f.src })),
      example: `${c.ship} ${y}년 ${m}월 ${d}일 ${c.embark_port} 출발 ${n}박, 1인 ${usd(fare.amount)}부터`,
      empty: [], end: "정리본(알리미 카드와 같은 모양) — 댓글 '정리본' → DM",
    },
  };
  return { data, say };
}
// 카드 '이런 분께' 두 줄(가운데 가까운 띄어쓰기)
function splitTwo(t) {
  if (t.replace(/\s/g, "").length <= 8 || !t.includes(" ")) return t;
  let best = 0, cost = 1e9;
  for (let i = 0; i < t.length; i++) if (t[i] === " ") { const c = Math.abs(i - t.length / 2); if (c < cost) { cost = c; best = i; } }
  return [t.slice(0, best), t.slice(best + 1)];
}

// ── Gemini 다듬기(문장만). 숫자·이름이 하나라도 바뀌면 버린다 ──
const keyTokens = (s, names) => [...(s.match(/\d[\d,.]*/g) || []), ...names.filter((n) => s.includes(n))].sort().join("|");
async function polish(say, names) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || flag("--no-gemini")) return { say, used: false };
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const prompt = `다음은 크루즈 알림 짧은 영상의 내레이션 ${say.length}줄입니다. 줄마다 더 자연스러운 한국어 구어체(~요체)로 다듬어 주세요.
규칙: 숫자·날짜·금액·배 이름·항구 이름은 한 글자도 바꾸거나 빼거나 더하지 마세요. 새 사실을 더하지 마세요. 줄 수와 순서를 지키고, 줄마다 길이는 원래와 비슷하게(±15%). '역대급·최저가·마감 임박' 같은 과장은 쓰지 마세요. 첫 줄은 원래처럼 숫자로 시작하세요.
JSON 배열(문자열 ${say.length}개)로만 답하세요.
${JSON.stringify(say)}`;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.4 } }) });
    const j = await r.json();
    const out = JSON.parse((j.candidates?.[0]?.content?.parts || []).map((x) => x.text || "").join("").trim() || "null");
    if (!Array.isArray(out) || out.length !== say.length) return { say, used: false, why: "모양이 다름" };
    const kept = say.map((s, i) => {
      const t = String(out[i] || "").trim();
      const ok = t && keyTokens(t, names) === keyTokens(s, names) && Math.abs(t.length - s.length) <= Math.max(4, s.length * 0.2) && (i > 0 || /^\D{0,4}\d/.test(t) === /^\D{0,4}\d/.test(s));
      return ok ? t : s;
    });
    return { say: kept, used: true, changed: kept.filter((t, i) => t !== say[i]).length };
  } catch (e) { return { say, used: false, why: String(e.message).slice(0, 120) }; }
}

function checkFile(file) {
  const res = [];
  for (const k of ["kit/brief.mjs", "kit/lint-ko.mjs"]) {
    try { execFileSync("node", [k, file], { cwd: ROOT, stdio: "pipe" }); res.push({ k, ok: true }); }
    catch (e) { res.push({ k, ok: false, out: String(e.stdout || "").split("\n").filter((l) => /보류|S1|빠짐|없음/.test(l)).slice(0, 4).join(" / ") }); }
  }
  return res;
}

// ── 실행 ──
const recsFile = latestRecs();
if (!recsFile) { log("수집 결과(recs-*.json)가 없어요 — 그날은 보류"); process.exit(3); }
const recs = readJson(recsFile, {});
const used = usedKeys();
const all = Object.values(recs.regions || {}).flat()
  .filter((c) => c.fare?.currency === "USD" && c.krw_basis?.rate && c.nights > 0 && c.route?.length)
  .filter((c) => !used.has(`${c.ship}|${c.depart_date}`));
// 순서: 가격 내림 근거가 있는 것 → 한국 출발 → 박당 가격 낮은 것
const drops = (c) => (c.hook_evidence || []).some((h) => /^price_drop/.test(h.kind) && h.latest === c.fare.amount);
all.sort((a, b) => (drops(b) - drops(a)) || (b.korea_departure - a.korea_departure) || (a.per_night - b.per_night));
log(`수집 결과 ${path.basename(recsFile)} · 후보 ${all.length}개(이미 다룬 ${used.size}개 제외)`);

let done = null;
for (const [i, c] of all.slice(0, MAX_TRIES).entries()) {
  const fmt = drops(c) ? "price-drop" : "pick-alert";
  try {
    const { data, say } = build(c, fmt);
    const names = [c.ship, c.embark_port, ...c.route];
    const p = await polish(say, names);
    // 다듬은 문장을 장면에 다시 넣는다(장면 순서 = say 순서)
    data.video.scenes.forEach((s, k) => { s.say = p.say[k]; });
    data.auto.gemini = p.used ? { changed: p.changed ?? 0 } : { skipped: p.why || "키 없음" };
    const out = arg("--out", path.join(ROOT, "data", `${data.slug}.json`));
    fs.writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
    const chk = checkFile(out);
    const chars = data.video.scenes.reduce((a, s) => a + s.say.length, 0);
    log(`시도 ${i + 1}: ${c.ship} ${c.depart_date} (${fmt}) 대본 ${chars}자 · ${chk.map((x) => `${x.k.split("/")[1]} ${x.ok ? "통과" : "보류 " + x.out}`).join(", ")}`);
    if (chk.every((x) => x.ok) && chars >= 165 && chars <= 240) { done = { out, c, fmt }; break; }
    fs.rmSync(out, { force: true });
  } catch (e) { log(`시도 ${i + 1} 실패: ${c.ship} ${c.depart_date} — ${String(e.message).slice(0, 200)}`); }
}
if (!done) { log("3번 안에 통과한 후보가 없어 오늘은 보류"); process.exit(3); }
// 장부: 30일 안에 같은 배·출항일을 다시 쓰지 않게
const ledF = path.join(QUEUE, "ledger", "written.json");
const led = readJson(ledF, []);
led.push({ date: TODAY, ship: done.c.ship, depart_date: done.c.depart_date, format: done.fmt, data_file: path.relative(ROOT, done.out).replace(/\\/g, "/") });
fs.mkdirSync(path.dirname(ledF), { recursive: true });
fs.writeFileSync(ledF, JSON.stringify(led, null, 1) + "\n");
const rel = path.relative(ROOT, done.out).replace(/\\/g, "/");
if (process.env.GITHUB_ENV) fs.appendFileSync(process.env.GITHUB_ENV, `CRUISE_WRITTEN=${rel}\n`);
console.log(rel);
