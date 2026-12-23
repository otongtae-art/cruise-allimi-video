// 국내 여행사 판매가(2026-12-19 대표 "국내 여행사 판매가도 비교되게"). catalog.mjs 가 부른다.
// - 참좋은여행: 공개 목록·달력 요청으로 출발일마다 성인 1인 원화 가격 + 상세의 포함/불포함(adapters/verygood.mjs)
// - 하나투어: 크루즈 메인(/v2/package/cruise, 서버 HTML)의 상품 카드(이름·출발일·원화 "~부터"). 상세 가격은 api.hanatour.com(robots 전체 금지)이라 안 씀
// - 롯데관광: 크루즈 메인이 부르는 공개 추천 목록(/md/recommend/products)의 행사(출발일·이름·원화 가격·상세 주소)
// - 노랑풍선(/api/ robots 금지)·모두투어(robots 금지)는 안 씀.
// 짝 맞추기: 같은 배(이름의 고유 낱말), 선사 출발일 - 여행사 출발일 ∈ [-1, +2]일, 여행사 박수 - 선사 박수 ∈ [0, 3], 후보가 하나일 때만.
// 국내 상품은 항공·숙박·인솔이 붙은 패키지라 선사 1인 요금과 그대로 비교하지 않는다 → sellers[] 에 package:true·includes 와 함께 원화로 넣는다.
import fs from 'node:fs';
import path from 'node:path';
import { get } from './lib/http.mjs';
import * as vg from './adapters/verygood.mjs';
import * as kw from './adapters/kyowon.mjs';
import * as ot from './adapters/onlinetour.mjs';
import * as trip from './adapters/tripcom.mjs';

const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const yymmOf = (d) => d.slice(2, 4) + d.slice(5, 7);
const addMonths = (d, n) => { const x = new Date(Date.parse(d.slice(0, 7) + '-01') ); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };

