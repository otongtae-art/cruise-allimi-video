// 기획 단계(쓰기 앞) — 12-21 대표 "항상 새로운 기획을 창조해 내야하고 항상 영상에 대한 기획이 달라야해 이 과정도 전부 자동화 시켜줘"
//
//   그날 데이터(배·날짜·항구·가격·가격 변화)에서 "이 편만의 한 가지 주장(claim)"을 뽑고,
//   다섯 축(각도·훅 방식·이야기 구조·화면 장치·끝 질문)을 조합해 기획서(JSON)를 만든다.
//   기획 장부(queue/ledger/plans.json)의 최근 편과 지문이 겹치면 FAIL → 다른 조합(여러 번) → 그래도 안 되면 다음 주장(다음 데이터).
//
//   고정(바뀌지 않는 것): 알리미 알림 컨셉·띵·채널 표시·끝 카드·글꼴·색·목소리, 콘텐츠_기준.md, 사실은 데이터 값만.
//   Gemini(무료 등급)가 있으면 데이터에서 새 각도를 제안받고 문장을 다듬는다 — 숫자·이름이 데이터와 하나라도 다르면 버린다.
//   키가 없거나 실패하면 규칙 조합만으로도 겹치지 않는 기획이 나온다(자동 게시가 멈추지 않게).
//
// 쓰기:
//   node cloud/plan.mjs --recs <recs.json> [--date YYYY-MM-DD] [--ledger <plans.json>] [--out <plan.json>] [--no-gemini] [--no-ledger]
//   node cloud/plan.mjs --recs <recs.json> --practice 7 [--date ...]     같은 데이터로 7일치 연습(장부는 임시), 표로 보여 줌
//   node cloud/plan.mjs --check <plan.json> [--ledger ...]               장부와 겹침 검사만(gate 가 부름)
//   node cloud/plan.mjs --to-q4 <plan.json> --out <q4 명세.json>          기획서 → kit/q4.mjs 명세(장면·대본·알림·컷)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QUEUE = process.env.CRUISE_QUEUE || path.join(ROOT, "cloud", "queue");
const argv = process.argv.slice(2);
const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const flag = (k) => argv.includes(k);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const log = (...a) => console.error("[plan]", ...a);
const addDays = (d, n) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const seoulToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
function rng(seed) { let x = hash(seed) || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const shuffle = (a, r) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// ── 지문·장부 ──
export const AXES = ["angle", "hook", "structure", "device", "ask"];
export const RULES = { days: 30, near_days: 6, same_axes_max: 2, first_line_sim_max: 0.5 }; // 30일 안 축 5개 중 3개 이상 같으면 FAIL, 7일(오늘 + 앞 6일) 안 같은 각도·같은 화면 장치 FAIL
const bigrams = (s) => { const t = String(s).replace(/[^가-힣a-z0-9]/gi, ""); const out = new Set(); for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2)); return out; };
export const textSim = (a, b) => { const A = bigrams(a), B = bigrams(b); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n++; return n / (A.size + B.size - n); };
export const fingerprint = (p) => ({ date: p.date, id: p.id, angle: p.angle.id, hook: p.hook, structure: p.structure, device: p.device, ask: p.ask, ship: p.subject.ship, route: p.subject.route_key, depart_date: p.subject.depart_date, first_line: p.lines[0].say });
export function checkPlan(p, ledger, today = p.date) {
  const fp = fingerprint(p), fails = [];
  for (const e of ledger) {
    if (!e.date || e.date >= today || e.date < addDays(today, -RULES.days) || e.id === fp.id) continue;
    const same = AXES.filter((k) => e[k] && e[k] === fp[k]);
    if (same.length > RULES.same_axes_max) fails.push(`${e.date} 편과 축 ${same.length}개 같음(${same.join("·")})`);
    if (e.first_line && textSim(e.first_line, fp.first_line) >= RULES.first_line_sim_max) fails.push(`${e.date} 편과 첫 문장이 비슷함(${e.first_line} ↔ ${fp.first_line})`);
    if (e.ship && e.ship === fp.ship && e.depart_date === fp.depart_date) fails.push(`${e.date} 편과 같은 배·같은 출항일(${fp.ship} ${fp.depart_date})`);
    if (e.date >= addDays(today, -RULES.near_days)) {
      if (e.angle === fp.angle) fails.push(`${e.date} 편과 같은 각도(${fp.angle}) — 7일 안 금지`);
      if (e.device === fp.device) fails.push(`${e.date} 편과 같은 화면 장치(${fp.device}) — 7일 안 금지`);
    }
  }
  return { ok: !fails.length, fails };
}

