// 교원투어(여행이지) 크루즈 상품(2026-12-19 대표 "교원투어도 추가").
// 조사(2026-12-19):
// - robots.txt: User-agent:* 는 /micro/webAward22 만 금지.
// - 검색 화면 /display/search?text=크루즈 가 서버 HTML 로 상품(data-master-id·item-code·제목)을 준다. 크루즈 전용 메뉴는 따로 없음.
// - 출발일 목록은 그 화면이 부르는 공개 요청 POST /display/ajax/masterMain/tours (JSON 본문, 화면과 같은 'AJAX: true' 머리말).
//   출발일마다 tourCode·tourTitle·dN(박일)·adultPrice(원)·statusName(예약가능/예약마감)·departDateType1.
// - 로그인 없음. 상품 페이지 /display/masterMain?goodsCode=<코드>.
import { get } from '../lib/http.mjs';

const BASE = 'https://www.kyowontour.com';
export const SELLER = { id: 'kyowontour', name: '교원투어' };
const GAP = 3000;
const dec = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

export async function listMasters() {
  const r = await get(`${BASE}/display/search?text=${encodeURIComponent('크루즈')}`, { minGapMs: GAP });
  const t = String(r.text);
  const out = [];
  for (const m of t.matchAll(/<div class="list-item" data-master-id="(\d+)">[\s\S]{0,1500}?<div class="item-code">([A-Z0-9]+)<\/div>[\s\S]{0,300}?<div class="tit">([^<]+)<\/div>/g)) {
    out.push({ master_id: m[1], code: m[2], name: dec(m[3]) });
  }
  const range = t.match(/minDepartDate:\s*'(\d{4}-\d\d-\d\d)',\s*maxDepartDate:\s*'(\d{4}-\d\d-\d\d)'/);
  return { masters: out, min: range?.[1] || null, max: range?.[2] || null };
}

/** 두 달 창(thisMon, nextMon)의 출발일들 */
export async function tours(masterId, thisMon, nextMon) {
  const body = JSON.stringify({ masterId: String(masterId), idx: String(masterId), thisMon, nextMon, isDate: false, excludeClosed: false, order: 'FINAL_MIN_PRICE ASC', promotionCustomerType: 'MEMBER' });
  const r = await get(`${BASE}/display/ajax/masterMain/tours`, { method: 'POST', body, contentType: 'application/json; charset=UTF-8', headers: { AJAX: 'true' }, minGapMs: GAP, accept: 'application/json' });
  const d = JSON.parse(r.text)?.data || {};
  return (d.list || []).filter((x) => x.adultPrice > 0).map((x) => {
    const dn = String(x.dN || '').match(/(\d+)박(\d+)일/);
    const dep = String(x.departDateType1 || '').slice(0, 10);
    return {
      product_code: x.tourCode, master_code: x.masterCode, name: dec(x.tourTitle || x.masterTitle),
      depart_date: /^\d{4}-\d\d-\d\d$/.test(dep) ? dep : null,
      trip_nights: dn ? Number(dn[1]) : null, trip_days: dn ? Number(dn[2]) : null,
      amount: Number(x.finalMinPrice || x.adultPrice), currency: 'KRW', status: x.statusName || null,
      flight: x.preferredAirlineNm || null,
      url: `${BASE}/display/masterMain?goodsCode=${x.masterCode}`,
      fetched_at: r.fetched_at,
    };
  }).filter((x) => x.depart_date);
}
