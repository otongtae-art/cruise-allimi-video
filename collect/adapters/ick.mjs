// ICK(International Cruise Korea) — MSC 크루즈 코리아 공식 파트너(DATA_FORMAT 1-1 에서 cruise_line_kr_agent 로 인정, partner_basis 있음)
// 조사(2026-12-07): robots.txt 허용, 수집기 UA 로 200, 이용약관 본문 비어 있음(기본 문구). 정적 HTML(그누보드 게시판). 무료.
// 이벤트 안내 게시판(bo_table=p1)의 글에서 "N박 M일 일정 (날짜들) Day 1. 항구 … 요금: $N부터" 형식을 읽는다.
import { get } from '../lib/http.mjs';
import { oneLine } from '../lib/html.mjs';
import { KOREA_PORTS } from '../lib/names.mjs';

const BASE = 'https://cruisebooking.co.kr';
export const SOURCE = {
  id: 'ick', name: 'MSC 공식 파트너 ICK — 이벤트 안내', short: 'MSC 공식 파트너(ICK)', url: BASE + '/bbs/board.php?bo_table=p1',
  official_kind: 'cruise_line_kr_agent',
  partner_basis: { url: 'https://www.msccruises.com/int/korea/contact-us', partner: 'ICK — International Cruise Korea', operator_evidence: '사이트 하단 "COPYRIGHT ⓒICK, ALL RIGHTS RESERVED."', checked_at: '2026-12-02' },
};
const PORT_FIX = { '강정(제주)': '제주', '강정': '제주', '상하이, 중국': '상하이', '해상': '바다 위' };
const fixPort = (p) => PORT_FIX[p.trim()] || p.trim().replace(/,\s*.*$/, '');
const pad = (n) => String(n).padStart(2, '0');

/** "2027년 1월 26일/ 2월 13일" → ['2027-01-26','2027-02-13'] (연도는 앞에서 이어받음) */
function dates(s, yearHint) {
  const out = []; let y = yearHint;
  for (const m of s.matchAll(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일/g)) { if (m[1]) y = Number(m[1]); if (y) out.push(`${y}-${pad(m[2])}-${pad(m[3])}`); }
  return { out, y };
}

