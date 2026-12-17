// 한국 출발 새 일정 살피기(2026-12-18 대장: 릴스 기획 v2 — "새로 열린 한국 출발 일정은 발견 즉시 표시").
// 매일 수집에서 MSC(ICK)·카니발·프린세스는 run.mjs 가 본다(today-*.json 의 korea_new).
// 여기서는 그 밖의 선사 공식 사이트 중 robots.txt 가 허용하고 로그인 없이 보이는 곳만 본다:
//   - Silversea 공식 사이트맵(sitemap-index.xml): "incheon-seoul-to-…-smYYMMDDNNN" 같은 한국 출발 주소
//   - PONANT 공식 "이 항구를 지나는 크루즈" 페이지(부산·인천·제주·속초): "De Busan … A … N nuits … Prochain départ dd/mm/yy"
// 처음 본 일정은 first_seen 을 오늘로 두고 new_today 에 올린다(특보 후보). 값(가격)은 여기서 확정하지 않는다 — 특보 전 공식 페이지로 확인.
// 3초 간격, 정직한 UA(lib/http.mjs), robots 금지면 건너뜀. 원문은 저장하지 않고 주소와 sha256 만.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { get, robotsAllows } from './lib/http.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'reels', 'korea-watch.json');
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const notes = [];
const found = [];
const PORT_KO = { incheon: '인천', busan: '부산', jeju: '제주', sokcho: '속초' };

async function fetchText(url) {
  const ok = await robotsAllows(url);
  if (!ok.ok) { notes.push(`robots 금지: ${url}`); return null; }
  try { const r = await get(url); await sleep(3000); return r.status === 200 ? r : (notes.push(`HTTP ${r.status}: ${url}`), null); }
  catch (e) { notes.push(`${url}: ${e.message}`); return null; }
}

// ── Silversea ──
async function silversea() {
  const seen = new Set(); const urls = new Set();
  async function walk(u, depth) {
    if (seen.has(u) || depth > 2) return; seen.add(u);
    const r = await fetchText(u); if (!r) return;
    for (const m of r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
      const l = m[1].replace(/&amp;/g, '&');
      if (/sitemap/i.test(l) && /\.xml/.test(l)) { if (!/\/(es|pt-br|de|fr|it|ja|zh)\b|blog/i.test(l)) await walk(l, depth + 1); }
      else if (/^https:\/\/www\.silversea\.com\/destinations\/[^/]+\/(incheon|busan|jeju|sokcho)[^/]*-to-[^/]+-([a-z]{2})(\d{6})(\d{3})\.html$/.test(l)) urls.add(l);
    }
  }
  await walk('https://www.silversea.com/sitemap-index.xml', 0);
  for (const u of urls) {
    const m = u.match(/\/(incheon|busan|jeju|sokcho)[^/]*-to-([^/]+)-([a-z]{2})(\d{2})(\d{2})(\d{2})(\d{3})\.html$/);
    const code = `${m[3]}${m[4]}${m[5]}${m[6]}${m[7]}`;
    found.push({ key: `silversea-${code}`, line: 'Silversea', ship_code: m[3].toUpperCase(), from: PORT_KO[m[1]], to_slug: m[2], depart_date: `20${m[4]}-${m[5]}-${m[6]}`, nights: Number(m[7]), url: u, official_kind: 'cruise_line' });
  }
}

// ── PONANT ──
async function ponant() {
  const pages = { busan: 'busan-krpus', incheon: 'incheon-krinc', jeju: 'jeju-krcha', sokcho: 'sokcho-krsho' };
  for (const [port, slug] of Object.entries(pages)) {
    const url = `https://www.ponant.com/croisieres/passant-par/${slug}`;
    const r = await fetchText(url); if (!r) continue;
    const t = r.text.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ');
    const re = /De (Busan|Incheon|Jeju|Sokcho)[^A]{0,40}? A (.{3,60}?) (\d+) nuits à bord du navire (.{3,40}?) Prochains? départs? ((?:\d{2}\/\d{2}\/\d{2} ?)+)/g;
    for (const m of t.matchAll(re)) {
      const ds = m[5].trim().split(/\s+/);
      for (let i = 0; i < ds.length; i += 2) { // 출발·도착 날짜가 짝으로 나옴
        const [d, mo, y] = ds[i].split('/');
        found.push({ key: `ponant-${m[4].trim().toLowerCase().replace(/\W+/g, '')}-20${y}-${mo}-${d}`, line: 'PONANT', ship_en: m[4].trim(), from: PORT_KO[m[1].toLowerCase()], to_fr: m[2].trim(), depart_date: `20${y}-${mo}-${d}`, nights: Number(m[3]), url, official_kind: 'cruise_line' });
      }
    }
    if (!/nuits à bord/.test(t) && !/0 croisi/.test(t)) notes.push(`PONANT ${port}: 크루즈 목록 문구가 없음(빈 목록이거나 화면이 바뀜)`);
  }
}

await silversea();
await ponant();

const prev = (() => { try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { return { items: [] }; } })();
const prevBy = new Map((prev.items || []).map((x) => [x.key, x]));
const uniq = new Map(); for (const f of found) uniq.set(f.key, f);
const items = [...uniq.values()].filter((x) => x.depart_date >= today).map((x) => ({ ...x, first_seen: prevBy.get(x.key)?.first_seen || today, last_seen: today }))
  .sort((a, b) => a.depart_date.localeCompare(b.depart_date));
// 한 번도 못 본 출처(오류)면 지난 목록을 지우지 않는다
const gone = (prev.items || []).filter((x) => !uniq.has(x.key) && x.depart_date >= today && found.some((f) => f.line === x.line));
const kept = (prev.items || []).filter((x) => !uniq.has(x.key) && x.depart_date >= today && !found.some((f) => f.line === x.line));
const firstRun = !(prev.items || []).length;
const doc = {
  kind: 'korea_watch', note: '한국(부산·인천·제주·속초) 출발 일정 목록. 가격은 여기서 확정하지 않음 — 특보 전 url 의 공식 페이지로 확인',
  checked_at: today, first_run: firstRun,
  new_today: firstRun ? [] : items.filter((x) => x.first_seen === today).map((x) => x.key),
  gone_today: gone.map((x) => x.key),
  items: [...items, ...kept].sort((a, b) => a.depart_date.localeCompare(b.depart_date)),
  sha256: crypto.createHash('sha256').update(JSON.stringify(items)).digest('hex'),
  notes,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(doc, null, 2) + '\n');
console.log(`[한국 출발 살피기] ${doc.items.length}개, 새로 ${doc.new_today.length}개${doc.new_today.length ? ': ' + doc.new_today.join(', ') : ''}${notes.length ? ' / 참고 ' + notes.length : ''}`);
