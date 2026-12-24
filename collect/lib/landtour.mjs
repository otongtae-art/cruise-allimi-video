// 육지 관광·바다 날 글이 항구로 들어오는 것 막기(12-24 대장: 셀러브리티·로열캐리비안 48편의 타는 곳·내리는 곳이 "4 Day Post-Tour")
import { SCENIC } from './ports_ko.mjs';

/** "4 Day Post-Tour", "7 Day Pre-Tour" → 'pre' | 'post' */
export const landTour = (s) => { const m = String(s || '').match(/\b(pre|post)[\s-]*(?:cruise[\s-]*)?(?:land[\s-]*)?tour\b/i); return m ? m[1].toLowerCase() : null; };
/** "2 Days at Sea", "Day at Sea", "At Sea" */
export const atSea = (s) => /^(?:\d+\s+)?(?:Days?\s+)?at\s+Sea\b/i.test(String(s || '').trim()) || /^Sea Days?\b/i.test(String(s || '').trim());
export const notPort = (s) => !!landTour(s) || atSea(s);
/** 글 목록에 육지 관광이 있으면 'pre' | 'post' | 'both' */
export const landOf = (list) => { const k = [...new Set((list || []).map(landTour).filter(Boolean))]; return k.length > 1 ? 'both' : k[0] || null; };
export const isCruisetour = (x) => !!x.land_tour || /cruisetour/i.test(String(x.src_url || '').split('/').pop());

/** 이미 모아 둔 일정에서 항구가 아닌 글을 뺀다. 고친 일정이면 true. 바다 날 수는 "2 Days at Sea"를 항구로 세어 틀렸으므로 다시 읽을 때까지 모름(null) */
export function cleanRoute(x) {
  if (![x.embark_port, x.disembark_port, ...(x.route || []), ...(x.ports || [])].some(notPort)) return false;
  const land = landOf([x.embark_port, ...(x.route || []), x.disembark_port]); if (land) x.land_tour = land; // 배 앞(pre)·뒤(post)·둘 다(both)에 육지 관광이 붙은 상품
  const route = (x.route || []).filter((p) => !notPort(p));
  if ((x.route || []).some(atSea)) x.sea_days = null;
  x.route = route; x.ports = route.slice(1, -1);
  x.embark_port = route[0] || null; x.disembark_port = route.length ? route[route.length - 1] : null;
  return true;
}
/** 들르는 곳 수: 출발·도착 항구 빼고, 지나가며 보기만 하는 곳 빼고, 같은 항구 이어서 묵는 것은 하나로. 항구가 하나뿐이면 모름 */
export function stopCount(r) {
  if (!r || r.length < 2) return null;
  const mid = r.slice(1, -1).filter((p) => p && !SCENIC.test(p)); return mid.filter((p, i) => p !== mid[i - 1]).length;
}
/** 크루즈투어(배 + 육지 관광)는 nights 가 육지 박수까지 더한 값이고 depart_date 는 배가 떠나는 날이다.
 *  같은 배·같은 출발일·같은 항로의 '배만' 일정이 목록에 하나의 박수로 있을 때만 배 박수를 적는다. 없거나 여럿이면 null(짐작하지 않음) */
export function markCruisetours(list) {
  const key = (x) => [x.source, x.ship_en || x.ship, x.depart_date, (x.route || []).join('>')].join('|');
  const plain = new Map();
  for (const x of list) if ((x.source === 'rci' || x.source === 'cel') && !isCruisetour(x)) { const k = key(x); (plain.get(k) || plain.set(k, new Set()).get(k)).add(x.nights); }
  let n = 0, known = 0;
  for (const x of list) {
    if (!isCruisetour(x)) continue; n++;
    const c = plain.get(key(x)); const nights = c?.size === 1 && [...c][0] < x.nights ? [...c][0] : null; if (nights) known++;
    x.cruisetour = true; x.cruise_nights = nights; x.land_nights = nights ? x.nights - nights : null;
    x.cruise_arrive_date = nights ? new Date(Date.parse(x.depart_date) + nights * 864e5).toISOString().slice(0, 10) : null;
  }
  return { n, known };
}