// 대장 결정(2026-12-07): ICK 글은 선실 등급을 적지 않고 "2인 1실 기준 1인 최저 비용"만 적는다.
// 이 경우 cabin 칸에 아래 글을 넣고 조건이 다 찬 금액으로 본다. 원래 문구는 fare_terms.quote 에 근거로 남긴다.
export const ICK_CABIN = '최저가 선실(등급 미표기)';
/** 저장된 지난 결과에도 같은 규칙을 적용한다 */
export function normalize(s) {
  if (!s.price || s.price.cabin || !/최저/.test(s.fare_terms?.quote || '')) return s;
  const price = { ...s.price, cabin: ICK_CABIN };
  price.conditions_complete = ['amount', 'currency', 'per', 'occupancy', 'cabin', 'tax_included'].every((k) => price[k] !== null && price[k] !== undefined);
  return { ...s, price, fare_terms: { ...s.fare_terms, cabin: ICK_CABIN } };
}
export function parsePost(html, url) {
  const t = oneLine(html);
  const title = (t.match(/^(.*?)\s*>\s*이벤트 안내/) || [])[1]?.trim() || '';
  const body = t.slice(t.indexOf(title, title.length) > 0 ? t.indexOf(title, title.length) : 0);
  const shipM = body.match(/MSC\s*([가-힣]+)/); const ship = shipM ? `MSC ${shipM[1]}` : null;
  const cond = (body.match(/상기 요금은[^*]*?별도입니다\./) || [])[0] || '';
  const sailings = [];
  let yearHint = Number((title.match(/(\d{4})년/) || [])[1]) || null;
  // "요금:" 앞까지를 한 덩어리로 끊어 읽는다
  const segs = body.split(/요금\s*:\s*/);
  let nights = null;
  for (let i = 0; i < segs.length - 1; i++) {
    const seg = segs[i].slice(i === 0 ? 0 : (segs[i].match(/^\$[\d,]+부터/) || [''])[0].length);
    const price = Number((segs[i + 1].match(/^\$([\d,]+)부터/) || [])[1]?.replace(/,/g, '')) || null;
    const nm = [...seg.matchAll(/(\d+)박\s*\d+일 일정/g)].pop(); if (nm) nights = Number(nm[1]);
    const groups = [...seg.matchAll(/\(\s*([^()]*\d{1,2}월\s*\d{1,2}일[^()]*)\)/g)].map((m) => m[1]);
    const routes = [...seg.matchAll(/(Day 1\.[\s\S]*?)(?=\(\s*(?:\d{4}년|\d{1,2}월)|$|Day 1\.)/g)].map((m) => [...m[1].matchAll(/Day \d+\.\s*([^D]+?)(?=\s*Day \d+\.|\s*$)/g)].map((x) => fixPort(x[1].replace(/\s*\d+\.\s*\d+박.*$/, ''))));
    // 날짜 묶음과 항로를 짝짓기: 수가 같으면 차례대로, 묶음 하나에 항로가 여럿이면 '/' 로 나눈 조각과 짝지음
    let pairs = [];
    if (groups.length === routes.length) pairs = routes.map((r, k) => [r, groups[k]]);
    else if (groups.length === 1 && routes.length > 1) { const parts = groups[0].split('/'); pairs = routes.map((r, k) => [r, parts.slice(Math.floor(k * parts.length / routes.length), Math.floor((k + 1) * parts.length / routes.length)).join('/')]); }
    for (const [route, g] of pairs) {
      const d = dates(g, yearHint); yearHint = d.y;
      for (const dd of d.out) sailings.push({ depart_date: dd, nights, route, price });
    }
  }
  const per = /1인/.test(cond) ? '1인' : null; const occ = (cond.match(/(\d)인 1실/) || [])[0] || null;
  const tip = (cond.match(/선상팁\(([^)]*)\)/) || [])[1];
  return sailings.map((s) => normalize({
    id: `ick-${(ship || '').replace(/\s+/g, '').toLowerCase()}-${s.depart_date}-${s.nights}n`, source_id: 'ick', src_id: 'ick', page_url: url,
    official_kind: 'cruise_line_kr_agent', line: 'MSC', ship, ship_en: ship, depart_date: s.depart_date, nights: s.nights,
    embark_port: s.route[0], disembark_port: s.route[s.route.length - 1], route: s.route.filter((p) => p !== '바다 위'),
    itinerary: s.route.map((p, k) => ({ date: addDays(s.depart_date, k), port: p })),
    korea_ports: [...new Set(s.route.filter((p) => KOREA_PORTS.has(p)))], korea_departure: KOREA_PORTS.has(s.route[0]),
    price: s.price ? { amount: s.price, currency: 'USD', price_kind: 'from', raw: `$${s.price}부터`, per, occupancy: occ, cabin: null, tax_included: /세금/.test(cond) ? false : null, conditions_complete: false } : null,
    fare_terms: cond ? { per, occupancy: occ, cabin_note: /최저/.test(cond) ? '최저가 기준(선실 등급 표기 없음)' : null, tax_included: /세금/.test(cond) ? false : null, tip_included: tip ? false : null,
      not_included: [/세금/.test(cond) && '세금', tip && `선상팁(${tip})`, /개인 경비/.test(cond) && '개인 경비'].filter(Boolean), quote: cond } : null,
    quote: cond || title, title,
  }));
}
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

export async function run({ rawDir }) {
  const errors = []; const sailings = [];
  const list = await get(SOURCE.url, { rawDir });
  const ids = [...new Set([...list.text.matchAll(/bo_table=p1&(?:amp;)?wr_id=(\d+)/g)].map((m) => m[1]))];
  for (const id of ids) {
    try {
      const url = `${BASE}/bbs/board.php?bo_table=p1&wr_id=${id}`;
      const r = await get(url, { rawDir });
      const t = oneLine(r.text);
      for (const s of parsePost(r.text, url)) sailings.push({ ...s, fetched_at: r.fetched_at, sha256: r.sha256, quote_found: t.includes(s.quote) });
    } catch (e) { errors.push(`wr_id=${id}: ${e.message}`); }
  }
  return { sailings, posts: ids.length, errors };
}
