// Carnival Cruise Line 공식(carnival.com) — 사이트가 스스로 쓰는 일정 검색 응답(JSON)에서 사실만 읽는다.
// 대장 허용(2026-12-09) 조건: robots.txt 허용 경로만, 하루 1회, 요청 간격 3초 이상, 사실(배·날짜·항구·시작가·방 종류·세금 포함 여부)만,
//   문구·사진·설명은 복제하지 않음, 출처 URL·sha256 기록, 약관 조항은 출처목록에 인용.
// 조사(2026-12-09):
// - robots.txt: User-Agent:* 는 /CMS/SiteSearch/·/error/ 등만 금지. /cruisesearch/api/search·/itinerary/ 는 허용.
// - 약관(about-carnival/legal-notice/termsandconditions): 자동 접근(robot·spider·scrape·crawl) 문구 없음. 자료 복제·재게시 금지
//   → 화면 글·사진·설명은 저장하지 않는다. 항해 제목도 저장하지 않는다.
// - 가격 뜻(공식 일정 페이지 문구): "From $X * average per person, {numGuests} person room",
//   "Taxes, fees, and port expenses are an additional {taxesAndFees} per person"
//   → 그 출항일·방 종류의 시작가(from), 1인(2인 1실 두 사람 평균), 세금·항구 비용 별도.
import crypto from 'node:crypto';
import { get } from '../lib/http.mjs';
import { portKo, shipKo, KOREA_PORTS } from '../lib/names.mjs';

const BASE = 'https://www.carnival.com';
export const SOURCE = {
  id: 'carnival', name: 'Carnival Cruise Line 공식 — 일정 검색', short: 'Carnival 공식', url: BASE + '/cruise-search',
  official_kind: 'cruise_line', tier: 'official',
  quote: 'From $X * average per person, 2 person room · Taxes, fees, and port expenses are an additional … per person',
};
const ROOM = { interior: '인테리어(창 없는 방)', oceanview: '오션뷰', balcony: '발코니', suite: '스위트' };
const REGION = (name) => {
  if (/alaska/i.test(name)) return '알래스카';
  if (/caribbean|bahamas|bermuda|amber cove|half moon/i.test(name)) return '카리브';
  if (/mexic|baja/i.test(name)) return '멕시코';
  if (/hawaii/i.test(name)) return '하와이';
  if (/australia|new zealand|south pacific/i.test(name)) return '호주·뉴질랜드';
  if (/asia/i.test(name)) return '동남아·아시아';
  if (/mediterranean/i.test(name)) return '지중해';
  if (/northern europe|norw|baltic|british/i.test(name)) return '북유럽';
  if (/europe/i.test(name)) return '유럽';
  return '기타';
};
const SEA = /fun day at sea|at sea|scenic cruising|cruising/i;
const mdy = (iso) => iso.slice(5, 7) + iso.slice(8, 10) + iso.slice(0, 4);
const my = (iso) => iso.slice(5, 7) + iso.slice(0, 4);

