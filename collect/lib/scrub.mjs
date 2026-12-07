// 공개로 나가는 파일에서 "승낙 없는 복제·제공 금지" 약관이 있는 출처의 원문 인용을 지운다(대장 결정 2026-12-07).
// 대상: CruiseTMK(약관 24조), 롯데관광, 노랑풍선, CruiseTimetables(허락 메일 답이 올 때까지).
// 남기는 것: 주소(page_url·url)와 sha256, 그리고 우리가 뽑은 사실 값(날짜·배·금액·조건 칸).
// 지우는 것: quote·basis·title(판매사 상품명)·conditions(안내문 줄)·fare_terms.quote 같은 원문 그대로의 글.
// 사용: node collect/lib/scrub.mjs <폴더>   (폴더 안 *.json 을 제자리에서 고침, 하위 폴더 포함)
import fs from 'node:fs';
import path from 'node:path';

export const NO_QUOTE_IDS = /^(ctt|tmk|lotte|ybtour)(-|$)/;
export const NO_QUOTE_HOSTS = /(^|\.)(cruisetimetables\.com|cruisetmk\.com|lottetour\.com|ybtour\.co\.kr)$/i;
const QUOTE_KEYS = ['quote', 'basis', 'conditions', 'raw_text'];

const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
/** 이 객체가 인용 금지 출처에서 온 것인가 */
export function restricted(o) {
  for (const k of ['source_id', 'src', 'src_id', 'source', 'id']) if (typeof o[k] === 'string' && NO_QUOTE_IDS.test(o[k])) return true;
  for (const k of ['page_url', 'day_url', 'url', 'src_url']) if (typeof o[k] === 'string' && NO_QUOTE_HOSTS.test(hostOf(o[k]))) return true;
  return false;
}
/** 깊이 돌며 지운다. 부모가 금지 출처면 자식(fares 등)도 지운다 */
export function scrub(v, inherited = false) {
  if (Array.isArray(v)) return v.map((x) => scrub(x, inherited));
  if (!v || typeof v !== 'object') return v;
  const r = inherited || restricted(v);
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (r && QUOTE_KEYS.includes(k)) continue;
    if (r && k === 'title' && /^(tmk|lotte|ybtour)/.test(String(v.source_id || v.src || v.id || ''))) continue; // 판매사 상품명(원문)
    out[k] = scrub(x, r);
  }
  if (r && out.fare_terms) delete out.fare_terms.quote;
  return out;
}
export function scrubDir(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '.git') n += scrubDir(p); continue; }
    if (!e.name.endsWith('.json')) continue;
    const before = fs.readFileSync(p, 'utf8');
    const after = JSON.stringify(scrub(JSON.parse(before)), null, 2) + '\n';
    if (after !== before) { fs.writeFileSync(p, after); n++; }
  }
  return n;
}
if (process.argv[1] && process.argv[1].endsWith('scrub.mjs')) {
  for (const d of process.argv.slice(2)) console.log(`[인용 지움] ${d}: 고친 파일 ${scrubDir(d)}개`);
}