// ── 데이터 → 일정 ──
const usd = (n) => `${Math.round(n).toLocaleString("en-US")}달러`;
const md = (d) => { const [, m, dd] = d.split("-"); return `${+m}월 ${+dd}일`; };
const mon = (d) => `${+d.split("-")[1]}월`;
export function krwText(won) { // 천 원 단위, "약 10만 8천 원"
  const k = Math.round(won / 1000), man = Math.floor(k / 10), cheon = k % 10;
  return `약 ${man ? `${man}만${cheon ? " " : ""}` : ""}${cheon ? `${cheon}천` : ""} 원`.replace("약  ", "약 ");
}
// 받침에 맞는 조사(로/으로, 이/가, 은/는, 을/를, 이냐/냐)
const jong = (w) => { const t = String(w).replace(/[^가-힣0-9]/g, "").slice(-1); if (/[0-9]/.test(t)) return "0136".includes(t) ? 1 : 0; const c = t.charCodeAt(0) - 0xac00; return c < 0 || c > 11171 ? 0 : (c % 28 === 0 ? 0 : c % 28 === 8 ? 8 : 1); };
const J = (w, pair) => { const j = jong(w), [a, b] = pair.split("/"); if (pair === "으로/로") return w + (j && j !== 8 ? "으로" : "로"); return w + (j ? a : b); };
const clean = (s) => String(s || "").replace(/\s*\(.*?\)/g, "").trim();
function sailings(recs) {
  const fxUSD = recs.fx?.per?.USD;
  const fromRegion = Object.values(recs.regions || {}).flat().map((c) => ({ ...c, amount: c.fare?.amount, cabin: c.fare?.cabin, occupancy: c.fare?.occupancy, tax_included: c.fare?.tax_included, basis: c.fare?.basis, _r: true }));
  const have = new Set(fromRegion.map((c) => `${c.ship}|${c.depart_date}`));
  const all = [...fromRegion, ...(recs.pool || []).filter((c) => !have.has(`${c.ship}|${c.depart_date}`))];
  return all.filter((c) => c.ship && c.depart_date && c.nights > 0 && Array.isArray(c.route) && c.route.length >= 2 && (c.currency || c.fare?.currency || "USD") === "USD" && c.amount > 0)
    .map((c) => {
      const rate = c.krw_basis?.rate || fxUSD, calls = [...new Set(c.route.slice(1, -1).map(clean))].filter((x) => x && x !== clean(c.embark_port));
      const tip = +(String(c.basis || "").match(/선상팁\(1일 \$(\d+)/)?.[1] || 0) || null;
      return { key: `${c.ship}|${c.depart_date}`, ship: c.ship, line: c.line, region: c.region, depart: c.depart_date, nights: c.nights, embark: clean(c.embark_port), disembark: clean(c.disembark_port), route: c.route.map(clean), route_key: c.route.map(clean).join(">"),
        calls, sea_days: c.sea_days ?? null, usd: c.amount, rate, fx_date: c.krw_basis?.date || recs.fx?.date, krw: Math.round(c.amount * rate), cabin: c.cabin || "", occupancy: c.occupancy || "2인 1실", tax_included: !!c.tax_included, tip,
        korea: !!c.korea_departure, access: c.access || null, fits: c.fits || [], src: c.src, url: c.url, checked_at: c.checked_at, inRegions: !!c._r };
    });
}
const cabinWord = (s) => (/인테리어|창 없는|inside|interior/i.test(s.cabin) ? "창 없는 방" : /오션뷰|창문|ocean/i.test(s.cabin) ? "창 있는 방" : /발코니|balcony/i.test(s.cabin) ? "발코니 방" : "가장 싼 방");
const roundTrip = (s) => s.embark === s.disembark;
const KOREA_PORTS = /^(부산|인천|제주|속초|여수|포항|동해|울산)$/;

// ── 주장(각도) 만들기 — 데이터에 있을 때만 생긴다(목록을 고정하지 않음: Gemini 가 새 각도를 더함) ──
// 주장 = { angle:{id,label,claim}, subject, hero:{value,unit,say}, facts:[{say,noti}], flip:{say,noti}, answer:{say,noti}, options:[a,b], hooks:{kind: say}, tease, extra }
const nameOf = (s) => s.ship;
function baseFacts(s) {
  return {
    ship: { say: `${nameOf(s)}, ${s.embark} ${roundTrip(s) ? "왕복" : "출발"} ${s.nights}박이에요.`, noti: { kind: "ship", title: nameOf(s), text: `${s.embark} 출발 · ${s.disembark} 도착 · ${s.nights}박` } },
    route: s.calls.length >= 2 ? { say: `${s.calls.slice(0, 4).join(", ")}${s.calls.length > 4 ? " 등" : ""} ${s.calls.length}곳을 들러요.`, noti: { kind: "route", title: `들르는 항구 ${s.calls.length}곳`, chips: s.calls.slice(0, 4) } } : null,
    terms: { say: `${cabinWord(s)} 1인 기준, 세금은 ${s.tax_included ? "포함이에요" : "따로예요"}.`, noti: { kind: "terms", title: "요금 기준", text: `${cabinWord(s)} · 1인(${s.occupancy}) · 세금 ${s.tax_included ? "포함" : "별도"}` } },
    perday: { say: `하루 ${krwText(s.krw / s.nights)}꼴이에요.`, noti: { kind: "calc", title: "하루로 치면", from: `${usd(s.usd)} ÷ ${s.nights}박 ≈ ${(s.usd / s.nights).toFixed(1)}달러`, value: krwText(s.krw / s.nights) } },
    price: { say: `${md(s.depart)} 출발, 1인 ${usd(s.usd)}예요.`, noti: { kind: "price", title: `${md(s.depart)} 출발 · 1인`, value: String(Math.round(s.usd)), unit: "달러" } },
    krw: { say: `원화로 ${krwText(s.krw)}이에요.`, noti: { kind: "calc", title: "원화로", from: `${usd(s.usd)} × ${Math.round(s.rate).toLocaleString("en-US")}원`, value: krwText(s.krw) } },
  };
}
function claimsOf(S) {
  const out = [], byShipRoute = {};
  for (const s of S) (byShipRoute[`${s.ship}|${s.route_key}|${s.nights}`] ||= []).push(s);
  // 1) 같은 배·같은 일정, 날짜만 다른데 값 차이
  for (const g of Object.values(byShipRoute)) {
    const d = [...new Map(g.map((s) => [s.depart, s])).values()].sort((a, b) => a.usd - b.usd);
    if (d.length < 2) continue;
    const lo = d[0], hi = d.at(-1), gap = Math.round(hi.usd - lo.usd); if (gap < 60) continue;
    const mid = d.length > 2 ? d[Math.floor(d.length / 2)] : null, F = baseFacts(lo);
    const rows = [[`${md(hi.depart)} 출발`, usd(hi.usd)], ...(mid ? [[`${md(mid.depart)} 출발`, usd(mid.usd)]] : []), [`${md(lo.depart)} 출발`, "?"]];
    out.push({ angle: { id: "date-gap", label: "날짜만 바꾼 값 차이", claim: `${lo.ship} 같은 일정, 날짜만 바꿔도 ${usd(gap)} 차이` }, subject: lo, others: d,
      hero: { value: String(gap), unit: "달러", say: `${usd(gap)} 차이` },
      facts: [F.ship, F.route].filter(Boolean),
      flip: { say: `그런데 ${md(hi.depart)} 출발은 ${usd(hi.usd)}예요.`, noti: { kind: "compare", title: "출발일마다 달라요", rows } },
      answer: { say: `가장 싼 날은 ${md(lo.depart)}, ${usd(lo.usd)}예요.`, noti: { kind: "price", title: `가장 싼 날 · ${md(lo.depart)}`, value: String(Math.round(lo.usd)), unit: "달러", mark: `${["", "", "두", "세", "네", "다섯"][Math.min(5, d.length)] || d.length} 날짜 중 최저` } },
      extra: [F.terms, F.perday], options: [`${mon(lo.depart)} ${usd(lo.usd)}`, `${mon(hi.depart)} ${usd(hi.usd)}`],
      hooks: { "gap-q": `같은 일정인데 ${usd(gap)} 차이?`, "big-number": `날짜만 바꿨는데 ${J(usd(gap), "이/가")} 달라요.`, contrast: `${J(mon(lo.depart), "이냐/냐")} ${J(mon(hi.depart), "이냐/냐")}, ${J(usd(gap), "이/가")} 갈려요.`, riddle: `같은 배 ${lo.nights}박, 언제가 ${usd(gap)} 쌀까요?` },
      tease: { promise: "어느 날이 싼지 끝에 알려요.", reveal: "가장 싼 날짜는 끝에 공개해요.", count: `날짜 ${d.length}개, 끝에 순서대로 알려요.` }, score: gap / hi.usd });
  }
  for (const s of S.filter((x) => x.inRegions)) {
    const F = baseFacts(s), per = s.krw / s.nights;
    // 2) 하루 값 환산
    out.push({ angle: { id: "per-day", label: "하루 값으로 쪼개 보기", claim: `${s.ship} ${s.nights}박, 하루 ${krwText(per)}` }, subject: s,
      hero: { value: krwText(per).replace(/^약 /, ""), unit: "", say: `하루 ${krwText(per)}` },
      facts: [F.ship, F.route || F.price].filter(Boolean),
      flip: { say: `그런데 이건 숙소에 밥, 이동까지 합친 값이에요.`, noti: { kind: "terms", title: "요금에 들어 있는 것", text: "선실 · 식사 · 항구 사이 이동" } },
      answer: { say: `${s.nights}박 전부 1인 ${usd(s.usd)}, ${krwText(s.krw)}이에요.`, noti: F.krw.noti },
      extra: [F.terms, F.price], options: null,
      hooks: { "big-number": `하루 ${krwText(per)}에 바다 위 호텔이에요.`, myth: `크루즈는 비싸다? 하루 ${krwText(per)}이에요.`, scenario: `하루 ${krwText(per)}이면 ${s.nights}박 크루즈를 타요.`, riddle: `${s.embark} 출발 ${s.nights}박, 하루에 얼마일까요?` },
      tease: { promise: "다 합친 값은 끝에 알려요.", reveal: `${s.nights}박 전부 얼마인지 끝에 공개해요.`, count: "값을 하나씩 쪼개서 끝에 합쳐요." }, score: 1 / per * 1e5 });
    // 3) 항구 수 자랑
    if (s.calls.length >= 3) out.push({ angle: { id: "port-count", label: "한 번에 도는 항구 수", claim: `${s.nights}박에 항구 ${s.calls.length}곳` }, subject: s,
      hero: { value: String(s.calls.length), unit: "곳", say: `항구 ${s.calls.length}곳` },
      facts: [F.ship, F.route],
      flip: { say: `그런데 값은 1인 ${usd(s.usd)}부터예요.`, noti: F.price.noti },
      answer: { say: `하루 ${krwText(per)}꼴이에요.`, noti: F.perday.noti },
      extra: [F.terms], options: [s.calls[0], s.calls[s.calls.length - 1]],
      hooks: { "big-number": `${s.nights}박 동안 항구 ${s.calls.length}곳에 들러요.`, riddle: `${s.nights}박 동안 몇 곳을 들를까요? ${s.calls.length}곳이에요.`, "list-n": `${s.calls.slice(0, 2).join(", ")}, 그리고 ${s.calls.length - 2}곳을 더 들러요.`, scenario: `짐은 한 번만 풀고 ${s.calls.length}곳을 돌아요.` },
      tease: { promise: "하루 값은 끝에 알려요.", reveal: "얼마인지는 끝에 공개해요.", count: `${s.calls.length}곳, 끝에 하루 값까지 알려요.` }, score: s.calls.length / s.nights });
    // 4) 비행기 없이(한국 출발)
    if (s.korea) out.push({ angle: { id: "no-flight", label: "비행기 없이 타는 배", claim: `${s.embark}에서 바로 타는 ${s.ship}` }, subject: s,
      hero: { value: s.embark, unit: "", say: `${s.embark}에서 바로` },
      facts: [F.ship, F.route || F.terms].filter(Boolean),
      flip: (() => { const abroad = s.calls.find((x) => !KOREA_PORTS.test(x)); return abroad ? { say: `그런데 ${abroad}에 내리니 여권은 꼭 챙겨요.`, noti: { kind: "terms", title: "준비물", text: `${abroad} 기항 · 여권 필요` } } : { say: `그런데 값은 1인 ${usd(s.usd)}부터예요.`, noti: F.price.noti }; })(),
      answer: { say: `${md(s.depart)} 출발, 1인 ${usd(s.usd)}, ${krwText(s.krw)}이에요.`, noti: F.krw.noti },
      extra: [F.terms, F.perday], options: [`${s.embark} 출발`, "해외 출발"],
      hooks: { myth: `크루즈는 비행기부터? ${s.embark}에서 타요.`, "big-number": `${s.embark} 출발 ${s.nights}박, 비행기 없이 가요.`, scenario: `여권 들고 ${J(s.embark, "으로/로")} 가면 ${s.nights}박이에요.`, contrast: `비행기 탈래요, ${s.embark}에서 ${s.nights}박 탈래요?` },
      tease: { promise: "원화로 얼마인지 끝에 알려요.", reveal: "총액은 끝에 공개해요.", count: "출발부터 도착까지, 끝에 총액까지." }, score: 2 });
    // 5) 직항 + 시차
    if (!s.korea && s.access?.direct_from_icn && s.access.time_diff_text) out.push({ angle: { id: "direct-flight", label: "직항으로 닿는 출발 항구", claim: `인천에서 ${s.access.gateway_city} 직항, ${s.embark} 출발` }, subject: s,
      hero: { value: s.access.gateway_city, unit: "", say: `${s.access.gateway_city} 직항` },
      facts: [F.ship, F.route || F.price].filter(Boolean),
      flip: { say: !s.access.time_diff_h ? "그런데 시차도 없어요." : `그런데 한국보다 ${Math.abs(s.access.time_diff_h)}시간 ${s.access.time_diff_h < 0 ? "늦어요" : "빨라요"}.`, noti: { kind: "terms", title: "시차", text: s.access.time_diff_text } },
      answer: { say: `${md(s.depart)} 출발, 1인 ${usd(s.usd)}예요.`, noti: F.price.noti },
      extra: [F.terms, F.perday], options: [`${s.access.gateway_city} 출발`, "한국 출발"],
      hooks: { scenario: `인천에서 ${s.access.gateway_city}까지 직항, 거기서 배.`, "big-number": `직항 한 번 타고, ${s.nights}박 크루즈예요.`, riddle: `${s.access.gateway_city}에서 타는 배, 어디까지 갈까요?`, contrast: `갈아타기 없이 ${s.access.gateway_city}까지 가서 ${s.nights}박이에요.` },
      tease: { promise: "값은 끝에 알려요.", reveal: "출발일과 값은 끝에 공개해요.", count: "가는 길부터 값까지 끝에 알려요." }, score: 1.2 });
    // 6) 숨은 비용(선상팁)
    if (s.tip) { const tot = s.tip * s.nights; out.push({ angle: { id: "hidden-tip", label: "요금 밖 선상팁", claim: `${s.ship} ${s.nights}박, 선상팁 1인 ${usd(tot)} 따로` }, subject: s,
      hero: { value: String(tot), unit: "달러", say: `선상팁 ${usd(tot)}` },
      facts: [F.ship, F.price],
      flip: { say: `그런데 선상팁 하루 ${s.tip}달러는 따로예요.`, noti: { kind: "calc", title: "선상팁(요금 밖)", from: `하루 ${s.tip}달러 × ${s.nights}박`, value: `${tot}달러` } },
      answer: { say: `팁까지 합치면 1인 ${usd(s.usd + tot)}예요.`, noti: { kind: "price", title: "팁까지 합치면 · 1인", value: String(Math.round(s.usd + tot)), unit: "달러" } },
      extra: [F.terms], options: null,
      hooks: { myth: `${J(usd(s.usd), "이/가")} 다가 아니에요.`, "big-number": `요금 말고 ${J(usd(tot), "이/가")} 더 들어요.`, "gap-q": `${usd(s.usd)}짜리 크루즈, 실제론 얼마?`, riddle: `${s.nights}박 ${usd(s.usd)}, 따로 드는 돈은 얼마일까요?` },
      tease: { promise: "다 합친 값은 끝에 알려요.", reveal: "실제 총액은 끝에 공개해요.", count: "요금, 팁, 합계 순서로 끝에 알려요." }, score: tot / s.usd * 5 }); }
    // 7) 처음 타는 사람(짧은 일정)
    if (s.nights <= 4 && s.fits.some((f) => /처음/.test(f))) out.push({ angle: { id: "first-timer", label: "처음 타 보는 짧은 일정", claim: `${s.nights}박짜리 첫 크루즈, ${s.ship}` }, subject: s,
      hero: { value: `${s.nights}박`, unit: "", say: `${s.nights}박` },
      facts: [F.ship, F.route || F.price].filter(Boolean),
      flip: { say: `그런데 값은 1인 ${usd(s.usd)}부터예요.`, noti: F.price.noti },
      answer: { say: `하루 ${krwText(per)}꼴이에요.`, noti: F.perday.noti },
      extra: [F.terms], options: [`${s.nights}박 먼저`, "일주일 바로"],
      hooks: { myth: `첫 크루즈, 일주일은 길죠? ${s.nights}박도 있어요.`, scenario: `딱 ${s.nights}박, 처음이라면 이 배예요.`, "big-number": `딱 ${s.nights}박, 맛보기 크루즈예요.`, riddle: `처음 타는 크루즈, 며칠이 좋을까요? ${s.nights}박.` },
      tease: { promise: "하루 값은 끝에 알려요.", reveal: "얼마인지 끝에 공개해요.", count: "출발, 항구, 값 순서로 끝까지." }, score: 1.5 });
  }
  // 8) 같은 돈, 다른 바다(지역이 다른 두 일정, 값 차이 5% 안)
  const R = S.filter((s) => s.inRegions);
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i], b = R[j]; if (a.region === b.region || Math.abs(a.usd - b.usd) / Math.max(a.usd, b.usd) > 0.05) continue;
    const [lo, hi] = a.usd <= b.usd ? [a, b] : [b, a], FA = baseFacts(lo), FB = baseFacts(hi);
    const band = Math.floor(lo.usd / 100) === Math.floor(hi.usd / 100) ? `둘 다 ${Math.floor(lo.usd / 100) * 100}달러대` : `${usd(lo.usd)}와 ${usd(hi.usd)}`;
    out.push({ angle: { id: "same-money", label: "같은 돈, 다른 바다", claim: `약 ${usd(lo.usd)}로 ${lo.region} ${lo.nights}박 또는 ${hi.region} ${hi.nights}박` }, subject: lo, second: hi,
      hero: { value: String(Math.round(lo.usd)), unit: "달러", say: usd(lo.usd) },
      facts: [FA.ship, { say: `${hi.ship}, ${hi.embark} 출발 ${hi.nights}박도 있어요.`, noti: FB.ship.noti }],
      flip: { say: `그런데 하루로 치면 ${lo.krw / lo.nights <= hi.krw / hi.nights ? lo.ship : hi.ship} 쪽이 싸요.`, noti: { kind: "compare", title: "하루로 치면", rows: [[lo.ship, krwText(lo.krw / lo.nights)], [hi.ship, krwText(hi.krw / hi.nights)]] } },
      answer: { say: `${lo.ship} ${usd(lo.usd)}, ${hi.ship} ${usd(hi.usd)}예요.`, noti: { kind: "compare", title: "1인 요금", rows: [[`${lo.region} ${lo.nights}박`, usd(lo.usd)], [`${hi.region} ${hi.nights}박`, usd(hi.usd)]] } },
      extra: [FA.terms], options: [`${lo.region} ${lo.nights}박`, `${hi.region} ${hi.nights}박`],
      hooks: { contrast: `${J(lo.region, "이냐/냐")} ${J(hi.region, "이냐/냐")}, ${band}예요.`, scenario: `${band}, 고를 바다가 두 곳이에요.`, riddle: `${J(usd(lo.usd), "으로/로")} 갈 수 있는 바다는 어딜까요?` },
      tease: { promise: "어느 쪽이 나은지 끝에 알려요.", reveal: "하루 값은 끝에 공개해요.", count: "두 일정, 끝에 나란히 비교해요." }, score: 1.1 });
  }
  return out;
}