/** 상태 파일을 읽고, 오늘 예산만큼 새로 받아 갱신한 여행사 출발 목록을 돌려준다 */
export async function collectAgencies({ stateFile, today, budget = 250, offline = false }) {
  const st = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : { vg: { masters: {}, months: {}, deps: {} }, hana: { cards: [] } };
  const fails = [], notes = [];
  if (!offline) {
    // ── 참좋은여행 ──
    let used = 0;
    const L = await vg.listMasters(); used += vg.MENUS.length;
    if (L.errors.length) fails.push(...L.errors.map((e) => '참좋은여행 ' + e));
    if (L.masters.length) {
      for (const m of L.masters) st.vg.masters[m.master] = { ...(st.vg.masters[m.master] || {}), ...m, seen: today };
      for (const k of Object.keys(st.vg.masters)) if (st.vg.masters[k].seen !== today) delete st.vg.masters[k]; // 목록에서 빠진 상품
    }
    // 달력: 상품마다 이번 달~12달 뒤, 안 본 달부터·오래된 달부터
    const todo = [];
    for (const m of Object.values(st.vg.masters)) {
      const start = m.next && m.next > today ? m.next : today;
      for (let i = 0; i < 12; i++) {
        const d = addMonths(start, i); if (days(today, d) > 400) break;
        const key = `${m.master}-${yymmOf(d)}`;
        const last = st.vg.months[key];
        if (last && days(last, today) < 2) continue;
        todo.push([last ? days(last, today) : 999, i, key, m]);
      }
    }
    todo.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const monthBudget = budget - 40; // 포함/불포함 상세 몫을 남김
    let got = 0;
    for (const [, , key, m] of todo) {
      if (used >= monthBudget) break; used++;
      try {
        const deps = await vg.monthDepartures(m.master, m.menu, key.split('-').pop());
        for (const [pc, d] of Object.entries(st.vg.deps)) if (d.master === m.master && yymmOf(d.depart_date) === key.split('-').pop()) delete st.vg.deps[pc]; // 그 달은 새로 받은 것으로 바꿈
        for (const d of deps) st.vg.deps[d.product_code] = { ...d, master: m.master, checked_at: today };
        st.vg.months[key] = today; got += deps.length;
      } catch (e) { fails.push(`참좋은여행 달력 ${key}: ${e.message}`); }
    }
    // 포함/불포함: 상품마다 14일에 한 번
    for (const m of Object.values(st.vg.masters)) {
      if (used >= budget) break;
      if (m.includes_at && days(m.includes_at, today) < 14) continue;
      const one = Object.values(st.vg.deps).find((d) => d.master === m.master);
      if (!one) continue;
      used++;
      try { const inc = await vg.includesOf(one.url); if (inc) { m.includes = inc; m.includes_at = today; } } catch (e) { fails.push(`참좋은여행 상세 ${m.master}: ${e.message}`); }
    }
    notes.push(`참좋은여행: 상품 ${Object.keys(st.vg.masters).length}, 오늘 요청 ${used}, 오늘 받은 출발 ${got}, 저장된 출발 ${Object.keys(st.vg.deps).length}`);

    // ── 하나투어 크루즈 메인 카드 ──
    try {
      const r = await get('https://www.hanatour.com/v2/package/cruise', { minGapMs: 3000 });
      const t = String(r.text).replace(/\\"/g, '"').replace(/\\u0026/g, '&');
      // 페이지 데이터의 카드 객체: displayInfo.title·subtitle("27/01/06 출발")·anchor.url(상품 묶음 페이지)·price
      const cards = [...t.matchAll(/"displayInfo":\{"title":"([^"]+)","subtitle":"(\d\d)\/(\d\d)\/(\d\d) 출발"[^}]*\}[\s\S]{0,600}?"anchor":\{"url":"([^"]+)"[^}]*\},"price":\{"origin":(\d+),"afterDiscount":(\d+|null)/g)]
        .map((m) => ({ depart_date: `20${m[2]}-${m[3]}-${m[4]}`, name: m[1], amount: Number(m[7] !== 'null' ? m[7] : m[6]), currency: 'KRW', trip_days: Number((m[1].match(/(\d+)일/) || [])[1]) || null, checked_at: today, url: m[5].startsWith('http') ? m[5] : 'https://www.hanatour.com' + m[5] }))
        .filter((c, i, a) => a.findIndex((x) => x.name === c.name && x.depart_date === c.depart_date) === i);
      if (cards.length) st.hana.cards = cards.map((c) => ({ ...c, trip_nights: c.trip_days ? c.trip_days - 1 : null }));
      else fails.push('하나투어 크루즈 메인: 출발일 있는 카드를 못 읽음(화면 모양 바뀜?) — 지난 목록 유지');
      notes.push(`하나투어: 출발일 있는 카드 ${cards.length}`);
    } catch (e) { fails.push('하나투어 크루즈 메인: ' + e.message); }

    // ── 교원투어: 검색 화면 상품 → 상품마다 두 달 창으로 출발일(최대 12달) ──
    try {
      const L = await kw.listMasters();
      const deps = [];
      let req = 1;
      const start = (L.min && L.min > today ? L.min : today).slice(0, 7);
      const end = (L.max || today).slice(0, 7);
      for (const m of L.masters.slice(0, 30)) {
        for (let i = 0; i < 12; i += 2) {
          const a = addMonths(start + '-01', i).slice(0, 7), b = addMonths(start + '-01', i + 1).slice(0, 7);
          if (a > end) break;
          if (req++ > 60) break;
          try { deps.push(...await kw.tours(m.master_id, a, b)); } catch (e) { fails.push(`교원투어 출발일 ${m.code} ${a}: ${e.message}`); }
        }
      }
      const uniq = new Map(deps.map((d) => [d.product_code, { ...d, checked_at: today }]));
      if (L.masters.length && uniq.size) st.kyowon = { deps: [...uniq.values()] };
      else if (!L.masters.length) fails.push('교원투어 크루즈 검색: 상품을 못 읽음(모양 바뀜?) — 지난 목록 유지');
      notes.push(`교원투어: 상품 ${L.masters.length}, 출발 ${uniq.size}`);
    } catch (e) { fails.push('교원투어: ' + e.message); }

    // ── 온라인투어: 크루즈 메뉴 6개 상품 목록 → 오래된 상품부터 출발일(하루 최대 OT_EVENTS) ──
    try {
      st.ot = st.ot || { goods: {}, deps: {} };
      const seen = new Map(); let menuFail = 0;
      for (const m of ot.MENUS) {
        try { for (const g of await ot.listGoods(m)) seen.set(String(g.good_seq), g); } catch (e) { menuFail++; fails.push(`온라인투어 메뉴 ${m}: ${e.message}`); }
      }
      if (seen.size && !menuFail) for (const k of Object.keys(st.ot.goods)) if (!seen.has(k)) { delete st.ot.goods[k]; for (const [c, d] of Object.entries(st.ot.deps)) if (d.good_seq === k) delete st.ot.deps[c]; }
      for (const [k, g] of seen) st.ot.goods[k] = { ...(st.ot.goods[k] || {}), ...g };
      if (!seen.size) fails.push('온라인투어 크루즈 목록: 상품 0개(모양 바뀜?) — 지난 목록 유지');
      const todo = Object.entries(st.ot.goods).filter(([, g]) => !g.events_at || days(g.events_at, today) >= 2)
        .sort((a, b) => (a[1].events_at || '0').localeCompare(b[1].events_at || '0')).slice(0, Number(process.env.OT_EVENTS || 90));
      let got = 0;
      for (const [k, g] of todo) {
        try {
          const ev = await ot.events(k);
          for (const [c, d] of Object.entries(st.ot.deps)) if (d.good_seq === k) delete st.ot.deps[c];
          for (const e of ev) st.ot.deps[e.product_code] = { ...e, good_seq: k, checked_at: today };
          g.events_at = today; got += ev.length;
        } catch (e) { fails.push(`온라인투어 출발일 ${g.code}: ${e.message}`); }
      }
      notes.push(`온라인투어: 상품 ${Object.keys(st.ot.goods).length}, 오늘 출발일 요청 ${todo.length}, 받은 출발 ${got}, 저장된 출발 ${Object.keys(st.ot.deps).length}`);
    } catch (e) { fails.push('온라인투어: ' + e.message); }

    // ── 트립닷컴: 크루즈 목록 전부(10개씩 약 98쪽), 하루 한 번 ──
    try {
      st.trip = st.trip || { items: [], at: null };
      if (st.trip.at !== today) {
        const items = []; let total = null, pages = 0, bad = 0;
        const max = Number(process.env.TRIP_PAGES || 110);
        for (let p = 1; p <= max; p++) {
          try {
            const r = await trip.listPage(p); pages++; total = total || r.total;
            if (!r.items.length) break;
            items.push(...r.items.map((x) => ({ ...x, checked_at: today })));
            if (total && p * 10 >= total) break;
          } catch (e) { bad++; fails.push(`트립닷컴 ${p}쪽: ${e.message}`); if (bad >= 3) break; }
        }
        if (items.length) {
          // 이번에 못 받은 쪽의 지난 값은 4일까지 남긴다
          const keyOf = (x) => `${x.voya_id}-${x.depart_date}`;
          const got = new Set(items.map(keyOf));
          st.trip.items = [...items, ...st.trip.items.filter((x) => !got.has(keyOf(x)) && days(x.checked_at, today) <= 4)];
          st.trip.at = bad ? null : today;
        } else fails.push('트립닷컴 크루즈 목록: 0개(모양 바뀜?) — 지난 목록 유지');
        notes.push(`트립닷컴: 쪽 ${pages}, 항로 ${total ?? '?'}, 출발일 가격 ${items.length}`);
      } else notes.push(`트립닷컴: 오늘 이미 받음(출발일 가격 ${st.trip.items.length})`);
    } catch (e) { fails.push('트립닷컴: ' + e.message); }

    // ── 롯데관광: 크루즈 메인이 부르는 공개 추천 목록(/md/recommend/products, robots 허용). 행사마다 출발일(evtCd)·이름·원화 가격·상세 주소 ──
    try {
      const r = await get('https://www.lottetour.com/md/recommend/products?menu1Lvl=847&menu2Lvl=&menu3Lvl=&menu4Lvl=&pageCode=23&template=cruiseMD&maxCnt=100&mode=default', { minGapMs: 3000 });
      const t = String(r.text);
      const m = new Map();
      for (const x of t.matchAll(/<a href="(\/evtDetail\/[^"]+evtCd=([A-Z0-9]+))">\s*<strong>([^<]+)<\/strong>[\s\S]{0,1500}?<em>\d\d\/\d\d<\/em>([\d,]{6,})<i>원/g)) {
        const cd = x[2], d = cd.slice(4, 10);
        if (!/^\d{6}$/.test(d)) continue;
        const name = x[3].replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
        m.set(cd, { depart_date: `20${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4, 6)}`, name, amount: Number(x[4].replace(/,/g, '')), currency: 'KRW', trip_days: Number((name.match(/(\d+)일/) || [])[1]) || null, checked_at: today, url: 'https://www.lottetour.com' + x[1] });
      }
      if (m.size) st.lotte = { cards: [...m.values()].map((c) => ({ ...c, trip_nights: c.trip_days ? c.trip_days - 1 : Number((c.name.match(/(\d+)박/) || [])[1]) || null })) };
      else fails.push('롯데관광 크루즈 추천 목록: 행사를 못 읽음(모양 바뀜?) — 지난 목록 유지');
      notes.push(`롯데관광: 행사 ${m.size}`);
    } catch (e) { fails.push('롯데관광 크루즈 추천 목록: ' + e.message); }
  }
  // 지난 출발·3주 넘게 확인 못 한 것 정리
  for (const [pc, d] of Object.entries(st.vg.deps)) if (d.depart_date < today || days(d.checked_at, today) > 21) delete st.vg.deps[pc];
  st.hana.cards = (st.hana.cards || []).filter((c) => c.depart_date >= today && days(c.checked_at, today) <= 21);
  st.kyowon = { deps: (st.kyowon?.deps || []).filter((c) => c.depart_date >= today && days(c.checked_at, today) <= 21) };
  st.ot = st.ot || { goods: {}, deps: {} };
  for (const [c, d] of Object.entries(st.ot.deps)) if (d.depart_date < today || days(d.checked_at, today) > 21) delete st.ot.deps[c];
  st.trip = { at: st.trip?.at || null, items: (st.trip?.items || []).filter((x) => x.depart_date >= today && days(x.checked_at, today) <= 4) };
  st.lotte = { cards: (st.lotte?.cards || []).filter((c) => c.depart_date >= today && days(c.checked_at, today) <= 21) };
  fs.writeFileSync(stateFile, JSON.stringify(st) + '\n');

  const all = [
    ...Object.values(st.vg.deps).filter((d) => d.status !== '예약마감').map((d) => ({ seller: vg.SELLER, product_name: d.name, depart_date: d.depart_date, trip_nights: d.trip_nights, amount: d.amount, currency: 'KRW', status: d.status, includes: st.vg.masters[d.master]?.includes || null, checked_at: d.checked_at, url: d.url, key: 'vg-' + d.product_code })),
    ...st.kyowon.deps.filter((d) => d.status !== '예약마감').map((d) => ({ seller: kw.SELLER, product_name: d.name, depart_date: d.depart_date, trip_nights: d.trip_nights, amount: d.amount, currency: 'KRW', status: d.status, includes: inclFromTitle(d.name + ' ' + (d.flight || '')), checked_at: d.checked_at, url: d.url, key: 'kw-' + d.product_code })),
    ...Object.values(st.ot.deps).filter((d) => !/마감|불가/.test(d.status || '')).map((d) => ({ seller: ot.SELLER, product_name: d.name, depart_date: d.depart_date, trip_nights: d.trip_nights, amount: d.amount, currency: 'KRW', status: d.status, includes: inclFromTitle(d.name + ' ' + (st.ot.goods[d.good_seq]?.name || '')), checked_at: d.checked_at, url: d.url, key: 'ot-' + d.product_code })),
    ...st.lotte.cards.map((c) => ({ seller: { id: 'lottetour', name: '롯데관광' }, product_name: c.name, depart_date: c.depart_date, trip_nights: c.trip_nights, amount: c.amount, currency: 'KRW', status: null, includes: inclFromTitle(c.name), checked_at: c.checked_at, url: c.url, key: 'lotte-' + c.url })),
    ...st.hana.cards.map((c) => ({ seller: { id: 'hanatour', name: '하나투어' }, product_name: c.name, depart_date: c.depart_date, trip_nights: c.trip_nights, amount: c.amount, currency: 'KRW', status: null, includes: inclFromTitle(c.name), checked_at: c.checked_at, url: c.url, key: `hana-${c.depart_date}-${c.amount}` })),
  ];
  // 상태 칸은 비었는데 상품 이름에 '판매마감'이라고 적힌 것(12-23 롯데관광 2027-02-04)은 뺀다. '마감임박'은 아직 파는 상품이라 둔다
  const offers = all.filter((o) => !soldOutName(o.product_name));
  if (offers.length < all.length) notes.push(`상품 이름이 판매마감이라 뺀 여행사 상품 ${all.length - offers.length}개`);
  // 상품명에 배 이름이 없으면 공개 상세 페이지 설명(meta description)에서 찾는다(12-19 대장 "한국 출발 30편 배 이름 비어 있음").
  // 상품 주소당 14일에 한 번, 하루 DETAIL_BUDGET(20)번까지. 하나투어 상세는 빈 껍데기라(가격·내용은 robots 금지 API) 안 본다
  st.detail = Object.fromEntries(Object.entries(st.detail || {}).filter(([, e]) => days(e.checked_at, today) <= 30));
  let dUsed = 0, dFound = 0;
  const D_BUDGET = Number(process.env.DETAIL_BUDGET || 20);
  const krFirst = [...offers].sort((x, y) => (KOREA_FROM.some(([, re]) => re.test(y.product_name)) ? 1 : 0) - (KOREA_FROM.some(([, re]) => re.test(x.product_name)) ? 1 : 0));
  for (const o of krFirst) {
    if (shipFromText(o.product_name) || !o.url || /hanatour\.com/.test(o.url)) continue;
    const key = o.url.split('#')[0];
    let e = st.detail[key];
    if ((!e || days(e.checked_at, today) > 14) && !offline && dUsed < D_BUDGET) {
      dUsed++;
      try {
        const r = await get(key, { minGapMs: 3000 });
        const desc = r.status === 200 ? [...String(r.text || '').matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]).filter((m) => /(name|property)="(og:)?description"/i.test(m)).map((m) => (m.match(/content="([^"]*)"/i) || [])[1] || '').join(' ') : '';
        e = st.detail[key] = { ship: shipFromText(desc), checked_at: today };
        if (e.ship) dFound++;
      } catch (err) { fails.push(`상세 페이지 배 이름 ${key}: ${err.message}`); }
    }
    if (e?.ship) o.ship_hint = e.ship;
  }
  if (dUsed) notes.push(`상세 페이지에서 배 이름 찾기: 오늘 ${dUsed}곳 열어 ${dFound}곳 찾음`);
  fs.writeFileSync(stateFile, JSON.stringify(st) + '\n');
  return { offers, tripItems: st.trip.items, fails, notes };
}

