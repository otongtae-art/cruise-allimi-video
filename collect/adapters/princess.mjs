// Princess Cruises 미국판(princess.com) — 선사 공식. 페이지를 자바스크립트로 그려서 헤드리스 브라우저로 읽는다.
// 대장 허용(2026-12-07): 약관이 허용하는 곳만, 수집기임을 밝힌 UA, robots.txt 준수, 요청 간격.
// 봇 확인 화면·차단이 나오면 우회하지 않고 이번 실행에서 이 출처를 뺀다.
// 조사(2026-12-07):
// - robots.txt: User-agent:* Allow:/. /find/·/find-a-cruise/ 등 검색·가격 조회 경로는 금지 → 쓰지 않음.
//   /itinerary-details 와 /en-us/cruise-destinations/ 는 허용.
// - 수집기 UA 로 200, 일정·5개 방 종류 요금이 보임.
// - 요금 문구: "Prices are an average per person, inclusive of taxes and fees, listed in USD" + "1 room / 2 guests"
//   → 1인, 2인 1실, 세금 포함, USD. 8칸이 다 찬다.
// 필요한 것: playwright-core(설치형 패키지) + chromium. 없으면 이 출처를 건너뛴다(오류 아님, notes 에 남김).
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { robotsAllows } from '../lib/http.mjs';
import { portKo, shipKo, KOREA_PORTS } from '../lib/names.mjs';

const UA = process.env.COLLECT_UA || 'Mozilla/5.0 (compatible; cruise-info-collector/0.1; +robots-respecting)';
const BASE = 'https://www.princess.com';
// 지역별 목록 페이지(여기 걸린 voyageCode 만 연다). 2026-12-07 대표 지시로 전 세계로 넓힘.
// region 은 추천 후보를 지역별로 고를 때 쓴다. 주소는 2026-12-07 에 200 확인(northern-europe·southeast-asia 는 404 라 뺌)
export const LIST_PAGES = [
  { region: '일본', url: BASE + '/cruise-destinations/japan-cruises' },
  { region: '동남아·아시아', url: BASE + '/cruise-destinations/asia-cruises' },
  { region: '지중해', url: BASE + '/cruise-destinations/mediterranean-cruises' },
  { region: '북유럽', url: BASE + '/cruise-destinations/scandinavia-cruises' },
  { region: '알래스카', url: BASE + '/cruise-destinations/alaska-cruises' },
  { region: '카리브', url: BASE + '/cruise-destinations/caribbean-cruises' },
  { region: '호주', url: BASE + '/cruise-destinations/australia-cruises' },
];
export const SOURCE = {
  id: 'princess', name: 'Princess Cruises 공식(미국판) — 일정·요금', short: 'Princess Cruises 공식', url: BASE + '/en-us/cruise-destinations/japan-cruises',
  official_kind: 'cruise_line', tier: 'official',
  quote: 'Prices are an average per person, inclusive of taxes and fees, listed in USD',
};
const CABIN_KO = { Interior: '인테리어(창 없는 방)', Oceanview: '오션뷰', Balcony: '발코니', 'Mini-Suite': '미니 스위트', Suite: '스위트' };
const MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const BLOCKED = /captcha|verify you are (a )?human|access denied|unusual traffic|are you a robot|request blocked|pardon our interruption/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t24 = (t) => { if (!t) return null; const m = t.match(/(\d+):(\d+) ([AP])M/); if (!m) return null; let h = Number(m[1]) % 12; if (m[3] === 'P') h += 12; return `${pad(h)}:${m[2]}`; };
const portName = (en) => {
  if (/^at sea$/i.test(en)) return '바다 위';
  if (/seogwipo|jeju/i.test(en)) return '제주';
  if (/^tokyo \(yokohama\)/i.test(en)) return '요코하마';
  if (/straits?|scenic cruising/i.test(en)) return '바다 위'; // 지나가기만 하는 바다길
  return portKo(en);
};

