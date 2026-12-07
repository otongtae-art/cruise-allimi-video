// CruiseTMK(투어마케팅코리아) 시크릿 딜 — 한국어 상품, 원화 결제, 금액 조건(1인·선실·세금·팁)이 페이지에 그대로 있음
// 조사(2026-12-07): robots.txt User-agent:* 허용. 정적 HTML. 무료. 로그인 없이 보이는 목록·상세만 읽는다(예약·회원 페이지는 안 감).
// 약관 판정은 정보수집_출처목록.md 참고. sources.json 의 auto 가 false 면 돌지 않는다.
import { get } from '../lib/http.mjs';
import { blocks, oneLine, decode } from '../lib/html.mjs';
import { KOREA_PORTS } from '../lib/names.mjs';

const BASE = 'https://www.cruisetmk.com';
export const SOURCE = { id: 'tmk', name: 'CruiseTMK(투어마케팅코리아) 시크릿 딜', short: 'CruiseTMK', tier: 'kr_seller', url: BASE + '/wv/secretdeal/list' };

const KO_PORT_FIX = { '제주(강정)': '제주', '요코하마 (도쿄)': '요코하마', '요코하마(도쿄)': '요코하마', '상해': '상하이' };
const fixPort = (p) => KO_PORT_FIX[p] || p.replace(/\s*\(.*\)$/, '');
// '로얄캐리비안 스펙트럼' → 사전 이름(collect/lib/names.mjs 와 같은 글자). 잔여 객실 수는 쓰지 않는다(콘텐츠 금지어 '남은 객실').
const SHIP_FIX = [[/스펙트럼/, '스펙트럼 오브 더 시즈'], [/오베이션/, '오베이션 오브 더 시즈'], [/퀀텀/, '퀀텀 오브 더 시즈'], [/네비게이터|내비게이터/, '네비게이터 오브 더 시즈'], [/보이저/, '보이저 오브 더 시즈'], [/벨리시마/, 'MSC 벨리시마']];
const fixShip = (s) => { for (const [re, v] of SHIP_FIX) if (re.test(s)) return v; return s; };

