// 시험: 육지 관광·바다 날 글이 항구로 들어오지 않는가. 실행: node collect/test-landtour.mjs (인터넷 안 씀)
import assert from 'node:assert';
import fs from 'node:fs';
import { dayPort, parsePage } from './adapters/rccl.mjs';
import { landTour, atSea, notPort, cleanRoute, markCruisetours } from './lib/landtour.mjs';

for (const s of ['4 Day Post-Tour', '7 Day Pre-Tour', '3 Day Pre Tour', '5 Days Post-Tour', '2 Days at Sea', '12 Days at Sea', 'Day at Sea', 'At Sea']) { assert(notPort(s), s); assert.equal(dayPort(s), null, s); }
for (const s of ['Seward, Alaska', 'Tours, France', 'Seattle, Washington', 'Vancouver, British Columbia', 'Southampton, England', '수어드', '허버드 빙하', null]) assert(!notPort(s), String(s));
assert.equal(landTour('7 Day Pre-Tour'), 'pre'); assert(atSea('2 Days at Sea'));

// 가짜 페이지(공식 페이지와 같은 모양)
const page = (code, date, n, days) => `{"packageCode":"${code}","sailDate":"${date}","totalNights":${n},"ship":{"code":"SL","name":"Celebrity Solstice"}}` + days.map((d) => `<meta itemProp="name" content="${d}"/>`).join('') + '<meta itemProp="lowPrice" content="900"/><meta itemProp="priceCurrency" content="USD"/>';
const u = (c, tour) => `https://www.celebritycruises.com/itinerary/x${tour ? '-cruisetour' : ''}-from-vancouver-on-solstice-${c}`;
const post = parsePage(page('SL05A702', '2027-05-07', 5, ['Day 1 - Departure from Vancouver, British Columbia', 'Day 2 - Day at Sea', 'Day 3 - Seward, Alaska', 'Days 3-6 - 4 Day Post-Tour']), u('SL05A702', 1), 'cel');
assert.deepEqual([post.route_en.length, post.embark_port, post.disembark_port, post.extra.land_tour, post.sea_days], [2, post.route[0], post.route[1], 'post', 1]);
const sea = parsePage(page('SL03A703', '2027-05-07', 3, ['Day 1 - Departure from Vancouver, British Columbia', 'Days 2-3 - 2 Days at Sea', 'Day 4 - Return to Vancouver, British Columbia']), u('SL03A703'), 'cel');
assert.deepEqual([sea.route.length, sea.sea_days, sea.extra], [2, 2, undefined]);

// 모아 둔 자료 고치기
const a = { source: 'cel', ship: 'S', depart_date: '2027-05-21', nights: 13, src_url: '/x-cruisetour-A', embark_port: '7 Day Pre-Tour', disembark_port: '밴쿠버', route: ['7 Day Pre-Tour', '수어드', '2 Days at Sea', '주노', '밴쿠버'], sea_days: 2 };
assert(cleanRoute(a)); assert.deepEqual([a.embark_port, a.disembark_port, a.route, a.ports, a.land_tour, a.sea_days], ['수어드', '밴쿠버', ['수어드', '주노', '밴쿠버'], ['주노'], 'pre', null]);
assert(!cleanRoute(a));
const b = { ...a, nights: 7, src_url: '/y-B', land_tour: undefined };
markCruisetours([a, b]); assert.deepEqual([a.cruise_nights, a.land_nights, a.cruise_arrive_date, b.cruisetour], [7, 6, '2027-05-28', undefined]);
markCruisetours([a, b, { ...b, nights: 10 }]); assert.equal(a.cruise_nights, null); // 박수가 여럿이면 짐작하지 않음

// 지금 저장된 자료
for (const f of ['sailings.json', 'find-sailings.json']) {
  const L = JSON.parse(fs.readFileSync(new URL('../data/catalog/' + f, import.meta.url), 'utf8')).sailings;
  const bad = L.filter((x) => [x.embark_port, x.disembark_port, ...(x.route || []), ...(x.ports || [])].some(notPort));
  assert.equal(bad.length, 0, `${f}: 항구 자리에 육지 관광·바다 날 글 ${bad.length}편 (${bad.slice(0, 3).map((x) => x.id).join(', ')})`);
  console.log(`${f}: ${L.length}편, 잘못된 항구 0편`);
}
console.log('통과');
