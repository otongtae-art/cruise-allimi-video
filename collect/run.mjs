#!/usr/bin/env node
// 크루즈 정보 자동 수집 — 하루 1번. 찾기(출처별 수집) → 비교(새 일정·가격 변동) → 정보 파일 → 콘텐츠 기준 검사
// 실행: node collect/run.mjs            (전부)
//       node collect/run.mjs --max-pages 50   (날짜 페이지 최대 수 — 시험용)
//       node collect/run.mjs --offline        (받지 않고 지난 상태로 정보 파일만 다시 만듦)
// 폴더: COLLECT_STATE(기본 collect/state) = 지난 상태·캐시, COLLECT_OUT(기본 collect/out) = 결과.
// 이 PC 전용 경로를 쓰지 않는다. 비밀값은 환경변수(DATA_GO_KR_KEY)로만 받고 출력하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { log as httpLog } from './lib/http.mjs';
import { oneLine, today as kToday } from './lib/html.mjs';
import { missing } from './lib/names.mjs';
import { check } from './lib/check.mjs';
import * as B from './lib/build.mjs';
import * as ctt from './adapters/ctt.mjs';
import * as tmk from './adapters/tmk.mjs';
import * as newsA from './adapters/news.mjs';
import * as busan from './adapters/busan_api.mjs';
import { shipFacts } from './adapters/wiki_ship.mjs';
import * as repo from './adapters/repo_data.mjs';
import * as ick from './adapters/ick.mjs';
import { scrub, restricted } from './lib/scrub.mjs';
import * as princess from './adapters/princess.mjs';
import * as carnival from './adapters/carnival.mjs';
import * as koreaInfo from './adapters/korea_info.mjs';
import { buildRecs, recsMarkdown } from './lib/recs.mjs';
import * as hist from './lib/history.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OFFLINE = args.includes('--offline');
const STATE = path.resolve(process.env.COLLECT_STATE || path.join(HERE, 'state'));
// 가격 기록(append-only, 저장소 data/price-history). 클라우드에선 main 에 커밋
const HIST = path.resolve(process.env.COLLECT_HISTORY || path.join(HERE, '..', 'data', 'price-history'));
const OUT = path.resolve(process.env.COLLECT_OUT || path.join(HERE, 'out'));
const TODAY = arg('--today', kToday());
const HORIZON = arg('--horizon', `${Number(TODAY.slice(0, 4)) + 1}-12-31`); // 올해+내년 끝까지
const MAX_PAGES = Number(arg('--max-pages', process.env.COLLECT_MAX_PAGES || 600));
const REG = JSON.parse(fs.readFileSync(path.join(HERE, 'sources.json'), 'utf8'));
const on = (id) => REG.sources.find((s) => s.id === id)?.auto === true;

const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(STATE, f), 'utf8')); } catch { return d; } };
// 공개로 나가는 실행(클라우드)에서는 인용 금지 출처의 원문 인용을 지우고 쓴다(lib/scrub.mjs)
const PUBLIC = process.env.COLLECT_PUBLIC === '1';
// 판매사 상품명(원문)은 공개 실행에서 쓰지 않고 우리가 만든 이름으로
const dealName = (d) => (PUBLIC && restricted(d) ? `${d.ship} ${d.depart_date} ${d.embark_port} 출발 ${d.nights}박` : d.title);
const wr = (dir, f, v) => { if (PUBLIC && typeof v !== 'string') v = scrub(v); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, f), typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n'); };
const rawDir = process.env.COLLECT_RAW ? path.resolve(process.env.COLLECT_RAW, TODAY) : null; // 원문 보관(클라우드에선 실행 산출물로)

