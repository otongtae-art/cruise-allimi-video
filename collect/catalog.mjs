// 홈페이지 검색·비교용 일정 목록(2026-12-19 대장: 스카이스캐너처럼, 수백~수천 편).
// 모으는 곳(모두 공식 또는 선사 지정 한국 판매사, robots 허용, 3초 간격, 로그인·우회 없음):
//   - 로열캐리비안·셀러브리티: 공식 사이트맵 → 일정 상세 HTML 의 구조화 데이터(adapters/rccl.mjs). 하루 예산만큼 돌아가며 갱신
//   - 카니발·프린세스·MSC(ICK): 매일 수집(run.mjs)이 cruise-collect 브랜치에 남기는 상태 파일(--state 폴더)
//   - 실버시·포낭(한국 출발): data/reels/materials-2027H1.json 에서 공식 확인한 것
// 내보내기: data/catalog/sailings.json (홈페이지가 읽음, 스키마는 data/catalog/README.md)
//           data/catalog/price-drops.jsonl (값이 내려간 날만 덧붙임)
//           data/catalog/_seen.json (로열캐리비안·셀러브리티 주소별 마지막 확인일 — 돌아가며 보기용)
// 사용: node collect/catalog.mjs --state <cruise-collect 폴더> [--budget 700] [--offline]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listUrls, fetchMany } from './adapters/rccl.mjs';
import { regionOfItin } from './adapters/princess.mjs';
import { collectAgencies, attachOffers, destOf, attachTrip } from './agency.mjs';
import { SHIP_KO as SHIP_KO_TABLE } from './lib/names.mjs';
import * as trip from './adapters/tripcom.mjs';
import * as panstar from './adapters/panstar.mjs';
import { flightOf } from './adapters/verygood.mjs';
import { fillPhotos } from './photos.mjs';
import { portKo, portSame, SCENIC } from './lib/ports_ko.mjs';
import { cleanRoute, notPort, stopCount, markCruisetours } from './lib/landtour.mjs';
import * as hist from './lib/history.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'data', 'catalog');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const STATE = arg('--state', path.join(ROOT, 'collect', 'state'));
const BUDGET = Number(arg('--budget', process.env.CATALOG_BUDGET || 700));
const OFFLINE = process.argv.includes('--offline');
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
fs.mkdirSync(OUT_DIR, { recursive: true });

const prevDoc = readJson(path.join(OUT_DIR, 'sailings.json'), { sailings: [] });
const prev = new Map((prevDoc.sailings || []).map((s) => [s.id, s]));
const seen = readJson(path.join(OUT_DIR, '_seen.json'), {});
const notes = [], fails = [];

// ── 선사별 팁(1인 1일, data/tips 에서 확인된 것만) ──
function tipOf(file, id) { const d = readJson(path.join(ROOT, 'data', 'tips', file), { items: [] }); const x = d.items.find((i) => i.id === id); return x && (x.verified || x.manual) ? { amount: x.value, currency: 'USD', basis: x.fact_ko, checked_at: x.checked_at } : null; }
const TIP = {
  carnival: tipOf('carnival.json', 'carnival-gratuity-1'),
  princess: tipOf('princess.json', 'princess-gratuity-3'),
  ick: { amount: 18, currency: 'USD', basis: '선상팁(1일 $18) 별도 — ICK 판매 페이지', checked_at: null },
  silversea: { amount: 0, currency: 'USD', basis: '요금에 팁 포함(실버시 공식)', checked_at: '2026-12-18' },
};

// ── 지역(한국어) ──
function regionOf(s) {
  if (s.korea_departure) return '한국 출발';
  if (s.region) return s.region;
  if (s.route_en?.length) {
    const r = regionOfItin(s.route_en.map((p) => ({ port_en: p })));
    if (r !== '기타') return r;
    const en = s.route_en.join(' ');
    for (const [k, re] of [['멕시코', /Mexico|Ensenada|Cabo|Puerto Vallarta|Mazatl|Cozumel|Costa Maya|Progreso/i], ['하와이', /Hawaii|Honolulu|Maui|Kona|Hilo/i], ['캐나다·뉴잉글랜드', /Canada|Quebec|Halifax|Boston|Maine|Bar Harbor/i], ['남미', /Brazil|Argentina|Chile|Uruguay|Peru|Ecuador|Galapagos/i], ['버뮤다', /Bermuda/i]]) if (re.test(en)) return k;
    return '기타';
  }
  return '기타';
}

// ── 바다에만 있는 날(12-23 대장 3-3): 날짜별 일정표가 출발~도착 모든 날을 덮을 때만 센다. 경치만 보고 지나가는 날도 바다 날. 모르면 null ──
function seaDays(s) {
  if (Number.isInteger(s.sea_days)) return s.sea_days; // 선사 상세 페이지에서 센 값(rccl)
  const it = s.itinerary; if (!Array.isArray(it) || !it.length || !s.nights) return null;
  const byDate = new Map();
  for (const d of it) { if (!d.date) return null; const sea = /바다 위|at sea|cruising/i.test(d.port || '') || /at sea|cruising/i.test(d.port_en || '') || SCENIC.test(d.port || ''); byDate.set(d.date, (byDate.get(d.date) ?? true) && sea); }
  if (byDate.size !== s.nights + 1) return null; // 빠진 날이 있으면 모른다
  return [...byDate.values()].filter(Boolean).length;
}