/** 상세 페이지 글자(innerText, 공백 하나로) → 일정 하나 */
export function parseDetail(txt, code, url) {
  const i = txt.indexOf('Back to search results'); if (i < 0) return null;
  const t = txt.slice(i);
  const title = (t.match(/^Back to search results (.*?) What's included/) || [])[1]?.trim() || null;
  const promo = (t.match(/What's included (.*?) SHARE/) || [])[1]?.trim() || null;
  const dr = t.match(/\w{3}, (\w{3}) (\d{1,2}), (\d{4}) - \w{3}, (\w{3}) (\d{1,2}), (\d{4})/); if (!dr) return null;
  const depart = `${dr[3]}-${pad(MON[dr[1]])}-${pad(dr[2])}`; const arrive = `${dr[6]}-${pad(MON[dr[4]])}-${pad(dr[5])}`;
  const nights = Math.round((Date.parse(arrive) - Date.parse(depart)) / 864e5);
  const shipEn = (t.slice(dr.index + dr[0].length).match(/^ (?:Change date )?(.*?) Rooms & guests/) || [])[1]?.replace(/®/g, '').trim() || null;
  const guests = Number((t.match(/1 room \/ (\d) guests/) || [])[1]) || null;
  const priceBlock = (t.match(/Select Stateroom Type (.*?) Prices are an average/) || [])[1] || '';
  const condOk = /Prices are an average per person, inclusive of taxes and fees, listed in USD/.test(t);
  const fares = [];
  for (const m of priceBlock.matchAll(/(Mini-Suite|Suite|Balcony|Oceanview|Interior) \$([\d,]+)/g)) {
    if (fares.some((f) => f.cabin_en === m[1])) continue; // "Interior from $…" 같은 겹친 표시는 첫 값만
    fares.push({ cabin_en: m[1], cabin: CABIN_KO[m[1]], amount: Number(m[2].replace(/,/g, '')) });
  }
  // 일정: "DAY 1 Tokyo, Japan Sat, May 27 • 04:00 PM DAY 2 …" (날짜는 머리의 출발일부터 하루씩 센다)
  const itin = [];
  const it = (t.match(/ Itinerary .*? DAY 1 (.*)$/) || [])[0] || '';
  for (const m of it.matchAll(/DAY (\d+) (.+?) (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \w{3} \d{1,2}(?: • ([\d:]+ [AP]M)(?: - ([\d:]+ [AP]M))?)?(?= DAY \d| [A-Z])/g)) {
    const day = Number(m[1]); if (itin.some((x) => x.day === day)) break;
    const date = new Date(Date.parse(depart) + (day - 1) * 864e5).toISOString().slice(0, 10);
    const port = portName(m[2]); const first = day === 1;
    const a = m[4] ? t24(m[3]) : first ? null : t24(m[3]); const d = m[4] ? t24(m[4]) : first ? t24(m[3]) : null;
    itin.push({ day, date, port, port_en: m[2], arrive: a, depart: d });
  }
  const route = itin.map((x) => x.port).filter((p) => p !== '바다 위');
  // 매진 표시(공식 화면 "Oceanview Sold Out")와 프로모션 마감일(화면에 날짜가 적혀 있을 때만)
  const soldOut = [...priceBlock.matchAll(/(Mini-Suite|Suite|Balcony|Oceanview|Interior) Sold Out/g)].map((m) => CABIN_KO[m[1]]);
  const pe = t.match(/(?:offer ends|ends|book by|book now through|valid through|expires)s+(?:w+day,s*)?(w{3,9}) (d{1,2}),? (d{4})/i);
  const promoEnds = pe && MON[pe[1].slice(0, 3)] ? `${pe[3]}-${pad(MON[pe[1].slice(0, 3)])}-${pad(pe[2])}` : null;
  return { code, url, title, promo, sold_out: soldOut, promo_ends: promoEnds, depart_date: depart, arrive_date: arrive, nights, ship_en: shipEn, guests, cond_ok: condOk, fares, itinerary: itin, route };
}

/** 해석한 것 → 수집기 공통 일정 모양(ick 와 같은 칸) */
export function toSailing(p, fetchedAt, sha256 = null) {
  if (!p || !p.route.length) return null;
  const checked = fetchedAt.slice(0, 10);
  const complete = p.cond_ok && p.guests === 2;
  const fares = complete ? p.fares.map((f) => ({ amount: f.amount, currency: 'USD', per: '1인', occupancy: '2인 1실', cabin: f.cabin, tax_included: true, tip_included: false,
    checked_at: checked, source: 'princess', price_kind: 'avg', valid_for: p.depart_date, basis: SOURCE.quote + ' / 1 room / 2 guests', quote: `${f.cabin_en} $${f.amount.toLocaleString('en-US')}` })) : [];
  const cheapest = fares.slice().sort((a, b) => a.amount - b.amount)[0] || null;
  const ship = shipKo(p.ship_en);
  return {
    id: `princess-${p.code.toLowerCase()}-${p.depart_date}`, source_id: 'princess', src_id: 'princess', official_kind: 'cruise_line', page_url: p.url, official_url: p.url,
    line: 'Princess', ship, ship_en: p.ship_en, depart_date: p.depart_date, arrive_date: p.arrive_date, nights: p.nights,
    embark_port: p.route[0], disembark_port: p.route[p.route.length - 1], route: p.route,
    itinerary: p.itinerary.map(({ date, port, port_en, arrive, depart }) => ({ date, port, port_en, arrive, depart })),
    korea_ports: [...new Set(p.route.filter((x) => KOREA_PORTS.has(x)))], korea_departure: KOREA_PORTS.has(p.route[0]),
    fare: cheapest, fares, note: p.promo ? `선사 프로모션: ${p.promo}` : undefined,
    quote: p.title, title: p.title, fetched_at: fetchedAt, voyage_code: p.code, sha256,
    promo: p.promo || null, promo_ends: p.promo_ends || null, sold_out_cabins: p.sold_out || [],
  };
}

/** 지난번에 저장한 일정에 바뀐 한국어 이름표를 다시 입힌다(배·항구) */
export function renameStored(s) {
  // 항구는 원래 영문(port_en)이 있을 때만 다시 바꾼다(없으면 그대로: 추측하지 않음)
  const it = (s.itinerary || []).map((x) => (x.port_en ? { ...x, port: portName(x.port_en) } : x));
  const route = it.some((x) => x.port_en) ? it.map((x) => x.port).filter((p) => p !== '바다 위') : s.route;
  return { ...s, ship: shipKo(s.ship_en || s.ship), itinerary: it, route, embark_port: route[0], disembark_port: route[route.length - 1] };
}
async function loadChromium() {
  try { return (await import('playwright-core')).chromium; } catch { /* 저장소에 없으면 아래 */ }
  if (process.env.COLLECT_PLAYWRIGHT) { const req = createRequire(process.env.COLLECT_PLAYWRIGHT.replace(/[\\/]?$/, '/') + 'package.json'); return req('playwright-core').chromium; }
  return null;
}

export async function run({ today, horizonEnd, perRegion = Number(process.env.PRINCESS_PER_REGION || 8), gapMs = 3000, watch = [] }) {
  const errors = []; const sailings = [];
  const chromium = await loadChromium();
  if (!chromium) return { sailings, errors, skipped: 'playwright-core 가 없어 건너뜀(npm i --no-save playwright-core && npx playwright-core install chromium)' };
  const browser = await chromium.launch(process.env.COLLECT_CHROMIUM ? { executablePath: process.env.COLLECT_CHROMIUM } : {});
  const page = await browser.newPage({ userAgent: UA });
  // 그림·글꼴·영상은 받지 않는다(사이트 부담 줄이기)
  await page.route('**/*', (r) => (['image', 'font', 'media'].includes(r.request().resourceType()) ? r.abort() : r.continue()));
  let last = 0; let blocked = false; const unavailable = [];
  const open = async (url, wait) => {
    const rb = await robotsAllows(url); if (!rb.ok) throw new Error('robots.txt 금지: ' + url);
    const gap = Math.max(gapMs, rb.delay * 1000) - (Date.now() - last); if (gap > 0) await sleep(gap);
    last = Date.now();
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const st = resp?.status() ?? 0;
    if (st === 403 || st === 429 || st === 503) { blocked = true; throw new Error(`차단 응답 ${st} — 이 출처를 이번 실행에서 뺌`); }
    await wait();
    const txt = (await page.innerText('body')).replace(/\s+/g, ' ');
    if (BLOCKED.test(txt.slice(0, 3000))) { blocked = true; throw new Error('봇 확인 화면 — 우회하지 않고 이 출처를 뺌'); }
    return txt;
  };
  try {
    const codes = new Map(); // voyageCode → 지역(처음 걸린 목록)
    // 가격을 기록 중인 일정(추천 후보 등)은 목록에서 빠져도 날마다 다시 본다
    for (const w of watch) if (w.code && !codes.has(w.code)) codes.set(w.code, w.region || null);
    for (const { region, url: u } of LIST_PAGES) {
      if (blocked) break;
      try {
        await open(u, () => page.waitForTimeout(10000));
        let n = 0;
        for (const h of await page.$$eval('a', (as) => as.map((a) => a.href))) {
          const m = h.match(/voyageCode=([A-Z0-9]+)/); if (!m || codes.has(m[1]) || n >= perRegion) continue;
          codes.set(m[1], region); n++;
        }
      } catch (e) { errors.push(`${u}: ${e.message}`); }
    }
    for (const [code, region] of codes) {
      if (blocked) break;
      const url = `${BASE}/itinerary-details?voyageCode=${code}`;
      try {
        const txt = await open(url, async () => { await page.waitForSelector('text=Prices are an average', { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(4000); });
        const s = toSailing(parseDetail(txt, code, url), new Date().toISOString(), crypto.createHash('sha256').update(txt).digest('hex'));
        if (!s) { unavailable.push(code); continue; } // 날짜·요금이 안 뜨는 일정(판매 끝 등)은 건너뜀
        if (s.depart_date < today || s.depart_date > horizonEnd) continue;
        sailings.push({ ...s, region }); // 한국 항구가 없어도 남긴다(전 세계 추천 후보). 한국 관련은 korea_ports·korea_departure 로 가린다
      } catch (e) { errors.push(`${code}: ${e.message}`); }
    }
    return { sailings, voyages: codes.size, unavailable, errors, blocked };
  } finally { await browser.close(); }
}
