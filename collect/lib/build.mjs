// 모은 값 → 정보 파일(DATA_FORMAT.md schema_version 1) + 기획표(brief, 콘텐츠_기준 3장)
// 칸마다 출처(src)·확인일을 붙인다. 공식 출처가 아닌 값이 들어간 파일은 status '재확인 필요'로 낸다.
import { KOREA_PORTS, shipKo as shipName, portKo } from './names.mjs';
import { firstNumber } from '../adapters/wiki_ship.mjs';
import { SOURCE as PRINCESS } from '../adapters/princess.mjs';

const md = (d) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
const won = (f) => (f.currency === 'USD' ? '$' : f.currency === 'KRW' ? '₩' : f.currency + ' ') + f.amount.toLocaleString('en-US');
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

function srcCtt(checked) {
  return {
    id: 'ctt', name: 'CruiseTimetables — 한국 항구(부산·인천·제주·속초) 출발·기항 일정', short: 'CruiseTimetables',
    url: 'https://www.cruisetimetables.com/cruises-from-incheon-south-korea.html', checked_at: checked,
    official_kind: null, tier: 'aggregator',
    note: '일정마다 선사 공식 링크(official_url)와 날짜 페이지(src_url)를 붙였다. 가격은 사이트 표기상 선사 사이트 표본값이라 조건 칸이 비어 있다.',
  };
}
function srcDeal(d, checked) {
  return {
    id: d.id, name: `CruiseTMK(투어마케팅코리아) 시크릿 딜 — ${d.title}`, short: 'CruiseTMK', url: d.page_url,
    checked_at: checked, official_kind: null, tier: 'kr_seller', quote: d.quote,
    note: '한국 판매사 상품. cruise_line_kr_agent 로 쓰려면 partner_basis(선사 본사 페이지의 파트너 표기) 확인이 먼저다.',
  };
}
export const ICK_SOURCE = (checked) => ({ id: 'ick', name: 'MSC 공식 파트너 ICK — 이벤트 안내', short: 'MSC 공식 파트너(ICK)', url: 'https://cruisebooking.co.kr/bbs/board.php?bo_table=p1', checked_at: checked, official_kind: 'cruise_line_kr_agent', tier: 'official',
  partner_basis: { url: 'https://www.msccruises.com/int/korea/contact-us', partner: 'ICK — International Cruise Korea', operator_evidence: '사이트 하단 "COPYRIGHT ⓒICK, ALL RIGHTS RESERVED."', checked_at: '2026-12-02' } });