// ── 공통 모양으로 ──
function norm(s, src) {
  const fares = (s.fares?.length ? s.fares : s.price ? [{ amount: s.price.amount, currency: s.price.currency, per: s.price.per, occupancy: s.price.occupancy, cabin: s.price.cabin, tax_included: s.price.tax_included, tip_included: s.fare_terms?.tip_included ?? false, price_kind: s.price.price_kind }] : [])
    .filter((f) => f && f.amount > 0)
    .map((f) => ({ cabin: f.cabin ?? null, amount: f.amount, currency: f.currency || 'USD', per: f.per ?? null, occupancy: f.occupancy ?? null, tax_included: f.tax_included ?? null, tip_included: f.tip_included ?? null, kind: f.price_kind || 'from' }));
  const lowest = fares.slice().sort((a, b) => a.amount - b.amount)[0] || null;
  const route = (s.route || []).filter((p) => p && p !== '바다 위');
  const checked = (s.fetched_at || s.checked_at || today).slice(0, 10);
  const o = {
    id: s.id, line: s.line, ship: s.ship, ship_en: s.ship_en || null,
    depart_date: s.depart_date, nights: s.nights, arrive_date: s.arrive_date || new Date(Date.parse(s.depart_date) + s.nights * 864e5).toISOString().slice(0, 10),
    embark_port: s.embark_port || route[0] || null, disembark_port: s.disembark_port || route[route.length - 1] || null,
    ports: route.slice(1, -1), route,
    region: regionOf(s), korea_departure: !!s.korea_departure, korea_ports: s.korea_ports || [],
    fares, lowest: lowest && { amount: lowest.amount, currency: lowest.currency, tax_included: lowest.tax_included, cabin: lowest.cabin, per: lowest.per },
    per_night: lowest ? Math.round(lowest.amount / s.nights * 100) / 100 : null,
    tip_per_day: TIP[src] ?? null,
    // sellers[] 한 줄 = "최저가 판매처로 이동" 버튼 하나(2026-12-19 대표 "스카이스캐너처럼"). url 은 그 판매처 상품 페이지
    sellers: lowest ? [{ id: src === 'ick' ? 'ick' : src, name: src === 'ick' ? 'ICK(MSC 공식 파트너)' : s.seller_name || s.line, seller_type: src === 'ick' ? 'cruise_line_kr_agent' : 'cruise_line', kind: 'cruise_only',
      amount: lowest.amount, currency: lowest.currency, per: lowest.per ?? null, tax_included: lowest.tax_included ?? null, price_kind: lowest.kind || 'from', cabin: lowest.cabin ?? null,
      url: s.official_url || s.page_url || s.url || null, checked_at: (s.fetched_at || s.checked_at || today).slice(0, 10) }] : [],
    checked_at: checked, source: src, src_url: s.official_url || s.page_url || s.url || null,
    sea_days: seaDays(s),
    ...(s.extra || {}), // 팬스타: 상품 이름·출발/도착 시간·붙는 돈
  };
  // 가격 내림(같은 id, 같은 통화의 최저가가 지난번보다 낮을 때)
  const p = prev.get(o.id);
  if (p?.lowest && o.lowest && p.lowest.currency === o.lowest.currency) {
    if (o.lowest.amount < p.lowest.amount && p.checked_at < o.checked_at) o.price_drop = { from: p.lowest.amount, to: o.lowest.amount, currency: o.lowest.currency, from_date: p.checked_at, to_date: o.checked_at };
    else if (p.price_drop && o.lowest.amount === p.lowest.amount) o.price_drop = p.price_drop; // 값이 그대로면 지난 내림 표시 유지
  }
  return o;
}

const all = new Map();
const put = (o) => { if (o.depart_date >= today && o.nights > 0) all.set(o.id, o); };