// 상태 파일: sailings.json·deals.json = 어제 본 목록(비교 기준), auto-*.json = 마지막으로 자동 수집에 성공한 결과
const prev = { sailings: rd('sailings.json', null), deals: rd('deals.json', []), news: rd('news-seen.json', []) };
const errors = []; const notes = [];
let autoSailings = rd('auto-sailings.json', []); let ickSailings = rd('auto-ick.json', []).map(ick.normalize); let princessSailings = rd('auto-princess.json', []).map(princess.renameStored); let kInfo = rd('korea-info.json', null); let carnivalSailings = rd('auto-carnival.json', []).map(carnival.renameStored); let autoDeals = rd('auto-deals.json', []); let calls = rd('calls.json', []); let news = [];

console.log(`[수집] ${TODAY} 시작 — 지평선 ${HORIZON}, 날짜 페이지 최대 ${MAX_PAGES}${OFFLINE ? ', 오프라인' : ''}`);
if (!OFFLINE) {
  if (on('ctt')) {
    const r = await ctt.run({ cache: rd('ctt-cache.json', {}), horizonEnd: HORIZON, maxPages: MAX_PAGES, today: TODAY, rawDir });
    errors.push(...r.errors.map((e) => 'ctt ' + e));
    // 막혔거나 0건이면 지난 결과를 그대로 둔다(막힘이 '일정 사라짐'으로 보이지 않게)
    if (r.sailings.length) { autoSailings = r.sailings; calls = r.calls; wr(STATE, 'auto-sailings.json', autoSailings); } else notes.push('CruiseTimetables 에서 받은 일정 0 — 지난 결과를 그대로 둠');
    wr(STATE, 'ctt-cache.json', r.cache);
    console.log(`[ctt] 날짜 페이지 새로 받음 ${r.fetched}, 남은 것 ${r.pending}, 일정 ${r.sailings.length}`);
    if (r.pending) notes.push(`CruiseTimetables 날짜 페이지 ${r.pending}장은 다음 실행에서 받음(하루 최대 ${MAX_PAGES}장)`);
  }
  if (on('tmk')) {
    try { const r = await tmk.run({ rawDir }); errors.push(...r.errors.map((e) => 'tmk ' + e)); if (r.deals.length || !r.errors.length) { autoDeals = r.deals; wr(STATE, 'auto-deals.json', autoDeals); } console.log(`[tmk] 특가 ${r.deals.length}`); }
    catch (e) { errors.push('tmk ' + e.message); }
  }
  if (on('ick')) {
    try { const r = await ick.run({ rawDir }); errors.push(...r.errors.map((e) => 'ick ' + e)); if (r.sailings.length) { ickSailings = r.sailings; wr(STATE, 'auto-ick.json', ickSailings); } console.log(`[ick] 글 ${r.posts}, 일정 ${r.sailings.length}`); }
    catch (e) { errors.push('ick ' + e.message); }
  }
  if (on('princess')) {
    try {
      // 기록 중인 Princess 일정은 목록에서 빠져도 다시 본다(파일 이름: princess-<항차>-<출항일>.jsonl)
      const watch = (fs.existsSync(HIST) ? fs.readdirSync(HIST) : []).map((f) => f.match(/^princess-([a-z0-9]+)-(\d{4}-\d{2}-\d{2})\.jsonl$/)).filter((m) => m && m[2] >= TODAY).map((m) => ({ code: m[1].toUpperCase(), region: princessSailings.find((x) => x.voyage_code === m[1].toUpperCase())?.region }));
      // 추천 후보 창(대장 2026-12-09): 앞으로 3~12개월. 사이트맵 목록에서 날마다 정해진 수(PRINCESS_MAX_PAGES)만 연다
      const addD = (n) => new Date(Date.parse(TODAY) + n * 864e5).toISOString().slice(0, 10);
      const catalog = rd('princess-catalog.json', {});
      const r = await princess.run({ today: TODAY, horizonEnd: HORIZON, windowFrom: addD(90), windowTo: addD(365), catalog, watch });
      if (r.catalog) wr(STATE, 'princess-catalog.json', r.catalog);
      if (r.skipped) notes.push('Princess: ' + r.skipped);
      errors.push(...r.errors.map((e) => 'princess ' + e));
      if (r.blocked) notes.push('Princess 가 차단·봇 확인을 보여 이번 실행에서 뺌(우회 안 함). 지난 결과를 그대로 둠');
      // 오늘 본 것으로 바꾸고, 오늘 못 본 지난 일정은 21일 안에 본 것만 남긴다(출항 지난 것은 뺌)
      const seenToday = new Set(r.sailings.map((x) => x.id));
      const keep = princessSailings.filter((x) => !seenToday.has(x.id) && x.depart_date >= TODAY && (Date.parse(TODAY) - Date.parse(String(x.fetched_at).slice(0, 10))) / 864e5 <= 21);
      princessSailings = [...r.sailings, ...keep];
      if (!r.blocked || r.sailings.length) wr(STATE, 'auto-princess.json', princessSailings);
      if (!r.skipped) console.log(`[princess] 사이트맵 ${r.voyages}, 오늘 연 페이지 ${r.opened}/${r.planned}, 요금 있는 일정 ${r.sailings.length}, 판매 안 뜸 ${r.unavailable?.length || 0}, 보관 중 ${princessSailings.length}`);
      for (const e of r.errors.slice(0, 8)) console.log('  [princess] ' + e.slice(0, 400)); // 12-23 진단: 왜 못 읽었는지
    } catch (e) { errors.push('princess ' + e.message); }
  }
  if (on('carnival')) {
    // 대장 허용(2026-12-09): robots 허용 경로, 하루 1회, 간격 3초, 사실만, URL·sha256. 창은 Princess 와 같은 3~12개월
    try {
      const addD = (n) => new Date(Date.parse(TODAY) + n * 864e5).toISOString().slice(0, 10);
      const r = await carnival.run({ windowFrom: addD(90), windowTo: addD(365) });
      errors.push(...r.errors.map((e) => 'carnival ' + e));
      if (r.sailings.length) { carnivalSailings = r.sailings; wr(STATE, 'auto-carnival.json', carnivalSailings); }
      console.log(`[carnival] 검색 ${r.pages}쪽, 일정 ${r.itineraries}/${r.total}, 후보(일정마다 1박 가장 싼 출항, 4박 이상) ${r.sailings.length}`);
    } catch (e) { errors.push('carnival ' + e.message); }
  }
  if (on('news')) { const r = await newsA.run({ rawDir }); news = r.news; errors.push(...r.errors.map((e) => 'news ' + e)); console.log(`[news] 관련 기사 ${news.length}`); }
  if (on('korea-info')) {
    const r = await koreaInfo.run({ rawDir }); errors.push(...r.errors.map((e) => 'korea-info ' + e));
    // 둘 중 하나만 받아도 받은 것은 새로, 못 받은 것은 지난 값
    kInfo = { direct: Object.keys(r.direct).length ? r.direct : kInfo?.direct || {}, wiki_checked_at: r.wiki_checked_at || kInfo?.wiki_checked_at || null, fx: r.fx || kInfo?.fx || null, fx_exim: r.fx_exim || kInfo?.fx_exim || null };
    wr(STATE, 'korea-info.json', kInfo);
    console.log(`[korea-info] 직항 확인 항구 ${Object.keys(kInfo.direct).length}, 환율 ${kInfo.fx ? kInfo.fx.date + ' 1달러 ' + kInfo.fx.per.USD + '원' : '없음'}, 수출입은행 ${kInfo.fx_exim ? kInfo.fx_exim.date + ' ' + kInfo.fx_exim.per.USD + '원' : process.env.EXIM_KEY ? '없음' : '키 없음(EXIM_KEY)'}`);
  }
  if (on('busan-berth')) {
    const r = await busan.run(); if (r.skipped) notes.push('부산시 선석스케줄 API: ' + r.skipped);
    else { wr(STATE, 'busan-berth.json', r.berths); console.log(`[busan-berth] ${r.berths.length}`); }
    errors.push(...r.errors.map((e) => 'busan-berth ' + e));
  }
}
// ---- 사람이 확인한 출처(import-saved.mjs 로 넣은 저장 페이지) ------------------------------------
const manualDir = path.join(STATE, 'manual');
const manual = fs.existsSync(manualDir) ? fs.readdirSync(manualDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(manualDir, f), 'utf8'))) : [];
const tag = (m) => ({ checked_by: m.checked_by, checked_at: m.checked_at });
const official = [...ickSailings, ...princessSailings, ...carnivalSailings];
const observed = [...official, ...autoSailings.filter((x) => !official.some((y) => y.ship === x.ship && y.depart_date === x.depart_date))]; const deals = [...autoDeals];
calls = [...calls];
for (const m of manual) {
  if (m.kind === 'ctt-sailings') for (const s of m.items) if (!observed.some((x) => x.id === s.id)) observed.push({ ...s, ...tag(m) });
  if (m.kind === 'ctt-calls') for (const c of m.items) if (!calls.some((x) => x.day_url === c.day_url && x.ship_en === c.ship_en && x.cruise_name === c.cruise_name)) calls.push({ ...c, ...tag(m) });
  if (m.kind === 'tmk-deals') for (const d of m.items) { const i = deals.findIndex((x) => x.id === d.id); if (i >= 0) deals[i] = { ...d, ...tag(m) }; else deals.push({ ...d, ...tag(m) }); }
}
if (manual.length) notes.push(`사람이 확인한 저장 페이지 ${manual.length}개를 섞음(state/manual)`);
for (const s of observed) if (s.quote_found === undefined && s.source_id === 'ctt') s.quote_found = true; // quote 는 원문 HTML 에서 잘라 낸 글자
for (const d of deals) d.quote_found = !!d.quote;