function srcRepo(id, all) { const x = all[id]; return x ? { id: x.id, name: x.name, short: x.short, url: x.url, checked_at: x.checked_at, official_kind: x.official_kind, quote: x.quote, ...(x.partner_basis ? { partner_basis: x.partner_basis } : {}), tier: 'official', from_file: x.from_file } : null; }
// 자동 수집 공식 출처(id → sources[] 항목)
const AUTO_SRC = { ick: (c) => ICK_SOURCE(c), princess: (c) => ({ ...PRINCESS, checked_at: c }) };
export function toSailing(s, checked) {
  const o = {
    line: s.line, ship: s.ship, depart_date: s.depart_date, arrive_date: s.arrive_date, nights: s.nights,
    embark_port: s.embark_port, disembark_port: s.disembark_port, route: s.route,
    src: s.source_id === 'tmk' ? s.id : (s.source_id === 'repo' || s.source_id === 'ick' || s.source_id === 'princess') ? s.src_id : 'ctt', src_url: s.page_url, official_url: s.official_url || null,
    quote: s.quote, quote_found: s.quote_found ?? null, checked_at: s.source_id === 'repo' ? s.checked_at : checked,
  };
  if (s.checked_by) o.checked_by = s.checked_by;
  if (s.official_kind) o.official_kind = s.official_kind;
  if (s.note) o.note = s.note;
  if (s.fare) o.fare = s.fare;
  if (s.price && !s.fare) {
    const f = { amount: s.price.amount, currency: s.price.currency, per: s.price.per ?? null, occupancy: s.price.occupancy ?? null, cabin: s.price.cabin ?? null, tax_included: s.price.tax_included ?? null, checked_at: checked, source: s.price_src || o.src };
    // 공식(또는 공식 파트너) 출처이고 조건 8칸이 다 차면 fare 로 쓴다. 원래 문구는 basis 에 남긴다
    if (s.official_kind && s.price_src !== 'ctt' && Object.values(f).every((v) => v !== null && v !== undefined)) {
      o.fare = { ...f, tip_included: s.fare_terms?.tip_included ?? null, price_kind: s.price.price_kind || null, valid_for: s.depart_date, basis: s.fare_terms?.quote || s.price.raw };
      if (s.fare_terms?.not_included?.length) o.fare.not_included = s.fare_terms.not_included;
      return o;
    }
    o.ref_price = { ...f, text: s.price.raw, conditions_complete: false, missing: Object.keys(f).filter((k) => f[k] === null || f[k] === undefined) };
    if (s.fare_terms) o.ref_price.terms = s.fare_terms;
  }
  return o;
}
export function dealFares(d, checked) {
  return d.fares.map((f) => ({
    amount: f.amount, currency: f.currency, per: f.per, occupancy: f.occupancy, cabin: f.cabin,
    tax_included: f.tax_included, tip_included: f.tip_included, checked_at: checked, source: d.id,
    price_kind: f.price_kind, valid_for: d.depart_date, quote: f.quote,
  }));
}
function dealAsSailing(d) {
  return { ...d, source_id: 'tmk', quote_found: d.quote_found, fare: null };
}
const TYPE_NO = { '①': 1, '②': 2, '③': 3, '④': 4, '⑤': 5, '⑥': 6 };
const TYPE_NAME = { 1: '새 일정·새 출발 소식', 2: '추천·골라 주기', 3: '일정 모음', 4: '가격·특가', 5: '배 한 척 소개', 6: '처음 타는 사람 질문' };
// 기획표를 kit/brief.mjs 형식으로: type 1~6, promise, promise_keys(훅이 약속한 낱말 — 본문에도 나와야 함), facts[{text,src}], end
function normBrief(o) {
  const b = o.brief; if (!b) return o;
  const type = TYPE_NO[b.type] ?? b.type;
  const promise = b.promise || b.hook || '';
  const names = new Set();
  for (const s of o.sailings || []) { names.add(s.ship); names.add(s.embark_port); }
  if (o.name_ko) names.add(o.name_ko);
  for (const p of KOREA_PORTS) names.add(p);
  for (const f of o.facts || []) if (f.value != null && !/[[]]/.test(f.text)) names.add(f.text);
  const keys = [...names].filter((n) => n && promise.includes(n)).slice(0, 3);
  const ids = new Set((o.sources || []).map((x) => x.id));
  const facts = (b.facts || []).filter((f) => f.text && ids.has(f.src));
  o.brief = { type, type_name: TYPE_NAME[type], promise, promise_keys: keys, facts, empty_slots: b.empty_slots || [], end: b.end };
  return o;
}
// 업계 용어를 쉬운 말로(kit/lint-ko.mjs JARGON 과 같은 기준)
const PLAIN = [[/항차/g, '일정'], [/기항지/g, '들르는 항구'], [/기항/g, '들름'], [/객실/g, '방'], [/하선/g, '내림'], [/승선/g, '탐']];
function plain(t) { let x = String(t); for (const [re, to] of PLAIN) x = x.replace(re, to); return x; }
// '이에요/예요' 고르기: 마지막 글자 받침 기준(숫자·영문은 읽는 소리 기준)
function ieyo(w) {
  const c = String(w).replace(/[\]\)~\s]+$/, '').slice(-1); const code = c.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? '이에요' : '예요';
  if (/[0136789]/.test(c)) return '이에요';
  if (/[lmnLMN]/.test(c)) return '이에요';
  return '예요';
}
const bare = (t) => String(t || '').replace(/[\[\]]/g, '');
// 읽는 문장용: '1.26' → '1월 26일', '후보 1' 같은 이름표는 뺀다
const sayOf = (f) => `${/^후보 \d/.test(f.label) ? '' : f.label + ' '}${bare(f.text).replace(/\b(\d{1,2})\.(\d{1,2})\b/g, '$1월 $2일')}`;
// 영상 장면 초안(kit/templates.mjs 형식). 데이터 칸에서만 글자를 가져온다. 대본 다듬기는 제작 세션이 한다.
function videoDraft(o) {
  const b = o.brief; if (!b || o.video) return o;
  const facts = o.facts || [];
  const nums = facts.filter((f) => f.value != null).slice(0, 4);
  const src0 = (b.facts[0] || {}).src;
  const keyLine = (b.promise_keys || []).join(' ');
  const hook = { use: 'hook', strip: '크루즈알리미', key: b.promise.split(',')[0].replace(/\s*—.*$/, ''), say: `${bare(b.promise.split(',')[0].replace(/\s*—.*$/, ''))}, 하나씩 볼게요.`, dur: 2.6 };
  const factScene = (ids, kicker, title) => {
    const fs = ids.map((id) => facts.find((f) => f.id === id)).filter(Boolean);
    const sents = []; for (let i = 0; i < fs.length; i += 2) {
      const a = fs[i], c = fs[i + 1];
      sents.push(c ? `${sayOf(a)}, ${sayOf(c)}${ieyo(c.text)}.` : `${sayOf(a)}${ieyo(a.text)}.`);
    }
    return { use: 'facts', ids: fs.map((f) => f.id), src: fs[0]?.src || src0, kicker, title, say: sents.join(' ') };
  };
  const scenes = [hook];
  let template = o.kind === 'ship' ? 'ship' : 'schedule';
  const t = b.type;
  if (t === 3 && o.table) {
    const r = o.table.rows;
    scenes.push({ use: 'table', from: 'table', range: [0, Math.min(6, r.length)], src: src0, kicker: bare(o.scope_note).split('(')[0].slice(0, 24), title: bare(o.title).split(' — ')[0],
      say: `가장 빠른 건 ${r[0][0].replace('.', '월 ')}일 ${bare(r[0][1])}${ieyo(r[0][1])}.${keyLine ? ` ${keyLine} 일정만 모았어요.` : ''}` });
    if (nums.length >= 2) scenes.push(factScene(nums.map((f) => f.id), '숫자로 보면', '한눈에 정리'));
  } else if (t === 4) {
    const s0 = (o.sailings || [])[0]; const f0 = (o.fares || [])[0];
    if (s0?.route?.length >= 2) scenes.push({ use: 'route', stops: s0.route, src: f0?.source || src0, kicker: `${s0.ship} · ${md(s0.depart_date)}`, title: `${s0.embark_port} 출발 [${s0.nights}박]`, ratio: 0.62,
      say: `${s0.ship}${ieyo(s0.ship) === '예요' ? '는' : '은'} ${s0.embark_port}에서 출발해요. ${s0.route.slice(1, -1).join(', ')}를 들러 ${s0.disembark_port}에 내려요.`, big: `${s0.nights}박`, big_sub: `${s0.embark_port} 출발` });
    if (f0) scenes.push({ use: 'fare', index: 0, src: f0.source, kicker: '요금', title: '요금과 조건',
      say: `1인 요금은 ${won(f0)}부터예요. ${f0.occupancy} ${f0.cabin} 기준이고 세금${f0.tip_included ? '과 선상팁' : ''}${f0.tax_included ? '이 들어 있어요' : '은 따로예요'}.` });
    if (o.included?.length || o.not_included?.length) scenes.push({ use: 'incl', src: f0?.source || src0, kicker: '요금에 들어 있는 것', title: '포함과 별도',
      say: `${(o.included || []).map((x) => x.text).join('과 ')}${o.included?.length ? '은 요금에 들어 있어요. ' : ''}${(o.not_included || [])[0] ? plain(o.not_included[0].text).split('(')[0] + '는 따로 내요.' : ''}`.trim() });
  } else if (t === 5) {
    template = 'ship';
    if (nums.length >= 3) scenes.push(factScene(nums.map((f) => f.id), o.name_ko, '숫자로 보는 배'));
    const kc = (o.korea_calls || []).filter((k) => k.embark).concat((o.korea_calls || []).filter((k) => !k.embark)).slice(0, 5);
    if (kc.length) { const k = kc[0]; scenes.push({ use: 'list', items: kc.map((x) => plain(x.text)), src: k.src, kicker: '한국에 오는 날', title: `${o.name_ko} 한국 일정`,
      say: `${o.name_ko}${ieyo(o.name_ko) === '예요' ? '는' : '은'} ${md(k.date)}${k.embark ? `에 ${k.port}에서 출발해요` : `에 ${k.port}에 들러요`}.` }); }
  } else if (t === 1 && o.itinerary?.length) {
    scenes.push({ use: 'route', src: src0, kicker: `${o.line || ''} · ${o.ship}`.replace(/^ · /, ''), title: `${o.embark_port} 출발 [${o.nights}박]`, ratio: 0.62,
      say: `${o.ship}${ieyo(o.ship) === '예요' ? '는' : '은'} ${md(o.depart_date)}에 ${o.embark_port}에서 떠나요.` });
    if (nums.length) scenes.push(factScene(facts.map((f) => f.id), '이 일정', '한눈에'));
  } else if (t === 2) {
    scenes.push(factScene(facts.slice(0, 4).map((f) => f.id), '짧게 타는 일정', bare(o.title).split(',').pop().trim()));
    const fi = (o.fares || []).reduce((m, f, i, arr) => (f.amount < arr[m].amount ? i : m), 0); const f0 = (o.fares || [])[fi];
    if (f0) scenes.push({ use: 'fare', index: fi, src: f0.source, kicker: '요금', title: '요금과 조건', say: `가장 싼 건 1인 ${won(f0)}부터예요. ${f0.occupancy} 기준이고 세금${f0.tip_included === false ? '과 선상팁' : ''}${f0.tax_included ? '이 들어 있어요' : '은 따로 내요'}.` });
  } else {
    scenes.push(factScene(facts.slice(0, 4).map((f) => f.id), bare(o.scope_note).slice(0, 24), bare(o.title)));
  }
  o.video = { template, draft: true, draft_note: '수집기가 데이터 칸으로만 만든 장면 초안. 대본은 제작 세션이 다듬는다.', scenes, headline: [bare(o.scope_note).split('(')[0].slice(0, 22), bare(o.title).split(' — ')[0]], end_line: '자세한 내용은 설명란 링크' };
  return o;
}
const base = (o) => videoDraft(normBrief({ schema_version: 1, ...o }));

