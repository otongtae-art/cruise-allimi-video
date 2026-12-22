// Princess Cruises 미국판(princess.com) — 선사 공식. 페이지를 자바스크립트로 그려서 헤드리스 브라우저로 읽는다.
// 대장 허용(2026-12-07): 약관이 허용하는 곳만, 수집기임을 밝힌 UA, robots.txt 준수, 요청 간격.
// 봇 확인 화면·차단이 나오면 우회하지 않고 이번 실행에서 이 출처를 뺀다.
// 조사(2026-12-07):
// - robots.txt: User-agent:* Allow:/. /find/·/find-a-cruise/ 등 검색·가격 조회 경로는 금지 → 쓰지 않음.
//   /itinerary-details 와 /en-us/cruise-destinations/ 는 허용.
// - 수집기 UA 로 200, 일정·5개 방 종류 요금이 보임.
// - 요금 문구: "Prices are an average per person, inclusive of taxes and fees, listed in USD" + "1 room / 2 guests"
//   → 1인, 2인 1실, 세금 포함, USD. 8칸이 다 찬다.
// - 2026-12-09 확인: 상세 페이지 하나는 출항일 하나다("Fri, Jul 2, 2027 - Sun, Jul 11, 2027"). 방 종류마다 숫자 하나와
//   "Interior from $1,249" 가 함께 나온다. "average per person"은 한 방의 두 사람 요금을 1인으로 나눈 평균이지
//   여러 날짜의 평균이 아니다 → 그 출항일·그 방 종류의 시작가(price_kind "from"), 1인(2인 1실 기준).
// - 일정 목록: robots.txt 가 알려 주는 공개 사이트맵(itinerary-sitemap.xml, voyageCode 약 5천 개)에서 고른다.
// 필요한 것: playwright-core(설치형 패키지) + chromium. 없으면 이 출처를 건너뛴다(오류 아님, notes 에 남김).
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { robotsAllows, get } from '../lib/http.mjs';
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

// 요금 조건 문장 두 가지(12-23): 접속 지역·방문자에 따라 다른 화면이 온다. 둘 다 1인 평균·2명 기준·세금 포함·USD
export const COND = /Prices are an average per person, inclusive of taxes and fees, listed in USD|Price in USD, avg\/person, 2 guests, includes taxes and fees/;

