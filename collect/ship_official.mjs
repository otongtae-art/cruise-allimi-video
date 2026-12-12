// 배 제원(총톤수·승객 정원·길이·첫 운항) — 선사 공식 배 소개 페이지에서만(2026-12-12 대장 요청, 배 크기 비교 포맷용)
//  - 수집기 UA, robots.txt 준수, 같은 사이트 3초 간격, 실행은 필요할 때 한 번(또는 주 1회 확인과 함께)
//  - 페이지 원문은 저장하지 않는다. 제원 문단의 sha256 과 15단어 이하 인용만 남긴다
//  - 결과: data/ship-<slug>.json (kind "ship"). 이미 있으면 제원 칸과 출처만 고치고 나머지 칸(영상 장면 등)은 그대로 둔다
//  - 위키 등 비공식 출처는 쓰지 않는다. 공식 페이지에 없는 칸은 null 로 두고 missing 에 적는다
//   실행: node collect/ship_official.mjs   (헤드리스 브라우저: playwright-core, COLLECT_PLAYWRIGHT·COLLECT_CHROMIUM 로 경로 지정 가능)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { robotsAllows } from './lib/http.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const DATA = path.resolve(HERE, '..', 'data');
const UA = process.env.COLLECT_UA || 'Mozilla/5.0 (compatible; cruise-info-collector/0.1; +robots-respecting)';
const TODAY = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addMonths = (d, m) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + m); return x.toISOString().slice(0, 10); };

// 수집 후보에 일정이 있는 배만(배 크기 비교는 후보 일정의 배를 쓴다)
export const SHIPS = [
  { slug: 'diamond-princess', name_ko: '다이아몬드 프린세스', name_en: 'Diamond Princess', line: '프린세스 크루즈', kind: 'princess', url: 'https://www.princess.com/ships-and-experience/ships/di-diamond-princess' },
  { slug: 'sapphire-princess', name_ko: '사파이어 프린세스', name_en: 'Sapphire Princess', line: '프린세스 크루즈', kind: 'princess', url: 'https://www.princess.com/ships-and-experience/ships/sa-sapphire-princess' },
  { slug: 'carnival-firenze', name_ko: '카니발 피렌체', name_en: 'Carnival Firenze', line: '카니발 크루즈', kind: 'carnival', url: 'https://www.carnival.com/Cruise-Ships/carnival-firenze' },
  { slug: 'carnival-venezia', name_ko: '카니발 베네치아', name_en: 'Carnival Venezia', line: '카니발 크루즈', kind: 'carnival', url: 'https://www.carnival.com/Cruise-Ships/carnival-venezia' },
  { slug: 'carnival-vista', name_ko: '카니발 비스타', name_en: 'Carnival Vista', line: '카니발 크루즈', kind: 'carnival', url: 'https://www.carnival.com/Cruise-Ships/carnival-vista' },
  { slug: 'carnival-sunshine', name_ko: '카니발 선샤인', name_en: 'Carnival Sunshine', line: '카니발 크루즈', kind: 'carnival', url: 'https://www.carnival.com/Cruise-Ships/carnival-sunshine' },
  { slug: 'carnival-miracle', name_ko: '카니발 미러클', name_en: 'Carnival Miracle', line: '카니발 크루즈', kind: 'carnival', url: 'https://www.carnival.com/Cruise-Ships/carnival-miracle' },
];

const num = (s) => (s == null ? null : Number(String(s).replace(/,/g, '')));
// 공식 페이지의 "제원" 문단만 잘라 낸다(sha256 은 이 문단 기준이라 광고·추천 영역이 바뀌어도 흔들리지 않는다)
const PARSE = {
  princess(t) {
    const i = t.indexOf('Facts about'); if (i < 0) return null;
    const seg = t.slice(i, i + 400).split(/ VIEW BRIDGE CAMS| Country:/)[0];
    const g = seg.match(/Guests ([\d,]+)/), ton = seg.match(/Tonnage: ([\d,]+)/), len = seg.match(/Length: ([\d,]+) feet/), crew = seg.match(/Crew ([\d,]+)/), inau = seg.match(/Inaugural Cruise: ([A-Z][a-z]+ \d{1,2}, (\d{4}))/), cab = seg.match(/Guest Cabins: ([\d,]+)/);
    return { seg, gross_tonnage: num(ton?.[1]), passengers: num(g?.[1]), length_ft: num(len?.[1]), crew: num(crew?.[1]), cabins: num(cab?.[1]), in_service_year: inau ? Number(inau[2]) : null, inaugural_cruise: inau?.[1] || null,
      quote: [ton && `Tonnage: ${ton[1]}`, g && `Guests ${g[1]}`, len && `Length: ${len[1]} feet`].filter(Boolean).join(' / ') };
  },
  carnival(t) {
    const m = t.match(/([\d,]+) Gross Tonnage ([\d,]+) Guest Capacity ([\d,]+) Length In Feet ([\d,]+) Onboard Crew/); if (!m) return null;
    return { seg: m[0], gross_tonnage: num(m[1]), passengers: num(m[2]), length_ft: num(m[3]), crew: num(m[4]), cabins: null, in_service_year: null, inaugural_cruise: null,
      quote: `${m[1]} Gross Tonnage ${m[2]} Guest Capacity ${m[3]} Length In Feet` };
  },
};

