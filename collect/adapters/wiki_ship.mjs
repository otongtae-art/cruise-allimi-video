// 배 제원(총톤수·길이·승객 수·건조 연도) — 위키백과 공개 API(무료, CC BY-SA). 공식 출처가 아니라 "참고"로만 적고,
// 영상에 쓰기 전에 선사 공식 배 소개 페이지와 맞춰 본다(정보 파일 status '재확인 필요').
import { get } from '../lib/http.mjs';

const API = 'https://en.wikipedia.org/w/api.php';
const FIELDS = {
  gross_tonnage: /\|\s*Ship tonnage\s*=([^\n]*)/i,
  length: /\|\s*Ship length\s*=([^\n]*)/i,
  passengers: /\|\s*Ship capacity\s*=([^\n]*)/i,
  crew: /\|\s*Ship crew\s*=([^\n]*)/i,
  decks: /\|\s*Ship decks\s*=([^\n]*)/i,
  completed: /\|\s*Ship (?:completed|in service|maiden voyage)\s*=([^\n]*)/i,
  owner: /\|\s*Ship operator\s*=([^\n]*)/i,
};
const clean = (s) => s.replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/\{\{convert\|([\d.,]+)\|(\w+)[^}]*\}\}/gi, '$1 $2')
  .replace(/\{\{[^}]*\}\}/g, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/<br\s*\/?>/g, '; ').replace(/'''?/g, '').replace(/\s+/g, ' ').trim();

export async function shipFacts(nameEn) {
  const title = nameEn.replace(/\bOf The\b/g, 'of the').replace(/ /g, '_');
  const url = `${API}?action=parse&page=${encodeURIComponent('MS_' + title)}&prop=wikitext&redirects=1&format=json&formatversion=2`;
  const tries = [url, url.replace('MS_', '')];
  for (const u of tries) {
    const r = await get(u, { accept: 'application/json', minGapMs: 2000 });
    const j = JSON.parse(r.text);
    const wt = j.parse?.wikitext; if (!wt) continue;
    const page = 'https://en.wikipedia.org/wiki/' + encodeURIComponent(j.parse.title.replace(/ /g, '_'));
    const out = { page_url: page, fetched_at: r.fetched_at, fields: {} };
    for (const [k, re] of Object.entries(FIELDS)) { const m = wt.match(re); if (m && clean(m[1])) out.fields[k] = { text: clean(m[1]), quote: m[1].trim().slice(0, 160) }; }
    return out;
  }
  return null;
}
/** "169,379 GT" → 169379, "347.1 m (1,139 ft)" → 347.1, "4,246 (double occupancy)" → 4246 */
export const firstNumber = (s) => { const m = String(s).match(/[\d][\d,]*(?:\.\d+)?/); return m ? Number(m[0].replace(/,/g, '')) : null; };
