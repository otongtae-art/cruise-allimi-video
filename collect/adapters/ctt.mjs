// cruisetimetables.com — 항구별 출발·기항 일정 + 선사 링크 + 참고 시작가
// 조사(2026-12-07): robots.txt 는 User-agent:* 허용(Crawl-delay 1). 정적 HTML. 무료. 로그인 없음.
// 가격은 사이트 설명대로 "선사 사이트에서 표본으로 가져온 값, 최신이 아닐 수 있음" → 조건 8칸 불완전(참고가).
import { get } from '../lib/http.mjs';
import { blocks, oneLine, decode, enDate, money, pad } from '../lib/html.mjs';
import { portKo, shipKo, lineOf, LINE_KO, KOREA_PORTS } from '../lib/names.mjs';

const BASE = 'https://www.cruisetimetables.com/';
export const SOURCE = {
  id: 'ctt', name: 'CruiseTimetables — 항구별 크루즈 일정', short: 'CruiseTimetables', tier: 'aggregator',
  url: BASE, price_note: 'Prices are sampled from the cruise line websites and may not be up to date.',
};
// 한국 항구(사이트 표기) — from 페이지(출발)와 to 페이지(기항)
export const KOREA = [
  { slug: 'busan', name: 'busan-south-korea', dayFrom: 'frombusansouthkorea', dayTo: 'visitingbusansouthkorea' },
  { slug: 'incheon', name: 'incheon-south-korea', dayFrom: 'fromincheonsouthkorea', dayTo: 'visitingincheonsouthkorea' },
  { slug: 'cheju', name: 'cheju-south-korea', dayFrom: 'fromchejusouthkorea', dayTo: 'visitingchejusouthkorea' },
  { slug: 'sokcho', name: 'sokcho-south-korea', dayFrom: 'fromsokchosouthkorea', dayTo: 'visitingsokchosouthkorea' },
];

const MONS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const dayKey = (u) => { // ".../fromincheonsouthkorea-10may2027.html" → "2027-05-10"
  const m = u.match(/-(\d{2})([a-z]{3})(\d{4})\.html/); return m ? `${m[3]}-${pad(MONS.indexOf(m[2]) + 1)}-${m[1]}` : null;
};

