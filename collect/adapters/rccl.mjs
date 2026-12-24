// 로열캐리비안·셀러브리티 공식 일정 상세(2026-12-19 대장: 홈페이지 비교용으로 일정 수를 크게 넓힘).
// 조사(2026-12-19):
// - robots.txt: User-agent:* 는 /booking/·/room-selection/·로그인 등만 금지. /itinerary/ 는 허용.
// - 공식 사이트맵 sitemap_itineraries.xml(미국판)에 일정 상세 주소가 있고, 주소 하나 = 출발일 하나(packageCode).
// - 페이지 HTML(일반 요청, 정직한 UA)에 schema.org 구조화 데이터가 있다:
//   TouristTrip 의 "Day N - 항구", AggregateOffer 의 lowPrice·priceCurrency·validFrom(출발일).
//   그리고 페이지 데이터에 packageCode·sailDate·totalNights·ship.name·destination.name.
// - 방 종류별 요금은 브라우저가 나중에 따로 불러와서 HTML 에 없다 → 최저가 하나만(price_kind "from").
//   세금 포함 여부·1인/2인 기준은 그 값 옆에 적혀 있지 않다 → tax_included:null, per:null (홈페이지에서 조건 미표기로).
// - 헤드리스 브라우저로 열면 "점검 중" 화면이 나온다 → 브라우저는 쓰지 않는다(우회하지 않음). 일반 요청 HTML 만 읽는다.
import { get } from '../lib/http.mjs';
import { portKo, shipKo, KOREA_PORTS } from '../lib/names.mjs';
import { landTour, atSea, landOf } from '../lib/landtour.mjs';

export const BRANDS = {
  rci: { line: '로열캐리비안', line_en: 'Royal Caribbean', host: 'https://www.royalcaribbean.com', sitemap: 'https://www.royalcaribbean.com/sitemap/sitemap_itineraries.xml' },
  cel: { line: '셀러브리티 크루즈', line_en: 'Celebrity Cruises', host: 'https://www.celebritycruises.com', sitemap: 'https://www.celebritycruises.com/sitemap/sitemap_itineraries.xml' },
};