// ---- 비교: 오늘의 새 소식 (관찰한 목록끼리만 비교 — 저장소 공식 데이터는 비교에 안 넣음) -----------------
const firstRun = prev.sailings === null;
const prevById = new Map((prev.sailings || []).map((s) => [s.id, s]));
const korea = (s) => s.korea_ports?.length || s.korea_departure;
const fresh = []; const priceMoves = []; const gone = [];
for (const s of observed) {
  const p = prevById.get(s.id);
  if (!p) { if (!firstRun && korea(s)) fresh.push(s); continue; }
  if (p.price?.amount && s.price?.amount && p.price.amount !== s.price.amount) priceMoves.push({ s, from: p.price.amount, to: s.price.amount });
}
for (const p of prev.sailings || []) if (!observed.some((s) => s.id === p.id) && p.depart_date >= TODAY && korea(p)) gone.push(p);
const prevDeal = new Map(prev.deals.map((d) => [d.id, d]));
const newDeals = firstRun ? [] : deals.filter((d) => !prevDeal.has(d.id));
const dealMoves = deals.filter((d) => prevDeal.has(d.id) && prevDeal.get(d.id).fares?.[0]?.amount !== d.fares?.[0]?.amount)
  .map((d) => ({ d, from: prevDeal.get(d.id).fares?.[0]?.amount, to: d.fares?.[0]?.amount }));
