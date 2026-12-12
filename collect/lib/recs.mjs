// 추천 후보(2026-12-07 대표 지시: 전 세계에서 탈 만한 크루즈를 알림처럼 추천).
// 지역별로 가까운 시기 일정 중 "사실이 다 찬 것"만 고른다:
//   배·선사·출발일·출발 항구·박수·기항지 2곳 이상·조건 8칸이 다 찬 금액(공식 출처)
// 추천 이유는 숫자·사실로만(컨셉 문서 "추천의 기준"): 박당 가격, 기항지 수, 바다 위 날 수, 배 크기·연식, 직항, 시차, 원화 대략.
// 점수·별점은 만들지 않는다. "이런 분께"는 사실에서 나온 규칙으로만 붙인다.
import { fareComplete } from './check.mjs';
import { toSailing } from './build.mjs';
import { accessOf, krwOf } from '../adapters/korea_info.mjs';
import { SOURCE as ICK } from '../adapters/ick.mjs';

const JAPAN = new Set(['도쿄', '요코하마', '고베', '오사카', '후쿠오카', '나가사키', '가고시마', '하코다테', '시미즈', '고치', '히로시마', '벳푸', '나고야', '오키나와', '나하']);
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const md = (d) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
const money = (f) => `${f.currency === 'USD' ? 'US$' : f.currency + ' '}${f.amount.toLocaleString('en-US')}`;

export function regionOf(s) {
  if (s.korea_departure) return '한국 출발';
  if (s.region) return s.region;
  if (JAPAN.has(s.embark_port)) return '일본';
  return '기타';
}

function fitsOf(c) {
  const out = [];
  if (c.korea_departure) out.push('비행기 없이 한국에서 타고 싶은 분');
  else if (c.access?.direct_from_icn) out.push(`${c.access.gateway_city}까지 직항으로 가고 싶은 분`);
  if (c.nights <= 4) out.push('처음이라 짧게 타 보고 싶은 분');
  else if (c.nights >= 12) out.push('휴가를 길게 쓰는 분');
  if (c.sea_days <= 1 && c.nights >= 5) out.push('바다 위 날보다 항구 구경이 많은 일정을 원하는 분');
  if (c.sea_days >= Math.ceil(c.nights / 2)) out.push('배 안에서 쉬는 날이 많은 일정을 원하는 분');
  return out.slice(0, 2);
}

/**
 * sailings: 수집기 공통 일정(공식 출처의 fare 가 있는 것), repoShips: 저장소 배 파일, info: korea_info.run() 결과
 * 반환: { generated_at, window, fx, regions: { 지역: [후보…] }, skipped: {이유: 수} }
 */