// 1) 매일 수집 상태(카니발·프린세스·ICK)
for (const [file, src] of [['auto-carnival.json', 'carnival'], ['auto-princess.json', 'princess'], ['auto-ick.json', 'ick']]) {
  const d = readJson(path.join(STATE, file), null);
  const L = !d ? [] : Array.isArray(d) ? d : d.sailings || Object.values(d);
  const stale = !L.length || L.every((x) => days(String(x.fetched_at || x.checked_at || '2000-01-01').slice(0, 10), today) > 3);
  if (stale) {
    fails.push(`${src}: 매일 수집 결과가 없거나 3일 넘게 안 바뀜 — 지난 목록 유지`);
    for (const p of prev.values()) if (p.source === src) all.set(p.id, p);
  }
  for (const s of L) put(norm(s, src));
}
// 2) 실버시·포낭(공식 확인한 한국 출발)
const mat = readJson(path.join(ROOT, 'data', 'reels', 'materials-2027H1.json'), { korea_departures_2027H1: [] });
for (const x of mat.korea_departures_2027H1.filter((x) => x.line !== 'MSC')) {
  const src = x.line === '실버시' ? 'silversea' : 'ponant';
  put(norm({ id: x.id, line: x.line, ship: x.ship, depart_date: x.depart_date, nights: x.nights, embark_port: x.from, disembark_port: x.to, route: [x.from, ...x.stops.filter((p) => !/등$/.test(p)), x.to], korea_departure: true, korea_ports: [x.from],
    price: { amount: x.price.amount, currency: x.price.currency, per: x.price.per, occupancy: x.price.occupancy, cabin: x.price.cabin, tax_included: x.price.tax_included, price_kind: 'from' }, fare_terms: { tip_included: x.price.tip_included }, checked_at: x.src.checked_at, official_url: x.src.url }, src));
}
// 3) 지난 목록의 로열캐리비안·셀러브리티(이번에 못 본 것도 남김)
for (const s of prev.values()) if ((s.source === 'rci' || s.source === 'cel') && s.depart_date >= today) all.set(s.id, { ...s, sellers: (s.sellers || []).filter((x) => x.seller_type !== 'travel_agency' && x.seller_type !== 'ota' && x.kind !== 'travel_agency')
  // 12-19 이전 모양(주소 없는 선사 줄)은 공식 페이지 주소로 다시 만든다
  .map((x) => (x.url ? x : { id: s.source === 'rci' ? 'royalcaribbean' : 'celebrity', name: x.name || s.line, seller_type: 'cruise_line', kind: 'cruise_only', amount: x.amount, currency: x.currency || 'USD', per: s.lowest?.per ?? null, tax_included: s.lowest?.tax_included ?? null, price_kind: 'from', cabin: null, url: s.src_url, checked_at: s.checked_at })) });
const sitemapOk = {};
// 막힌 선사(12-23 대장): 한 번 막히면 사람이 이 파일에서 지울 때까지 그 선사는 부르지 않는다. 마지막으로 모은 일정과 checked_at 은 그대로 남긴다
const BLOCK_F = path.join(OUT_DIR, '_blocked.json');
const blocked = readJson(BLOCK_F, {});
const BRAND_KO = { rci: '로열캐리비안', cel: '셀러브리티', panstar: '팬스타' };
const markBlocked = (brand, why, url) => { blocked[brand] = { since: today, why, url }; };

// 4) 로열캐리비안·셀러브리티 돌아가며 갱신(두 회사는 서로 다른 주소라 동시에, 각자 3초 간격)
if (!OFFLINE) {
  const ASIA = /japan|korea|busan|incheon|jeju|tokyo|yokohama|kobe|osaka|shanghai|tianjin|hong-kong|singapore|taiwan|keelung|asia|alaska/i;
  const agencyJob = collectAgencies({ stateFile: path.join(OUT_DIR, '_agency.json'), today, budget: Number(process.env.AGENCY_BUDGET || 250) })
    .catch((e) => ({ offers: null, fails: ['여행사 수집: ' + e.message], notes: [] }));
  await Promise.all(['rci', 'cel'].map(async (brand) => {
    if (blocked[brand]) return; // 멈춘 선사는 접속하지 않음
    let urls = [];
    try { urls = await listUrls(brand); } catch (e) { if (e.blocked) { markBlocked(brand, e.why, e.url); return; } fails.push(`${brand} 사이트맵: ${e.message} — 지난 목록 유지`); return; }
    if (urls.length < 100) { fails.push(`${brand} 사이트맵이 ${urls.length}개뿐 — 지난 목록 유지`); return; }
    const live = new Set(urls);
    for (const [id, x] of all) if (x.source === brand && x.src_url && !live.has(x.src_url)) all.delete(id); // 판매 끝나 사이트맵에서 빠짐
    const pri = (u) => {
      const x = seen[u];
      if (!x) return [0, 0];                                     // 처음 보는 주소
      if (x.depart && x.depart < today) return [9, 0];           // 지난 일정
      const age = days(x.checked, today);
      const hot = ASIA.test(u) && x.depart && days(today, x.depart) <= 400;
      if (hot && age >= 1) return [1, -age];
      if (age >= 4) return [2, -age];
      return [8, -age];
    };
    const order = urls.map((u) => [u, pri(u)]).filter(([, p]) => p[0] < 8).sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1]).map(([u]) => u);
    const r = await fetchMany(order, brand, { budget: BUDGET, onItem: (u, s, st) => {
      seen[u] = { checked: today, status: st, depart: s?.depart_date || seen[u]?.depart || null };
      if (st === 404 || st === 410) for (const [id, x] of all) if (x.src_url === u) all.delete(id); // 페이지 없어짐
    } });
    if (r.blocked) markBlocked(brand, r.blocked.why, r.blocked.url);
    if (r.opened >= 20 && r.sailings.length < r.opened * 0.3) fails.push(`${brand}: 연 ${r.opened}쪽 중 ${r.sailings.length}쪽만 읽힘(페이지 모양 바뀜?)`);
    for (const s of r.sailings) put(norm(s, brand));
    notes.push(`${brand}: 사이트맵 ${urls.length}, 이번에 연 것 ${r.opened}, 읽은 일정 ${r.sailings.length}, 오류 ${r.errors.length}`);
    { const U = r.sailings.flatMap((x) => x.unread_days || []); notes.push(`${brand}: 여러 날 머무는 항구가 있는 일정 ${r.sailings.filter((x) => x.multi_day).length}, 못 읽은 날짜 항목 ${U.length}${U.length ? ' (' + [...new Set(U)].slice(0, 5).join(' / ') + ')' : ''}`); }
  }));
  var agency = await agencyJob;
} else {
  var agency = await collectAgencies({ stateFile: path.join(OUT_DIR, '_agency.json'), today, offline: true });
}
// 5) 팬스타 공식(부산 출발 원나잇·면세·오사카 왕복). 하루 한 번만 접속하고, 같은 날 다음 실행은 모아 둔 것을 쓴다.
// 끄기: collect/sources.json 의 panstar auto 를 false 로 → 접속하지 않고 모아 둔 일정도 목록·상태에서 지운다
const PAN_F = path.join(OUT_DIR, '_panstar.json');
const panOn = readJson(path.join(ROOT, 'collect', 'sources.json'), { sources: [] }).sources.find((s) => s.id === 'panstar')?.auto === true;
let pan = panOn ? readJson(PAN_F, {}) : null;
if (panOn) {
  if (!OFFLINE && !blocked.panstar) {
    const r = await panstar.run({ state: pan, today });
    pan = r.state; if (r.blocked) markBlocked('panstar', r.blocked.why, r.blocked.url);
    notes.push(...r.notes); fails.push(...r.errors.map((e) => '팬스타: ' + e));
    fs.writeFileSync(PAN_F, JSON.stringify(pan) + '\n');
  }
  for (const s of panstar.toSailings(pan)) put(norm(s, 'panstar'));
} else { fs.rmSync(PAN_F, { force: true }); notes.push('팬스타: 꺼짐(sources.json) — 접속 안 함, 공식 일정 뺌'); }
notes.push(...agency.notes); fails.push(...agency.fails);