const seen = new Set(prev.news);
const newNews = news.filter((n) => !seen.has(n.url));

// ---- 저장소 공식 데이터: 같은 배·같은 날·같은 출발 항구면 공식 값을 쓰고, 모음 사이트 값은 참고가·링크만 남긴다 ----
const R = repo.run({ dataDir: path.resolve(HERE, '..', 'data'), today: TODAY });
const sailings = observed.map((x) => ({ ...x }));
for (const s of R.sailings) {
  const i = sailings.findIndex((x) => x.ship === s.ship && x.depart_date === s.depart_date && x.embark_port === s.embark_port);
  if (i < 0) { sailings.push(s); continue; }
  const agg = sailings[i];
  sailings[i] = { ...s, nights: s.nights ?? agg.nights, arrive_date: s.arrive_date || agg.arrive_date, itinerary: agg.itinerary?.length ? agg.itinerary : s.itinerary, price: agg.price || null, fare_terms: agg.fare_terms,
    // 오늘 공식 화면에서 본 방 종류별 요금이 있으면 그것이 저장소 값보다 새것
    fares: agg.fares?.length ? agg.fares : s.fares, fare: agg.fares?.length ? agg.fare : s.fare, voyage_code: agg.voyage_code || s.voyage_code, region: agg.region || s.region, price_src: agg.price ? (agg.src_id || 'ctt') : undefined, also_seen: { src: 'ctt', url: agg.page_url } };
}