// 12-23: 프린세스 자기 주소만 받는다. 바깥 광고·추적·쿠키 창 스크립트는 받지 않음 → 쿠키에 동의하지 않고, 그 창이 일정표 펼치기 단추를 가리는 일도 없다. 그림·글꼴·영상도 안 받음
export const skipReq = (type, url) => ['image', 'font', 'media'].includes(type) || !/^(data|blob):/.test(url) && (!/(^|\.)princess\.com$/.test(new URL(url).hostname) || /^smetrics\./.test(new URL(url).hostname));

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
  const priceBlock = (t.match(/Select Stateroom Type (.*?) (?:Prices are an average|Price in USD, avg)/) || [])[1] || '';
  const cond = (t.match(COND) || [])[0] || null; const condOk = !!cond;
  const fares = [];
  for (const m of priceBlock.matchAll(/(Mini-Suite|Suite|Balcony|Oceanview|Interior) \$([\d,]+)/g)) {
    if (fares.some((f) => f.cabin_en === m[1])) continue; // "Interior from $…" 같은 겹친 표시는 첫 값만
    fares.push({ cabin_en: m[1], cabin: CABIN_KO[m[1]], amount: Number(m[2].replace(/,/g, '')) });
  }
  // 일정: "DAY 1 Tokyo, Japan Sat, May 27 • 04:00 PM DAY 2 …" (날짜는 머리의 출발일부터 하루씩 센다)
  const itin = [];
  const it = (t.match(/ Itinerary .*? DAY 1 (.*)$/) || [])[0] || '';
  for (const m of it.matchAll(/DAY (\d+) (.+?) (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \w{3} \d{1,2}(?: • ([\d:]+ [AP]M)(?: - ([\d:]+ [AP]M))?)?(?= DAY \d| [A-Z])/g)) {
    const day = Number(m[1]); if (itin.length && day < itin[itin.length - 1].day) break; // 아래쪽 "Featured Excursions" 되풀이에서 멈춤. 같은 DAY 가 두 번(출발 + 지나가는 경치)이면 둘 다 둔다
    const date = new Date(Date.parse(depart) + (day - 1) * 864e5).toISOString().slice(0, 10);
    const port = portName(m[2]); const first = day === 1;
    const a = m[4] ? t24(m[3]) : first ? null : t24(m[3]); const d = m[4] ? t24(m[4]) : first ? t24(m[3]) : null;
    itin.push({ day, date, port, port_en: m[2], arrive: a, depart: d });
  }
  // 2026-12-16 새 화면: 일정표가 "View Full Itinerary" 앞(8일째)에서 끊긴다. 수집기가 그 버튼을 눌러 다 펼친 뒤 읽는다.
  // 그래도 끊겨 있으면(마지막 날이 도착일보다 앞) 중간 항구가 빠진 것이라 이 일정은 쓰지 않는다.
  if (!itin.length || itin[itin.length - 1].date < arrive) return null;
  const route = itin.map((x) => x.port).filter((p) => p !== '바다 위');
  // 매진 표시(공식 화면 "Oceanview Sold Out")와 프로모션 마감일(화면에 날짜가 적혀 있을 때만)
  const soldOut = [...priceBlock.matchAll(/(Mini-Suite|Suite|Balcony|Oceanview|Interior) Sold Out/g)].map((m) => CABIN_KO[m[1]]);
  const pe = t.match(/(?:offer ends|ends|book by|book now through|valid through|expires)\s+(?:\w+day,\s*)?(\w{3,9}) (\d{1,2}),? (\d{4})/i);
  const promoEnds = pe && MON[pe[1].slice(0, 3)] ? `${pe[3]}-${pad(MON[pe[1].slice(0, 3)])}-${pad(pe[2])}` : null;
  return { code, url, title, promo, sold_out: soldOut, promo_ends: promoEnds, depart_date: depart, arrive_date: arrive, nights, ship_en: shipEn, guests, cond_ok: condOk, cond, fares, itinerary: itin, route };
}

// 항구 영문 이름 끝의 나라·주 → 지역. 가장 많이 들르는 지역을 고른다(출발 항구도 셈)
const REGION_OF = [
  ['알래스카', /Alaska|British Columbia|Inside Passage|Glacier/i],
  ['일본', /Japan/i],
  ['한국', /Korea/i],
  ['동남아·아시아', /Singapore|Thailand|Vietnam|Malaysia|Indonesia|Philippines|Cambodia|Hong Kong|Taiwan|China|Brunei/i],
  ['지중해', /Spain|Italy|Greece|France|Croatia|Turkey|Türkiye|Malta|Montenegro|Monaco|Cyprus|Israel|Egypt|Slovenia|Albania|Gibraltar/i],
  ['북유럽', /Norway|Denmark|Sweden|Finland|Estonia|Germany|Iceland|Latvia|Lithuania|Poland|Netherlands|Belgium|Scotland|England|Ireland|United Kingdom|Faroe|Greenland/i],
  ['카리브', /Bahamas|Jamaica|Puerto Rico|Maarten|Martin|Aruba|Curaçao|Curacao|Barbados|Antigua|Virgin Islands|St\. Thomas|Honduras|Belize|Cayman|Dominican|Grenada|Lucia|Kitts|Bonaire|Cozumel|Costa Maya|Princess Cays|Turks|Martinique|Guadeloupe|Panama|Colombia/i],
  ['호주·뉴질랜드', /Australia|New Zealand|Fiji|New Caledonia|Vanuatu/i],
];
export function regionOfItin(itin) {
  const n = {};
  for (const x of itin || []) { const en = x.port_en || ''; if (/^at sea$/i.test(en)) continue; const r = REGION_OF.find(([, re]) => re.test(en)); if (r) n[r[0]] = (n[r[0]] || 0) + 1; }
  if (n['한국']) { n['일본'] = (n['일본'] || 0) + n['한국']; delete n['한국']; } // 한국을 들르는 일본 일정은 일본으로(한국 출발은 추천에서 따로 가림)
  const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : '기타';
}

