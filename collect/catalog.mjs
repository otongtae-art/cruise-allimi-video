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
import { collectAgencies, attachOffers, attachTrip } from './agency.mjs';
import { SHIP_KO as SHIP_KO_TABLE } from './lib/names.mjs';
import * as trip from './adapters/tripcom.mjs';
import { fillPhotos } from './photos.mjs';
import { portKo } from './lib/ports_ko.mjs';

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
    sellers: lowest ? [{ id: src === 'ick' ? 'ick' : src, name: src === 'ick' ? 'ICK(MSC 공식 파트너)' : s.line, seller_type: src === 'ick' ? 'cruise_line_kr_agent' : 'cruise_line', kind: 'cruise_only',
      amount: lowest.amount, currency: lowest.currency, per: lowest.per ?? null, tax_included: lowest.tax_included ?? null, price_kind: lowest.kind || 'from', cabin: lowest.cabin ?? null,
      url: s.official_url || s.page_url || s.url || null, checked_at: (s.fetched_at || s.checked_at || today).slice(0, 10) }] : [],
    checked_at: checked, source: src, src_url: s.official_url || s.page_url || s.url || null,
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

// 4) 로열캐리비안·셀러브리티 돌아가며 갱신(두 회사는 서로 다른 주소라 동시에, 각자 3초 간격)
if (!OFFLINE) {
  const ASIA = /japan|korea|busan|incheon|jeju|tokyo|yokohama|kobe|osaka|shanghai|tianjin|hong-kong|singapore|taiwan|keelung|asia|alaska/i;
  const agencyJob = collectAgencies({ stateFile: path.join(OUT_DIR, '_agency.json'), today, budget: Number(process.env.AGENCY_BUDGET || 250) })
    .catch((e) => ({ offers: null, fails: ['여행사 수집: ' + e.message], notes: [] }));
  await Promise.all(['rci', 'cel'].map(async (brand) => {
    let urls = [];
    try { urls = await listUrls(brand); } catch (e) { fails.push(`${brand} 사이트맵: ${e.message} — 지난 목록 유지`); return; }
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
    if (r.opened >= 20 && r.sailings.length < r.opened * 0.3) fails.push(`${brand}: 연 ${r.opened}쪽 중 ${r.sailings.length}쪽만 읽힘(페이지 모양 바뀜?)`);
    for (const s of r.sailings) put(norm(s, brand));
    notes.push(`${brand}: 사이트맵 ${urls.length}, 이번에 연 것 ${r.opened}, 읽은 일정 ${r.sailings.length}, 오류 ${r.errors.length}`);
  }));
  var agency = await agencyJob;
} else {
  var agency = await collectAgencies({ stateFile: path.join(OUT_DIR, '_agency.json'), today, offline: true });
}
notes.push(...agency.notes); fails.push(...agency.fails);

// ── 쓰기 ──
for (const [id, x] of all) if (x.depart_date < today || days(x.checked_at, today) > 21) all.delete(id); // 지난 출발·3주 넘게 확인 못 한 일정
// 국내 여행사 판매가 붙이기(같은 배·출발일 ±·박수). 짝 없는 한국 출발 상품은 여행사 단독 일정으로
if (agency.tripItems?.length) {
 const T = attachTrip([...all.values()], agency.tripItems); let add = 0; for (const x of T.extra) if (!all.has(x.id) && x.depart_date >= today) { all.set(x.id, x); add++; } notes.push(`트립닷컴 판매가: 출발일 가격 ${agency.tripItems.length}, 선사 일정에 붙은 것 ${T.matched}, 새 한국·아시아 일정 ${add}`); 
}
if (agency.offers) {
  const A = attachOffers([...all.values()], agency.offers, today);
  for (const x of A.solo) if (!all.has(x.id) && x.depart_date >= today) all.set(x.id, x);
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
{ const left = new Set(); for (const x of all.values()) for (const p of x.route || []) if (/^[A-Za-z]/.test(p)) left.add(p); if (left.size) notes.push(`한글 표에 없는 항구 ${left.size}개(원문 그대로): ${[...left].slice(0, 30).join(', ')}`); }
// 일정 사진(배 → 없으면 출발 항구). 라이선스와 저작자를 함께 적는다
try { const P = await fillPhotos([...all.values()], { stateFile: path.join(OUT_DIR, '_photos.json'), today, offline: OFFLINE }); notes.push(...P.notes); fails.push(...P.fails); } catch (e) { fails.push('사진: ' + e.message); }
const sailings = [...all.values()].sort((a, b) => a.depart_date.localeCompare(b.depart_date) || a.id.localeCompare(b.id));
const drops = sailings.filter((s) => s.price_drop && s.price_drop.to_date === s.checked_at && s.checked_at === today);
const count = (k) => sailings.reduce((m, s) => ((m[s[k]] = (m[s[k]] || 0) + 1), m), {});
const doc = {
  kind: 'catalog', generated_at: new Date().toISOString(), today,
  count: sailings.length, by_line: count('line'), by_region: count('region'),
  korea_departures: sailings.filter((s) => s.korea_departure).length,
  notes, fails,
  sailings,
};
fs.writeFileSync(path.join(OUT_DIR, 'sailings.json'), JSON.stringify(doc) + '\n');
// 홈페이지(/find) 받는 모양(notes 홈페이지_일정데이터_받는모양_2026-12-19.md)
const SELLER = { ick: 'ick', rci: 'royalcaribbean', cel: 'celebrity', carnival: 'carnival', princess: 'princess', silversea: 'silversea', ponant: 'ponant' };
const find = sailings.map((x) => ({
  ship: x.ship, line: x.line, depart_date: x.depart_date, nights: x.nights, embark_port: x.embark_port, disembark_port: x.disembark_port,
  route: x.route, region: x.region, ...(x.tip_per_day && x.tip_per_day.amount != null && x.tip_per_day.currency === 'USD' ? { tip_per_day: x.tip_per_day.amount } : {}),
  checked_at: x.checked_at, book_url: x.src_url || '',
  fares: x.fares.map((f) => ({ cabin: f.cabin || '', amount: f.amount, currency: f.currency, per: f.per, occupancy: f.occupancy, tax_included: f.tax_included, price_kind: f.kind || 'from', seller: SELLER[x.source] || x.source })),
  ...(x.price_drop ? { price_drop: x.price_drop } : {}),
  id: x.id, source_url: x.src_url || '',
}));
fs.writeFileSync(path.join(OUT_DIR, 'find-sailings.json'), JSON.stringify({ generated_at: doc.generated_at, count: find.length, sailings: find }) + '\n');
fs.writeFileSync(path.join(OUT_DIR, 'health.json'), JSON.stringify({ generated_at: doc.generated_at, today, count: doc.count, by_line: doc.by_line, fails }, null, 1) + '\n');
fs.writeFileSync(path.join(OUT_DIR, '_seen.json'), JSON.stringify(seen) + '\n');
if (drops.length) fs.appendFileSync(path.join(OUT_DIR, 'price-drops.jsonl'), drops.map((s) => JSON.stringify({ date: today, id: s.id, line: s.line, ship: s.ship, depart_date: s.depart_date, nights: s.nights, embark_port: s.embark_port, ...s.price_drop })).join('\n') + '\n');
console.log(`[일정 목록] ${doc.count}편 (한국 출발 ${doc.korea_departures}) · 선사 ${JSON.stringify(doc.by_line)} · 오늘 내린 값 ${drops.length}`);
for (const n of notes) console.log('  ' + n);
for (const n of fails) console.log('  [실패] ' + n);