// ---- 정보 파일 ------------------------------------------------------------------------
const infoDir = path.join(OUT, 'info');
const made = [];
const save = (info) => { info.collect_check = check(info); wr(infoDir, info.id + '.json', info); made.push(info); };
if (sailings.length) save(B.buildKoreaDepartures({ sailings, deals, today: TODAY, horizonEnd: HORIZON, checked: TODAY, repoSources: R.sources }));
for (const port of [...new Set(calls.map((c) => c.port))]) save(B.buildPortCalls({ calls, port, today: TODAY, horizonEnd: HORIZON, checked: TODAY }));
save(B.buildDeals({ sailings, deals, today: TODAY, checked: TODAY }));
if (sailings.length) save(B.buildPicks({ sailings, deals, today: TODAY, checked: TODAY, repoSources: R.sources }));
// ⑤ 배: 공식 배 파일(data/ship-*.json)이 있는 배 중 한국 일정이 가장 많은 배. --ship "MSC 벨리시마" 로 고를 수 있음
const shipKo = arg('--ship', B.pickShip({ sailings, calls, repoShips: R.ships, today: TODAY, horizonEnd: HORIZON }));
if (shipKo) {
  const official = Object.values(R.ships).find((x) => x.j.name_ko === shipKo) || null;
  let wiki = null;
  if (!official && !OFFLINE && on('wiki')) { try { wiki = await shipFacts(shipKo); } catch (e) { errors.push('wiki ' + e.message); } }
  save(B.buildShip({ shipKo, sailings, calls, official, wiki, sources: R.sources, today: TODAY, horizonEnd: HORIZON, checked: TODAY }));
}
for (const s of fresh.filter((x) => x.korea_departure).slice(0, 5)) save(B.buildNewSailing({ s, deal: deals.find((d) => d.depart_date === s.depart_date && d.embark_port === s.embark_port), checked: TODAY }));
for (const d of newDeals.filter((x) => x.korea_departure).slice(0, 3)) save(B.buildNewSailing({ s: { ...d, ship_en: d.ship, korea_ports: [d.embark_port] }, deal: d, checked: TODAY }));

// ---- 가격 기록: 공식·복제 허용 출처(Princess·ICK)의 오늘 시작가를 일정별로 덧붙인다 --------------------
const H = hist.record({ sailings: official, dir: HIST, today: TODAY });
// 환율도 고시일마다 남긴다(가격과 환율 날짜를 맞추려고). 덧붙이기만
if (kInfo) H.fx = hist.recordFx({ dir: HIST, fx: [kInfo.fx, kInfo.fx_exim] });
console.log(`[가격 기록] 일정 ${H.keys.length}개, 새 줄 ${H.added} → ${path.relative(path.join(HERE, '..'), HIST)}`);
const seenAll = hist.readSeen(HIST);
const historyFor = (s) => { const raw = official.find((x) => x.ship === s.ship && x.depart_date === s.depart_date && x.nights === s.nights); return raw ? hist.evidenceFor(HIST, raw, seenAll) : null; };

// ---- 추천 후보(지역별, 가까운 시기, 사실이 다 찬 것) ----------------------------------------
const recs = buildRecs({ sailings, repoShips: R.ships, info: kInfo, today: TODAY, historyFor });
wr(OUT, `recs-${TODAY}.json`, recs); wr(OUT, `recs-${TODAY}.md`, recsMarkdown(recs));
console.log(`[추천 후보] ${Object.entries(recs.regions).map(([k, v]) => k + ' ' + v.length).join(', ') || '없음'} (조건 맞는 일정 ${recs.total_candidates})`);