const unesc = (s) => String(s).replace(/\\"/g, '"').replace(/\\u0026/g, '&');
const attr = (s) => String(s).replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').trim();

/** 막힘(12-23 대장): 401·403·429·사람 확인 화면. 우회하지 않고 그 선사만 멈춘다 */
export class Blocked extends Error { constructor(why, url) { super(`막힘(${why})`); this.blocked = true; this.why = why; this.url = url; } }
const BOT = /captcha|verify you are (a )?human|access denied|unusual traffic|are you a robot|request blocked|pardon our interruption/i;
// 평소 페이지(수백 KB)에도 captcha 스크립트 이름이 들어 있을 수 있어, 일정을 못 읽은 짧은 화면만 본다
export function blockedWhy(status, text, parsed) {
  if (status === 401 || status === 403 || status === 429) return 'HTTP ' + status;
  if (status === 200 && !parsed && String(text).length < 60000 && BOT.test(text)) return '사람 확인 화면';
  return null;
}

/** 사이트맵 → 일정 상세 주소(미국판만, 언어판 제외) */
export async function listUrls(brand) {
  const b = BRANDS[brand];
  const r = await get(b.sitemap, { minGapMs: 3000, noRetry429: true });
  const why = blockedWhy(r.status, r.text, /<loc>/.test(r.text)); if (why) throw new Blocked(why, b.sitemap);
  return [...String(r.text).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => attr(m[1]))
    .filter((u) => u.startsWith(b.host + '/itinerary/'));
}

/** 날짜 항목 앞머리. "Day 3 - 항구"와 하룻밤 머무는 "Days 3-4 - 항구"(12-24: 여러 날 항목을 놓쳐 하롱베이·방콕·고베 같은 항구가 빠졌음)
 *  → { from, to, rest }. 못 읽으면 null */
export function dayHead(s) {
  const m = String(s).match(/^Days?\s*(\d+)(?:\s*(?:-|–|—|&|,|to|and)\s*(?:Day\s*)?(\d+))?\s*(?:-|–|—|:)\s*(.+)$/i);
  if (!m) return null;
  const from = Number(m[1]), to = m[2] ? Number(m[2]) : from;
  return from >= 1 && to >= from && to - from <= 14 ? { from, to, rest: m[3].trim() } : null;
}

/** 날짜 항목의 뒷부분 "Busan, South Korea" → 항구 영문 이름(바다·경치·육지 관광은 null) */
export function dayPort(s) {
  const x = s.replace(/^(Overnight (?:in|at)|Departure from|Depart from|Return to|Arrive in|Arrival in|Disembark in)\s+/i, '').trim();
  if (landTour(x) || atSea(x)) return null; // "4 Day Post-Tour", "2 Days at Sea" 는 항구가 아니다(12-24)
  if (/^(Days? at Sea|At Sea|Cruising|Scenic Cruising|Cruise|Sea Day)/i.test(x)) return null;
  return x;
}

const fresh = (o) => JSON.parse(JSON.stringify(o));

export function parsePage(html, url, brand) {
  const t = String(html);
  const code = (url.match(/-([A-Z0-9]{6,12})$/) || [])[1] || null;
  const data = unesc(t);
  const k = code ? data.indexOf(`"packageCode":"${code}"`) : -1;
  const seg = k >= 0 ? data.slice(k, k + 60000) : '';
  const sailDate = (seg.match(/"sailDate":"(\d{4}-\d{2}-\d{2})"/) || [])[1] || (t.match(/itemProp="validFrom" content="(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
  const nights = Number((seg.match(/"totalNights":(\d+)/) || [])[1]) || Number((url.match(/\/(\d+)-night-/) || [])[1]) || null;
  const shipEn = ((seg.match(/"ship":\{"code":"[A-Z0-9]+","name":"([^"]+)"/) || [])[1] || '').replace(/\s+$/, '') || null;
  const dest = (seg.match(/"destination":\{"code":"[^"]*","name":"([^"]+)"/) || [])[1] || null;
  const days = [...t.matchAll(/itemProp="name" content="(Days?\s*\d[^"]*)"/g)].map((m) => attr(m[1]));
  const heads = days.map(dayHead).filter(Boolean);
  const unread = days.filter((d) => !dayHead(d)); // 모양이 또 바뀌면 실행 기록에서 바로 보이게
  const low = Number((t.match(/itemProp="lowPrice" content="([\d.]+)"/) || [])[1]) || null;
  const cur = (t.match(/itemProp="priceCurrency" content="([A-Z]{3})"/) || [])[1] || null;
  const offers = Number((t.match(/itemProp="offerCount" content="(\d+)"/) || [])[1]) || null;
  if (!code || !sailDate || !nights || !heads.length) return null;
  const portsEn = heads.map((h) => dayPort(h.rest)).filter(Boolean);
  // 바다에만 있는 날(12-23): "Day N - …" 가 출발~도착 모든 날을 덮을 때만. 그날 항목이 모두 바다·경치(Cruising·Glacier·Fjord·Inside Passage)면 바다 날
  const dayMap = new Map();
  for (const h of heads) { const p = dayPort(h.rest); const sea = !landTour(h.rest) && (!p || /Cruising|Glacier|Fjord|Inside Passage|Strait|Sound \(/i.test(p)); for (let n = h.from; n <= h.to; n++) dayMap.set(n, (dayMap.get(n) ?? true) && sea); }
  const seaDays = nights && !unread.length && dayMap.size === nights + 1 && Math.max(...dayMap.keys()) === nights + 1 ? [...dayMap.values()].filter(Boolean).length : null;
  const route = portsEn.map((p) => portKo(p));
  const b = BRANDS[brand];
  // 2026-12-19: 정규식 결과 글자가 850KB 원문을 붙잡아 1,400쪽에서 메모리가 넘쳤다 → JSON 으로 한 번 복사해 원문과 끊는다
  return fresh({
    id: `${brand}-${code.toLowerCase()}-${sailDate}`, source_id: brand, line: b.line, line_en: b.line_en,
    ship: shipKo(shipEn) || shipEn, ship_en: shipEn, depart_date: sailDate,
    arrive_date: new Date(Date.parse(sailDate) + nights * 864e5).toISOString().slice(0, 10), nights,
    embark_port: route[0] || null, disembark_port: route[route.length - 1] || null, route, route_en: portsEn, sea_days: seaDays,
    korea_ports: [...new Set(route.filter((p) => KOREA_PORTS.has(p)))], korea_departure: KOREA_PORTS.has(route[0]),
    ...(landOf(heads.map((h) => h.rest)) ? { extra: { land_tour: landOf(heads.map((h) => h.rest)) } } : {}),
    destination_en: dest, multi_day: heads.filter((h) => h.to > h.from).length, unread_days: unread,
    fares: low ? [{ amount: low, currency: cur || 'USD', cabin: null, per: null, occupancy: null, tax_included: null, tip_included: false, price_kind: 'from',
      basis: `schema.org AggregateOffer lowPrice ${low} ${cur || ''} (offerCount ${offers ?? '?'})` }] : [],
    official_url: url, page_url: url, official_kind: 'cruise_line', voyage_code: code,
  });
}

/** urls 를 차례로(3초 간격) 읽는다. budget 쪽까지만. */
export async function fetchMany(urls, brand, { budget = 600, onItem } = {}) {
  const out = [], errors = [];
  let n = 0, blocked = null;
  for (const u of urls) {
    if (n >= budget) break; n++;
    try {
      const r = await get(u, { minGapMs: 3000, timeoutMs: 45000, noRetry429: true });
      const s = r.status === 200 ? parsePage(r.text, u, brand) : null;
      const why = blockedWhy(r.status, r.text, s); if (why) { blocked = { why, url: u }; break; } // 첫 막힘에서 바로 멈춤
      if (r.status !== 200) { errors.push(`${u}: HTTP ${r.status}`); onItem?.(u, null, r.status); continue; }
      if (s) { s.fetched_at = r.fetched_at; s.sha256 = r.sha256; out.push(s); }
      onItem?.(u, s, r.status);
    } catch (e) { errors.push(`${u}: ${e.message}`); onItem?.(u, null, 0); }
  }
  return { sailings: out, errors, opened: n, blocked };
}