/** 날짜 페이지 한 장 → 일정 목록 */
export function parseDayPage(html, pageUrl) {
  const out = [];
  for (const b of blocks(html, 'cd-listing')) {
    const info = (blocks(b, 'cd-info')[0] || '');
    const head = info.match(/(Arriving|From)\s*<b>([^<]+)<\/b>/i);
    const names = [...info.matchAll(/<b>([^<]+)<\/b>/g)].map((m) => decode(m[1]).trim());
    const cruiseName = names[1] || '';
    const shipA = info.match(/href='\/cruise-ship-[^']+'>([^<]+)<\/a>/);
    const official = info.match(/More details at[\s\S]*?href="([^"]+)"/);
    const lineAlt = info.match(/alt='More details for [^']* at ([^']+)'/);
    const itin = blocks(b, 'cd-itinerary')[0] || '';
    const priceM = itin.match(/<\/button>(?:&nbsp;)*\s*([^<]*?)\s*<br>/);
    const priceRaw = priceM ? decode(priceM[1]).replace(/\s+/g, ' ').trim() : '';
    const stops = [];
    const re = /<a class=red href='cruises-(from|to)-([^']+)\.html'>([^<]+)<\/a>\s*\(([^)]*)\)/g;
    let m;
    while ((m = re.exec(itin))) stops.push({ kind: m[1], port_en: decode(m[3]).trim(), when: m[4].trim() });
    if (!shipA || !stops.length || !head) continue;
    const headDate = enDate(head[2]);
    // "20 Jan d1630" → 날짜(연도 보정) + 시각
    const baseY = Number(headDate.slice(0, 4));
    let prevMonth = null; let year = null;
    const firstMon = MONS.indexOf((stops[0].when.match(/\d{1,2}\s+([A-Za-z]{3})/) || [])[1]?.toLowerCase());
    const headMon = Number(headDate.slice(5, 7)) - 1;
    year = firstMon > headMon && head[1] === 'Arriving' ? baseY - 1 : baseY; // 12월 출발 → 1월 기항
    const itinerary = stops.map((s) => {
      const dm = s.when.match(/(\d{1,2})\s+([A-Za-z]{3})\s*(.*)$/);
      if (!dm) return null;
      const mon = MONS.indexOf(dm[2].toLowerCase());
      if (prevMonth !== null && mon < prevMonth) year++;
      prevMonth = mon;
      const t = dm[3].trim();
      const port = portKo(s.port_en);
      const st = { date: `${year}-${pad(mon + 1)}-${pad(dm[1])}`, port, port_en: s.port_en.replace(/,\s*[^,]*$/, '') };
      const dep = t.match(/^d(\d{4})/); const arr = t.match(/^a(\d{4})/); const both = t.match(/^(\d{4})(?:\(\+\d+\))?-?(\d{4})/);
      if (dep) st.depart = dep[1].slice(0, 2) + ':' + dep[1].slice(2);
      if (arr) st.arrive = arr[1].slice(0, 2) + ':' + arr[1].slice(2);
      if (both) { st.arrive = both[1].slice(0, 2) + ':' + both[1].slice(2); st.depart = both[2].slice(0, 2) + ':' + both[2].slice(2); }
      if (/\(\+\d+\)/.test(t)) st.note = '하룻밤 이상 정박';
      return st;
    }).filter(Boolean);
    if (!itinerary.length) continue;
    const shipEn = decode(shipA[1]).trim();
    const nights = Number((cruiseName.match(/(\d+)\s*Night/i) || [])[1]) || null;
    const lineEn = lineAlt ? decode(lineAlt[1]).replace(/\s*Cruises?(\s+Line)?$/i, '').trim() : '';
    const line = LINE_KO[lineEn.toLowerCase()] || lineOf(shipEn, official?.[1]) || lineEn || null;
    const pm = money(priceRaw);
    const cabin = (priceRaw.match(/^(Interior|Inside|Oceanview|Ocean View|Balcony|Suite|Veranda)/i) || [])[1] || null;
    const first = itinerary[0]; const last = itinerary[itinerary.length - 1];
    const route = itinerary.map((s) => s.port).filter((p, i, a) => p !== a[i - 1]);
    const kPorts = [...new Set(itinerary.map((s) => s.port).filter((p) => KOREA_PORTS.has(p)))];
    const itinText = oneLine(itin.replace(/[\s\S]*?Cruise Itinerary<\/b>\s*:/, ''));
    out.push({
      id: `${shipEn.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${first.date}-${nights || "x"}n`,
      source_id: 'ctt', page_url: pageUrl,
      ship_en: shipEn, ship: shipKo(shipEn), line_en: lineEn || null, line,
      cruise_name: cruiseName, nights,
      depart_date: first.date, arrive_date: last.date,
      embark_port: first.port, disembark_port: last.port,
      route, itinerary, korea_ports: kPorts,
      korea_departure: KOREA_PORTS.has(first.port),
      official_url: official ? decode(official[1]) : null,
      price: pm ? {
        amount: pm.amount, currency: pm.currency, price_kind: 'from', cabin, raw: priceRaw,
        per: null, occupancy: null, tax_included: null, // 사이트에 조건이 안 적혀 있음 → 조건 불완전
        conditions_complete: false,
      } : null,
      quote: itinText.split(';')[0].trim(), // 원문 그대로(첫 항구 줄)
    });
  }
  return out;
}

