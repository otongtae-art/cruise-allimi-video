// 온라인투어 크루즈 상품(2026-12-19 대표 "모든 여행사 다 추가").
// 조사(2026-12-19):
// - www.onlinetour.co.kr robots.txt: User-agent:* 는 항공 예약·마이페이지·호텔 조회 등만 금지(/tour/ 허용).
//   api.onlinetour.co.kr/robots.txt 는 404(규칙 없음 = 허용).
// - 크루즈 메뉴 목록: 화면이 부르는 GET api.onlinetour.co.kr/v2/tour/goods/list?menuSeq=<메뉴>&pageNo=&pageSize= (로그인·키 없음, apiKey 빈 값).
// - 출발일: 상품 화면이 부르는 POST /v2/tour/event/list (goodSeq, serviceCode=PACKAGE, pagingYn=N).
//   출발마다 event_start_date(YYYYMMDD, 한국 출발일)·event_night·event_adult_total_price(원)·event_status_name.
// - 상품 페이지: www.onlinetour.co.kr/tour/w/goods/view?goodCode=<코드>
import { get } from '../lib/http.mjs';

const API = 'https://api.onlinetour.co.kr';
export const SELLER = { id: 'onlinetour', name: '온라인투어' };
// 크루즈 메인(/tour/w/main/cruise)의 지역 메뉴: 100%출발, 동남아/한중일, 지중해/북유럽, 미주, 오세아니아/기타, 크루즈 테마
export const MENUS = [13188, 11582, 11583, 11584, 11586, 12733];
const GAP = 3000;
const ymd = (s) => (/^\d{8}$/.test(String(s)) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null);

export async function listGoods(menuSeq, maxPages = 6) {
  const out = [];
  for (let p = 1; p <= maxPages; p++) {
    const r = await get(`${API}/v2/tour/goods/list?apiKey=&pageNo=${p}&pageSize=20&menuSeq=${menuSeq}`, { minGapMs: GAP, accept: 'application/json' });
    const g = JSON.parse(r.text)?.data?.tourGoodsDTO || {};
    for (const x of g.list || []) {
      if (x.good_type_name && x.good_type_name !== '크루즈') continue;
      out.push({ good_seq: x.good_seq, code: x.good_code, name: String(x.good_name || '').trim(), min_price: x.min_adult_total_price || null });
    }
    if (p >= (g.paging?.totalLastPage || 1)) break;
  }
  return out;
}

export async function events(goodSeq) {
  const r = await get(`${API}/v2/tour/event/list`, { method: 'POST', body: `apiKey=&goodSeq=${goodSeq}&serviceCode=PACKAGE&pagingYn=N`, minGapMs: GAP, accept: 'application/json' });
  const d = JSON.parse(r.text)?.data || {};
  return (d.list || []).map((e) => ({
    product_code: String(e.event_code || e.event_seq), name: String(e.event_title || '').trim(),
    depart_date: ymd(e.event_start_date), trip_nights: Number(e.event_night) || null,
    amount: Number(e.event_adult_total_price) || null, currency: 'KRW', status: e.event_status_name || null,
    flight: e.event_flight_name || null, from: e.event_start_city_name || null,
    url: `https://www.onlinetour.co.kr/tour/w/goods/view?goodCode=${e.good_code}`,
    fetched_at: r.fetched_at,
  })).filter((e) => e.depart_date && e.amount);
}