/** ③ 일정 모음: 한국 출발 전부 */
export function buildKoreaDepartures({ sailings, deals, today, horizonEnd, checked, repoSources = {} }) {
  const list = sailings.filter((s) => s.korea_departure && s.depart_date >= today && s.depart_date <= horizonEnd);
  for (const d of deals) if (d.korea_departure && !list.some((s) => s.depart_date === d.depart_date && s.embark_port === d.embark_port)) list.push(dealAsSailing(d));
  list.sort((a, b) => a.depart_date.localeCompare(b.depart_date));
  const S = list.map((s) => {
    const o = toSailing(s, checked);
    const d = deals.find((x) => x.id === s.id); if (d) { delete o.ref_price; o.fare = dealFares(d, checked)[0]; }
    return o;
  });
  const y0 = today.slice(0, 4); const y1 = horizonEnd.slice(0, 4);
  const byPort = {}; for (const s of S) byPort[s.embark_port] = (byPort[s.embark_port] || 0) + 1;
  const longest = [...S].sort((a, b) => (b.nights || 0) - (a.nights || 0))[0];
  const cnt = {}; for (const x of S) cnt[x.src] = (cnt[x.src] || 0) + 1;
  const mainSrc = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || 'ctt';
  const portSrc = (p) => { const c = {}; for (const x of S.filter((y) => y.embark_port === p)) c[x.src] = (c[x.src] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]; };
  const facts = [
    { id: 'count', label: '한국 출발 일정 수', text: `${S.length}개`, value: S.length, unit: '개', src: mainSrc },
    ...Object.entries(byPort).map(([p, n], i) => ({ id: 'port-' + (i + 1), label: `${p} 출발`, text: `[${p}] ${n}개`, value: n, unit: '개', src: portSrc(p) })),
  ];
  if (S[0]) facts.push({ id: 'first', label: '가장 빠른 출발', text: `${md(S[0].depart_date)} ${S[0].ship}`, src: S[0].src });
  if (longest) facts.push({ id: 'longest', label: '가장 긴 일정', text: `${longest.nights}박 ${longest.ship}`, value: longest.nights, unit: '박', src: longest.src });
  const sources = [...(S.some((s) => s.src === 'ctt') ? [srcCtt(checked)] : []), ...deals.filter((d) => S.some((s) => s.src === d.id)).map((d) => srcDeal(d, checked)), ...[...new Set(S.map((s) => s.src))].map((id) => (AUTO_SRC[id] ? AUTO_SRC[id](checked) : srcRepo(id, repoSources))).filter(Boolean)];
  return base({
    id: `sch-korea-departures-${y0}-${y1}`, kind: 'schedule', slug: `korea-departures-${y0}-${y1}`,
    title: `${y0}~${y1.slice(2)}년 한국에서 출발하는 크루즈 ${S.length}개`,
    summary: Object.entries(byPort).map(([p, n]) => `${p} ${n}개`).join(' · ') + ` (${S[0] ? md(S[0].depart_date) : ''}~${S.length ? md(S[S.length - 1].depart_date) : ''})`,
    status: sources.every((x) => x.official_kind) ? '확인됨' : '재확인 필요', checked_at: checked, recheck_due: addDays(checked, 7),
    scope_note: `${today} 기준, ${horizonEnd}까지 한국 항구(부산·인천·제주·속초)에서 출발하는 크루즈`,
    korea_departure: true, sources, facts, sailings: S,
    table: { columns: ['출발일', '배', '타고 내리는 곳'], widths: [1.1, 1.6, 1.3], rows: S.map((s) => [md(s.depart_date), s.ship, s.embark_port === s.disembark_port ? `[${s.embark_port}] 왕복 ${s.nights}박` : `[${s.embark_port}] → ${s.disembark_port} ${s.nights}박`]) },
    brief: {
      type: '③', hook: `${y0}~${y1.slice(2)}년 한국 출발 크루즈 ${S.length}개, 날짜·항구·배 한 번에`,
      facts: facts.slice(0, 6).map((f) => ({ text: f.text, src: f.src })),
      empty_slots: S.filter((s) => !s.fare).length ? [`조건 다 찬 금액이 없는 일정 ${S.filter((s) => !s.fare).length}개 → 금액 장면 없이 일정만`] : [],
      end: '정리본: 일정 전체 표',
    },
  });
}