// ── 쓰기 ──
for (const [b, v] of Object.entries(blocked)) fails.push(`${BRAND_KO[b] || b}: 사이트가 막아 수집을 멈춤(${v.since}, ${v.why}) — 우회 안 함, 마지막 일정·확인일 유지. 다시 켜려면 data/catalog/_blocked.json 에서 ${b} 를 지움`);
fs.writeFileSync(BLOCK_F, JSON.stringify(blocked) + '\n');
for (const [id, x] of all) if (x.depart_date < today || (!blocked[x.source] && days(x.checked_at, today) > 21)) all.delete(id); // 지난 출발·3주 넘게 확인 못 한 일정
// 국내 여행사 판매가 붙이기(같은 배·출발일 ±·박수). 짝 없는 한국 출발 상품은 여행사 단독 일정으로
if (agency.tripItems?.length) {
 const T = attachTrip([...all.values()], agency.tripItems); let add = 0; for (const x of T.extra) if (!all.has(x.id) && x.depart_date >= today) { all.set(x.id, x); add++; } notes.push(`트립닷컴 판매가: 출발일 가격 ${agency.tripItems.length}, 선사 일정에 붙은 것 ${T.matched}, 새 한국·아시아 일정 ${add}`); 
}
if (agency.offers) {
  const A = attachOffers([...all.values()], agency.offers, today);
  // 공식 달력이 다루는 기간인데 그날 배가 없는 팬스타 여행사 상품은 뺀다(12-23: 2027-05-04). 공식이 꺼졌거나 기간 밖이면 그대로 둔다
  const ghost = A.solo.filter((x) => pan && /팬스타/.test(x.line || x.ship || '') && panstar.officialHas(pan, x.depart_date, x.nights) === false);
  if (ghost.length) notes.push(`팬스타: 공식 달력에 없는 날이라 뺀 여행사 상품 ${ghost.length}개 (${ghost.map((x) => x.depart_date).join(', ')})`);
  for (const x of A.solo) if (!all.has(x.id) && x.depart_date >= today && !ghost.includes(x)) all.set(x.id, x);
  notes.push(`여행사 판매가: 상품 출발 ${agency.offers.length}, 선사 일정에 붙은 것 ${A.matched}, 여행사 단독 일정 ${A.solo.length}`);
  if (A.noShip?.length) notes.push(`배 이름을 못 찾은 여행사 단독 상품 ${A.noShip.length}개: ${A.noShip.slice(0, 20).join(' / ')}`);
}
// 배 이름 한 가지 한국어 표기로(12-19 대장 "Msc Bellissima 와 MSC 벨리시마가 따로"): 같은 배(영문 열쇠)끼리 묶어
// 1) 표(lib/names.mjs SHIP_KO)에 있으면 그 이름 2) 없으면 묶음 안에서 가장 많이 쓴 한글 이름 3) 그래도 없으면 원래 이름. ship_en 은 그대로 둔다(사진·짝 맞추기용)
{
  const KO_TO_EN = new Map(Object.entries(SHIP_KO_TABLE).map(([en, ko]) => [ko.replace(/\s+/g, ''), en]));
  const koEn = (n) => (n && /[가-힣]/.test(n) ? KO_TO_EN.get(n.replace(/\s+/g, '').replace(/호$/, '')) : null);
  const canonKey = (x) => trip.shipEnKey(x.ship_en || koEn(x.ship) || x.ship);
  const enOf = (x) => [x.ship_en, x.ship].find((n) => n && !/[가-힣]/.test(n)) || (koEn(x.ship) ? koEn(x.ship).replace(/\b\w/g, (m) => m.toUpperCase()).replace(/ Of The /, ' of the ').replace(/^Msc /, 'MSC ') : null);
  const groups = new Map();
  for (const x of all.values()) { if (/^(null|undefined)?$/i.test(String(x.ship ?? '').trim())) x.ship = null; if (/^(null|undefined)?$/i.test(String(x.ship_en ?? '').trim())) x.ship_en = null; const k = canonKey(x); if (!k || !x.ship) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const renamed = new Map(), noKo = new Set();
  for (const L of groups.values()) {
    let name = null;
    for (const x of L) { const en = enOf(x); if (en) { const k = en.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' '); if (SHIP_KO_TABLE[k]) { name = SHIP_KO_TABLE[k]; break; } } }
    if (!name) { const cnt = new Map(); for (const x of L) if (/[가-힣]/.test(x.ship)) cnt.set(x.ship.replace(/\s*호$/, ''), (cnt.get(x.ship.replace(/\s*호$/, '')) || 0) + 1); name = [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0] || null; }
    const enCnt = new Map(); for (const x of L) if (x.ship_en && !/[가-힣]/.test(x.ship_en)) enCnt.set(x.ship_en.trim(), (enCnt.get(x.ship_en.trim()) || 0) + 1);
    const groupEn = [...enCnt].sort((p, q) => q[1] - p[1])[0]?.[0] || L.map(enOf).find(Boolean)?.trim() || null; // 같은 배 영문 이름도 한 가지로(사진 열쇠)
    if (!name) { for (const x of L) noKo.add(x.ship); continue; }
    for (const x of L) {
      if (groupEn) x.ship_en = groupEn;
      if (x.ship !== name) { const k = `${x.ship} → ${name}`; renamed.set(k, (renamed.get(k) || 0) + 1); x.ship = name; }
    }
  }
  if (renamed.size) notes.push(`배 이름 맞춤 ${[...renamed.values()].reduce((a, b) => a + b, 0)}편: ${[...renamed].map(([k, n]) => `${k}(${n})`).join(', ')}`);
  if (noKo.size) notes.push(`한글 이름 표에 없는 배 ${noKo.size}척(영문 그대로): ${[...noKo].join(', ')}`);
}
for (const x of all.values()) {
  // 링크 없는 줄·4일 넘게 다시 확인 못 한 여행사 줄(판매 끝났거나 링크가 죽었을 수 있음)은 뺀다
  x.sellers = (x.sellers || []).filter((r) => r.url && !((r.seller_type === 'travel_agency' || r.seller_type === 'ota') && days(r.checked_at, today) > 4));
  x.seller_count = x.sellers.length;
}
// 항구 이름 한글로(표에 없으면 원문)
for (const x of all.values()) { x.embark_port = portKo(x.embark_port); x.disembark_port = portKo(x.disembark_port); x.ports = (x.ports || []).map(portKo); x.route = (x.route || []).map(portKo); }
// 같은 항구 다른 표기 하나로(12-23 대장 "인천과 인천(서울)")
{ let n = 0; const fx = (p, r) => { const q = portSame(p, r); if (q !== p) n++; return q; };
  for (const x of all.values()) { x.embark_port = fx(x.embark_port, x.region); x.disembark_port = fx(x.disembark_port, x.region); x.ports = (x.ports || []).map((p) => fx(p, x.region)); x.route = (x.route || []).map((p) => fx(p, x.region)); x.korea_ports = (x.korea_ports || []).map((p) => portSame(p, x.region)); }
  if (n) notes.push(`항구 표기 맞춤 ${n}곳`); }