// ── 축 ──
export const HOOKS = ["gap-q", "big-number", "contrast", "myth", "scenario", "riddle", "list-n"];
// 구조: qcheck 규칙(0~4초 '끝에' 약속, 40~55% '그런데' 뒤집기 한 번, 끝 25% 안 질문 한 번)은 모든 구조가 지킨다 — 구조는 그 안의 배치·흐름을 바꾼다
export const STRUCTURES = {
  "flip-mid": { tease: "promise", order: (c) => [...c.facts, "FLIP", c.answer, ...c.extra.slice(0, 1)] },
  "reveal-last": { tease: "reveal", order: (c) => [...c.facts, ...c.extra.slice(0, 1), "FLIP", c.answer] },
  countdown: { tease: "count", order: (c) => [...c.facts.map((f, i) => ({ ...f, say: `${["하나", "둘", "셋"][i]}, ${f.say}` })), "FLIP", c.answer, ...c.extra.slice(0, 1)] },
  "qa-pair": { tease: "promise", order: (c) => [c.facts[0], ...c.extra.slice(0, 1), "FLIP", c.answer, ...(c.facts[1] ? [c.facts[1]] : [])] },
};
export const DEVICES = ["stack", "single", "bignum", "table", "footage", "bottom", "receipt"]; // 알림 쌓기 / 한 장씩 / 큰 숫자 / 비교표 / 실제 영상 위주 / 아래 잠금화면 알림 / 영수증 합산
export const ASKS = {
  choice: (c) => (!c.options ? null : { say: `${c.options[0]}, ${c.options[1]}, 어느 쪽이 좋으세요?`, noti: { kind: "choice", title: "어느 쪽이 좋으세요?", options: c.options } }),
  who: (c) => ({ say: `${c.subject.nights}박, 누구랑 가고 싶으세요?`, noti: { kind: "choice", title: "누구랑 갈까요?", options: ["가족", "친구"] } }),
  when: (c) => ({ say: `${mon(c.subject.depart)} 출발, 그때 가능하세요?`, noti: { kind: "choice", title: `${mon(c.subject.depart)} 출발, 가능해요?`, options: ["가능해요", "다른 달"] } }),
  port: (c) => (c.subject.calls.length >= 2 ? { say: `${c.subject.calls[0]}, ${c.subject.calls[1]}, 어디가 더 궁금하세요?`, noti: { kind: "choice", title: "어디가 더 궁금해요?", options: [c.subject.calls[0], c.subject.calls[1]] } } : null),
};
const CTA = { say: "일정 전부는 댓글에 '크루즈'!", noti: { kind: "cta", title: "일정 전부 받기", button: "댓글에 '크루즈'" } };
const charsOf = (t) => String(t).replace(/\s/g, "").length;