/** ④ 가격·특가: 이번 달 한국인 대상 특가 */
export function buildDeals({ sailings, deals, today, checked }) {
  const fares = deals.flatMap((d) => dealFares(d, checked));
  const included = []; const notIncluded = [];
  for (const d of deals) {
    for (const x of d.included || []) if (!included.some((i) => i.text === x)) included.push({ text: x, src: d.id });
    for (const x of d.not_included || []) notIncluded.push({ text: plain(x), src: d.id });
  }
  // 참고: 앞으로 120일 안 한국 출발 중 1박당 참고가가 낮은 순(조건 칸 불완전 → 영상 금액 장면에는 못 씀)
  const ref = sailings.filter((s) => s.korea_departure && s.price && s.nights && s.depart_date >= today && s.depart_date <= addDays(today, 120))
    .sort((a, b) => a.price.amount / a.nights - b.price.amount / b.nights).slice(0, 5).map((s) => toSailing(s, checked));
  const month = today.slice(0, 7);
  const d0 = deals[0];
  const facts = deals.flatMap((d) => [
    { id: d.id + '-price', label: `${d.ship} ${md(d.depart_date)} 시작가`, text: `1인 ${won(d.fares[0])}~`, value: d.fares[0]?.amount, unit: d.fares[0]?.currency, src: d.id },
    { id: d.id + '-trip', label: '일정', text: `${md(d.depart_date)} [${d.embark_port}] → ${d.disembark_port} ${d.nights}박`, src: d.id },
    { id: d.id + '-route', label: '들르는 항구', text: d.route.slice(1, -1).join('·'), src: d.id },
    ...(d.fares[0] ? [{ id: d.id + '-cond', label: '조건', text: `${d.fares[0].occupancy} ${d.fares[0].cabin}${d.fares[0].tax_included ? ', 세금' : ''}${d.fares[0].tip_included ? '·선상팁 포함' : ''}${d.refund ? ', ' + d.refund : ''}`, src: d.id }] : []),
  ]);
  return base({
    id: `sch-deals-${month}`, kind: 'schedule', slug: `deals-${month}`,
    title: d0 ? `이번 달 한국에서 예약하는 크루즈 특가 — ${d0.ship} ${d0.nights}박 1인 ${won(d0.fares[0])}부터` : '이번 달 한국인 대상 크루즈 특가',
    summary: deals.map((d) => `${d.ship} ${md(d.depart_date)} ${d.embark_port} 출발 ${d.nights}박 1인 ${won(d.fares[0])}~(${d.fares[0].tax_included ? '세금' : ''}${d.fares[0].tip_included ? '·팁' : ''} 포함)`).join(' / ') || '조건이 다 찬 특가 없음',
    status: '재확인 필요', checked_at: checked, recheck_due: addDays(checked, 3),
    scope_note: `${month} 한국 판매사 특가 목록 기준(1인·선실·기준 인원·세금 포함 여부가 적힌 것만 금액으로 씀)`,
    korea_departure: deals.some((d) => d.korea_departure),
    sources: [...deals.map((d) => srcDeal(d, checked)), ...[...new Set(ref.map((r) => r.src))].map((id) => (AUTO_SRC[id] ? AUTO_SRC[id](checked) : id === 'ctt' ? srcCtt(checked) : null)).filter(Boolean)],
    facts, fares, included, not_included: notIncluded,
    sailings: deals.map((d) => ({ ...toSailing(dealAsSailing(d), checked), fare: dealFares(d, checked)[0], conditions: d.conditions, refund: d.refund })),
    ref_prices: ref,
    brief: {
      type: '④', hook: d0 ? `${d0.embark_port}에서 타는 ${d0.nights}박 크루즈, 1인 ${won(d0.fares[0])}부터` : '',
      facts: facts.slice(0, 6).map((f) => ({ text: f.text, src: f.src })),
      empty_slots: deals.length ? [] : ['조건 다 찬 특가 0개 → 이 편 보류'],
      end: '정리본: 특가 조건(환불 규정 포함)',
    },
  });
}