/** 해석한 것 → 수집기 공통 일정 모양(ick 와 같은 칸) */
export function toSailing(p, fetchedAt, sha256 = null) {
  if (!p || !p.route.length) return null;
  const checked = fetchedAt.slice(0, 10);
  const complete = p.cond_ok && p.guests === 2;
  const fares = complete ? p.fares.map((f) => ({ amount: f.amount, currency: 'USD', per: '1인', occupancy: '2인 1실', cabin: f.cabin, tax_included: true, tip_included: false,
    checked_at: checked, source: 'princess', price_kind: 'from', per_basis: '2인 1실 두 사람 요금의 1인 평균', valid_for: p.depart_date, basis: `${f.cabin_en} from ${f.amount.toLocaleString('en-US')} · ` + (p.cond || SOURCE.quote) + ' / 1 room / 2 guests', quote: `${f.cabin_en} $${f.amount.toLocaleString('en-US')}` })) : [];
  const cheapest = fares.slice().sort((a, b) => a.amount - b.amount)[0] || null;
  const ship = shipKo(p.ship_en);
  return {
    id: `princess-${p.code.toLowerCase()}-${p.depart_date}`, source_id: 'princess', src_id: 'princess', official_kind: 'cruise_line', page_url: p.url, official_url: p.url,
    line: '프린세스 크루즈', ship, ship_en: p.ship_en, depart_date: p.depart_date, arrive_date: p.arrive_date, nights: p.nights,
    embark_port: p.route[0], disembark_port: p.route[p.route.length - 1], route: p.route,
    itinerary: p.itinerary.map(({ date, port, port_en, arrive, depart }) => ({ date, port, port_en, arrive, depart })),
    korea_ports: [...new Set(p.route.filter((x) => KOREA_PORTS.has(x)))], korea_departure: KOREA_PORTS.has(p.route[0]),
    fare: cheapest, fares, note: p.promo ? `선사 프로모션: ${p.promo}` : undefined,
    quote: p.title, title: p.title, fetched_at: fetchedAt, voyage_code: p.code, sha256, region: regionOfItin(p.itinerary),
    promo: p.promo || null, promo_ends: p.promo_ends || null, sold_out_cabins: p.sold_out || [],
  };
}

/** 지난번에 저장한 일정에 바뀐 한국어 이름표를 다시 입힌다(배·항구) */
export function renameStored(s) {
  // 항구는 원래 영문(port_en)이 있을 때만 다시 바꾼다(없으면 그대로: 추측하지 않음)
  const it = (s.itinerary || []).map((x) => (x.port_en ? { ...x, port: portName(x.port_en) } : x));
  const route = it.some((x) => x.port_en) ? it.map((x) => x.port).filter((p) => p !== '바다 위') : s.route;
  // 2026-12-09 전 기록은 price_kind "avg" 로 적었지만 같은 화면의 그 출항일 시작가다 → "from"
  const fx = (f) => (f && f.price_kind === 'avg' ? { ...f, price_kind: 'from', per_basis: '2인 1실 두 사람 요금의 1인 평균' } : f);
  return { ...s, line: '프린세스 크루즈', ship: shipKo(s.ship_en || s.ship), itinerary: it, route, embark_port: route[0], disembark_port: route[route.length - 1],
    fares: (s.fares || []).map(fx), fare: fx(s.fare), region: it.some((x) => x.port_en) ? regionOfItin(it) : s.region };
}
async function loadChromium() {
  try { return (await import('playwright-core')).chromium; } catch { /* 저장소에 없으면 아래 */ }
  if (process.env.COLLECT_PLAYWRIGHT) { const req = createRequire(process.env.COLLECT_PLAYWRIGHT.replace(/[\\/]?$/, '/') + 'package.json'); return req('playwright-core').chromium; }
  return null;
}

/**
 * 하루 한 번. 사이트맵의 voyageCode 중에서
 *  1) 지금 추적 중인 일정(창 안, 요금 있음)과 가격 기록 중인 일정을 다시 보고
 *  2) 남은 몫으로 아직 안 본 코드를 새로 본다(지역이 적게 잡힌 배부터).
 * catalog(상태 파일)에 코드마다 출항일·지역·상태를 남겨 다음 날 고를 때 쓴다.
 */