async function launch() {
  let chromium = null;
  try { chromium = (await import('playwright-core')).chromium; } catch {
    if (process.env.COLLECT_PLAYWRIGHT) chromium = createRequire(process.env.COLLECT_PLAYWRIGHT.replace(/[\\/]?$/, '/') + 'package.json')('playwright-core').chromium;
  }
  if (!chromium) throw new Error('playwright-core 없음(헤드리스 브라우저가 있어야 공식 배 페이지를 읽음)');
  return chromium.launch(process.env.COLLECT_CHROMIUM ? { executablePath: process.env.COLLECT_CHROMIUM } : {});
}

const comma = (n) => n.toLocaleString('en-US');
const browser = await launch();
const page = await browser.newPage({ userAgent: UA });
await page.route('**/*', (r) => (['image', 'font', 'media'].includes(r.request().resourceType()) ? r.abort() : r.continue()));
const lastHost = new Map(); const report = [];
try {
  for (const s of SHIPS) {
    const rb = await robotsAllows(s.url);
    if (!rb.ok) { report.push(`${s.name_ko}: robots 금지`); continue; }
    const host = new URL(s.url).host; const wait = 3000 - (Date.now() - (lastHost.get(host) || 0)); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    let text = '';
    try { const resp = await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 60000 }); if (resp && resp.status() >= 400) throw new Error('HTTP ' + resp.status()); await page.waitForTimeout(7000); text = (await page.innerText('body')).replace(/\s+/g, ' '); }
    catch (e) { report.push(`${s.name_ko}: 못 받음 ${e.message.slice(0, 60)}`); lastHost.set(host, Date.now()); continue; }
    lastHost.set(host, Date.now());
    const f = PARSE[s.kind](text);
    if (!f || !f.gross_tonnage || !f.passengers) { report.push(`${s.name_ko}: 제원 문단을 못 찾음`); continue; }
    const length_m = f.length_ft ? Math.round(f.length_ft * 0.3048) : null;
    const srcId = `${s.kind}-ship-${s.slug}`;
    const missing = ['gross_tonnage', 'passengers', 'length_ft', 'in_service_year'].filter((k) => f[k] == null);
    const P = path.join(DATA, `ship-${s.slug}.json`);
    const old = fs.existsSync(P) ? JSON.parse(fs.readFileSync(P, 'utf8')) : {};
    const facts = [
      { id: 'gt', label: '배 크기', text: `${comma(f.gross_tonnage)}톤`, value: f.gross_tonnage, unit: 'GT', src: srcId },
      { id: 'pax', label: '승객', text: `${comma(f.passengers)}명`, value: f.passengers, unit: '명', src: srcId },
      ...(length_m ? [{ id: 'len', label: '길이', text: `${length_m}m`, value: length_m, unit: 'm', note: `공식 표기 ${comma(f.length_ft)}피트를 미터로 바꿈`, src: srcId }] : []),
      ...(f.in_service_year ? [{ id: 'year', label: '첫 운항', text: `${f.in_service_year}년`, value: f.in_service_year, unit: '년', src: srcId }] : []),
    ];
    const doc = {
      ...old,
      schema_version: 1, id: `shp-${s.slug}`, kind: 'ship', slug: s.slug,
      title: old.title || `${s.name_ko}, 숫자로 보는 배`,
      summary: `배 크기 ${comma(f.gross_tonnage)}톤, 승객 ${comma(f.passengers)}명${length_m ? `, 길이 ${length_m}m` : ''}`,
      status: '확인됨', checked_at: TODAY, recheck_due: addMonths(TODAY, 3), scope_note: `${s.line} 공식 배 소개 페이지 기준`,
      line: s.line, name_ko: s.name_ko, name_en: s.name_en,
      gross_tonnage: f.gross_tonnage, passengers: f.passengers, length_m, length_ft: f.length_ft, crew: f.crew, ...(f.cabins ? { cabins: f.cabins } : {}),
      in_service_year: f.in_service_year, ...(f.inaugural_cruise ? { inaugural_cruise: f.inaugural_cruise } : {}),
      ...(missing.length ? { missing: missing.map((k) => ({ field: k, why: '공식 배 페이지에 없음(위키 등 비공식 출처는 쓰지 않음)' })) } : { missing: undefined }),
      sources: [{ id: srcId, name: `${s.line} 공식 — ${s.name_en}`, short: `${s.line.replace(' 크루즈', '')} 공식`, url: s.url, checked_at: TODAY, official_kind: 'cruise_line', quote: f.quote, sha256: crypto.createHash('sha256').update(f.seg).digest('hex') },
        ...(old.sources || []).filter((x) => x.id !== srcId)],
      facts: [...facts, ...(old.facts || []).filter((x) => !['gt', 'pax', 'len', 'year'].includes(x.id))],
    };
    if (!doc.missing) delete doc.missing;
    fs.writeFileSync(P, JSON.stringify(doc, null, 2) + '\n');
    report.push(`${s.name_ko}: ${comma(f.gross_tonnage)}톤 · ${comma(f.passengers)}명 · ${length_m ?? '?'}m · ${f.in_service_year ?? '연도 없음'}`);
  }
} finally { await browser.close(); }
console.log('[배 제원(공식)]\n' + report.join('\n'));