export function assemble(c, axes) {
  const st = STRUCTURES[axes.structure], hookSay = c.hooks[axes.hook]; if (!st || !hookSay) return null;
  const ask = ASKS[axes.ask]?.(c); if (!ask) return null;
  const tease = c.tease[st.tease]; if (!/끝에/.test(tease)) return null;
  const mid = st.order(c).filter(Boolean).filter((x, i, a) => x === "FLIP" || a.findIndex((y) => y !== "FLIP" && y.say === x.say) === i); // 같은 문장 두 번 금지
  const lines = [{ role: "hook", say: hookSay, noti: null }, { role: "tease", say: tease, noti: null },
    ...mid.map((x) => (x === "FLIP" ? { role: "flip", ...c.flip } : { role: x === c.answer ? "answer" : "fact", ...x })), { role: "ask", ...ask }, { role: "cta", ...CTA }];
  // 뒤집기가 40~55% 에 오게 — 앞뒤 사실 한 줄을 옮겨 맞춘다(글자 수 기준)
  const pos = () => { const tot = lines.reduce((a, l) => a + charsOf(l.say), 0); let acc = 0; for (const l of lines) { if (l.role === "flip") return acc / tot; acc += charsOf(l.say); } return 0; };
  for (let k = 0; k < 3 && pos() < 0.38; k++) { const i = lines.findIndex((l) => l.role === "answer"), f = lines.findIndex((l) => l.role === "flip"); const j = lines.findIndex((l, n) => n > i && l.role === "fact"); if (j < 0) break; const [x] = lines.splice(j, 1); lines.splice(f, 0, x); }
  for (let k = 0; k < 3 && pos() > 0.55; k++) { const f = lines.findIndex((l) => l.role === "flip"), j = [...lines.keys()].reverse().find((n) => n < f && lines[n].role === "fact"); if (j == null) break; const [x] = lines.splice(j, 1); const a = lines.findIndex((l) => l.role === "answer"); lines.splice(a + 1, 0, x); }
  // qcheck 7: 숫자 없는 문장 2개 연속 금지 — 그런 조합은 버린다
  if (lines.some((l, i) => i && !/\d/.test(l.say) && !/\d/.test(lines[i - 1].say))) return null;
  const p = pos(), chars = lines.reduce((a, l) => a + charsOf(l.say), 0);
  if (p < 0.38 || p > 0.57 || chars < 120 || chars > 185) return null;
  lines.forEach((l, i) => { l.id = `l${i + 1}`; });
  return { lines, flip_at: +p.toFixed(2), chars };
}