export async function run({ today, horizonEnd, windowFrom, windowTo, catalog = {}, watch = [], maxPages = Number(process.env.PRINCESS_MAX_PAGES || 140), gapMs = 3000 }) {
  const sailings = []; const errors = [];
  const chromium = await loadChromium();
  if (!chromium) return { sailings, errors, catalog, skipped: 'playwright-core 가 없어 건너뜀(npm i --no-save playwright-core && npx playwright-core install chromium)' };
  // 사이트맵(공개, robots 가 알려 줌). 브라우저 없이 일반 요청으로
  let codes = [];
  try {
    const r = await get(BASE + '/itinerary-sitemap.xml', { accept: 'application/xml' });
    codes = [...new Set([...String(r.text ?? '').matchAll(/voyageCode=([A-Z0-9]+)/g)].map((m) => m[1]))];
  } catch (e) { errors.push('sitemap ' + e.message); }
  const inWin = (d) => d && d >= windowFrom && d <= windowTo;
  const yrs = new Set([windowFrom.slice(3, 4), windowTo.slice(3, 4)]); // 2027 → '7' (코드 둘째 글자가 해)
  const plan = [];
  // 1) 다시 볼 것: 가격 기록 중 + 창 안에서 요금이 있던 것(출항 가까운 순)
  const revisit = new Set(watch.map((w) => w.code));
  for (const [c, x] of Object.entries(catalog)) if (x.status === 'ok' && inWin(x.depart_date)) revisit.add(c);
  // 새 일정 찾기 몫(discover)을 늘 남긴다. 다시 볼 것은 오래전에 본 것부터(하루에 다 못 보면 며칠에 나눠 돎)
  const discover = Math.min(Number(process.env.PRINCESS_DISCOVER || 30), maxPages);
  plan.push(...[...revisit].sort((a, b) => (catalog[a]?.checked || '0').localeCompare(catalog[b]?.checked || '0') || (catalog[a]?.depart_date || '9').localeCompare(catalog[b]?.depart_date || '9')).slice(0, maxPages - discover));
  // 2) 새로 볼 것: 사이트맵에 있고 아직 안 봤거나, '판매 안 뜸'이 14일 지난 것, 창 밖이던 게 창에 들어올 때
  const letterRegion = {}; const regionCount = {};
  for (const x of Object.values(catalog)) if (x.status === 'ok' && inWin(x.depart_date)) regionCount[x.region] = (regionCount[x.region] || 0) + 1;
  for (const [c, x] of Object.entries(catalog)) if (x.region) { const lr = (letterRegion[c[0]] ||= {}); lr[x.region] = (lr[x.region] || 0) + 1; }
  const scoreOf = (c) => { const lr = letterRegion[c[0]]; if (!lr) return -1; const top = Object.entries(lr).sort((a, b) => b[1] - a[1])[0][0]; return regionCount[top] || 0; };
  const stale = (x) => !x
    || (x.status === 'unavailable' && !x.v) // 12-23 이전 표시는 화면을 잘못 읽은 것이라 믿지 않고 다시 본다
    || (x.status === 'unavailable' && (Date.parse(today) - Date.parse(x.checked || '2000-01-01')) / 864e5 >= 14)
    || (x.status === 'out' && x.depart_date > today && inWin(x.depart_date));
  const seed = Number(today.replace(/-/g, '')) % 997;
  const fresh = codes.filter((c) => yrs.has(c[1]) && !revisit.has(c) && stale(catalog[c]))
    .map((c) => ({ c, k: scoreOf(c), r: (hash(c) + seed) % 997 })).sort((a, b) => a.k - b.k || a.r - b.r).map((x) => x.c);
  plan.push(...fresh.slice(0, Math.max(0, maxPages - plan.length)));

  const browser = await chromium.launch(process.env.COLLECT_CHROMIUM ? { executablePath: process.env.COLLECT_CHROMIUM } : {});
  const page = await browser.newPage({ userAgent: UA });
  await page.route('**/*', (r) => (skipReq(r.request().resourceType(), r.request().url()) ? r.abort() : r.continue()));
  let last = 0; let blocked = false; const unavailable = []; let opened = 0; const whyCount = {};
  const open = async (url, wait) => {
    const rb = await robotsAllows(url); if (!rb.ok) throw new Error('robots.txt 금지: ' + url);
    const gap = Math.max(gapMs, rb.delay * 1000) - (Date.now() - last); if (gap > 0) await sleep(gap);
    last = Date.now(); opened++;
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const st = resp?.status() ?? 0;
    if (st === 403 || st === 429 || st === 503) { blocked = true; throw new Error(`차단 응답 ${st} — 이 출처를 이번 실행에서 뺌`); }
    await wait();
    const txt = (await page.innerText('body')).replace(/\s+/g, ' ');
    if (BLOCKED.test(txt.slice(0, 3000))) { blocked = true; throw new Error('봇 확인 화면 — 우회하지 않고 이 출처를 뺌'); }
    return txt;
  };
  try {
    const deadline = Date.now() + Number(process.env.PRINCESS_MINUTES || 40) * 60e3; // 2026-12-19: 전체 수집이 제한 시간을 넘지 않게 Princess 몫을 시간으로도 자름
    for (const code of plan) {
      if (blocked) break;
      if (Date.now() > deadline) { errors.push(`시간 몫(${process.env.PRINCESS_MINUTES || 40}분) 다 씀 — 나머지는 다음 날`); break; }
      const url = `${BASE}/itinerary-details?voyageCode=${code}`;
      try {
        const txt = await open(url, async () => { await page.waitForFunction(() => /Prices are an average|Price in USD, avg/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {}); await page.waitForFunction(() => /DAY 1\s/.test(document.body.innerText), null, { timeout: 7000 }).catch(() => {}); /* 2026-12-16 새 화면은 일정표가 늦게 그려짐 */ await page.click('text=View Full Itinerary', { timeout: 3000 }).then(() => page.waitForTimeout(1500)).catch(() => {}); /* 12-17 실행이 75분을 넘겨 취소됨 → 기다림을 줄임 */ });
        const p = parseDetail(txt, code, url);
        const s = toSailing(p, new Date().toISOString(), crypto.createHash('sha256').update(txt).digest('hex'));
        if (!s || !s.fares.length) {
          // 12-23: 클라우드에서 몇 주째 모두 '판매 안 뜸'(이 PC 에서는 같은 페이지가 읽힘) → 왜 못 읽었는지 이유별로 세고, 처음 두 번은 화면 앞부분을 남긴다
          const why = !txt.includes('Back to search results') ? '목록 머리 없음' : !p ? (/DAY 1 /.test(txt) ? '일정표 끊김·날짜 못 읽음' : '일정표 없음') : !p.fares.length ? '요금 칸 없음' : !p.cond_ok ? '요금 조건 문장 없음' : p.guests !== 2 ? `손님 수 ${p.guests}` : '기타';
          whyCount[why] = (whyCount[why] || 0) + 1;
          if (whyCount[why] <= 2) { const i = Math.max(0, txt.indexOf('FIND A CRUISE')); errors.push(`${code} 판매 안 뜸(${why}) 화면: ${txt.slice(i, i + 260)}`); }
          unavailable.push(code); catalog[code] = { ...(catalog[code] || {}), status: 'unavailable', v: 2, checked: today, ...(p?.depart_date ? { depart_date: p.depart_date } : {}) }; continue; }
        catalog[code] = { status: inWin(s.depart_date) ? 'ok' : 'out', depart_date: s.depart_date, region: s.region, ship_en: s.ship_en, checked: today };
        if (s.depart_date < today || s.depart_date > horizonEnd) continue;
        sailings.push(s);
      } catch (e) { errors.push(`${code}: ${e.message}`); }
    }
    if (Object.keys(whyCount).length) errors.push('판매 안 뜸 이유: ' + JSON.stringify(whyCount));
    return { sailings, voyages: codes.length, planned: plan.length, opened, unavailable, errors, blocked, catalog };
  } finally { await browser.close(); }
}
function hash(s) { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