export const soldOutName = (s) => /(판매|예약|모객)\s*(마감|종료|완료)(?!\s*임박)|매진(?!\s*임박)/.test(String(s || ''));

function inclFromTitle(s) {
  const all = /ALL\s*포함/i.test(s);
  return all ? { flight: /항공|대한항공|아시아나/.test(s) ? true : null, hotel: null, tips: true, guide: true, tax: true, from_title_only: true, all_included_claim: true } : { flight: /항공|에어|대한항공|아시아나|핀에어|\(KE\)|& ?KE|TW\)|에티하/.test(s) ? true : /부산출|인천항 출발|부산출도착|영도/.test(s) ? false : null, hotel: /호텔|\d박 포함/.test(s) ? true : null, tips: /선상팁 포함|팁 포함/.test(s) ? true : null, guide: /인솔/.test(s) ? true : null, tax: null, from_title_only: true };
}

// ── 짝 맞추기 ──
const SKIP = new Set(['MSC', '카니발', '셀러브리티', '코스타', '노르웨이지안', '오브', '더', '시즈', '프린세스', '실버', '호', '로얄캐리비안', '로열캐리비안', '오셔니아', '홀랜드']);
export function shipKey(shipKo) {
  const w = String(shipKo || '').split(/\s+/).filter((x) => x.length >= 2 && !SKIP.has(x));
  return w[0] || null;
}
// 배 이름 표기 맞추기(2026-12-19 대장 "한글/영문, '호', MSC 접두어 차이"): 띄어쓰기·'호'·흔한 다른 표기를 한 가지로
const norm = (s) => String(s || '').replace(/\s+/g, '').replace(/내비/g, '네비').replace(/앤썸/g, '앤섬').replace(/로얄/g, '로열').replace(/쥬얼/g, '주얼').replace(/밀레니움/g, '밀레니엄').replace(/(\S)호(?=$|[#\]\)\s,/])/g, '$1');
// 영문 배 이름 낱말 → 한국 여행사 상품명에 쓰이는 한글 낱말(같은 배를 가리키는 표)
const SHIP_KO = {
  spectrum: ['스펙트럼'], ovation: ['오베이션'], quantum: ['퀀텀'], anthem: ['앤섬'], odyssey: ['오디세이'], voyager: ['보이저'], navigator: ['네비게이터'], explorer: ['익스플로러'], mariner: ['마리너'],
  serenade: ['세레나데'], radiance: ['래디언스'], brilliance: ['브릴리언스'], jewel: ['주얼'], legend: ['레전드'], icon: ['아이콘'], utopia: ['유토피아'], wonder: ['원더'], symphony: ['심포니'], oasis: ['오아시스'], harmony: ['하모니'], allure: ['얼루어'],
  bellissima: ['벨리시마'], splendida: ['스플렌디다'], grandiosa: ['그란디오사'], seaview: ['씨뷰'], seashore: ['씨쇼어'],
  magic: ['매직시티', '매직'], mediterranea: ['메디테라니아'], serena: ['세레나'], firenze: ['피렌체'], venezia: ['베네치아'],
  diamond: ['다이아몬드'], sapphire: ['사파이어'], crown: ['크라운'], emerald: ['에메랄드'], ruby: ['루비'], majestic: ['마제스틱'], royal: ['로열프린세스'],
  millennium: ['밀레니엄'], solstice: ['솔스티스'], eclipse: ['이클립스'], reflection: ['리플렉션'], edge: ['엣지'], ascent: ['어센트'], apex: ['에이펙스'], beyond: ['비욘드'],
  jade: ['제이드'], spirit: ['스피릿'], dream: ['드림'], genting: ['겐팅드림', '겐팅'], resorts: ['리조트월드'], adventure: ['어드벤처'], muse: ['뮤즈'], soleal: ['솔레알'], miracle: ['미라클'],
  westerdam: ['웨스테르담', '웨스터담'], noordam: ['누르담'], zaandam: ['잔담'], volendam: ['볼렌담'],
};
const KNOWN_KO = [...new Set(Object.values(SHIP_KO).flat().map((w) => norm(w)))].filter((w) => w.length >= 3);
const EN_SKIP = new Set(['msc', 'of', 'the', 'seas', 'celebrity', 'carnival', 'norwegian', 'costa', 'princess', 'silver', 'le', 'disney', 'adora', 'city', 'mv', 'ms']);
/** 한 일정의 배를 가리킬 수 있는 한글 낱말들 */
export function shipTokens(s) {
  const out = new Set();
  if (s.source === 'panstar') return ['팬스타크루즈미라클', '팬스타미라클']; // '미라클'만으로는 카니발 미라클과 겹친다
  const k = shipKey(s.ship); if (k && /[가-힣]/.test(k)) out.add(norm(k).length <= 2 ? norm(s.ship) : norm(k)); // '드림'·'뮤즈'처럼 짧으면 다른 배와 겹치니 전체 이름으로
  const en = String(s.ship_en || (/[A-Za-z]/.test(s.ship || '') ? s.ship : '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z]+/).filter((w) => w && !EN_SKIP.has(w));
  if (en[0] && SHIP_KO[en[0]]) for (const w of SHIP_KO[en[0]]) out.add(norm(w));
  // 'Royal Princess' 처럼 첫 낱말이 흔한 말이면 두 낱말 붙여서도
  if (en.length >= 2 && SHIP_KO[en[1]] && en[0] === 'royal') for (const w of SHIP_KO[en[1]]) out.add(norm(w));
  if (/(^|\s)(MSC\s*)?벨리시마/.test(s.ship || '')) out.add('벨리시마');
  return [...out].filter((w) => w.length >= 3);
}
/** 글(상품명·상세 설명)에서 배 이름 낱말을 찾는다. 표에 있는 이름 우선, 없으면 'OO호 탑승' */
export function shipFromText(text) {
  const t = norm(text);
  const hits = KNOWN_KO.filter((w) => t.includes(w)).sort((a, b) => b.length - a.length);
  if (hits.length) return hits[0];
  const m = String(text || '').match(/([가-힣]{3,10})\s*호\s*(?:탑승|승선|이용)/);
  return m && !LINE_WORD.test(m[1]) ? m[1] : null;
}
const LINE_OF_TITLE = [[/MSC/i, /^MSC/], [/로열|로얄/, /로열캐리비안/], [/코스타/, /코스타/], [/프린세스/, /프린세스/], [/아도라/, /아도라/i], [/셀러브리티/, /셀러브리티/], [/NCL|노르웨이지안/, /노르웨이지안|NCL/], [/디즈니/, /디즈니/], [/겐팅|드림크루즈/, /드림/], [/스타크루즈/, /스타 크루즈/]];
const KOREA_FROM = [['부산', /부산출|부산\/영도|영도출|부산 출발|\[부산/], ['인천', /인천출|인천항 출발|\[인천/], ['속초', /속초출/], ['제주', /제주출/]];

/** sailings(catalog 일정)에 offers 를 붙인다. 짝이 없는 한국 출발 상품은 여행사 단독 일정으로 돌려준다 */
export function attachOffers(sailings, offers, today) {
  const byKey = new Map();
  for (const s of sailings) { if (s.agency_only) continue; for (const k of shipTokens(s)) { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(s); } }
  const real = sailings.filter((s) => !s.agency_only);
  let matched = 0; const solo = [];
  for (const o of offers) {
    const t = norm(o.product_name + ' ' + (o.ship_hint || ''));
    const cands = [];
    const ferry = /팬스타/.test(o.product_name); // 팬스타는 이틀마다 떠서 앞뒤 날짜로 짝지으면 다른 배편에 붙는다 → 출발일·박수가 똑같을 때만, 팬스타 일정에만
    const fit = (s) => { if (ferry !== (s.source === 'panstar')) return null; if (ferry) return s.depart_date === o.depart_date && s.nights === o.trip_nights ? 0 : null; const dd = days(o.depart_date, s.depart_date), dn = (o.trip_nights ?? s.nights) - s.nights; return dd >= -1 && dd <= 2 && dn >= 0 && dn <= 3 ? Math.abs(dd) + dn : null; };
    const seenC = new Set();
    for (const [k, L] of byKey) if (t.includes(k)) for (const s of L) { const f = fit(s); if (f != null && !seenC.has(s)) { seenC.add(s); cands.push([f, s]); } }
    // 배 이름이 없는 상품명('#아도라' 등): 같은 선사 + 같은 한국 출발항 + 날짜·박수로
    if (!cands.length) {
      const lw = LINE_OF_TITLE.find(([re]) => re.test(o.product_name));
      const from = KOREA_FROM.find(([, re]) => re.test(o.product_name));
      if (lw && from) for (const s of real) if (lw[1].test(s.line || '') && String(s.embark_port || '').startsWith(from[0])) { const f = fit(s); if (f != null) cands.push([f, s]); }
    }
    cands.sort((a, b) => a[0] - b[0]);
    const best = cands.length === 1 || (cands.length > 1 && cands[0][0] < cands[1][0]) ? cands[0][1] : null;
    const row = { id: o.seller.id, name: o.seller.name, seller_type: 'travel_agency', kind: 'package', amount: o.amount, currency: 'KRW', per: '1인', price_kind: 'from', package: true, product_name: o.product_name, agency_depart_date: o.depart_date, agency_nights: o.trip_nights, includes: o.includes, status: o.status, checked_at: o.checked_at, url: o.url };
    if (best) {
      best.sellers = best.sellers || [];
      const same = best.sellers.find((x) => x.id === row.id);
      if (!same) best.sellers.push(row); else if (row.amount < same.amount) Object.assign(same, row);
      matched++;
    } else {
      const from = KOREA_FROM.find(([, re]) => re.test(o.product_name));
      // '[부산출발] 동남아 3개국'은 부산에서 비행기로 가서 싱가포르에서 타는 상품이라 한국 출발 배가 아니다(12-23)
      const flies = /동남아|지중해|알래스카|카리브|북유럽|싱가포르/.test(o.product_name);
      if (from && !flies && /크루즈/.test(o.product_name) && o.trip_nights) solo.push({ o, row, from: from[0] });
    }
  }
  // 여행사 단독(한국 출발 전세선 등): 같은 배 이름 낱말·같은 출발일·같은 박수끼리 묶는다
  const soloMap = new Map();
  for (const { o, row, from } of solo) {
    const tag = (o.product_name.match(/#([^#]*?호)(?=\s|#|$)/) || o.product_name.match(/#([^#\s]+)/) || [])[1]?.trim() || null;
    const tok = o.ship_hint || shipFromText(o.product_name);
    const full = tok && ((byKey.get(tok) || []).map((x) => x.ship).find((n) => /[가-힣]/.test(n || '')) || (byKey.get(tok) || [])[0]?.ship);
    const ship = (tag && !LINE_WORD.test(tag) ? tag : null) || full || tok || null; // '#로얄캐리비안'처럼 선사 이름뿐이면 배 이름 아님
    const id = `agency-${norm(ship || o.product_name.slice(0, 12))}-${o.depart_date}-${o.trip_nights}n`;
    if (!soloMap.has(id)) soloMap.set(id, {
      id, line: lineOfTitle(o.product_name), ship: ship ? ship.replace(/\s*호$/, '') : null, ship_en: null,
      depart_date: o.depart_date, nights: o.trip_nights, arrive_date: new Date(Date.parse(o.depart_date) + o.trip_nights * 864e5).toISOString().slice(0, 10),
      embark_port: from, disembark_port: /출도착|도착\]|부산\/영도출발/.test(o.product_name) ? from : null, ports: [], route: [from],
      region: '한국 출발', korea_departure: true, korea_ports: [from], fares: [], lowest: null, per_night: null, tip_per_day: null,
      sellers: [], checked_at: o.checked_at, source: 'agency', src_url: o.url, agency_only: true,
    });
    const s = soloMap.get(id);
    const same = s.sellers.find((x) => x.id === row.id);
    if (!same) s.sellers.push(row); else if (row.amount < same.amount) Object.assign(same, row);
  }
  const noShip = [...new Set([...soloMap.values()].filter((x) => !x.ship).map((x) => x.sellers[0]?.product_name).filter(Boolean))];
  return { matched, solo: [...soloMap.values()], noShip };
}
const LINE_WORD = /^(MSC|로얄캐리비안|로열캐리비안|코스타|프린세스|셀러브리티|NCL|노르웨이지안|카니발|아도라|팬스타|겐팅|디즈니)$/i;
function lineOfTitle(s) {
  for (const [re, l] of [[/MSC/i, 'MSC'], [/로얄|로열/, '로열캐리비안'], [/코스타/, '코스타'], [/프린세스/, '프린세스'], [/아도라/, '아도라 크루즈'], [/팬스타/, '팬스타'], [/셀러브리티/, '셀러브리티 크루즈'], [/NCL|노르웨이지안/, 'NCL'], [/카니발/, '카니발 크루즈'], [/겐팅|드림/, '리조트월드 크루즈']]) if (re.test(s)) return l;
  return null;
}

// 트립닷컴(크루즈만, 원화, 항구 이용료 포함): 같은 영문 배 이름 + 같은 출발일 + 같은 박수일 때만 붙인다
export function attachTrip(sailings, items) {
  const by = new Map();
  for (const s of sailings) {
    if (s.agency_only) continue;
    const k = trip.shipEnKey(s.ship_en || s.ship); if (!k) continue;
    by.set(`${k}|${s.depart_date}`, [...(by.get(`${k}|${s.depart_date}`) || []), s]);
  }
  let matched = 0, unmatched = 0;
  const extra = new Map();
  for (const x of items) {
    const k = trip.shipEnKey(x.ship_en);
    const L = (by.get(`${k}|${x.depart_date}`) || []).filter((s) => !x.nights || s.nights === x.nights);
    if (L.length !== 1 || !x.url) {
      unmatched++;
      // 우리 목록에 없는 한국·아시아 출발 일정은 트립닷컴 값으로 새 일정을 만든다(2026-12-19 대장 "한국 출발 일정 더")
      const near = [-1, 1].some((d) => (by.get(`${k}|${new Date(Date.parse(x.depart_date) + d * 864e5).toISOString().slice(0, 10)}`) || []).length);
      const route = String(x.product_name || '').replace(/^\d+일\s*·\s*/, '').split('·').pop().split(/\s+-\s+/).map((p) => p.replace(/\(.*?\)/g, '').trim()).filter((p) => p && !COUNTRY.test(p) && !/\s현$/.test(p));
      const emb = x.embark || route[0];
      const kr = KR_PORT.test(emb);
      if (!L.length && !near && k && x.nights && x.url && (kr || ASIA_PORT.test(emb))) {
        const id = `trip-${k}-${x.depart_date}-${x.nights}n`;
        const row = { id: trip.SELLER.id, name: trip.SELLER.name, seller_type: 'ota', kind: 'cruise_only', amount: x.amount, currency: 'KRW', per: '1인', price_kind: 'from', tax_included: true, package: false, product_name: x.product_name, checked_at: x.checked_at, url: x.url };
        if (!extra.has(id) || extra.get(id).lowest.amount > x.amount) extra.set(id, {
          id, line: LINE_KO[x.line_en] || x.line_en || null, ship: x.ship_en, ship_en: x.ship_en,
          depart_date: x.depart_date, nights: x.nights, arrive_date: new Date(Date.parse(x.depart_date) + x.nights * 864e5).toISOString().slice(0, 10),
          embark_port: emb, disembark_port: route[route.length - 1] || null, ports: route.slice(1, -1).filter((p) => p !== '해상 항해'), route: route.filter((p) => p !== '해상 항해'),
          region: kr ? '한국 출발' : JP_PORT.test(emb) ? '일본' : '동남아·아시아', korea_departure: kr, korea_ports: route.filter((p) => KR_PORT.test(p)),
          fares: [{ cabin: null, amount: x.amount, currency: 'KRW', per: '1인', occupancy: null, tax_included: true, tip_included: null, kind: 'from' }],
          lowest: { amount: x.amount, currency: 'KRW', tax_included: true, cabin: null, per: '1인' }, per_night: Math.round(x.amount / x.nights),
          tip_per_day: null, sellers: [row], checked_at: x.checked_at, source: 'tripcom', src_url: x.url,
        });
      }
      continue;
    }
    const s = L[0];
    const row = { id: trip.SELLER.id, name: trip.SELLER.name, seller_type: 'ota', kind: 'cruise_only', amount: x.amount, currency: 'KRW', per: '1인', price_kind: 'from', tax_included: true, package: false, product_name: x.product_name, checked_at: x.checked_at, url: x.url };
    s.sellers = s.sellers || [];
    const same = s.sellers.find((r) => r.id === row.id);
    if (!same) { s.sellers.push(row); matched++; } else if (row.amount < same.amount) Object.assign(same, row);
  }
  return { matched, unmatched, extra: [...extra.values()] };
}

const KR_PORT = /^(부산|인천|속초|제주|서귀포|여수|포항|동해)/;
const JP_PORT = /요코하마|도쿄|고베|오사카|후쿠오카|하카타|나가사키|가고시마|나하|오키나와|고치|시미즈|오타루|하코다테|가나자와|사카이미나토|마이즈루|아오모리|사세보|이시가키|미야코지마|기륭|나고야|히로시마|벳푸|구시로|모지/;
const ASIA_PORT = new RegExp(JP_PORT.source + '|지룽|가오슝|타이베이|홍콩|싱가포르|상하이|톈진|칭다오|샤먼|다롄|광저우|선전|포트클랑|클랑|페낭|푸껫|푸켓|램차방|방콕|호찌민|호치민|푸미|마닐라|다낭|하롱|나트랑|발리|베노아|코타키나발루|랑카위|시아누크빌|자카르타');
const COUNTRY = /^(대한민국|한국|일본|중국|대만|타이완|베트남|태국|필리핀|말레이시아|인도네시아|캄보디아|브루나이|미국|캐나다|호주|러시아|인도)$/;
const LINE_KO = { 'Adora Cruises': '아도라 크루즈', 'Azamara Cruise': '아자마라', 'CENTURY CRUISES': '센추리 크루즈', 'Explora Journeys': '익스플로라 저니', 'MSC Cruises': 'MSC', 'Royal Caribbean': '로열캐리비안', 'Royal Caribbean International': '로열캐리비안', 'Celebrity Cruises': '셀러브리티 크루즈', 'Princess Cruises': '프린세스 크루즈', 'Carnival Cruise Line': '카니발 크루즈', 'Costa Cruises': '코스타 크루즈', 'Norwegian Cruise Line': '노르웨이지안 크루즈 라인', 'Disney Cruise Line': '디즈니 크루즈', Ponant: 'PONANT', 'Silversea Cruises': '실버시', 'Dream Cruises': '드림 크루즈', 'Star Cruises': '스타 크루즈', 'Resorts World Cruises': '리조트 월드 크루즈', 'Holland America Line': '홀랜드 아메리카', Cunard: '큐나드', 'Oceania Cruises': '오세아니아 크루즈', 'Mitsui Ocean Cruises': '미쓰이 오션 크루즈', 'Swan Hellenic': '스완 헬레닉', 'Seabourn': '시본', 'Azamara': '아자마라', 'Viking': '바이킹', 'Regent Seven Seas Cruises': '리젠트 세븐 시즈' };

// 한국 출발 일정의 가는 곳(12-23 홈페이지 "일본을 고르면 팬스타가 빠짐"). 항로에 있는 항구를 쓰고, 항로가 비었으면 여행사 상품 이름에 적힌 항구만 쓴다. 적힌 것이 없으면 null
const DEST = [
  ['일본', new RegExp('(' + JP_PORT.source.replace('|기륭', '') + '|도바|미야지마|히메지|하기|기타큐슈|타마노|다마노|아부라쓰|아부라츠|아모모리|마이쓰루|시모노세키|쓰시마|대마도)')],
  ['대만', /(지룽|기륭|가오슝|타이베이|타이중|화롄)/],
  ['중국', /(상하이|상해|톈진|천진|칭다오|청도|다롄|샤먼|광저우|선전)/],
  ['홍콩', /(홍콩)/],
  ['러시아', /(블라디보스토크)/],
];
const DEST_NAME = { 상해: '상하이', 천진: '톈진', 청도: '칭다오', 기륭: '지룽', 아모모리: '아오모리', 하카타: '후쿠오카', 대마도: '쓰시마' };
export function destOf(x) {
  const none = { dest_ports: null, dest_countries: null, dest_from: null };
  const mid = [...new Set([...(x.ports || []), x.disembark_port].filter((p) => p && p !== x.embark_port))];
  const abroad = mid.filter((p) => !KR_PORT.test(p));
  const countryOf = (p) => DEST.find(([, re]) => re.test(p))?.[0] || null;
  if (abroad.length) return { dest_ports: abroad, dest_countries: [...new Set(abroad.map(countryOf).filter(Boolean))], dest_from: 'route' };
  const hits = [];
  for (const v of x.sellers || []) if (v.seller_type === 'travel_agency') for (const [c, re] of DEST) for (const m of String(v.product_name || '').matchAll(new RegExp(re.source, 'g'))) hits.push([m.index, DEST_NAME[m[0]] || m[0], c]);
  if (!hits.length) return none;
  hits.sort((a, b) => a[0] - b[0]);
  return { dest_ports: [...new Set(hits.map((h) => h[1]))], dest_countries: [...new Set(hits.map((h) => h[2]))], dest_from: 'product_name' };
}
