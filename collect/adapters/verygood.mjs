// 참좋은여행 크루즈 상품(국내 여행사 판매가 비교용, 2026-12-19 대표 지시).
// 조사(2026-12-19):
// - robots.txt(www.verygoodtour.com): User-agent:* 는 /Temporary/ 만 금지. /Product/ 허용.
// - 크루즈 목록 화면이 부르는 공개 요청 두 개(로그인 없음):
//   POST /Product/GetPackageList?pageIndex&pageSize (폼 menuCode, orderby) → 상품(masterCode·masterName·nextDate) JSON
//   GET  /Product/ProductCalendarSearch?MasterCode=<코드>&MenuCode=<메뉴>&Year=YYYY&Month=MM → 그 달 출발일 목록(HTML 안 $calendarProductListJson)
//        출발일마다 ProductCode·ProductName·DepartureDate·ArrivalDate·TourNight·AdultPrice(원)·예약 상태
// - 상세 GET /Product/PackageDetail?ProCode=…&PriceSeq=…&MenuCode=… 에 "포함사항 / 불포함사항" 표가 서버 HTML 로 있다.
// - 가격은 성인 1인 원화, 패키지(항공·숙박·인솔 등 상품마다 다름) → 선사 1인 요금과 그대로 비교하지 않는다(package:true, includes 따로).
import { get } from '../lib/http.mjs';

const BASE = 'https://www.verygoodtour.com';
export const SELLER = { id: 'verygoodtour', name: '참좋은여행', kind: 'travel_agency' };
// 크루즈 메뉴: 국내출발·지중해·알래스카미주·동남아·호주북유럽타히티·크루즈ONLY·남미남극
export const MENUS = ['120040109', '120040101', '120040102', '120040103', '120040104', '120040108', '120040107'];
const GAP = 3000;
const dec = (s) => String(s || '').replace(/&middot;/g, '·').replace(/&amp;/g, '&').replace(/&#183;/g, '·').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

export async function listMasters() {
  const out = new Map(), errors = [];
  for (const menu of MENUS) {
    for (let page = 1; page <= 10; page++) {
      try {
        const r = await get(`${BASE}/Product/GetPackageList?pageIndex=${page}&pageSize=50`, { method: 'POST', body: `menuCode=${menu}&orderby=1`, minGapMs: GAP, accept: 'application/json' });
        const d = JSON.parse(r.text);
        const L = d.packageList || [];
        for (const p of L) if (p.masterCode && !out.has(p.masterCode)) out.set(p.masterCode, { master: p.masterCode, menu, name: dec(p.masterName), summary: dec(p.packageSummary), next: String(p.nextDate || '').slice(0, 10) || null, low: p.lowPrice || null });
        if (L.length < 50) break;
      } catch (e) { errors.push(`목록 ${menu} p${page}: ${e.message}`); break; }
    }
  }
  return { masters: [...out.values()], errors };
}

/** 한 상품의 한 달 출발일들 */
export async function monthDepartures(master, menu, yymm) {
  const url = `${BASE}/Product/ProductCalendarSearch?MasterCode=${master}&MenuCode=${menu}&Year=20${yymm.slice(0, 2)}&Month=${yymm.slice(2, 4)}`;
  const r = await get(url, { minGapMs: GAP });
  const m = String(r.text).match(/\$calendarProductListJson\s*=\s*(\[[\s\S]*?\]);\s*\n/);
  if (!m) return [];
  let arr = [];
  try { arr = JSON.parse(m[1]); } catch { return []; }
  return arr.filter((x) => x.ProductCode && x.AdultPrice > 0).map((x) => ({
    product_code: x.ProductCode, price_seq: x.PriceSeq, name: dec(x.ProductName),
    depart_date: x.DepartureDateToShortString, arrive_date: x.ArrivalDateToShortString,
    trip_nights: Number(x.TourNight) || null, trip_days: Number(x.TourDay) || null,
    amount: Number(x.AdultPrice), currency: 'KRW', status: x.BtnReserveAltTag || null, // 예약가능·대기예약·예약마감
    flight: x.TrasnName && !/미지정/.test(x.TrasnName) ? dec(x.TrasnName) : null,
    url: `${BASE}/Product/PackageDetail?ProCode=${x.ProductCode}&PriceSeq=${x.PriceSeq}&MenuCode=${menu}`,
    fetched_at: r.fetched_at,
  }));
}

/** 항공 포함 여부. '왕복 선박요금·셔틀·전철'의 왕복은 비행기가 아니다(12-23: 팬스타 상품이 항공 포함으로 잘못 나왔음) */
export function flightOf(inc, exc) {
  const re = /항공|왕복(?!\s*(?:선박|승선|페리|배편|셔틀|전철|버스|교통))/;
  if (re.test(inc)) return true;
  if (/선박\s*요금|승선권|페리/.test(inc)) return false;
  return re.test(exc) ? false : null;
}

/** 상세의 포함/불포함 표 → includes(문구에 있는 것만 true/false, 없으면 null) */
export async function includesOf(detailUrl) {
  const r = await get(detailUrl, { minGapMs: GAP });
  const t = String(r.text);
  const i = t.indexOf('불포함사항');
  if (i < 0) return null;
  const cells = [...t.slice(i, i + 20000).matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].slice(0, 2).map((m) => dec(m[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')));
  if (cells.length < 2) return null;
  const [inc, exc] = cells;
  const has = (re) => (re.test(inc) ? true : re.test(exc) ? false : null);
  return {
    flight: flightOf(inc, exc),
    hotel: has(/호텔|숙박/),
    tips: has(/선상팁|크루즈\s*팁|봉사료|gratuit/i),
    guide: has(/인솔|가이드/),
    tax: has(/항구세|포트\s*차지|제세공과금|세금|택스/),
    shore_tour: has(/기항지\s*관광|기항지\s*투어/),
    included_text: inc.slice(0, 300), excluded_text: exc.slice(0, 300),
  };
}