export function buildRecs({ sailings, repoShips = {}, info, today, fromDays = 14, toDays = 365, perRegion = 3, historyFor = () => null }) {
  const from = addDays(today, fromDays), to = addDays(today, toDays);
  const skipped = {}; const skip = (why) => { skipped[why] = (skipped[why] || 0) + 1; };
  const shipFacts = {};
  for (const x of Object.values(repoShips)) if (x.j?.name_ko) shipFacts[x.j.name_ko] = x;
  const cands = [];
  for (const s of sailings) {
    if (!s.depart_date || s.depart_date < from || s.depart_date > to) { skip('시기가 멂(14~270일 밖)'); continue; }
    // ICK 처럼 price·fare_terms 만 있는 일정은 toSailing 이 조건 8칸을 맞춰 fare 를 만든다
    const fares = (s.fares?.length ? s.fares : [s.fare || toSailing(s, today).fare]).filter((f) => fareComplete(f));
    if (!fares.length) { skip('조건 다 찬 금액 없음'); continue; }
    if (!s.official_kind) { skip('공식 출처 아님'); continue; }
    const route = (s.route || []).filter((p) => p !== '바다 위');
    if (!s.ship || !s.embark_port || !s.nights || route.length < 2) { skip('배·항구·기간·기항지 칸 빔'); continue; }
    const fare = fares.slice().sort((a, b) => a.amount - b.amount)[0];
    const ports = [...new Set(route.slice(1, -1).filter((p) => p !== s.embark_port && p !== s.disembark_port))];
    const seaDays = (s.itinerary || []).filter((d) => d.port === '바다 위').length;
    const access = s.korea_departure ? null : accessOf(s.embark_port, s.depart_date, info);
    const fxUse = info?.fx_exim?.per?.[fare.currency] ? info.fx_exim : info?.fx; // 수출입은행(공식)이 있으면 그것
    const krw = krwOf(fare.amount, fare.currency, fxUse);
    const sf = shipFacts[s.ship];
    const c = {
      region: regionOf(s), ship: s.ship, line: s.line || null, depart_date: s.depart_date, nights: s.nights,
      embark_port: s.embark_port, disembark_port: s.disembark_port, route, ports_count: ports.length, sea_days: seaDays,
      korea_departure: !!s.korea_departure, korea_ports: s.korea_ports || [],
      fare, per_night: Math.round(fare.amount / s.nights), currency: fare.currency,
      krw_approx: krw, krw_basis: krw ? { rate: fxUse.per[fare.currency], date: fxUse.date, src: fxUse === info.fx_exim ? 'exim-usd' : 'fx-ecb' } : null,
      access, ship_facts: sf ? { gross_tonnage: sf.j.gross_tonnage ?? null, passengers: sf.j.passengers ?? null, src_file: sf.file } : null,
      src: fare.source, url: s.official_url || s.page_url, checked_at: fare.checked_at,
      // 한국 판매사(선사 지정) 근거: 출처 종류와 partner_basis 를 후보에 그대로 싣는다(2026-12-12, 제작 make 사전 검사가 이 칸을 봄)
      ...(fare.source === 'ick' ? { official_kind: ICK.official_kind, partner_basis: ICK.partner_basis } : {}),
    };
    c.fits = fitsOf(c);
    // 센 훅 근거(콘텐츠_기준 4-1): 가격 기록에서 참일 때만 문장이 생긴다
    const h = historyFor(s);
    c.price_history = h ? { file: h.file, since: h.since, days_recorded: h.days_recorded } : null;
    c.hook_evidence = h?.hook_evidence || [];
    // 알림 한 줄(컨셉 문서: "지중해 7박 · 1인 US$599부터 · 3월 출발")
    c.alert_line = `${c.region === '한국 출발' ? c.embark_port + ' 출발' : c.region} ${c.nights}박 · 1인 ${money(fare)}${fare.price_kind === 'from' ? '부터' : ''} · ${Number(c.depart_date.slice(5, 7))}월 출발`;
    c.card = { 배: c.ship, 언제: `${md(c.depart_date)} 출발`, 어디서: `${c.embark_port} 출발${c.disembark_port && c.disembark_port !== c.embark_port ? ` → ${c.disembark_port}` : ' 왕복'}`, 며칠: `${c.nights}박`,
      얼마부터: `1인 ${money(fare)} (${fare.occupancy}, ${fare.cabin}, 세금 ${fare.tax_included ? '포함' : '별도'})`, '이런 분께': c.fits[0] || null };
    cands.push(c);
  }
  const regions = {};
  for (const c of cands) (regions[c.region] ||= []).push(c);
  for (const k of Object.keys(regions)) {
    // 같은 배·같은 항로·같은 박수는 하나로 묶고 다른 출발일은 other_dates 로
    const groups = new Map();
    for (const c of regions[k].sort((a, b) => a.per_night - b.per_night || a.depart_date.localeCompare(b.depart_date))) {
      const key = [c.ship, c.nights, c.route.join('>')].join('|');
      if (groups.has(key)) groups.get(key).other_dates.push({ date: c.depart_date, amount: c.fare.amount }); else groups.set(key, { ...c, other_dates: [] });
    }
    regions[k] = [...groups.values()].slice(0, perRegion);
  }
  // pool: 조건이 다 찬 후보 전부(제작이 다양성 규칙으로 고를 때 쓰는 목록). 같은 배·같은 출항일은 하나만
  const pool = cands.map((c) => ({ id: [c.ship, c.depart_date, c.nights].join('|'), region: c.region, line: c.line, ship: c.ship, depart_date: c.depart_date, nights: c.nights,
    embark_port: c.embark_port, disembark_port: c.disembark_port, route: c.route, amount: c.fare.amount, currency: c.fare.currency, price_kind: c.fare.price_kind, cabin: c.fare.cabin,
    occupancy: c.fare.occupancy, tax_included: c.fare.tax_included, per_night: c.per_night, krw_approx: c.krw_approx, url: c.url, checked_at: c.checked_at, src: c.src,
    alert_line: c.alert_line, price_history: c.price_history, hook_evidence: c.hook_evidence,
    // regions 후보와 같은 요금 칸(포함·불포함·팁 등 꼬리표)과 원화 기준(2026-12-12 제작 요청)
    fare: c.fare, krw_basis: c.krw_basis,
    ...(c.partner_basis ? { official_kind: c.official_kind, partner_basis: c.partner_basis } : {}) }));
  const months = (d) => (Date.parse(d) - Date.parse(today)) / (30.44 * 864e5);
  const stats = { pool: pool.length, by_region: {}, by_price_kind: {}, in_3_12_months: pool.filter((p) => months(p.depart_date) >= 3 && months(p.depart_date) <= 12).length };
  for (const p of pool) { stats.by_region[p.region] = (stats.by_region[p.region] || 0) + 1; stats.by_price_kind[p.price_kind] = (stats.by_price_kind[p.price_kind] || 0) + 1; }
  return { generated_at: today, window: { from, to }, fx: info?.fx || null, flights_checked_at: info?.wiki_checked_at || null, regions, total_candidates: cands.length, stats, pool, skipped };
}