/** 검색 응답 일정 하나 + 출항 하나 → 수집기 공통 일정 */
export function toSailing(it, s, fetchedAt, sha256) {
  const depart = s.departureDate.slice(0, 10); const arrive = s.arrivalDate.slice(0, 10);
  const nights = Math.round((Date.parse(arrive) - Date.parse(depart)) / 864e5);
  const lead = it.leadSailing || {}; const lead0 = Date.parse(String(lead.departureDate || '').slice(0, 10));
  // 항구 순서는 같은 일정 코드의 대표 출항(leadSailing) 일정표에서. 날짜는 이 출항일 기준으로 다시 센다
  const itinerary = (lead.schedule || []).map((x) => {
    const off = Math.round((Date.parse(String(x.date).slice(0, 10)) - lead0) / 864e5);
    const sea = SEA.test(x.port);
    return { date: new Date(Date.parse(depart) + off * 864e5).toISOString().slice(0, 10), port: sea ? '바다 위' : portKo(x.port), port_en: x.port, arrive: x.arriveTimeHMmTt || null, depart: x.departTimeHMmTt || null };
  });
  const route = itinerary.map((x) => x.port).filter((p) => p !== '바다 위');
  const checked = fetchedAt.slice(0, 10);
  const url = `${BASE}${it.itineraryURL}&sailDate=${mdy(depart)}&numGuests=2`;
  const fares = []; const soldOut = [];
  for (const [k, r] of Object.entries(s.rooms || {})) {
    if (!ROOM[k] || !r) continue;
    if (r.soldOut) { soldOut.push(ROOM[k]); continue; }
    if (!(r.price > 0) || r.priceCurrency !== 'USD') continue;
    fares.push({ amount: r.price, currency: 'USD', per: '1인', occupancy: '2인 1실', cabin: ROOM[k], tax_included: false, tip_included: false,
      checked_at: checked, source: 'carnival', price_kind: 'from', per_basis: '2인 1실 두 사람 요금의 1인 평균', valid_for: depart,
      basis: `${k} from $${r.price.toLocaleString('en-US')} · average per person, 2 person room · taxes, fees, port expenses additional` });
  }
  const cheapest = fares.slice().sort((a, b) => a.amount - b.amount)[0] || null;
  return {
    id: `carnival-${it.code.toLowerCase()}-${it.shipCode.toLowerCase()}-${depart}`, source_id: 'carnival', src_id: 'carnival', official_kind: 'cruise_line',
    page_url: url, official_url: url, line: '카니발 크루즈', ship: shipKo(it.shipName), ship_en: it.shipName, voyage_code: `${it.code}-${it.shipCode}`,
    depart_date: depart, arrive_date: arrive, nights, embark_port: route[0] || portKo(it.departurePortName), disembark_port: route[route.length - 1] || null,
    route, itinerary, korea_ports: [...new Set(route.filter((x) => KOREA_PORTS.has(x)))], korea_departure: KOREA_PORTS.has(route[0]),
    region: REGION(it.regionName || ''), fare: cheapest, fares, sold_out_cabins: soldOut, fetched_at: fetchedAt, sha256,
  };
}

/**
 * 하루 1회. 창(windowFrom~windowTo) 안 출항 일정 검색을 페이지(50개씩)로 받는다(간격 3초).
 * 일정 코드마다 출항일이 여럿이라, 일정 하나에서 1박 값이 가장 싼 출항 하나만 후보로 남긴다(4박 이상).
 */
export async function run({ windowFrom, windowTo, maxPages = Number(process.env.CARNIVAL_MAX_PAGES || 10), gapMs = 3000 }) {
  const sailings = []; const errors = []; let pages = 0; let itins = 0; let total = null;
  for (let p = 1; p <= maxPages; p++) {
    const q = `numAdults=2&pageNumber=${p}&pageSize=50&showBest=true&sort=fromprice&useSuggestions=false&datFrom=${my(windowFrom)}&datTo=${my(windowTo)}`;
    let j; let r;
    try { r = await get(`${BASE}/cruisesearch/api/search?${q}`, { accept: 'application/json', minGapMs: gapMs }); j = JSON.parse(r.text); }
    catch (e) { errors.push(`page ${p}: ${e.message}`); break; }
    pages++;
    const res = j.results || {}; total = res.totalResults ?? total;
    const fetchedAt = r.fetched_at || new Date().toISOString();
    const sha = r.sha256 || crypto.createHash('sha256').update(r.text).digest('hex');
    for (const it of res.itineraries || []) {
      itins++;
      const cands = (it.sailings || []).filter((s) => { const d = s.departureDate.slice(0, 10); return d >= windowFrom && d <= windowTo; })
        .map((s) => toSailing(it, s, fetchedAt, sha)).filter((x) => x.fares.length && x.nights >= 4 && x.route.length >= 2);
      const best = cands.sort((a, b) => a.fare.amount / a.nights - b.fare.amount / b.nights || a.depart_date.localeCompare(b.depart_date))[0];
      if (best) sailings.push({ ...best, other_dates_count: cands.length - 1 });
    }
    if (p >= (res.lastPage || 0)) break;
  }
  return { sailings, pages, itineraries: itins, total, errors };
}

/** 저장해 둔 일정에 바뀐 한국어 이름표를 다시 입힌다(배·항구). 다시 요청하지 않음 */
export function renameStored(s) {
  const itinerary = (s.itinerary || []).map((x) => (x.port_en ? { ...x, port: SEA.test(x.port_en) ? '바다 위' : portKo(x.port_en) } : x));
  const route = itinerary.map((x) => x.port).filter((p) => p !== '바다 위');
  return { ...s, line: '카니발 크루즈', ship: shipKo(s.ship_en || s.ship), itinerary, route: route.length ? route : s.route, embark_port: route[0] || s.embark_port, disembark_port: route[route.length - 1] || s.disembark_port };
}
