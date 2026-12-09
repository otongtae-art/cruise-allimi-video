// 가격 기록(2026-12-09 대표 지시, 콘텐츠_기준.md 4-1): 센 훅("지난주보다 N 내림", "기록 시작 이후 최저")의 근거.
// - 같은 배·같은 출항일(= 일정 키)마다 파일 하나: data/price-history/<키>.jsonl. 한 줄 = 하루 한 판매처 한 방 종류의 시작가.
// - append-only: 지난 줄은 고치지 않는다. 같은 날·같은 판매처·같은 방 종류 줄이 이미 있으면 다시 쓰지 않는다.
// - 기록하는 출처는 약관이 복제를 막지 않는 공식 출처만(ALLOW). CruiseTMK·CruiseTimetables 등은 기록하지 않는다.
// - 원문 인용은 넣지 않는다. 주소와 sha256, 우리가 읽은 값만.
import fs from 'node:fs';
import path from 'node:path';

export const ALLOW = new Set(['princess', 'ick']);
const SELLER = { princess: 'Princess Cruises 공식(미국판)', ick: 'MSC 공식 파트너 ICK' };
// 한글 배 이름만 있는 출처(ICK)용 파일 이름
const SHIP_EN = { 'MSC 벨리시마': 'msc-bellissima' };
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const dayOf = (iso) => String(iso || '').slice(0, 10);

/** 일정 키: 판매처-항차(또는 배)-출항일 */
export function keyOf(s) {
  const src = s.source_id || s.src_id;
  if (src === 'princess' && s.voyage_code) return `princess-${s.voyage_code.toLowerCase()}-${s.depart_date}`;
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

/** 오늘 값을 덧붙인다. 반환: { files, added, keys } */
export function record({ sailings, dir, today }) {
  fs.mkdirSync(dir, { recursive: true });
  let added = 0; const keys = new Set(); const files = new Set();
  for (const s of sailings) {
    const rows = rowsOf(s, today); if (!rows.length) continue;
    const key = keyOf(s); keys.add(key);
    const have = new Set(readHistory(dir, key).map((r) => `${r.observed}|${r.source}|${r.cabin}`));
    const fresh = rows.filter((r) => !have.has(`${r.observed}|${r.source}|${r.cabin}`));
    if (!fresh.length) continue;
    fs.appendFileSync(path.join(dir, key + '.jsonl'), fresh.map((r) => JSON.stringify(r)).join('\n') + '\n');
    added += fresh.length; files.add(key);
  }
  return { added, keys: [...keys], files: [...files] };
}

const won = (n, cur) => `${cur === 'USD' ? 'US$' : cur + ' '}${Math.abs(n).toLocaleString('en-US')}`;
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/**
 * 센 훅의 근거(hook_evidence). 참일 때만 문장을 만든다.
 * - price_drop_week: 7일(±2일) 전 기록보다 내림
 * - price_drop_day: 바로 전 기록일보다 내림
 * - record_low: 기록 시작 이후 최저. 기록한 날이 7일 이상이고 기록 기간이 14일 이상일 때만(짧은 기록으로 "역대"를 말하지 않음)
 * - sold_out: 같은 일정에서 매진 표시가 있는 방 종류(기록 날짜 포함)
 */
export function evidence(rows, cabin) {
  const out = [];
  const series = rows.filter((r) => r.cabin === cabin && r.amount != null).sort((a, b) => a.observed.localeCompare(b.observed));
  if (!series.length) return out;
  const last = series[series.length - 1]; const first = series[0];
  const days = [...new Set(series.map((r) => r.observed))];
  const base = { cabin, currency: last.currency, latest: last.amount, latest_date: last.observed, since: first.observed, days_recorded: days.length, source: last.source, url: last.url };
  const prev = series.filter((r) => r.observed < last.observed).pop();
  if (prev && prev.amount > last.amount) out.push({ ...base, kind: 'price_drop_day', from: prev.amount, from_date: prev.observed, diff: prev.amount - last.amount, text: `${cabin} ${prev.observed.slice(5).replace('-', '.')}보다 ${won(prev.amount - last.amount, last.currency)} 내림` });
  const wk = series.filter((r) => { const d = daysBetween(r.observed, last.observed); return d >= 5 && d <= 9; }).pop();
  if (wk && wk.amount > last.amount) out.push({ ...base, kind: 'price_drop_week', from: wk.amount, from_date: wk.observed, diff: wk.amount - last.amount, text: `${cabin} 지난주보다 ${won(wk.amount - last.amount, last.currency)} 내림` });
  const min = Math.min(...series.map((r) => r.amount));
  const span = daysBetween(first.observed, last.observed);
  if (last.amount === min && days.length >= 7 && span >= 14 && series.some((r) => r.amount > min)) out.push({ ...base, kind: 'record_low', text: `${cabin} 기록 시작(${first.observed}) 이후 가장 싸요`, small_print: `${first.observed}부터 ${days.length}일 기록` });
  return out;
}

/** 일정 하나의 근거 묶음: 방 종류별 + 매진 표시 */
export function evidenceFor(dir, s) {
  const key = keyOf(s); const rows = readHistory(dir, key);
  const cabins = [...new Set(rows.map((r) => r.cabin))];
  const ev = cabins.flatMap((c) => evidence(rows, c));
  const lastDay = rows.map((r) => r.observed).sort().pop();
  for (const r of rows.filter((x) => x.sold_out && x.observed === lastDay)) ev.push({ kind: 'sold_out', cabin: r.cabin, date: r.observed, source: r.source, url: r.url, text: `${r.cabin} 매진(${r.observed} 공식 화면)` });
  const promo = rows.filter((r) => r.observed === lastDay && r.promo_ends).pop();
  if (promo) ev.push({ kind: 'promo_ends', date: promo.promo_ends, source: promo.source, url: promo.url, text: `${promo.promo_ends} 프로모션 마감(공식 화면)` });
  return { key, file: `data/price-history/${key}.jsonl`, since: rows[0]?.observed || null, days_recorded: new Set(rows.map((r) => r.observed)).size, hook_evidence: ev };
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
