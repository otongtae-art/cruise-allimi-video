// 가격 기록(2026-12-09 대표 지시, 콘텐츠_기준.md 4-1): 센 훅("지난주보다 N 내림", "기록 시작 이후 최저")의 근거.
// - 같은 배·같은 출항일(= 일정 키)마다 파일 하나: data/price-history/<키>.jsonl. 한 줄 = 하루 한 판매처 한 방 종류의 시작가.
// - append-only: 지난 줄은 고치지 않는다. 같은 날·같은 판매처·같은 방 종류 줄이 이미 있으면 다시 쓰지 않는다.
// - 기록하는 출처는 약관이 복제를 막지 않는 공식 출처만(ALLOW). CruiseTMK·CruiseTimetables 등은 기록하지 않는다.
// - 원문 인용은 넣지 않는다. 주소와 sha256, 우리가 읽은 값만.
import fs from 'node:fs';
import path from 'node:path';

// 12-23: 트립닷컴(kr.trip.com robots 가 /cruises/ 허용, 이용약관에 자동 접근 금지 조항 없음 — 복제·재판매만 금지라 값만 남김). 일정 목록(catalog.mjs)이 data/catalog/price-history 에 따로 쓴다
export const ALLOW = new Set(['princess', 'ick', 'carnival', 'tripcom']);
const SELLER = { princess: 'Princess Cruises 공식(미국판)', ick: 'MSC 공식 파트너 ICK', carnival: 'Carnival Cruise Line 공식(미국판)', tripcom: '트립닷컴' };
// 한글 배 이름만 있는 출처(ICK)용 파일 이름
const SHIP_EN = { 'MSC 벨리시마': 'msc-bellissima' };
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const dayOf = (iso) => String(iso || '').slice(0, 10);

/** 일정 키: 판매처-항차(또는 배)-출항일 */
export function keyOf(s) {
  const src = s.source_id || s.src_id;
  if ((src === 'princess' || src === 'carnival') && s.voyage_code) return `${src}-${s.voyage_code.toLowerCase()}-${s.depart_date}`;
  return `${src}-${SHIP_EN[s.ship] || slug(s.ship_en || s.ship) || 'ship'}-${s.depart_date}-${s.nights}n`;
}

/** 이 일정에서 오늘 남길 줄들(방 종류마다). fares 가 없으면 price 하나 */
export function rowsOf(s, today) {
  const src = s.source_id || s.src_id; if (!ALLOW.has(src)) return [];
  const observed = dayOf(s.fetched_at) || today;
  const common = { observed, source: src, seller: SELLER[src], url: s.page_url || s.official_url, sha256: s.sha256 || null,
    ship: s.ship, ship_en: s.ship_en || null, depart_date: s.depart_date, nights: s.nights, embark_port: s.embark_port,
    promo: s.promo || null, promo_ends: s.promo_ends || null };
  const fares = s.fares?.length ? s.fares : s.price ? [{ amount: s.price.amount, currency: s.price.currency, per: s.price.per, occupancy: s.price.occupancy, cabin: s.price.cabin, tax_included: s.price.tax_included, price_kind: s.price.price_kind }] : [];
  const rows = fares.map((f) => ({ ...common, cabin: f.cabin, amount: f.amount, currency: f.currency, per: f.per || null, occupancy: f.occupancy || null, tax_included: f.tax_included ?? null, price_kind: f.price_kind || null, sold_out: false }));
  for (const c of s.sold_out_cabins || []) rows.push({ ...common, cabin: c, amount: null, currency: null, sold_out: true });
  return rows;
}

export function readHistory(dir, key) {
  const f = path.join(dir, key + '.jsonl'); if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

// 2026-12-09(대장: 후보 50개 이상 전부 기록): 일정이 수백 개라 날마다 방 종류마다 줄을 쓰면 해마다 수십 MB 가 된다.
// → 값(금액·매진·마감일)이 바뀐 날에만 줄을 덧붙이고, "언제부터 며칠 봤는지"는 _seen.json(일정 키 → first·last·days)에 둔다.
//   어느 날의 가격 = 그날 이전의 마지막 줄(계단식). 지난 줄은 여전히 고치지 않는다.
export function readSeen(dir) { const f = path.join(dir, '_seen.json'); try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } }
const sameRow = (a, b) => a && a.amount === b.amount && !!a.sold_out === !!b.sold_out && (a.promo_ends || null) === (b.promo_ends || null);

/** 오늘 값을 덧붙인다(바뀐 것만). 반환: { files, added, keys } */
export function record({ sailings, dir, today }) {
  fs.mkdirSync(dir, { recursive: true });
  const seen = readSeen(dir);
  let added = 0; const keys = new Set(); const files = new Set();
  for (const s of sailings) {
    const rows = rowsOf(s, today); if (!rows.length) continue;
    const key = keyOf(s); keys.add(key);
    const old = readHistory(dir, key);
    const day = rows[0].observed;
    // 예전 방식(날마다 줄)으로 이미 오늘 줄이 있으면 그대로 둔다
    const fresh = rows.filter((r) => { if (old.some((o) => o.observed === r.observed && o.source === r.source && o.cabin === r.cabin)) return false; const last = old.filter((o) => o.source === r.source && o.cabin === r.cabin).pop(); return !sameRow(last, r); });
    const sv = (seen[key] ||= { first: old[0]?.observed || day, last: old.map((o) => o.observed).sort().pop() || null, days: new Set(old.map((o) => o.observed)).size });
    if (!sv.last || day > sv.last) { sv.days += 1; sv.last = day; }
    if (!fresh.length) continue;
    fs.appendFileSync(path.join(dir, key + '.jsonl'), fresh.map((r) => JSON.stringify(r)).join('\n') + '\n');
    added += fresh.length; files.add(key);
  }
  fs.writeFileSync(path.join(dir, '_seen.json'), JSON.stringify(Object.fromEntries(Object.entries(seen).sort()), null, 0) + '\n');
  return { added, keys: [...keys], files: [...files] };
}