// ---- 장부(ledger.csv): 정보 파일에 들어간 값 하나 = 한 줄 -------------------------------
const ledgerRows = [['fact_id', 'data_file', 'field', 'value', 'unit', 'source_id', 'url', 'official_kind', 'quote', 'raw_sha256', 'fetched_at', 'checked_at', 'extractor', 'quote_found', 'prev_value', 'status', 'verifier']];
const shaOf = new Map([...sailings, ...deals].map((x) => [x.page_url, x]));
for (const info of made) {
  (info.sailings || []).forEach((s, i) => {
    const src = shaOf.get(s.src_url) || {};
    const p = prevById.get(src.id);
    for (const [field, value, unit] of [['ship', s.ship, ''], ['depart_date', s.depart_date, ''], ['embark_port', s.embark_port, ''], ['nights', s.nights, '박'], ['fare', s.fare?.amount ?? s.ref_price?.amount, s.fare?.currency ?? s.ref_price?.currency]]) {
      if (value == null) continue;
      const ok = s.official_kind ? '확인됨' : '확인됨(비공식 출처)';
      ledgerRows.push([`${info.id}#${i}-${field}`, info.id + '.json', `sailings[${i}].${field}`, value, unit || '', s.src, s.src_url, s.official_kind || '', PUBLIC && restricted(s) ? '' : (s.quote || ''), src.sha256 || '', src.fetched_at || s.checked_at || '', TODAY, s.checked_by ? '사람 저장 페이지+규칙' : '규칙',
        String(s.quote_found ?? ''), field === 'fare' && p?.price?.amount && p.price.amount !== value ? p.price.amount : '', s.fare || field !== 'fare' ? ok : '참고가-조건불완전', '']);
    }
  });
  for (const f of info.facts || []) { const so = info.sources.find((x) => x.id === f.src) || {}; ledgerRows.push([`${info.id}#${f.id}`, info.id + '.json', `facts.${f.id}`, f.text, f.unit || '', f.src, so.url || '', so.official_kind || '', PUBLIC && (restricted(so) || restricted(f)) ? '' : (f.quote || so.quote || ''), '', '', TODAY, '규칙', '', '', so.official_kind ? '확인됨' : '확인됨(비공식 출처)', '']); }
}
const csv = ledgerRows.map((r) => r.map((c) => /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c)).join(',')).join('\n') + '\n';
wr(OUT, 'ledger.csv', csv);