export function recsMarkdown(r) {
  const L = [`# 추천 후보 — ${r.generated_at}`, '', `출발 ${r.window.from} ~ ${r.window.to}, 공식 출처의 조건 다 찬 금액이 있는 일정만. 후보 ${r.total_candidates}개 중 지역별 박당 가격 낮은 순 3개.`];
  if (r.fx) L.push(`원화는 유럽중앙은행 기준환율(${r.fx.date}, 1달러 ${r.fx.per.USD}원)로 대략 환산. 직항은 위키백과 인천공항 취항지 목록(${r.flights_checked_at}) 참고.`);
  L.push('');
  for (const [reg, list] of Object.entries(r.regions)) {
    L.push(`## ${reg}`);
    for (const c of list) {
      L.push(`- **${c.alert_line}** — ${c.ship}, ${c.card.어디서}, ${c.route.join('→')}`);
      L.push(`  - ${c.card.얼마부터} · 1박 약 ${c.currency === 'USD' ? 'US$' : ''}${c.per_night}${c.krw_approx ? ` · 원화 약 ${(c.krw_approx / 10000).toLocaleString('ko-KR')}만 원` : ''} · 들르는 항구 ${c.ports_count}곳 · 바다 위 ${c.sea_days}일`);
      if (c.access) L.push(`  - ${c.access.direct_text || '직항 정보 없음'} · ${c.access.time_diff_text}`);
      if (c.other_dates?.length) L.push(`  - 같은 일정 다른 날: ${c.other_dates.map((o) => `${md(o.date)}(${o.amount})`).join(', ')}`);
      if (c.fits.length) L.push(`  - 이런 분께: ${c.fits.join(' / ')}`);
      L.push(`  - 가격 기록: ${c.price_history ? `${c.price_history.since}부터 ${c.price_history.days_recorded}일` : '없음'}${c.hook_evidence?.length ? ' · 훅 근거: ' + c.hook_evidence.map((e) => e.text).join(' / ') : ' · 훅 근거 아직 없음'}`);
      L.push(`  - 출처: ${c.url} (확인 ${c.checked_at})`);
    }
    L.push('');
  }
  L.push(`빠진 일정: ${Object.entries(r.skipped).map(([k, v]) => `${k} ${v}`).join(', ') || '없음'}`);
  return L.join('\n') + '\n';
}
