// 팬스타크루즈 공식 공개 화면(panstarcruise.com) — 부산 출발 원나잇·대한해협 면세크루즈·오사카 왕복.
// 켜고 끄는 값: collect/sources.json 의 "panstar" auto. false 로 바꾸면 접속도 안 하고, 모아 둔 팬스타 일정도 목록에서 빠진다.
// 대표 결정 2026-12-23. 팬스타가 그만하라고 하면 바로 끈다. 글·사진은 저장하지 않고 날짜·시간·요금·붙는 돈만 남긴다.
// 하루 한 번, 요청 사이 3초 이상, 로그인·예약 화면은 열지 않는다. 막히면 우회하지 않고 멈춘다(catalog 의 _blocked.json).
// 조사(2026-12-23):
// - robots.txt: www = "User-agent: * / Allow:/", 요금표 주소(API)는 robots 없음.
// - 요금표·공지: 공개 화면이 부르는 GET 주소. 날짜: 첫 화면의 예약 달력이 자기 주소로 보내는 POST(서버 동작 fetchScheduleList).
//   서버 동작 번호는 사이트가 새로 올라갈 때 바뀐다 → 마지막 번호로 부르고, 안 통하면 첫 화면이 싣는 스크립트에서 다시 찾는다.
import { get } from '../lib/http.mjs';
import { Blocked, blockedWhy } from './rccl.mjs';

const WWW = 'https://www.panstarcruise.com';
const API = 'https://neohelios-cruise-prod-fee4gehyc4hzaqfz.koreacentral-01.azurewebsites.net/cruise-web';
const GAP = 3000;
const SHIP = 240, PUS = 1777, OSA = 1693; // 팬스타 미라클(PSMC), 부산, 오사카
export const ROUTES = {
  ONC: { route: 2, name: '부산 원나잇 크루즈', page: WWW + '/product/one-night/info', fare: ['BUSAN_ONE_NIGHT', /원나잇\s*요금/] },
  KSC: { route: 3, name: '대한해협 면세크루즈', page: WWW + '/product/one-night/info', fare: ['BUSAN_ONE_NIGHT', /대한해협\s*요금/] },
  BOC: { route: 1, name: '부산-오사카 왕복 크루즈', page: WWW + '/product/osaka/info', fare: ['OSAKA_CRUISE', /왕복\s*요금/] },
};
// 정기 점검(공지 2026-12-08). 달력에서도 빠져 있지만 한 번 더 거른다. 새 공지가 뜨면 docksFrom 이 읽어 더한다
export const DOCKS = [['2027-02-11', '2027-03-02']];
// 오사카 상품 안내 화면의 고정 금액(2026-12-23 확인). 유류할증료는 달마다 바뀔 수 있어 공지에서 읽는다
const OSAKA_FEES = [{ name: '부산 터미널 이용료·관광진흥금', amount: 7000, currency: 'KRW' }, { name: '오사카 터미널 이용료', amount: 700, currency: 'JPY' }, { name: '일본 출국세', amount: 3000, currency: 'JPY' }];

const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const pad = (n) => String(n).padStart(2, '0');

async function ask(url, opts = {}) {
  let r;
  try { r = await get(url, { minGapMs: GAP, noRetry429: true, tries: 1, ...opts }); }
  catch (e) { if (/robots\.txt/.test(e.message)) throw new Blocked('robots.txt 가 금지함', url); throw e; }
  const why = blockedWhy(r.status, r.text, /"code":\s*1\b/.test(r.text) || /fetchScheduleList|_next\/static/.test(r.text));
  if (why) throw new Blocked(why, url);
  return r;
}

/** 서버 동작 응답 → 일정 줄 배열. 모양이 다르면 null */
export function parseSchedule(text) {
  const l = String(text).split('\n').find((x) => x.startsWith('1:{')); if (!l) return null;
  let d; try { d = JSON.parse(l.slice(2)); } catch { return null; }
  if (d.code !== 1 || !Array.isArray(d.data)) return null;
  return d.data.map((x) => ({ route: x.route?.code, ship: x.transporter?.code, from: x.departurePort?.code, to: x.arrivalPort?.code, etd: x.departureSchedule?.etd, eta: x.arrivalSchedule?.eta, closed: x.isClosed !== false }));
}

