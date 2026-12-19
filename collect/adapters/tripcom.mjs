// 트립닷컴(한국) 크루즈 목록(2026-12-19 대표 "트립닷컴 한국 크루즈 페이지도").
// 조사(2026-12-19):
// - kr.trip.com robots.txt: /webapp/ /m/ /account/ 등만 금지, /cruises/ 허용.
// - /cruises/list?locale=ko-KR&curr=KRW&page=N 의 서버 HTML(__NEXT_DATA__)에 10개씩, 모두 약 977개 항로.
//   항로마다 shipInfo.name(영문 배 이름)·extras.NIGHTS·priceInfos[{departureDate, price}](출발일별 1인 원화 최저가, 항구 이용료 포함).
// - 크루즈만(항공·호텔 없음) 가격이라 kind 'cruise_only'.
import { get } from '../lib/http.mjs';

export const SELLER = { id: 'tripcom', name: '트립닷컴' };
const BASE = 'https://kr.trip.com';
const fresh = (o) => JSON.parse(JSON.stringify(o));

export async function listPage(page) {
  const r = await get(`${BASE}/cruises/list?locale=ko-KR&curr=KRW&page=${page}`, { minGapMs: 3000 });
  const m = String(r.text).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('목록 데이터(__NEXT_DATA__) 없음');
  const st = JSON.parse(m[1])?.props?.initialState?.listV2Store || {};
  const out = [];
  for (const p of st.products || []) {
    const b = p.basicInfo || {}, x = b.extras || {};
    const ship = p.shipInfo?.name || b.shipInfo?.name || (JSON.stringify(p).match(/"shipInfo":\{"id":"\d+","name":"([^"]+)"/) || [])[1] || null;
    const line = (JSON.stringify(p).match(/"company":\{"id":"\d+","name":"([^"]+)"/) || [])[1] || null;
    const voya = x.voyaId || null;
    const slug = (b.detailUrl?.SEO || '').split('?')[0] || (voya ? `${BASE}/cruises/line-${voya}/` : null);
    for (const pi of p.priceInfos || []) {
      if (!pi?.price || !/^\d{4}-\d\d-\d\d$/.test(pi.departureDate || '')) continue;
      out.push({
        voya_id: voya, product_name: b.name || '', ship_en: ship, line_en: line,
        nights: Number(x.NIGHTS) || null, depart_date: pi.departureDate, embark: x.BOARD_DISTRICT_NAME || null,
        amount: Math.round(pi.price), currency: 'KRW',
        url: slug ? `${slug}?departure=${pi.departureDate}&locale=ko-KR&curr=KRW` : null,
      });
    }
  }
  return fresh({ items: out, total: st.productCount || st.totalPackage || null, fetched_at: r.fetched_at });
}

// 영문 배 이름 맞추기용 열쇠. 선사 이름 낱말을 빼고 글자만 남긴다.
const KO_EN = { 벨리시마: 'bellissima', 그란디오사: 'grandiosa', 르솔레알: 'lesoleal', 실버뮤즈: 'silvermuse', 스플렌디다: 'splendida', 유로파: 'europa' };
export function shipEnKey(name) {
  let s = String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  s = s.replace(/^(msc|celebrity|carnival|norwegian|costa|disney|princess)\s+/, (m, w) => (w === 'carnival' || w === 'celebrity' ? m : ''));
  s = s.replace(/[^a-z가-힣]/g, '');
  for (const [k, v] of Object.entries(KO_EN)) if (s.includes(k)) return v;
  return s || null;
}