/** 기항 연도 페이지 → [{day_url, call_date, ship_en, cruise_name, from_to, price_raw}] */
export function parseYearPage(html, port) {
  const rows = [];
  for (const b of blocks(html, 'cdy-listing')) {
    const d = b.match(/href='\/?([a-z]+-\d{2}[a-z]{3}\d{4}\.html)'/);
    const ship = b.match(/href='\/cruise-ship-[^']+'>([^<]+)<\/a>/);
    const names = blocks(b, 'cdy-cruise-name').map(oneLine);
    const ft = blocks(b, 'cdy-from-to').map((x) => oneLine(x.replace(/<div class='cdy-price'>[\s\S]*$/, '')));
    const pr = blocks(b, 'cdy-price').map(oneLine);
    if (!d || !ship) continue;
    names.forEach((n, i) => rows.push({
      day_url: BASE + d[1], call_date: dayKey(d[1]), port, ship_en: decode(ship[1]).trim(),
      cruise_name: n, from_to: ft[i] || '', price_raw: pr[i] || '',
    }));
  }
  return rows;
}

/**
 * 실행: 한국 항구 출발 날짜 페이지 전부 + 기항 날짜 페이지(지평선 안) 를 받아 일정 목록을 낸다.
 * cache: 이전 실행의 날짜 페이지 결과 {url: {fetched_at, sha256, sailings}} — 바뀐 것만 다시 받는다.
 */
export async function run({ cache = {}, horizonEnd, maxPages = 600, refreshDays = 14, rawDir, today }) {
  const sailings = []; const calls = []; const errors = []; let fetched = 0;
  const newCache = { ...cache };
  const need = (url) => {
    const c = cache[url]; if (!c) return true;
    const age = (Date.parse(today) - Date.parse(c.fetched_at.slice(0, 10))) / 864e5;
    return age >= refreshDays;
  };
  const dayUrls = new Set();
  for (const p of KOREA) {
    // 1) 출발 목록
    try {
      const r = await get(BASE + `cruises-from-${p.name}.html`, { rawDir });
      if (r.status !== 200) { errors.push(`${p.slug} 출발 목록: HTTP ${r.status}(사이트가 막음)`); continue; }
      for (const m of r.text.matchAll(new RegExp(`href=["']/?(${p.dayFrom}-\\d{2}[a-z]{3}\\d{4}\\.html)["']`, 'g'))) dayUrls.add(BASE + m[1]);
    } catch (e) { errors.push(`${p.slug} 출발 목록: ${e.message}`); }
    // 2) 기항 연도 페이지(올해·내년·지평선 해)
    const y0 = Number(today.slice(0, 4)); const y1 = Number(horizonEnd.slice(0, 4));
    for (let y = y0; y <= y1; y++) {
      try {
        const r = await get(BASE + `cruises-to-${p.name}-${y}.html`, { rawDir });
        if (r.status !== 200) continue;
        const rows = parseYearPage(r.text, p.slug);
        for (const row of rows) { calls.push({ ...row, fetched_at: r.fetched_at, sha256: r.sha256, page_url: r.url }); dayUrls.add(row.day_url); }
      } catch (e) { errors.push(`${p.slug} ${y} 기항: ${e.message}`); }
    }
  }
  const list = [...dayUrls].filter((u) => { const d = dayKey(u); return d && d >= today && d <= horizonEnd; }).sort();
  for (const url of list) {
    if (need(url) && fetched < maxPages) {
      try {
        const r = await get(url, { rawDir }); fetched++;
        if (r.status !== 200) { errors.push(`${url}: HTTP ${r.status}`); continue; }
        newCache[url] = { fetched_at: r.fetched_at, sha256: r.sha256, sailings: parseDayPage(r.text, url) };
      } catch (e) { errors.push(`${url}: ${e.message}`); }
    }
    for (const s of newCache[url]?.sailings || []) sailings.push({ ...s, fetched_at: newCache[url].fetched_at, sha256: newCache[url].sha256 });
  }
  // 같은 배·같은 출발일은 하나로(여러 한국 항구 페이지에 겹쳐 나옴)
  const byId = new Map();
  for (const s of sailings) if (!byId.has(s.id) || (s.price && !byId.get(s.id).price)) byId.set(s.id, s);
  return { sailings: [...byId.values()], calls, cache: newCache, fetched, pending: list.filter((u) => !newCache[u]).length, errors };
}