// 같은 배·출발일·박수인데 따로 나온 일정 합치기(12-23 대장 2-1). 트립닷컴·여행사 단독 일정만 선사 일정(또는 다른 단독 일정)에 판매처로 붙인다.
// 같은 선사 일정끼리(크루즈투어처럼 육상 일정만 다른 상품)는 값이 달라 합치지 않는다
{
  const SOLO = (x) => x.source === 'tripcom' || x.source === 'agency' || x.agency_only;
  const key = (x) => { const k = trip.shipEnKey(x.ship_en || x.ship); return k ? `${k}|${x.depart_date}|${x.nights}` : null; };
  const groups = new Map(); for (const x of all.values()) { const k = key(x); if (k) (groups.get(k) || groups.set(k, []).get(k)).push(x); }
  let merged = 0, skipped = 0;
  for (const L of groups.values()) {
    if (L.length < 2 || !L.some(SOLO)) continue;
    const off = L.filter((x) => !SOLO(x)); const offMain = off.filter((x) => !/cruisetour/i.test(x.src_url || ''));
    const target = off.length ? (offMain.length === 1 ? offMain[0] : null) : L.slice().sort((a, b) => (b.sellers?.length || 0) - (a.sellers?.length || 0))[0];
    if (!target) { skipped++; continue; }
    for (const x of L) {
      if (x === target || !SOLO(x)) continue;
      const have = new Set((target.sellers || []).map((r) => r.url));
      for (const r of x.sellers || []) if (!have.has(r.url)) target.sellers.push(r);
      if (!target.ship_en && x.ship_en) target.ship_en = x.ship_en;
      (target.merged_from ||= []).push(x.id); all.delete(x.id); merged++;
    }
    delete target.agency_only;
  }
  notes.push(`같은 일정 합침 ${merged}개(판매처로 붙임)${skipped ? `, 선사 일정이 여럿이라 안 합친 묶음 ${skipped}` : ''}`);
}
// 항구가 아닌 글(육지 관광·바다 날) 빼기와 크루즈투어 표시(12-24). 지난 목록에서 넘어온 것도 여기서 고친다
{
  let n = 0; for (const x of all.values()) if (cleanRoute(x)) n++;
  const left = [...all.values()].filter((x) => [x.embark_port, x.disembark_port, ...(x.route || [])].some(notPort));
  if (left.length) fails.push(`항구 자리에 육지 관광·바다 날 글이 남은 일정 ${left.length}편: ${left.slice(0, 5).map((x) => x.id).join(', ')}`);
  const t = markCruisetours([...all.values()]);
  notes.push(`항구 아닌 글 뺀 일정 ${n}편 · 크루즈투어 ${t.n}편(배 박수를 아는 것 ${t.known})`);
}
// 거르기용 칸(12-23 대장 3-3·3-6). 자료로 확실한 것만, 모르면 null
for (const x of all.values()) {
  const r = x.route || [];
  x.round_trip = x.embark_port && x.disembark_port ? x.embark_port === x.disembark_port : null;
  x.stop_count = stopCount(r);
  if (x.sea_days === undefined) x.sea_days = null;
  for (const v of x.sellers || []) {
    if (v.id === 'verygoodtour' && v.includes?.included_text) { const f = flightOf(v.includes.included_text, v.includes.excluded_text || ''); if (f !== v.includes.flight) v.includes = { ...v.includes, flight: f }; } // 모아 둔 상세도 새 기준으로
    const inc = v.includes || {}; const agent = v.seller_type === 'travel_agency';
    if (v.tax_included === undefined) v.tax_included = agent ? inc.tax ?? null : null;
    if (v.tip_included === undefined) v.tip_included = agent ? inc.tips ?? null : v.seller_type === 'cruise_line' || v.seller_type === 'cruise_line_kr_agent' ? (x.fares?.find((f) => f.amount === v.amount)?.tip_included ?? x.fares?.[0]?.tip_included ?? null) : null;
    if (v.flight_included === undefined) v.flight_included = agent ? inc.flight ?? null : v.kind === 'cruise_only' && !v.package ? false : null;
  }
  const any = (f) => { const vals = (x.sellers || []).map(f); return vals.some((z) => z === true) ? true : vals.length && vals.every((z) => z === false) ? false : null; };
  x.incl = { tax: any((v) => v.tax_included), tip: any((v) => v.tip_included), flight: any((v) => v.flight_included) }; // true = 이것이 포함된 가격이 하나라도 있음, false = 모든 판매처가 불포함, null = 모름
  if (x.korea_departure) Object.assign(x, destOf(x)); // 가는 곳: dest_ports·dest_countries·dest_from
  x.has_package = (x.sellers || []).some((v) => v.package === true);
  x.has_cruise_only = (x.sellers || []).some((v) => v.kind === 'cruise_only' && v.package !== true);
  x.seller_count = (x.sellers || []).length;
}
// 처음 본 날(12-23 대장 5-3). 잠깐 빠졌다 돌아와도 처음 날을 지킨다(id 와 배·출발일·박수 열쇠 둘 다 기억). 목록은 2026-12-19 에 시작
{
  const F = path.join(OUT_DIR, '_first_seen.json'); const st = readJson(F, { since: '2026-12-19', by_id: {}, by_key: {} });
  const key = (x) => { const k = trip.shipEnKey(x.ship_en || x.ship); return k ? `${k}|${x.depart_date}|${x.nights}` : null; };
  const FILLING = { princess: '2027-01-06', panstar: '2026-12-31' }; // 출처: 처음 채우기가 끝나는 날
  let fresh = 0;
  for (const x of all.values()) {
    const k = key(x); const ids = [x.id, ...(x.merged_from || [])];
    const cand = [...ids.map((i) => st.by_id[i]?.d), k && st.by_key[k]].filter(Boolean).sort();
    x.first_seen = cand[0] || today; if (!cand.length) fresh++;
    // 새로 나온 일정인가: 목록 시작 때부터 있던 것과, 수집기가 되살아나 며칠에 나눠 처음 읽는 기간의 것(프린세스 12-23~)은 '새 일정'이 아니다
    x.is_new = x.first_seen > st.since && !(FILLING[x.source] && x.first_seen <= FILLING[x.source]);
    for (const i of ids) st.by_id[i] = { d: x.first_seen, dep: x.depart_date };
    if (k && (!st.by_key[k] || st.by_key[k] > x.first_seen)) st.by_key[k] = x.first_seen;
  }
  for (const [i, v] of Object.entries(st.by_id)) if (v.dep < today) delete st.by_id[i];
  for (const k of Object.keys(st.by_key)) if (k.split('|')[1] < today) delete st.by_key[k];
  fs.writeFileSync(F, JSON.stringify(st) + '\n');
  var firstSeenSince = st.since;
  notes.push(`처음 본 일정(오늘) ${fresh}개`);
}
// 가격 기록(12-23 대장 2-5): 트립닷컴 판매가를 값이 바뀐 날만 덧붙인다(data/catalog/price-history, 매일 수집의 data/price-history 와 따로 — 같은 _seen.json 을 두 작업이 고쳐 부딪치지 않게).
// 로열캐리비안·셀러브리티는 공식 약관(Digital Terms of Use)이 로봇·자동 수단으로 가격을 지켜보는 것을 금지해 기록하지 않는다
const PH = path.join(OUT_DIR, 'price-history');
if (!OFFLINE) {
  const rows = [];
  for (const x of all.values()) for (const r of x.sellers || []) if (r.id === 'tripcom' && r.amount > 0)
    rows.push({ source_id: 'tripcom', ship: x.ship, ship_en: x.ship_en, depart_date: x.depart_date, nights: x.nights, embark_port: x.embark_port, fetched_at: r.checked_at || today, page_url: r.url,
      fares: [{ amount: r.amount, currency: r.currency, per: r.per || null, cabin: null, tax_included: r.tax_included ?? null, price_kind: r.price_kind || 'from' }] });
  try { const H = hist.record({ sailings: rows, dir: PH, today }); notes.push(`트립닷컴 가격 기록: 일정 ${H.keys.length}개, 새 줄 ${H.added}`); } catch (e) { fails.push('트립닷컴 가격 기록: ' + e.message); }
}
// 일정마다 가격 기록 파일(있을 때만): 홈페이지가 지난 요금 선을 그릴 때 읽는다
{
  const ROOTPH = path.join(ROOT, 'data', 'price-history');
  for (const x of all.values()) {
    const L = [];
    if (fs.existsSync(path.join(ROOTPH, x.id + '.jsonl'))) L.push(`data/price-history/${x.id}.jsonl`);
    if (x.source === 'ick') { const k = hist.keyOf({ source_id: 'ick', ship: x.ship, ship_en: x.ship_en, depart_date: x.depart_date, nights: x.nights }); if (fs.existsSync(path.join(ROOTPH, k + '.jsonl'))) L.push(`data/price-history/${k}.jsonl`); }
    if ((x.sellers || []).some((r) => r.id === 'tripcom')) { const k = hist.keyOf({ source_id: 'tripcom', ship: x.ship, ship_en: x.ship_en, depart_date: x.depart_date, nights: x.nights }); if (fs.existsSync(path.join(PH, k + '.jsonl'))) L.push(`data/catalog/price-history/${k}.jsonl`); }
    x.price_history = L;
  }
}
{ const left = new Set(); for (const x of all.values()) for (const p of x.route || []) if (/^[A-Za-z]/.test(p)) left.add(p); if (left.size) notes.push(`한글 표에 없는 항구 ${left.size}개(원문 그대로): ${[...left].slice(0, 30).join(', ')}`); }
// 일정 사진(배 → 없으면 출발 항구). 라이선스와 저작자를 함께 적는다
try { const P = await fillPhotos([...all.values()], { stateFile: path.join(OUT_DIR, '_photos.json'), today, offline: OFFLINE }); notes.push(...P.notes); fails.push(...P.fails); } catch (e) { fails.push('사진: ' + e.message); }
const sailings = [...all.values()].sort((a, b) => a.depart_date.localeCompare(b.depart_date) || a.id.localeCompare(b.id));
// 막힐 때 대비(12-23 대장): 로열캐리비안·셀러브리티 일정 중 트립닷컴에도 같은 배·출발일·박수가 있는 수
const backup = {};
for (const b of ['rci', 'cel']) {
  const L = sailings.filter((x) => x.source === b); const T = L.filter((x) => x.sellers.some((r) => r.id === 'tripcom'));
  const only = sailings.filter((x) => x.source === 'tripcom' && x.line === (b === 'rci' ? '로열캐리비안' : '셀러브리티 크루즈'));
  const ships = new Set([...T, ...only].map((x) => x.ship));
  backup[b] = { sailings: L.length, also_on_tripcom: T.length, tripcom_only: only.length, ships: new Set(L.map((x) => x.ship)).size, ships_on_tripcom: ships.size, last_checked: L.map((x) => x.checked_at).sort().pop() || null };
  notes.push(`${BRAND_KO[b]} 대비: 공식 ${L.length}편(${backup[b].ships}척) 중 트립닷컴에도 있는 것 ${T.length}편, 트립닷컴에만 ${only.length}편(${ships.size}척)`);
}
const drops = sailings.filter((s) => s.price_drop && s.price_drop.to_date === s.checked_at && s.checked_at === today);
const count = (k) => sailings.reduce((m, s) => ((m[s[k]] = (m[s[k]] || 0) + 1), m), {});
const doc = {
  kind: 'catalog', generated_at: new Date().toISOString(), today,
  count: sailings.length, by_line: count('line'), by_region: count('region'),
  korea_departures: sailings.filter((s) => s.korea_departure).length,
  first_seen_since: firstSeenSince, // 이날 처음 본 일정은 '목록 시작 때부터 있던 것'(새로 들어온 것 아님)
  paused: blocked, // 사이트가 막아 멈춘 선사 {rci|cel: {since, why, url}}. 비어 있으면 정상
  notes, fails,
  sailings,
};
fs.writeFileSync(path.join(OUT_DIR, 'sailings.json'), JSON.stringify(doc) + '\n');
// 홈페이지(/find) 받는 모양(notes 홈페이지_일정데이터_받는모양_2026-12-19.md)
const SELLER = { ick: 'ick', rci: 'royalcaribbean', cel: 'celebrity', carnival: 'carnival', princess: 'princess', silversea: 'silversea', ponant: 'ponant', panstar: 'panstar' };
const find = sailings.map((x) => ({
  ship: x.ship, line: x.line, depart_date: x.depart_date, nights: x.nights, embark_port: x.embark_port, disembark_port: x.disembark_port,
  route: x.route, region: x.region, ...(x.tip_per_day && x.tip_per_day.amount != null && x.tip_per_day.currency === 'USD' ? { tip_per_day: x.tip_per_day.amount } : {}),
  checked_at: x.checked_at, book_url: x.src_url || '',
  fares: x.fares.map((f) => ({ cabin: f.cabin || '', amount: f.amount, currency: f.currency, per: f.per, occupancy: f.occupancy, tax_included: f.tax_included, price_kind: f.kind || 'from', seller: SELLER[x.source] || x.source })),
  ...(x.price_drop ? { price_drop: x.price_drop } : {}),
  id: x.id, source_url: x.src_url || '',
  ...(x.extra_fees ? { product_name: x.product_name, depart_time: x.depart_time, arrive_time: x.arrive_time, extra_fees: x.extra_fees } : {}),
  ...(x.cruisetour ? { cruisetour: true, land_tour: x.land_tour || null, cruise_nights: x.cruise_nights, land_nights: x.land_nights, cruise_arrive_date: x.cruise_arrive_date } : {}),
  ...(x.dest_from ? { dest_ports: x.dest_ports, dest_countries: x.dest_countries } : {}),
  price_history: x.price_history, first_seen: x.first_seen, is_new: x.is_new, stop_count: x.stop_count, round_trip: x.round_trip, sea_days: x.sea_days, incl: x.incl, has_package: x.has_package, has_cruise_only: x.has_cruise_only, seller_count: x.seller_count,
}));
fs.writeFileSync(path.join(OUT_DIR, 'find-sailings.json'), JSON.stringify({ generated_at: doc.generated_at, count: find.length, sailings: find }) + '\n');
fs.writeFileSync(path.join(OUT_DIR, 'health.json'), JSON.stringify({ generated_at: doc.generated_at, today, count: doc.count, by_line: doc.by_line, paused: blocked, backup, fails }, null, 1) + '\n');
fs.writeFileSync(path.join(OUT_DIR, '_seen.json'), JSON.stringify(seen) + '\n');
if (drops.length) fs.appendFileSync(path.join(OUT_DIR, 'price-drops.jsonl'), drops.map((s) => JSON.stringify({ date: today, id: s.id, line: s.line, ship: s.ship, depart_date: s.depart_date, nights: s.nights, embark_port: s.embark_port, ...s.price_drop })).join('\n') + '\n');
console.log(`[일정 목록] ${doc.count}편 (한국 출발 ${doc.korea_departures}) · 선사 ${JSON.stringify(doc.by_line)} · 오늘 내린 값 ${drops.length}`);
for (const n of notes) console.log('  ' + n);
for (const n of fails) console.log('  [실패] ' + n);