const won = (n, cur) => `${cur === 'USD' ? 'US$' : cur + ' '}${Math.abs(n).toLocaleString('en-US')}`;
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const addDay = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
/**
 * 센 훅의 근거(hook_evidence). 참일 때만 문장을 만든다. seen = { first, last, days } (없으면 줄에서 셈)
 * - price_drop_day: 바로 전 값(바뀌기 전)보다 내림. from_date 는 그 값을 기록한 날
 * - price_drop_week: 마지막으로 본 날 7일 전의 값보다 내림(그날이 기록 시작 뒤일 때만)
 * - record_low: 기록 시작 이후 최저. 본 날 7일 이상, 기간 14일 이상, 지금 값이 가장 쌀 때만
 */
export function evidence(rows, cabin, seen = null) {
  const out = [];
  const series = rows.filter((r) => r.cabin === cabin && r.amount != null && !r.sold_out).sort((a, b) => a.observed.localeCompare(b.observed));
  if (!series.length) return out;
  const last = series[series.length - 1]; const first = series[0];
  const lastSeen = seen?.last && seen.last > last.observed ? seen.last : last.observed;
  const since = seen?.first && seen.first < first.observed ? seen.first : first.observed;
  const days = seen?.days || new Set(series.map((r) => r.observed)).size;
  const base = { cabin, currency: last.currency, latest: last.amount, latest_date: lastSeen, since, days_recorded: days, source: last.source, url: last.url };
  const prev = series.filter((r) => r.observed < last.observed).pop();
  if (prev && prev.amount > last.amount) out.push({ ...base, kind: 'price_drop_day', from: prev.amount, from_date: prev.observed, diff: prev.amount - last.amount, text: `${cabin} ${prev.observed.slice(5).replace('-', '.')}보다 ${won(prev.amount - last.amount, last.currency)} 내림` });
  const wkDate = addDay(lastSeen, -7);
  const wk = wkDate >= since ? series.filter((r) => r.observed <= wkDate).pop() : null;
  if (wk && wk.amount > last.amount) out.push({ ...base, kind: 'price_drop_week', from: wk.amount, from_date: wkDate, diff: wk.amount - last.amount, text: `${cabin} 지난주보다 ${won(wk.amount - last.amount, last.currency)} 내림` });
  const min = Math.min(...series.map((r) => r.amount));
  if (last.amount === min && days >= 7 && daysBetween(since, lastSeen) >= 14 && series.some((r) => r.amount > min)) out.push({ ...base, kind: 'record_low', text: `${cabin} 기록 시작(${since}) 이후 가장 싸요`, small_print: `${since}부터 ${days}일 기록` });
  return out;
}

/** 일정 하나의 근거 묶음: 방 종류별 + 매진 표시 + 마감일 */
export function evidenceFor(dir, s, seenAll = null) {
  const key = keyOf(s); const rows = readHistory(dir, key);
  const seen = (seenAll || readSeen(dir))[key] || null;
  const cabins = [...new Set(rows.map((r) => r.cabin))];
  const ev = cabins.flatMap((c) => evidence(rows, c, seen));
  // 매진: 방 종류마다 마지막 줄이 매진이면(그 뒤로 값이 안 바뀜 = 지금도 매진)
  const lastSeen = seen?.last || rows.map((r) => r.observed).sort().pop();
  for (const c of cabins) { const r = rows.filter((x) => x.cabin === c).pop(); if (r?.sold_out) ev.push({ kind: 'sold_out', cabin: c, date: lastSeen, first_date: r.observed, source: r.source, url: r.url, text: `${c} 매진(${lastSeen} 공식 화면)` }); }
  const promo = rows.filter((r) => r.promo_ends).pop();
  if (promo && promo.promo_ends >= lastSeen) ev.push({ kind: 'promo_ends', date: promo.promo_ends, source: promo.source, url: promo.url, text: `${promo.promo_ends} 프로모션 마감(공식 화면)` });
  return { key, file: `data/price-history/${key}.jsonl`, since: seen?.first || rows[0]?.observed || null, days_recorded: seen?.days || new Set(rows.map((r) => r.observed)).size, hook_evidence: ev };
}

/** 환율 기록: data/price-history/_fx.jsonl. 한 줄 = 고시일·출처 하나. 같은 고시일·출처는 다시 쓰지 않는다 */
export function recordFx({ dir, fx }) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, '_fx.jsonl');
  const have = new Set(fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { const x = JSON.parse(l); return x.date + '|' + x.source; }) : []);
  const rows = fx.filter((x) => x?.date && x.per?.USD).map((x) => ({ date: x.date, source: x.src || (x.base === 'ECB' ? 'fx-ecb' : x.base), base: x.base, per: x.per, fetched_at: x.fetched_at || null }))
    .filter((x) => !have.has(x.date + '|' + x.source));
  if (rows.length) fs.appendFileSync(f, rows.map((x) => JSON.stringify(x)).join('\n') + '\n');
  return rows.length;
}