/** 요금표 HTML → [{cabin, amount, occupancy}]. 칸 수가 안 맞거나 값이 이상하면 null(지난 요금을 쓴다) */
export function parseFares(html, rowRe) {
  for (const t of String(html).match(/<table[\s\S]*?<\/table>/g) || [String(html)]) {
    const rows = (t.match(/<tr[\s\S]*?<\/tr>/g) || []).map((r) => [...r.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((m) => strip(m[1])));
    const head = rows.find((r) => /객실\s*타입/.test(r[0] || '')); const price = rows.find((r) => rowRe.test(r[0] || '')); const cap = rows.find((r) => /적정\s*인원/.test(r[0] || ''));
    if (!head || !price || !cap || head.length < 4 || head.length !== price.length || head.length !== cap.length) continue;
    const out = head.slice(1).map((h, i) => ({ cabin: h.replace(/[A-Z][A-Z ]+$/, '').trim(), amount: /\/\s*인/.test(price[i + 1]) ? Number((price[i + 1].match(/([\d,]+)\s*\/\s*인/) || [])[1]?.replace(/,/g, '')) : NaN, occupancy: Number((cap[i + 1].match(/(\d+)\s*명/) || [])[1]) }));
    if (out.every((f) => /[가-힣]/.test(f.cabin) && f.amount >= 50000 && f.amount <= 5000000 && f.occupancy >= 1 && f.occupancy <= 10)) return out;
  }
  return null;
}

/** 공지 목록 → 오사카 유류할증료 [{from, krw, jpy}] (적용일 순) */
export function fuelFrom(notices) {
  const out = [];
  for (const n of notices) {
    if (!/오사카/.test(n.titleKo || '') || !/유류할증료/.test(n.titleKo)) continue;
    const t = strip(n.contentKo); const last = (re, u) => { const m = t.match(re); const v = m && [...m[1].matchAll(new RegExp('([\\d,]+)\\s*' + u, 'g'))].pop(); return v ? Number(v[1].replace(/,/g, '')) : null; };
    const krw = last(/부산\s*→\s*오사카\s*:\s*([^■※-]*)/, '원'), jpy = last(/오사카\s*→\s*부산\s*:\s*([^■※-]*)/, '엔');
    const d = t.match(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(?:출항|부터|이후)/);
    if (krw && jpy && d) out.push({ from: `${d[1]}-${pad(d[2])}-${pad(d[3])}`, krw, jpy });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}
/** 공지 목록 → 미라클호 정기 점검 기간 */
export function docksFrom(notices) {
  const out = [];
  for (const n of notices) {
    if (!/미라클/.test(n.titleKo || '') || !/도크|점검/.test(n.titleKo)) continue;
    const m = strip(n.contentKo).match(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일[^~]{0,8}~\s*(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일/);
    if (m) out.push([`${m[1]}-${pad(m[2])}-${pad(m[3])}`, `${m[4] || m[1]}-${pad(m[5])}-${pad(m[6])}`]);
  }
  return out;
}

/** 달력 네 묶음 → 부산 출발 일정(마감·점검 기간은 뺀다). 오사카는 다음 날 오사카에서 돌아오는 배가 있을 때만 왕복 2박 */
export function buildTrips(cal, docks = DOCKS) {
  const trips = []; const dropped = { closed: 0, dock: 0, no_return: 0, odd: 0 };
  const inDock = (d) => docks.some(([a, b]) => d >= a && d <= b);
  const back = new Map((cal.OSA || []).filter((x) => x.route === 'BOC' && x.ship === 'PSMC' && x.from === 'OSA' && x.to === 'PUS').map((x) => [x.etd?.slice(0, 10), x]));
  for (const [code, L] of [['ONC', cal.ONC], ['KSC', cal.KSC], ['BOC', cal.BOC]]) for (const x of L || []) {
    if (x.route !== code || x.ship !== 'PSMC' || x.from !== 'PUS' || x.to !== (code === 'BOC' ? 'OSA' : 'PUS') || !/^\d{4}-\d\d-\d\dT\d\d:\d\d.*\+09:00$/.test(x.etd || '') || !/^\d{4}-\d\d-\d\dT\d\d:\d\d.*\+09:00$/.test(x.eta || '')) { dropped.odd++; continue; }
    const depart = x.etd.slice(0, 10);
    if (x.closed) { dropped.closed++; continue; }
    if (inDock(depart)) { dropped.dock++; continue; }
    if (x.eta.slice(0, 10) !== plus(depart, 1)) { dropped.odd++; continue; }
    const t = { code, depart_date: depart, nights: 1, arrive_date: plus(depart, 1), depart_time: x.etd.slice(11, 16), arrive_time: x.eta.slice(11, 16) };
    if (code === 'BOC') {
      const r = back.get(plus(depart, 1));
      if (!r || r.closed || inDock(r.etd.slice(0, 10)) || r.eta?.slice(0, 10) !== plus(depart, 2)) { dropped.no_return++; continue; }
      Object.assign(t, { nights: 2, arrive_date: plus(depart, 2), arrive_time: r.eta.slice(11, 16), call: { port: '오사카', arrive: x.eta.slice(11, 16), depart: r.etd.slice(11, 16) } });
    }
    trips.push(t);
  }
  return { trips, dropped };
}

/** 상태(state) → catalog 의 norm() 이 받는 일정 */
export function toSailings(st) {
  return (st?.trips || []).map((t) => {
    const R = ROUTES[t.code]; const osaka = t.code === 'BOC';
    const fuel = osaka ? (st.fuel || []).filter((f) => f.from <= t.depart_date).pop() : null;
    return {
      id: `panstar-${t.code.toLowerCase()}-${t.depart_date}`, line: '팬스타', ship: '팬스타 미라클', ship_en: 'PanStar Miracle', seller_name: '팬스타크루즈',
      depart_date: t.depart_date, arrive_date: t.arrive_date, nights: t.nights, embark_port: '부산', disembark_port: '부산',
      route: osaka ? ['부산', '오사카', '부산'] : ['부산', '부산'], korea_departure: true, korea_ports: ['부산'],
      fares: (st.fares?.[t.code] || []).map((f) => ({ cabin: f.cabin, amount: f.amount, currency: 'KRW', per: '1인', occupancy: `${f.occupancy}인 1실`, tax_included: false, tip_included: null, price_kind: 'from' })),
      sea_days: 0, fetched_at: st.fetched_at, official_url: R.page,
      extra: {
        product_name: R.name, depart_time: t.depart_time, arrive_time: t.arrive_time, ...(t.call ? { call: t.call } : {}),
        extra_fees: osaka
          ? { text: '터미널 이용료·유류할증료·세금 별도', items: [...(fuel ? [{ name: '유류할증료(부산 출발)', amount: fuel.krw, currency: 'KRW' }, { name: '유류할증료(오사카 출발)', amount: fuel.jpy, currency: 'JPY' }] : []), ...OSAKA_FEES] }
          : { text: '터미널 이용료·세금 별도', items: [] },
      },
    };
  });
}

/** 이 날짜·박수에 공식 달력상 배가 있는가. 달력이 다루는 기간 밖이면 null(모름) */
export function officialHas(st, date, nights) {
  const L = (st?.trips || []).filter((t) => t.nights === nights).map((t) => t.depart_date).sort();
  if (!L.length || date < L[0] || date > L[L.length - 1]) return null;
  return L.includes(date);
}

const call = (action, route, from, to, today) => ask(WWW + '/', {
  method: 'POST', contentType: 'text/plain;charset=UTF-8', accept: 'text/x-component', headers: { 'next-action': action },
  body: JSON.stringify([{ transporterId: SHIP, routeId: route, departureTransportNodeId: from, arrivalTransportNodeId: to, startDate: `${today}T00:00:00+09:00` }, 'ko']),
});

async function findAction() {
  const home = await ask(WWW + '/');
  const js = [...new Set(String(home.text).match(/\/_next\/static\/chunks\/[^"'\\]+\.js/g) || [])].slice(0, 45);
  for (const p of js) {
    const r = await ask(WWW + p, { accept: '*/*' });
    const m = String(r.text).match(/createServerReference\)\("([0-9a-f]{40,44})"[^)]*"fetchScheduleList"\)/); if (m) return m[1];
  }
  throw new Error('첫 화면 스크립트에서 달력 동작 번호를 못 찾음');
}

/** 하루 한 번(state.tried 가 오늘이면 접속 안 함). 반환 state: 실패하면 지난 결과를 그대로 두고 errors 만 남긴다 */
export async function run({ state = {}, today }) {
  if (state.tried === today) return { state, skipped: true, errors: [], notes: [] };
  const st = { ...state, tried: today }; const errors = []; const notes = [];
  try {
    const cal = {};
    const plan = [['ONC', 2, PUS, PUS], ['KSC', 3, PUS, PUS], ['BOC', 1, PUS, OSA], ['OSA', 1, OSA, PUS]];
    let found = false;
    for (const [k, route, from, to] of plan) {
      let L = null;
      if (st.action) try { L = parseSchedule((await call(st.action, route, from, to, today)).text); } catch (e) { if (e.blocked || found) throw e; }
      if (!L && !found) { st.action = await findAction(); found = true; notes.push('팬스타: 달력 동작 번호를 새로 찾음'); L = parseSchedule((await call(st.action, route, from, to, today)).text); }
      if (!L) throw new Error(`${k} 달력을 못 읽음`);
      cal[k] = L;
    }
    const fj = JSON.parse((await ask(API + '/fare-info?brand=panstar&language=ko', { accept: 'application/json' })).text);
    const fares = {};
    for (const [code, R] of Object.entries(ROUTES)) {
      for (const f of fj.data?.[R.fare[0]]?.languageData?.ko?.fares || []) { const v = parseFares(f.editorContent, R.fare[1]); if (v) { fares[code] = v; break; } }
      if (!fares[code]) { errors.push(`${R.name} 요금표를 못 읽음 — 지난 요금 유지`); fares[code] = st.fares?.[code] || []; }
    }
    let notices = [];
    try { notices = JSON.parse((await ask(API + '/notice?isExposed=true&language=ko&page=1&limit=30&brand=panstar', { accept: 'application/json' })).text).data?.notices || []; }
    catch (e) { if (e.blocked) throw e; errors.push('공지: ' + e.message + ' — 지난 유류할증료 유지'); }
    const fuel = fuelFrom(notices);
    const seenN = st.last_notice || 0;
    // 새로 올라온 미라클호 결항 공지는 사람이 달력과 맞춰 보게 한 번 알린다(쓰시마링크호 공지는 우리 일정이 아니다)
    for (const n of notices) if (seenN && n.id > seenN && /결항|취소|휴항/.test(n.titleKo || '') && !/쓰시마링크|대마도/.test(n.titleKo)) errors.push(`새 결항 공지 ${n.id} — 달력에서 빠졌는지 확인 필요`);
    const now = docksFrom(notices).filter((d) => d[1] >= today); // 새 공지로 기간이 바뀌면 바뀐 것만 쓴다
    const docks = now.length ? now : st.docks?.length ? st.docks : DOCKS;
    const { trips, dropped } = buildTrips(cal, docks);
    if (!trips.length) throw new Error('읽은 일정이 0개');
    if (dropped.odd) errors.push(`모양이 다른 달력 줄 ${dropped.odd}개를 뺌`);
    Object.assign(st, { fetched_at: new Date().toISOString(), trips, fares, docks, fuel: fuel.length ? fuel : st.fuel || [], last_notice: Math.max(seenN, ...notices.map((n) => n.id || 0)) });
    const c = (k) => trips.filter((t) => t.code === k).length;
    notes.push(`팬스타: 원나잇 ${c('ONC')}, 면세 ${c('KSC')}, 오사카 왕복 ${c('BOC')} (뺀 것: 마감 ${dropped.closed}, 점검 ${dropped.dock}, 돌아오는 배 없음 ${dropped.no_return})`);
  } catch (e) {
    if (e.blocked) return { state: st, blocked: { why: e.why, url: e.url }, errors, notes };
    errors.push(e.message + ' — 지난 일정 유지');
  }
  return { state: st, errors, notes };
}