// ---- 오늘의 새 소식 --------------------------------------------------------------------
const fmt = (s) => `${s.depart_date} ${s.embark_port} 출발 ${s.ship} ${s.nights}박 (${s.route.join('→')})${s.price ? ` · 참고가 ${s.price.raw}` : ''}`;
const today = {
  date: TODAY, first_run: firstRun,
  new_sailings: fresh.map((s) => ({ text: fmt(s), korea_departure: s.korea_departure, url: s.page_url, official_url: s.official_url })),
  // 특보 후보(2026-12-18 대장): 오늘 처음 본 한국 출발 일정만 따로
  korea_new: fresh.filter((s) => s.korea_departure).map((s) => ({ text: fmt(s), ship: s.ship, depart_date: s.depart_date, nights: s.nights, embark_port: s.embark_port, url: s.official_url || s.page_url })),
  price_changes: priceMoves.map(({ s, from, to }) => ({ text: `${s.ship} ${s.depart_date} ${s.embark_port}→${s.disembark_port}: $${from} → $${to} (참고가)`, url: s.page_url })),
  removed: gone.map((s) => ({ text: fmt(s), note: '목록에서 사라짐(매진·취소·사이트 변경일 수 있음 → 확인 필요)' })),
  new_deals: newDeals.map((d) => ({ text: `${dealName(d)} — 1인 $${d.fares[0]?.amount}~ (${d.fares[0]?.occupancy}, ${d.fares[0]?.cabin}${d.fares[0]?.tax_included ? ', 세금 포함' : ''}${d.fares[0]?.tip_included ? '·팁 포함' : ''})`, url: d.page_url })),
  deal_price_changes: dealMoves.map(({ d, from, to }) => ({ text: `${dealName(d)}: $${from} → $${to}`, url: d.page_url })),
  news: newNews.map((n) => ({ text: n.title, topics: n.topics, url: n.url, published: n.published, feed: n.feed_name })),
  info_files: made.map((m) => ({ file: `info/${m.id}.json`, type: m.brief.type, title: m.title, pass: m.collect_check.pass, missing: m.collect_check.items.filter((x) => !x.ok).map((x) => x.item) })),
  errors, notes,
  names_missing: { port: [...missing.port], ship: [...missing.ship] },
};
wr(OUT, `today-${TODAY}.json`, today);
const L = [`# 오늘의 새 소식 — ${TODAY}`, ''];
if (firstRun) L.push('> 첫 실행이라 "새 일정"은 비교 기준만 만들었다. 내일부터 새로 생긴 일정이 여기 뜬다.', '');
const sec = (title, arr) => { L.push(`## ${title} (${arr.length})`); arr.slice(0, 40).forEach((x) => L.push(`- ${x.text}${x.url ? ` — ${x.url}` : ''}`)); if (!arr.length) L.push('- 없음'); L.push(''); };
sec('새 일정(한국 출발·기항)', today.new_sailings); sec('가격 변동(참고가)', today.price_changes); sec('새 특가', today.new_deals);
sec('특가 가격 변동', today.deal_price_changes); sec('목록에서 사라진 일정', today.removed); sec('새 배·새 항로·한국 관련 뉴스', today.news);
L.push('## 추천 후보'); for (const [k, v] of Object.entries(recs.regions)) for (const c of v) L.push(`- [${k}] ${c.alert_line} — ${c.ship} (${c.url})`); if (!Object.keys(recs.regions).length) L.push('- 없음'); L.push('');
L.push('## 만든 정보 파일'); for (const f of today.info_files) L.push(`- ${f.type} ${f.title} — ${f.pass ? '기준 통과' : '기준 미달: ' + f.missing.join(', ')} (\`${f.file}\`)`); L.push('');
if (errors.length) { L.push('## 오류'); errors.forEach((e) => L.push('- ' + e)); L.push(''); }
if (notes.length) { L.push('## 참고'); notes.forEach((e) => L.push('- ' + e)); L.push(''); }
if (missing.port.size || missing.ship.size) L.push(`## 한글 이름이 없는 것(사전에 보탤 것)`, `- 항구: ${[...missing.port].join(', ') || '없음'}`, `- 배: ${[...missing.ship].join(', ') || '없음'}`, '');
wr(OUT, `today-${TODAY}.md`, L.join('\n'));

// ---- 상태 저장(다음 실행의 비교 기준) -----------------------------------------------------
if (!OFFLINE) {
  wr(STATE, 'sailings.json', observed);
  wr(STATE, 'deals.json', deals);
  wr(STATE, 'news-seen.json', [...new Set([...prev.news, ...news.map((n) => n.url)])].slice(-2000));
  wr(STATE, 'calls.json', calls);
}
wr(OUT, `requests-${TODAY}.json`, httpLog);
console.log(`[결과] 정보 파일 ${made.length}개 → ${infoDir}`);
for (const m of made) console.log(`  ${m.brief.type} ${m.collect_check.pass ? '통과' : '미달'}  ${m.id}.json  ${m.title}`);
console.log(`[새 소식] 새 일정 ${fresh.length}, 가격 변동 ${priceMoves.length}, 새 특가 ${newDeals.length}, 뉴스 ${newNews.length}, 오류 ${errors.length}`);
console.log(`[요약] ${path.join(OUT, `today-${TODAY}.md`)}`);
void oneLine;