export function parseDetail(html, url) {
  const t = oneLine(html);
  const title = oneLine((html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1] || '') || (t.match(/상품 상세 (\[[^\]]+\][^🚢]+)/) || [])[1]?.trim() || '';
  const meta = t.match(/🚢\s*([^·]+?)\s*·\s*([^📅]+?)\s*📅\s*(\d{4}-\d{2}-\d{2})\s*🗓\s*(\d+)박\s*(\d+)일\s*📍\s*(\S+(?:\([^)]*\))?)/);
  const itinerary = blocks(html, 'itin-item').map((b) => {
    const date = (oneLine(blocks(b, 'itin-date')[0] || '').match(/\d{4}-\d{2}-\d{2}/) || [])[0];
    const port = oneLine(blocks(b, 'itin-port')[0] || '');
    const times = oneLine(blocks(b, 'itin-times')[0] || '');
    const st = { date, port: /해상|At Sea/i.test(port) ? '바다 위' : fixPort(port) };
    const a = times.match(/입항\s*(\d{1,2}:\d{2}\s*[AP]M)/); const d = times.match(/출항\s*(\d{1,2}:\d{2}\s*[AP]M)/);
    const to24 = (s) => { const [, h, m, ap] = s.match(/(\d{1,2}):(\d{2})\s*([AP]M)/); let H = Number(h) % 12; if (ap === 'PM') H += 12; return String(H).padStart(2, '0') + ':' + m; };
    if (a) st.arrive = to24(a[1]); if (d) st.depart = to24(d[1]);
    return date && port ? st : null;
  }).filter(Boolean);
  const notice = text2lines((html.match(/<div class="notice-box">([\s\S]*?)<\/div>\s*<\/div>/) || [])[1] || '');
  const taxLine = notice.find((l) => /표시 금액은/.test(l)) || '';
  const fares = [];
  const headers = blocks(html, 'csl-grade-header');
  for (const h of headers) {
    const cabin = oneLine(blocks(h, 'csl-grade-name', 'span')[0] || '');
    const occ = Number((cabin.match(/\((\d)인실\)/) || [])[1]) || null;
    const price = oneLine(blocks(h, 'csl-price-val', 'span')[0] || '');
    const unit = oneLine(blocks(h, 'csl-price-unit', 'span')[0] || '');
    const remain = oneLine(blocks(h, 'csl-remain', 'span')[0] || '');
    const m = price.match(/\$([\d,]+)/);
    if (!m) continue;
    fares.push({
      amount: Number(m[1].replace(/,/g, '')), currency: 'USD', per: /1인/.test(unit) ? '1인' : null,
      occupancy: occ ? `${occ}인 1실` : null, cabin: cabin.replace(/\(\d인실\)/, '').trim(),
      tax_included: /세금/.test(unit) || /세금/.test(taxLine) ? true : null,
      tip_included: /팁/.test(unit) || /선상팁/.test(taxLine) ? true : null,
      price_kind: /~/.test(unit) ? 'from' : 'exact',
      quote: `${cabin} ${price}${unit}`.replace(/\s+/g, ' ').trim(),
    });
  }
  const nonRefundable = /환불불가|환불 불가|환불이 불가/.test(t);
  const route = itinerary.map((s) => s.port).filter((p) => p !== '바다 위');
  return {
    id: 'tmk-' + (url.match(/id=(\d+)/) || [])[1], source_id: 'tmk', page_url: url,
    title: decode(title), line: meta?.[1]?.replace(/크루즈$/, '').trim() || null, ship: meta?.[2] ? fixShip(meta[2].trim()) : null,
    depart_date: meta?.[3] || itinerary[0]?.date || null, nights: meta ? Number(meta[4]) : null,
    embark_port: fixPort(meta?.[6] || route[0] || ''), disembark_port: route[route.length - 1] || null,
    route, itinerary, korea_departure: KOREA_PORTS.has(fixPort(meta?.[6] || route[0] || '')),
    fares, included: ['세금', '선상팁'].filter((x) => taxLine.includes(x)),
    // 불포함은 원문에 '별도'·'선내에서 구매'로 적힌 것만 짧게
    not_included: [
      ...(notice.some((l) => /인터넷·음료 패키지/.test(l)) ? ['인터넷·음료 패키지(사전 구매는 전체 일정 기준, 아니면 선내 구매)'] : []),
      ...(notice.some((l) => /3·4번째 승객.*세금과 선상팁 별도/.test(l)) ? ['3·4번째 승객의 세금·선상팁(크루즈 요금은 $1)'] : []),
    ],
    refund: nonRefundable ? '환불 불가' : null,
    conditions: notice.filter((l) => /^-/.test(l)).map((l) => l.replace(/^-\s*/, '')),
    quote: taxLine.replace(/^-\s*/, '') || fares[0]?.quote || '',
  };
}
function text2lines(h) { return decode(h.replace(/<[^>]+>/g, '')).split(/\n/).map((s) => s.trim()).filter(Boolean); }

export async function run({ rawDir }) {
  const errors = []; const deals = [];
  const list = await get(SOURCE.url, { rawDir });
  const hrefs = [...new Set([...list.text.matchAll(/data-href="(\/wv\/secretdeal\/detail\?id=\d+)"/g)].map((m) => m[1]))];
  // 첫 화면 슬라이드에만 있는 딜도 줍는다
  try {
    const home = await get(BASE + '/', { rawDir });
    for (const m of home.text.matchAll(/href="(\/wv\/secretdeal\/detail\?id=\d+)"/g)) if (!hrefs.includes(m[1])) hrefs.push(m[1]);
  } catch (e) { errors.push('첫 화면: ' + e.message); }
  for (const h of hrefs) {
    try {
      const r = await get(BASE + h, { rawDir });
      const d = parseDetail(r.text, BASE + h);
      deals.push({ ...d, fetched_at: r.fetched_at, sha256: r.sha256 });
    } catch (e) { errors.push(`${h}: ${e.message}`); }
  }
  return { deals, errors };
}