/** ⑤ 배 한 척: 공식 배 파일(data/ship-*.json)이 있는 배를 먼저, 그다음 한국 출발·기항이 많은 배 */
export function pickShip({ sailings, calls, repoShips, today, horizonEnd }) {
  const score = new Map();
  const bump = (k, f) => { const v = score.get(k) || { dep: 0, calls: 0, official: 0 }; f(v); score.set(k, v); };
  for (const s of sailings) if (s.depart_date >= today && s.depart_date <= horizonEnd && (s.korea_ports?.length || s.korea_departure)) bump(s.ship, (v) => (s.korea_departure ? v.dep++ : v.calls++));
  for (const c of calls) if (c.call_date >= today && c.call_date <= horizonEnd) bump(shipName(c.ship_en), (v) => v.calls++);
  for (const x of Object.values(repoShips || {})) bump(x.j.name_ko, (v) => { v.official = 1; });
  return [...score.entries()].sort((a, b) => b[1].official - a[1].official || b[1].dep - a[1].dep || b[1].calls - a[1].calls)[0]?.[0] || null;
}
const CTT_PORT = { busan: '부산', incheon: '인천', cheju: '제주', sokcho: '속초' };
export function buildShip({ shipKo, sailings, calls = [], official, wiki, sources: repoSources = {}, today, horizonEnd, checked }) {
  const mine = sailings.filter((s) => s.ship === shipKo && s.depart_date >= today && s.depart_date <= horizonEnd)
    .sort((a, b) => a.depart_date.localeCompare(b.depart_date));
  const line = official?.j.line || mine[0]?.line || null;
  const kc = []; const seen = new Set();
  const push = (k) => { const key = k.date + k.port + k.embark; if (!seen.has(key)) { seen.add(key); kc.push(k); } };
  for (const s of mine) for (const st of s.itinerary || []) if (KOREA_PORTS.has(st.port) && st.date) {
    const embark = st === s.itinerary[0];
    const src = (s.source_id === 'repo' || s.source_id === 'ick') ? s.src_id : s.source_id === 'tmk' ? s.id : 'ctt';
    push({ text: `${md(st.date)} [${st.port}] ${embark ? '출발' : '들름'} (${s.nights ? s.nights + '박 ' : ''}${s.embark_port}→${s.disembark_port})`, date: st.date, port: st.port, embark, src, src_url: s.page_url, official_url: s.official_url || null });
  }
  for (const c of calls) if (shipName(c.ship_en) === shipKo && c.call_date >= today && c.call_date <= horizonEnd)
    push({ text: `${md(c.call_date)} [${CTT_PORT[c.port] || c.port}] 들름 (${c.cruise_name}, ${c.from_to.split(' / ').map(portKo).join('→')})`, date: c.call_date, port: CTT_PORT[c.port] || c.port, embark: false, src: 'ctt', src_url: c.day_url });
  kc.sort((a, b) => a.date.localeCompare(b.date));
  let facts = []; let sources = [];
  if (official) {
    facts = official.j.facts.filter((f) => f.value != null);
    const ids = new Set(facts.map((f) => f.src));
    sources = (official.j.sources || []).filter((x) => ids.has(x.id)).map((x) => ({ ...x, tier: 'official', from_file: official.file }));
  } else if (wiki) {
    const F = wiki.fields || {};
    const add = (id, label, k, unit, fmt) => { if (!F[k]) return; const v = firstNumber(F[k].text); if (v == null) return; facts.push({ id, label, text: fmt(v), value: v, unit, src: 'wiki', quote: F[k].quote }); };
    add('gt', '총톤수', 'gross_tonnage', '톤', (v) => `${v.toLocaleString('en-US')}톤`);
    add('len', '길이', 'length', 'm', (v) => `${v}m`);
    add('pax', '승객(2인 1실 기준)', 'passengers', '명', (v) => `${v.toLocaleString('en-US')}명`);
    sources.push({ id: 'wiki', name: `위키데이터 — ${shipKo}`, url: wiki.page_url, checked_at: checked, official_kind: null, tier: 'reference' });
  }
  const usedSrc = new Set(kc.map((k) => k.src));
  if (usedSrc.has('ctt')) sources.push(srcCtt(checked));
  for (const id of usedSrc) { const r = AUTO_SRC[id] ? AUTO_SRC[id](checked) : srcRepo(id, repoSources); if (r && !sources.some((x) => x.id === id)) sources.push(r); }
  const dep = kc.filter((k) => k.embark);
  const fv = (id) => facts.find((f) => f.id === id)?.value ?? null;
  return base({
    id: `shp-${slug(official?.j.slug || shipKo)}-${today.slice(0, 7)}`, kind: 'ship', slug: official?.j.slug || slug(shipKo),
    title: `${shipKo}, 숫자로 보고 한국에서 타는 날까지`,
    summary: `${facts.slice(0, 3).map((f) => `${f.label} ${f.text}`).join(' · ')} / 한국 출발 ${dep.length}번, 한국 기항 ${kc.length - dep.length}번 (${horizonEnd}까지)`,
    status: sources.every((x) => x.official_kind) ? '확인됨' : '재확인 필요', checked_at: checked, recheck_due: addDays(checked, 14),
    scope_note: `${today}~${horizonEnd} 일정 기준`, line, name_ko: shipKo, name_en: official?.j.name_en || null,
    gross_tonnage: fv('gt'), length_m: fv('len'), passengers: fv('pax'), crew: fv('crew'),
    sources, facts, korea_calls: kc,
    sailings: mine.filter((s) => s.korea_departure).map((s) => toSailing(s, checked)),
    brief: {
      type: '⑤', hook: `${shipKo}, ${facts[0]?.text || ''} — 한국에서 ${dep.length}번 출발`,
      facts: [...facts.slice(0, 3), ...dep.slice(0, 2)].map((f) => ({ text: f.text, src: f.src })),
      empty_slots: [...(facts.length < 3 ? ['핵심 숫자 3개 미만 → 보류'] : []), ...(dep.length ? [] : ['한국 출발 일정 없음 → 보류'])],
      end: '정리본: 이 배 한국 출발·기항 일정 전체',
    },
  });
}