// ── Gemini: 데이터에서 새 각도 제안(무료 등급). 숫자·이름이 데이터에 없으면 버린다 ──
const nums = (t) => (String(t).match(/\d[\d,.]*/g) || []).map((x) => x.replace(/,/g, ""));
async function geminiAngles(claims, recent) {
  const key = process.env.GEMINI_API_KEY; if (!key || flag("--no-gemini")) return { add: [], why: key ? "끔" : "키 없음" };
  const table = claims.slice(0, 18).map((c, i) => ({ i, angle: c.angle.label, claim: c.angle.claim, facts: [...c.facts, c.flip, c.answer, ...c.extra].filter(Boolean).map((f) => f.say) }));
  const prompt = `크루즈 정보 알림 짧은 영상의 기획자입니다. 아래는 오늘 데이터에서 나온 주장 후보(i)와 그 근거 문장입니다. 최근 쓴 각도: ${JSON.stringify(recent)}.
최근 각도와 다른, 새로운 각도 이름(label, 12자 안)과 그 편만의 한 줄 주장(claim)을 후보마다 하나씩 최대 4개 제안하세요.
규칙: claim 의 숫자·배 이름·항구 이름은 그 후보 근거 문장에 있는 것만 그대로 쓰세요. 새 사실·과장(역대급·최저가·마감 임박) 금지. ~요체 아님(명사형 한 줄).
JSON 배열 [{"i":번호,"label":"…","claim":"…"}] 로만 답하세요.
${JSON.stringify(table)}`;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"}:generateContent`, { method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.9 } }) });
    const j = await r.json(), out = JSON.parse((j.candidates?.[0]?.content?.parts || []).map((x) => x.text || "").join("").trim() || "[]");
    const add = [];
    for (const g of Array.isArray(out) ? out : []) {
      const c = claims[g.i]; if (!c || !g.label || !g.claim) continue;
      const src = [c.angle.claim, ...table[g.i].facts].join(" "), names = [c.subject.ship, ...c.subject.route];
      if (!nums(g.claim).every((n) => nums(src).includes(n))) continue; // 숫자가 데이터에 없으면 버림
      if (/역대급|최저가|마감|무조건|100%/.test(g.claim)) continue;
      const nameHits = (String(g.claim).match(/[가-힣A-Z][가-힣A-Za-z]{1,}/g) || []).filter((w) => /[A-Z]|섬|항|호$/.test(w) && !names.some((n) => n.includes(w)) && !src.includes(w));
      if (nameHits.length) continue;
      add.push({ ...c, angle: { id: `g-${c.angle.id}-${hash(g.label) % 997}`, base: c.angle.id, label: String(g.label).slice(0, 16), claim: String(g.claim).slice(0, 60), by: "gemini" } });
    }
    return { add, why: `제안 ${Array.isArray(out) ? out.length : 0} · 통과 ${add.length}` };
  } catch (e) { return { add: [], why: String(e.message).slice(0, 80) }; }
}

// ── 기획 만들기 ──
export async function makePlan({ recs, date, ledger, seed = "", gemini = true, subject = null }) {
  const S = sailings(recs);
  let C = claimsOf(S);
  // 클라우드(12-21 대장 "12-27 자동 편부터"): 쓰기(write.mjs)가 고른 그날 편과 같은 배·같은 출발일만 — 캡션(정보 파일)과 영상이 같은 편을 말하게
  const only = (cs) => (subject ? cs.filter((c) => c.subject.key === subject) : cs);
  C = only(C);
  const recentAngles = ledger.filter((e) => e.date >= addDays(date, -RULES.days)).map((e) => e.angle);
  if (gemini) { const g = await geminiAngles(shuffle(C, rng(`g${date}${seed}`)), [...new Set(recentAngles)]); C = [...only(g.add), ...C]; log(`Gemini 각도: ${g.why}`); }
  // 최근에 안 쓴 각도·주제 먼저(같은 점수면 섞음)
  const r = rng(`plan-${date}${seed}`), used = (id) => recentAngles.filter((a) => a === id || String(a).includes(id)).length;
  C = C.map((c) => ({ c, k: used(c.angle.base || c.angle.id) * 10 - (c.score || 0) + r() })).sort((a, b) => a.k - b.k).map((x) => x.c);
  const tries = [];
  for (const c of C.slice(0, 40)) {
    const combos = [];
    for (const hook of Object.keys(c.hooks)) for (const structure of Object.keys(STRUCTURES)) for (const device of DEVICES) for (const ask of Object.keys(ASKS)) combos.push({ hook, structure, device, ask });
    let n = 0;
    // 최근 30일에 덜 쓴 축 값부터(같은 구조·같은 질문이 몰리지 않게)
    const cnt = (k, v) => ledger.filter((e) => e.date >= addDays(date, -RULES.days) && e[k] === v).length;
    const ordered = shuffle(combos, r).map((ax) => ({ ax, k: cnt("hook", ax.hook) + cnt("structure", ax.structure) + cnt("device", ax.device) + cnt("ask", ax.ask) + r() * 0.5 })).sort((a, b) => a.k - b.k).map((x) => x.ax);
    for (const ax of ordered) {
      const body = assemble(c, ax); if (!body) continue;
      const plan = { schema: "cruise-plan/1", id: `plan-${date}-${hash(c.angle.id + c.subject.key + JSON.stringify(ax)) % 1e6}`, date, angle: c.angle, claim: c.angle.claim, ...ax,
        subject: { key: c.subject.key, ship: c.subject.ship, line: c.subject.line, region: c.subject.region, depart_date: c.subject.depart, nights: c.subject.nights, embark: c.subject.embark, route: c.subject.route, route_key: c.subject.route_key, calls: c.subject.calls, usd: c.subject.usd, src: c.subject.src, url: c.subject.url, checked_at: c.subject.checked_at, rate: c.subject.rate, fx_date: c.subject.fx_date },
        ...(c.second ? { second: { ship: c.second.ship, depart_date: c.second.depart, route: c.second.route, usd: c.second.usd, url: c.second.url } } : {}),
        others: (c.others || []).map((s) => ({ ship: s.ship, depart_date: s.depart, usd: s.usd, url: s.url })),
        flip_at: body.flip_at, chars: body.chars, lines: body.lines };
      const chk = checkPlan(plan, ledger, date);
      if (chk.ok) return { plan, tries: tries.length };
      tries.push({ angle: c.angle.id, ...ax, why: chk.fails[0] });
      if (++n >= 3) break; // 한 주장에서 3번 → 다음 주장(다음 데이터)
    }
  }
  return { plan: null, tries: tries.length, last: tries.slice(-3) };
}