/** ③ 일정 모음(항구별): 이 항구에 들르는 크루즈 전부 — 기항 목록(날짜·배·박수·출발→도착) */
export function buildPortCalls({ calls, port, today, horizonEnd, checked }) {
  const pk = CTT_PORT[port] || port;
  const seen = new Set();
  const rows = calls.filter((c) => c.port === port && c.call_date >= today && c.call_date <= horizonEnd)
    .filter((c) => { const k = c.call_date + c.ship_en + c.cruise_name; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.call_date.localeCompare(b.call_date));
  const S = rows.map((c) => {
    const [from, to] = c.from_to.split(' / ').map((x) => portKo(x.trim()));
    const nights = Number((c.cruise_name.match(/(\d+)\s*Night/i) || [])[1]) || null;
    const pm = c.price_raw.match(/\$([\d,]+)/);
    return {
      line: null, ship: shipName(c.ship_en), call_date: c.call_date, call_port: pk, nights, embark_port: from, disembark_port: to,
      cruise_name: c.cruise_name, src: 'ctt', src_url: c.day_url, checked_at: c.checked_at || checked, ...(c.checked_by ? { checked_by: c.checked_by } : {}),
      ...(pm ? { ref_price: { amount: Number(pm[1].replace(/,/g, '')), currency: 'USD', text: c.price_raw, conditions_complete: false } } : {}),
      // ③ 검사용 별칭(날짜·항구·배·기간): 이 묶음의 날짜는 '그 항구에 들르는 날'
      depart_date: c.call_date,
    };
  });
  const ships = [...new Set(S.map((s) => s.ship))];
  const byShip = Object.fromEntries(ships.map((x) => [x, S.filter((s) => s.ship === x).length]));
  const top = Object.entries(byShip).sort((a, b) => b[1] - a[1])[0];
  const months = {}; for (const s of S) { const m = Number(s.call_date.slice(5, 7)); months[m] = (months[m] || 0) + 1; }
  const peak = Object.entries(months).sort((a, b) => b[1] - a[1])[0];
  const y = S[0]?.call_date.slice(0, 4);
  const facts = [
    { id: 'count', label: `${pk}에 들르는 크루즈`, text: `${S.length}편`, value: S.length, unit: '편', src: 'ctt' },
    { id: 'ships', label: '배 종류', text: `${ships.length}척`, value: ships.length, unit: '척', src: 'ctt' },
    ...(top ? [{ id: 'top', label: '가장 자주 오는 배', text: `${top[0]} ${top[1]}번`, value: top[1], unit: '번', src: 'ctt' }] : []),
    ...(peak ? [{ id: 'peak', label: '가장 많은 달', text: `${peak[0]}월 ${peak[1]}편`, value: peak[1], unit: '편', src: 'ctt' }] : []),
  ];
  return base({
    id: `sch-calls-${port}-${today.slice(0, 7)}`, kind: 'schedule', slug: `calls-${port}`,
    title: `${pk}에 들르는 크루즈 ${S.length}편 — 날짜·배·일정`,
    summary: `${S[0] ? md(S[0].call_date) : ''}~${S.length ? md(S[S.length - 1].call_date) : ''}, 배 ${ships.length}척${top ? `, 가장 자주 오는 배 ${top[0]}(${top[1]}번)` : ''}`,
    status: '재확인 필요', checked_at: checked, recheck_due: addDays(checked, 7),
    scope_note: `${today}~${horizonEnd} ${pk} 기항 일정(배가 ${pk}에 머무는 날 기준)`, korea_departure: false,
    sources: [srcCtt(checked)], facts, sailings: S,
    table: { columns: [`${pk} 들르는 날`, '배', '출발 → 도착'], widths: [1.1, 1.6, 1.4], rows: S.map((s) => [md(s.call_date), s.ship, `${s.embark_port} → ${s.disembark_port}${s.nights ? ' ' + s.nights + '박' : ''}`]) },
    brief: {
      type: '③', hook: `${y}년 ${pk}에 들르는 크루즈 ${S.length}편, 어떤 배가 언제`,
      facts: facts.map((f) => ({ text: f.text, src: f.src })),
      empty_slots: ['금액: 사이트 참고가뿐(조건 칸 빔) → 금액 장면 없이'],
      end: '정리본: 날짜별 전체 표',
    },
  });
}

/** ① 새 일정 한 건 */
export function buildNewSailing({ s, deal, checked }) {
  const o = toSailing(s, checked);
  const fares = deal ? dealFares(deal, checked) : [];
  if (deal) { delete o.ref_price; o.fare = fares[0]; }
  return base({
    id: `sch-${s.id}`, kind: 'schedule', slug: s.id, title: `${md(s.depart_date)} ${s.embark_port}에서 타는 ${s.ship} ${s.nights}박`,
    summary: `${s.route.join('→')}`, status: '재확인 필요', checked_at: checked, recheck_due: addDays(checked, 7),
    scope_note: `${s.line || ''} ${s.ship} ${s.depart_date} 출발편`.trim(),
    line: s.line, ship: s.ship, depart_date: s.depart_date, return_date: s.arrive_date, nights: s.nights,
    embark_port: s.embark_port, disembark_port: s.disembark_port, korea_departure: s.korea_departure,
    itinerary: (s.itinerary || []).map((x) => ({ ...x, src: o.src })), sailings: [o], fares,
    sources: deal ? [srcDeal(deal, checked), srcCtt(checked)] : [srcCtt(checked)],
    facts: [
      { id: 'date', label: '출발', text: `${md(s.depart_date)} [${s.embark_port}]`, src: o.src },
      { id: 'nights', label: '기간', text: `${s.nights}박`, value: s.nights, unit: '박', src: o.src },
      { id: 'route', label: '들르는 항구', text: s.route.slice(1, -1).join('·'), src: o.src },
      ...(fares[0] ? [{ id: 'fare', label: '시작가', text: `1인 ${won(fares[0])}~`, value: fares[0].amount, unit: fares[0].currency, src: fares[0].source }] : []),
    ],
    brief: {
      type: '①', hook: `${s.embark_port}에서 타는 ${s.ship} ${s.nights}박, ${md(s.depart_date)} 출발`,
      facts: [{ text: `${s.ship} ${md(s.depart_date)} ${s.embark_port} 출발`, src: o.src }, { text: `${s.nights}박`, src: o.src }, { text: s.route.join('→'), src: o.src }],
      empty_slots: fares[0] ? [] : ['조건 다 찬 시작 금액·예약 여는 날 없음 → ① 필수 칸 빔(보류, 공식 페이지 확인 필요)'],
      end: '정리본: 날짜별 일정',
    },
  });
}

/** ② 추천: 앞으로 90일 안 한국 출발, 짧은 일정 순 3개 */
export function buildPicks({ sailings, deals, today, checked, repoSources = {} }) {
  const end = addDays(today, 90);
  const cand = sailings.filter((s) => s.korea_departure && s.depart_date >= today && s.depart_date <= end && s.nights)
    .sort((a, b) => a.nights - b.nights || a.depart_date.localeCompare(b.depart_date));
  const picks = cand.slice(0, 3).map((s) => {
    const d = deals.find((x) => x.depart_date === s.depart_date && x.embark_port === s.embark_port);
    const o = toSailing(s, checked); if (d) { delete o.ref_price; o.fare = dealFares(d, checked)[0]; }
    o.fits = s.nights <= 4 ? '처음 타 보는 분·짧은 휴가' : s.nights <= 7 ? '일주일 휴가' : '길게 다녀올 분';
    return o;
  });
  return base({
    id: `sch-picks-${today.slice(0, 7)}`, kind: 'schedule', slug: `picks-${today.slice(0, 7)}`,
    title: `앞으로 3달, 한국에서 짧게 타는 크루즈 ${picks.length}개`, summary: picks.map((p) => `${md(p.depart_date)} ${p.embark_port} ${p.ship} ${p.nights}박`).join(' / '),
    status: '재확인 필요', checked_at: checked, recheck_due: addDays(checked, 7),
    scope_note: `${today}~${end} 한국 항구 출발`, korea_departure: true,
    pick_rule: '앞으로 90일 안에 한국 항구에서 출발하는 일정 중 박수가 짧은 순',
    picks, sailings: picks, fares: picks.map((p) => p.fare).filter(Boolean), sources: [...new Set(picks.flatMap((p) => [p.src, p.fare?.source]).filter(Boolean))].map((id) => (AUTO_SRC[id] ? AUTO_SRC[id](checked) : id === 'ctt' ? srcCtt(checked) : deals.find((d) => d.id === id) ? srcDeal(deals.find((d) => d.id === id), checked) : srcRepo(id, repoSources))).filter(Boolean),
    facts: picks.map((p, i) => ({ id: 'p' + (i + 1), label: `후보 ${i + 1}`, text: `${md(p.depart_date)} [${p.embark_port}] ${p.ship} ${p.nights}박${p.fare ? ` 1인 ${won(p.fare)}부터` : ''}`, ...(p.fare ? { value: p.fare.amount, unit: p.fare.currency } : {}), src: p.fare?.source || p.src })),
    brief: {
      type: '②', hook: `앞으로 3달 한국에서 타는 짧은 크루즈 ${picks.length}개`,
      facts: picks.map((p) => ({ text: `${md(p.depart_date)} ${p.embark_port} ${p.ship} ${p.nights}박${p.fare ? ` 1인 ${won(p.fare)}부터` : ''}`, src: p.fare?.source || p.src })),
      empty_slots: picks.filter((p) => !p.fare).length ? [`조건 다 찬 금액 없는 후보 ${picks.filter((p) => !p.fare).length}개 → ② 필수(금액) 빔, 보류`] : [],
      end: '정리본: 후보 일정',
    },
  });
}