// ── 기획서 → kit/q4.mjs 명세 ──
// 컷: 배 이름이 보이는 실제 영상은 그 배 편에만, 배 사진(photos.mjs)·항구 사진·이름 없는 실제 영상(바다·선실·식당·출항) 순. 기획서에 없는 장면은 만들지 않는다
export async function toQ4(plan, { seed = "" } = {}) {
  const { PHOTOS: ALL_PHOTOS } = await import("../kit/photos.mjs");
  const PHOTOS = ALL_PHOTOS.filter((p) => fs.existsSync(path.join(ROOT, "sources", "photos", p.file))); // 러너에는 비공개 저장소 tar 에 든 사진만 있음 — 없는 파일은 고르지 않음(나머지는 커먼즈 분류에서 받음)
  const segs = readJson(path.join(ROOT, "sources", "real", "segments.json"), []);
  const { recentNames } = await import("../kit/assetledger.mjs");
  const used = recentNames(plan.date); // 최근 30일에 쓴 소재 이름(장부 kit/assetledger.mjs)
  const r = rng(`q4-${plan.id}${seed}`);
  // ── 장면 재료 고르기(12-21 대장: 같은 컷 반복·항로와 다른 지역·흐린 컷 금지) ──
  //  1) 최근 30일(소재 장부)에 쓴 사진·영상은 안 씀  2) 한 편 안에서 같은 것 두 번 안 씀  3) 분위기 컷(물살·바다) 한 편 1개까지
  //  4) 실제 영상 컷은 지역 태그가 그 편 항로와 같거나 지역이 안 드러나는 컷(실내·먼바다)만  5) 흐림·가림 컷(kit/cutquality.py) 안 씀
  //  모자라면 그 배 사진(공용 분류, kit/shipphoto.mjs) → 그 항로 항구 사진(kit/portphoto.mjs)
  const { MOOD_RE } = await import("../kit/assetledger.mjs");
  const REGION = (s) => (/알래스카/.test(s) ? "alaska" : /카리브|바하마|멕시코|버뮤다/.test(s) ? "caribbean" : /지중해|유럽|북유럽|발트/.test(s) ? "europe" : /호주|뉴질랜드/.test(s) ? "oceania" : /한국|일본|중국|대만|동남아|아시아|싱가포르|홍콩/.test(s) ? "asia" : "other");
  const epReg = REGION(plan.subject.region || "");
  const SRC_REGION = { yt_LCkrEToElhk: "caribbean", yt_8oxuzOyE20E: "caribbean", yt_b1PzTM6BLYY: "alaska", yt_i6viTry0QC4: "europe", yt_uYQDeaAl9kM: "any", yt_vWsTflDyIUE: "any", "yt_besMz-TWPu0": "alaska", yt_A2lRb1m7ULw: "alaska", yt_enWAYj8UWlY: "caribbean", yt_hzM5IQ0Lp9M: "caribbean", yt_PEG6iYMN19Q: "caribbean", yt_mes9c5l5X08: "europe", "yt_-QI_HwO9alQ": "caribbean", yt_ZL9voetC5yo: "caribbean", cm_04: "europe" };
  const segRegion = (s) => (["cabin", "dining", "buffet", "sea"].includes(s.kind) || (s.kind === "wake" && !/port|harbou?r|ships?\b/i.test(s.what || "")) ? "any" : SRC_REGION[s.src_id] || "unknown");
  const qF = path.join(ROOT, "sources", "real", "_quality.json");
  let Q = readJson(qF, null);
  if (!Q) { try { const { execFileSync } = await import("node:child_process"); const PY = process.env.CRUISE_PY || [path.join(process.env.LOCALAPPDATA || "", "Programs/Python/Python312/python.exe")].find((f) => fs.existsSync(f)) || "python3"; execFileSync(PY, ["-I", "-X", "utf8", path.join(ROOT, "kit", "cutquality.py"), ...segs.map((s) => path.join(ROOT, "sources", "real", s.file)), "--json", qF], { stdio: "ignore" }); Q = readJson(qF, []); } catch { Q = []; } }
  // 원본 점수로 고르되 기준을 gate 보다 빡빡하게(편에 넣을 때 세로로 잘라 다시 만들면 값이 조금 나빠짐 — gate 는 그 잘린 판으로 잼)
  const qOk = new Set(Q.filter((q) => !(q.bad || q.occl > 0.12 || q.sharp < 60 || q.dip < 0.3)).map((q) => path.basename(q.file))); // 점수가 없는 컷(검사를 못 돌림)은 안 씀
  const taken = new Set(); let mood = 0;
  const free = (name) => !used.has(name) && !taken.has(name) && !(MOOD_RE.test(name) && mood >= 1);
  const take = (name) => { taken.add(name); if (MOOD_RE.test(name)) mood++; };
  const clips = shuffle(segs.filter((s) => s.text_free !== false && (!s.ship || /none|unknown|no ship/i.test(s.ship)) && !/river/i.test(s.what || "") && qOk.has(path.basename(s.file)) && ["any", epReg].includes(segRegion(s))), r);
  const clip = (kinds, see) => { const s = clips.find((x) => kinds.includes(x.kind) && free(path.basename(x.file))); if (!s) return null; take(path.basename(s.file)); return { img: `sources/real/${s.file}`, see: see || s.what }; };
  // 배 사진: 가진 것(kit/photos.mjs) + 공용 분류(그 배 한 척). 다른 지역 이름이 파일 이름에 있으면 뺌
  const OTHER = { asia: /alaska|caribbean|canada place|vancouver|akaroa|\bnz\b|new zealand|australia|sydney|europe|mediterranean|hawaii/i, alaska: /japan|yokohama|tokyo|osaka|kobe|korea|busan|taiwan|kaohsiung|singapore|caribbean|europe|australia|akaroa/i, caribbean: /alaska|japan|yokohama|korea|taiwan|kaohsiung|europe|australia|akaroa/i, europe: /alaska|japan|yokohama|korea|taiwan|kaohsiung|caribbean|australia|akaroa/i, oceania: /alaska|japan|yokohama|korea|taiwan|kaohsiung|caribbean|europe|canada place/i, other: /$^/ };
  const shipEn = (() => { try { const f = fs.readdirSync(path.join(ROOT, "data")).find((x) => /^ship-/.test(x) && readJson(path.join(ROOT, "data", x), {}).name_ko === plan.subject.ship); return f ? readJson(path.join(ROOT, "data", f), {}).name_en : null; } catch { return null; } })() || ({ "다이아몬드 프린세스": "Diamond Princess (ship)", "MSC 벨리시마": "MSC Bellissima", "카니발 레전드": "Carnival Legend", "그랜드 프린세스": "Grand Princess", "스카이 프린세스": "Sky Princess", "사파이어 프린세스": "Sapphire Princess", "카니발 스피릿": "Carnival Spirit", "카니발 루미노사": "Carnival Luminosa" })[plan.subject.ship];
  const shipPool = shuffle(PHOTOS.filter((p) => p.ship === plan.subject.ship).map((p) => ({ img: `sources/photos/${p.file}`, name: p.file, kind: p.kind === "onboard" ? "onboard" : "exterior", see: p.kind === "onboard" ? `${shipEn || "cruise ship"} onboard` : "a cruise ship docked at a pier" })), r);
  if (shipEn) {
    const { shipPhotos: catPhotos } = await import("../kit/shipphoto.mjs");
    const more = (await catPhotos(shipEn, 30).catch(() => [])).filter((p) => !OTHER[epReg].test(p.title));
    for (const p of shuffle(more, r)) shipPool.push({ img: `sources/photos/ships/${p.file}`, name: p.file, kind: p.kind, see: p.see, fetch: p });
  }
  const shipPic = (kinds = ["exterior"], fitW) => { const p = shipPool.find((x) => kinds.includes(x.kind) && free(x.name)); if (!p) return null; if (p.fetch) { const { fetchPhoto } = shipPhotoMod; if (!fetchPhoto(p.fetch)) { taken.add(p.name); return shipPic(kinds, fitW); } } take(p.name); return { img: p.img, see: p.see, ...(fitW && p.kind === "exterior" ? { fit: true, fitW } : {}) }; };
  const shipPhotoMod = await import("../kit/shipphoto.mjs");
  const portDir = path.join(ROOT, "sources", "photos", "q3"), portFiles = fs.existsSync(portDir) ? fs.readdirSync(portDir) : [];
  const ROM = { 스캐그웨이: "skagway", 주노: "juneau", 케치칸: "ketchikan", 빅토리아: "victoria", 시애틀: "seattle", 부산: "busan", 제주: "jeju", 상하이: "shanghai", 후쿠오카: "fukuoka", 나가사키: "nagasaki", 요코하마: "yokohama", 도쿄: "tokyo", 홍콩: "hong-kong", 싱가포르: "singapore", 시드니: "sydney" };
  // 항구 사진: 가지고 있는 q3 사진 → 없으면 위키미디어 공용(kit/portphoto.mjs, 키 없음)에서 찾아 sources/photos/ports 에 받음. 장면 설명(see)에 그 항구 영어 이름이 들어가 말=장면 낱말 검사를 통과
  const EN = { 부산: "Busan", 제주: "Jeju City", 상하이: "Shanghai", 후쿠오카: "Fukuoka", 나가사키: "Nagasaki", 가고시마: "Kagoshima", 요코하마: "Yokohama", 도쿄: "Tokyo", 하코다테: "Hakodate", 니가타: "Niigata", 오사카: "Osaka", 고베: "Kobe", 홍콩: "Hong Kong", 싱가포르: "Singapore", 시드니: "Sydney", 브리즈번: "Brisbane", 오키나와: "Naha", 기륭: "Keelung", 지룽: "Keelung", 타이베이: "Taipei", 마이애미: "Miami", 코수멜: "Cozumel", 바르셀로나: "Barcelona", 시애틀: "Seattle" };
  const got = {};
  const { portPhotos } = await import("../kit/portphoto.mjs");
  const allPorts = [...new Set([plan.subject.embark, plan.subject.access?.gateway_city, ...(plan.subject.calls || [])].filter(Boolean))];
  for (const ko of allPorts) {
    const en = ROM[ko], f = en && portFiles.find((x) => x.startsWith(en));
    got[ko] = portFiles.filter((x) => en && x.startsWith(en) && /\.jpe?g$/i.test(x)).map((x) => ({ file: `sources/photos/q3/${x}`, name: x, see: `${EN[ko] || en} port city view` }));
    if (!EN[ko]) continue;
    const list = await portPhotos(EN[ko], ko, allPorts.map((k) => EN[k]).filter(Boolean), 3).catch(() => []);
    for (const p of list) {
    const dst = path.join(ROOT, "sources", "photos", "ports", p.file);
    if (!fs.existsSync(dst)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); try { const { execFileSync } = await import("node:child_process"); const raw = dst + ".raw"; execFileSync("curl", ["-sfL", "--max-time", "120", "--retry", "3", "-A", "cruise-allimi-video/1.0", "-o", raw, p.url]); execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-vf", "scale=-2:2200", "-q:v", "3", dst]); fs.unlinkSync(raw); } catch { continue; } }
    got[ko].push({ file: `sources/photos/ports/${p.file}`, name: p.file, see: p.see });
    }
    // 대표 사진 1~3장은 30일 안에 다 쓰기 쉬움 → 그 도시의 공용 분류(위키데이터 P373) 사진을 더(kit/shipphoto.mjs 같은 방법, 파일 이름에 도시 이름이 있는 것만)
    if (got[ko].filter((x) => !used.has(x.name)).length < 3) {
      const { shipPhotos: catPhotos, fetchPhoto } = await import("../kit/shipphoto.mjs");
      // 도시 분류엔 우주정거장·비행기 창·고속도로·공항 사진도 섞여 있음 → 항구·바다·도시 풍경 이름만(12-21 눈 검사)
      const PORTISH = /port|harbou?r|pier|wharf|terminal|waterfront|seaside|\bsea\b|bay|beach|coast|skyline|night|dusk|sunset|panorama|view|tower|cityscape|marina|ferry|cruise|lighthouse/i;
      const NOTPORT = /ISS\d|satellite|landsat|aerial|airport|airplane|aircraft|expressway|JCT|junction|highway|station|train|subway|map\b|dome|stadium|interior|museum|logo|flag|seal|diagram/i;
      for (const p of (await catPhotos(EN[ko], 30).catch(() => [])).filter((p) => !used.has(p.file) && PORTISH.test(p.title || p.see) && !NOTPORT.test(p.title || p.see)).slice(0, 4)) {
        if (!fetchPhoto(p, path.join(ROOT, "sources", "photos", "ports"))) continue;
        got[ko].push({ file: `sources/photos/ports/${p.file}`, name: p.file, see: `${EN[ko]} port city view` });
      }
    }
  }
  // 항구 사진은 한 항구에 여러 장일 수 있음(got[ko] = [{file,see,name}…]). 한 편 안 같은 사진 두 번 안 씀
  const portPic = (ko) => (got[ko] || []).find((x) => free(x.name))?.file || null;
  const portSee = (ko) => (got[ko] || []).find((x) => x.file === portPic(ko))?.see || `${ko} port`;
  const portCut = (ko, extra = {}) => { const x = (got[ko] || []).find((y) => free(y.name)); if (!x) return null; take(x.name); return { img: x.file, see: x.see, ...extra }; };
  const anyPort = () => { for (const ko of [...(plan.subject.calls || []), plan.subject.embark]) { const c = portCut(ko); if (c) return c; } return null; };
  // 줄 길이(초, 대략 6.5자/초)가 사진 한 장 한도(2.7초)를 넘으면 장면 두 개
  const secs = (say) => say.replace(/\s/g, "").length / 6.5;
  const fill = (cuts, say, ...makers) => { const need = secs(say) > 2.0 ? 2 : 1; /* 숨 간격·끝 여유까지 치면 2초 넘는 줄은 사진 한 장으로 2.7초를 넘기 쉬움 */ for (let pass = 0; pass < 2; pass++) for (const mk of makers) { if (cuts.length >= need) break; const c = mk(); if (c) cuts.push(c); } if (cuts.length > 1 && !cuts[0].until) cuts[0].until = 0.5; return cuts; };
  // 항구 이름을 말하는 줄(항로·배 소개)이 그 항구 사진을 먼저 가져가고, 나머지 줄은 남은 것에서
  const prio = (l) => (l.noti?.kind === "route" ? 0 : l.noti?.kind === "ship" ? 1 : l.role === "hook" ? 2 : 3);
  const built = [];
  for (const l of [...plan.lines].sort((x, y) => prio(x) - prio(y))) built[plan.lines.indexOf(l)] = ((l) => {
    let cuts = [], say = l.say, caps = null;
    if (l.role === "hook") fill(cuts, say, () => shipPic(["exterior"], 1700), () => clip(["sailaway"]), () => shipPic(["exterior", "deck"]), anyPort);
    else if (l.role === "flip") { cuts.push({ kind: "color", text: "그런데", until: 0.3, see: "a yellow card with the word" }); cuts.push(clip(["sunset", "balcony"]) || anyPort() || shipPic(["exterior", "deck"])); }
    else if (l.noti?.kind === "route" && /들러요/.test(l.say)) {
      // 대사에 나오는 항구마다 그 항구 사진이 있어야 함(말=장면). 사진 없는 항구는 이름 대신 '등 N곳'으로 줄이고, 자막 한 줄 = 그 항구 사진 한 장
      const n = (plan.subject.calls || []).length, wp = (l.noti.chips || []).filter(portPic).slice(0, 2);
      if (wp.length === 2) { say = `${wp[0]}, ${wp[1]} 등 ${n}곳을 들러요.`; caps = [wp[0], `${wp[1]} 등 ${n}곳을 들러요`]; cuts.push(portCut(wp[0], { until: "cap" }), portCut(wp[1])); }
      else if (wp.length === 1) { say = `${wp[0]} 등 ${n}곳을 들러요.`; caps = [say.replace(/\.$/, "")]; cuts.push(portCut(wp[0])); }
      else { say = `항구 ${n}곳을 들러요.`; caps = [say.replace(/\.$/, "")]; fill(cuts, say, () => clip(["port-view", "port-arrival", "terminal"]), () => shipPic(["exterior"])); }
    }
    else if (l.noti?.kind === "route") { const chips = (l.noti.chips || []).filter(portPic).slice(0, 4); chips.forEach((ko, i) => cuts.push(portCut(ko, { until: chips.length > 1 && i < chips.length - 1 ? +((i + 1) / chips.length).toFixed(2) : undefined }))); if (!cuts.length) fill(cuts, say, () => clip(["port-view", "port-arrival", "terminal"]), () => shipPic(["exterior"])); }
    else if (l.noti?.kind === "ship") { const sp = shipPic(["exterior"], 1600); if (sp) cuts.push({ ...sp, until: "cap" }); const pc = portCut(plan.subject.embark); cuts.push(pc || clip(["port-view", "terminal", "sailaway"]) || shipPic(["exterior", "deck"])); }
    else if (/terms|calc/.test(l.noti?.kind || "")) fill(cuts, say, () => clip(["cabin"], "a cruise cabin with a bed"), () => shipPic(["cabin"]), () => shipPic(["exterior"]), anyPort); // 방 얘기에 극장·식당 같은 다른 실내는 안 맞음 → 객실 사진 없으면 배 외관
    else if (l.role === "tease") fill(cuts, say, () => clip(["dining", "buffet"], "a ship restaurant"), () => shipPic(["dining", "onboard", "deck"]), () => shipPic(["exterior"]), anyPort);
    else fill(cuts, say, anyPort, () => shipPic(["deck", "onboard", "dining"]), () => clip(["balcony", "dining", "buffet", "port-view", "sailaway", "cabin"]), () => shipPic(["exterior"]));
    cuts = cuts.filter(Boolean); if (cuts.length === 1) delete cuts[0].until;
    if (!cuts.length) throw new Error(`${l.id} 장면 재료가 모자람(30일 안 안 쓴 배·항구 사진·영상 없음) — 이 편은 보류`);
    return { id: l.id, role: l.role === "fact" || l.role === "answer" ? undefined : l.role, say, caps: caps || splitCaps(say), hl: hlOf(say), noti: l.noti || undefined, cuts: cuts.filter(Boolean) };
  })(l);
  const lines = built;
  // 글자 카드(ship·terms)가 두 번 이어지면 뒤의 것을 다른 이름으로(모양은 같고 검사 6 "같은 모양 카드 연속" 피함)
  lines.forEach((l, i) => { const p = lines.slice(0, i).reverse().find((x) => x.noti)?.noti; if (l.noti && p && l.noti.kind === p.kind && /^(ship|terms)$/.test(l.noti.kind)) l.noti = { ...l.noti, kind: l.noti.kind === "ship" ? "terms" : "ship" }; });
  const first = plan.lines[0].say;
  return { id: `q4-${plan.id}`, format: "N", device: plan.device, plan_id: plan.id, plan, // plan: 편 폴더에 plan.json 으로 남김(gate 기획 겹침 검사)
    alert: { kind: "alert", badge: plan.angle.label.slice(0, 8), title: `${plan.subject.ship} ${plan.subject.nights}박`, value: heroNum(plan), unit: heroUnit(plan) },
    tag: { say: "크루즈알리미!" }, glossary: [plan.subject.ship, ...plan.subject.calls], lines,
    caption: `${first}\n${plan.subject.ship} ${md(plan.subject.depart_date)} ${plan.subject.embark} 출발 ${plan.subject.nights}박, 1인 ${usd(plan.subject.usd)}부터.`,
    cover: { ship: plan.subject.ship, depart: plan.subject.depart_date, nights: plan.subject.nights, num: "$" + Math.round(plan.subject.usd), say: first, title: plan.claim, photo: (PHOTOS.find((p) => p.ship === plan.subject.ship && p.kind === "exterior" && !taken.has(p.file)) || PHOTOS.find((p) => p.ship === plan.subject.ship))?.file || null, compare: plan.second && plan.second.ship === plan.subject.ship ? [plan.subject.depart_date, plan.second.depart_date] : undefined },
    instruct: "You are a helpful assistant. Speak in native Korean with a cheerful, energetic, upbeat tone like a friendly travel guide.", ref: "prompt.wav", tape: 1.15, synthSpeed: 1.0, gap: { scale: 0.8, min: 0.1, max: 0.3 }, rate: [6.35, 6.7] };
}
const heroNum = (p) => (String(p.lines[0].say).match(/\d[\d,]*/)?.[0] || String(Math.round(p.subject.usd))).replace(/,/g, "");
const heroUnit = (p) => (/만|천 원/.test(p.lines[0].say) ? "원" : /곳/.test(p.lines[0].say) ? "곳" : /박/.test(p.lines[0].say) && !/달러/.test(p.lines[0].say) ? "박" : "달러");
function splitCaps(say) {
  const t = String(say).replace(/[.!]$/, "").trim(), parts = t.split(/,\s+/);
  if (t.length <= 12) return [t];
  if (parts.length >= 2) { const out = []; let cur = ""; for (const p of parts) { if (cur && (cur + ", " + p).length > 13) { out.push(cur); cur = p; } else cur = cur ? `${cur}, ${p}` : p; } out.push(cur); return out.slice(0, 3); }
  const w = t.split(" "), h = Math.ceil(w.length / 2); return [w.slice(0, h).join(" "), w.slice(h).join(" ")];
}
const hlOf = (say) => String(say).match(/\d[\d,]*\s*(달러|곳|박|만[^,.]*원|천 원|월 \d+일)?/)?.[0]?.trim() || String(say).match(/'[^']+'/)?.[0] || "";

// ── CLI ──
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const ledF = arg("--ledger", path.join(QUEUE, "ledger", "plans.json"));
  if (arg("--check")) {
    const p = readJson(arg("--check"), null); if (!p) { console.log(JSON.stringify({ ok: false, fails: ["기획서 없음"] })); process.exit(1); }
    const res = checkPlan(p, readJson(ledF, []).filter((e) => e.id !== p.id), p.date);
    console.log(JSON.stringify(res)); process.exit(res.ok ? 0 : 1);
  }
  if (arg("--to-q4")) {
    const spec = await toQ4(readJson(arg("--to-q4"), null), { seed: arg("--seed", "") }); // --seed: 검사에 걸려 다시 고를 때 다른 장면
    const out = arg("--out"); if (out) fs.writeFileSync(out, JSON.stringify(spec, null, 1)); else console.log(JSON.stringify(spec, null, 1));
    process.exit(0);
  }
  const recs = readJson(arg("--recs"), null); if (!recs) { log("수집 결과(--recs)가 없어요"); process.exit(3); }
  const date = arg("--date", seoulToday()), gem = !flag("--no-gemini");
  const days = +arg("--practice", 0);
  if (days) { // 연습: 임시 장부로 하루씩
    const led = [...readJson(ledF, [])], rows = [];
    for (let k = 0; k < days; k++) {
      const d = addDays(date, k), { plan, tries, last } = await makePlan({ recs, date: d, ledger: led, gemini: gem });
      if (!plan) { rows.push({ date: d, fail: last }); continue; }
      led.push(fingerprint(plan)); rows.push({ date: d, tries, plan });
      if (arg("--dir")) fs.writeFileSync(path.join(arg("--dir"), `${plan.id}.json`), JSON.stringify(plan, null, 1));
    }
    const md2 = ["| 날짜 | 각도 | 훅 | 구조 | 화면 장치 | 끝 질문 | 배 | 첫 문장 | 다시 기획 |", "|---|---|---|---|---|---|---|---|---|",
      ...rows.map((x) => (x.plan ? `| ${x.date} | ${x.plan.angle.label} | ${x.plan.hook} | ${x.plan.structure} | ${x.plan.device} | ${x.plan.ask} | ${x.plan.subject.ship} ${x.plan.subject.depart_date} | ${x.plan.lines[0].say} | ${x.tries} |` : `| ${x.date} | (기획 실패) ${JSON.stringify(x.fail)} |`))];
    console.log(md2.join("\n"));
    // 서로 다른지: 쌍마다 같은 축 수
    const P = rows.filter((x) => x.plan).map((x) => x.plan); let worst = 0;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) worst = Math.max(worst, AXES.filter((k) => fingerprint(P[i])[k] === fingerprint(P[j])[k]).length);
    console.log(`\n${P.length}/${days}편 기획 · 두 편 사이 같은 축 최대 ${worst}개(기준 ${RULES.same_axes_max}개 이하)`);
    process.exit(P.length === days ? 0 : 1);
  }
  const ledger = readJson(ledF, []);
  // --subject <정보 파일>: 그 편(배·출발일)으로만 기획하고, 요금이 정보 파일과 다르면 보류(캡션과 영상 숫자가 어긋나지 않게)
  const subF = arg("--subject"), sub = subF ? readJson(subF, null) : null;
  if (subF && !sub) { log(`정보 파일을 못 읽음: ${subF}`); process.exit(3); }
  const { plan, tries, last } = await makePlan({ recs, date, ledger, gemini: gem, subject: sub ? `${sub.ship}|${sub.depart_date}` : null });
  if (!plan) { log(`기획 실패(${tries}번 다시 기획): ${JSON.stringify(last)}`); process.exit(3); }
  if (sub) {
    const from = (sub.fares || []).filter((f) => f && f.currency === "USD" && (f.price_kind ?? "from") === "from").map((f) => +f.amount);
    if (from.length && !from.some((a) => Math.abs(a - plan.subject.usd) < 1)) { log(`기획 요금 ${plan.subject.usd}달러가 정보 파일 요금(${from.join("·")})과 다름 → 보류`); process.exit(3); }
  }
  const out = arg("--out", path.join(ROOT, "data", `${plan.id}.json`));
  fs.writeFileSync(out, JSON.stringify(plan, null, 1) + "\n");
  if (!flag("--no-ledger")) { fs.mkdirSync(path.dirname(ledF), { recursive: true }); fs.writeFileSync(ledF, JSON.stringify([...ledger, fingerprint(plan)], null, 1) + "\n"); }
  log(`기획: ${plan.angle.label} · ${plan.hook}/${plan.structure}/${plan.device}/${plan.ask} · ${plan.subject.ship} ${plan.subject.depart_date} · 다시 ${tries}번`);
  console.log(path.relative(ROOT, out).replace(/\\/g, "/"));
}
