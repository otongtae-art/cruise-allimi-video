// 크루즈 꿀팁 사실 확인기(2026-12-10, 대장 요청). data/tips/<선사>.json 의 사실마다 공식 페이지를 다시 받아
//  - 수집기 UA·robots.txt 준수·같은 사이트 간격 3초·하루 1회
//  - 페이지 글자(공백 하나로)의 sha256 을 남기고, 근거 문구(quote_en, 15단어 이하)가 그 글자에 그대로 있는지 본다
//  - 있으면 verified=true. 없으면 verified=false + note(값이 바뀌었을 수 있음 → 사람이 다시 봄)
//  - 자바스크립트로 그리는 페이지는 playwright-core 가 있으면 헤드리스로 한 번 더 본다(없으면 그대로 false)
// 페이지 원문은 저장하지 않는다(주소·sha256·15단어 이하 인용만).
//   실행: node collect/tips.mjs [data/tips 경로]   (오프라인 검사만: --offline → 인용 길이·칸만 확인)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { get, robotsAllows } from './lib/http.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const DIR = path.resolve(process.argv.find((a, i) => i > 1 && !a.startsWith('--')) || path.join(HERE, '..', 'data', 'tips'));
const OFFLINE = process.argv.includes('--offline');
const UA = process.env.COLLECT_UA || 'Mozilla/5.0 (compatible; cruise-info-collector/0.1; +robots-respecting)';
const TODAY = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const norm = (t) => String(t).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;|&#8217;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
const key = (t) => norm(t).toLowerCase().replace(/[^a-z0-9$€£%.,/ ]/g, '');
const words = (q) => String(q || '').trim().split(/\s+/).filter(Boolean).length;

async function browserText(url) {
  let chromium = null;
  try { chromium = (await import('playwright-core')).chromium; } catch {
    if (process.env.COLLECT_PLAYWRIGHT) { const req = createRequire(process.env.COLLECT_PLAYWRIGHT.replace(/[\\/]?$/, '/') + 'package.json'); chromium = req('playwright-core').chromium; }
  }
  if (!chromium) return null;
  const b = await chromium.launch(process.env.COLLECT_CHROMIUM ? { executablePath: process.env.COLLECT_CHROMIUM } : {});
  try {
    const p = await b.newPage({ userAgent: UA });
    await p.route('**/*', (r) => (['image', 'font', 'media'].includes(r.request().resourceType()) ? r.abort() : r.continue()));
    const resp = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if ([403, 429, 503].includes(resp?.status())) return null;
    await p.waitForTimeout(6000);
    return norm(await p.innerText('body'));
  } finally { await b.close(); }
}

const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith('.json')) : [];
const pages = new Map(); // url → { text, sha256, status }
const lastHost = new Map();
const report = [];
for (const f of files) {
  const P = path.join(DIR, f); const doc = JSON.parse(fs.readFileSync(P, 'utf8'));
  let ok = 0; let total = 0;
  for (const it of doc.items || []) {
    total++;
    if (it.quote_en && words(it.quote_en) > 15) { it.verified = false; it.note = '인용이 15단어를 넘음'; continue; }
    if (it.manual) continue; // 자동 수집이 막힌 출처(사람이 확인한 값)
    if (OFFLINE || !it.url) { if (it.verified) ok++; continue; }
    if (!pages.has(it.url)) {
      let rec = { text: '', sha256: null, status: 'error' };
      try {
        const rb = await robotsAllows(it.url);
        if (!rb.ok) rec.status = 'robots 금지';
        else {
          const host = new URL(it.url).host; const wait = 3000 - (Date.now() - (lastHost.get(host) || 0)); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
          const r = await get(it.url, { minGapMs: 3000 }); lastHost.set(host, Date.now());
          // 페이지 글자 + 스크립트 안 JSON 에 든 글자(도움말 페이지가 본문을 JSON 으로 싣는 경우)
          const BS = String.fromCharCode(92);
          const inScript = String(r.text).split(BS + 'u003c').join('<').split(BS + 'u003e').join('>').split(BS + 'u0026').join('&').split(BS + '"').join('"').split(BS + 'n').join(' ');
          rec = { text: norm(r.text) + ' ' + norm(inScript.replace(/<\/?script[^>]*>/gi, ' ')), status: 'ok' };
        }
      } catch (e) { rec.status = e.message.slice(0, 80); }
      pages.set(it.url, rec);
    }
    const rec = pages.get(it.url);
    let found = rec.text && it.quote_en && key(rec.text).includes(key(it.quote_en));
    if (!found && rec.status === 'ok' && it.quote_en && !rec.browser) {
      try { const t = await browserText(it.url); rec.browser = true; if (t) { rec.text = rec.text + ' ' + t; found = key(rec.text).includes(key(it.quote_en)); } } catch { /* 브라우저 없음 */ }
    }
    if (rec.text && !rec.sha256) rec.sha256 = crypto.createHash('sha256').update(rec.text).digest('hex');
    const prevSha = it.sha256;
    it.checked_at = TODAY; it.sha256 = rec.sha256 || it.sha256 || null; it.verified = !!found;
    if (found) { delete it.note; ok++; } else it.note = rec.status !== 'ok' ? `페이지 못 받음: ${rec.status}` : '근거 문구가 지금 페이지에 없음(값이 바뀌었을 수 있음, 사람이 다시 봄)';
    if (prevSha && rec.sha256 && prevSha !== rec.sha256) it.page_changed_at = TODAY;
  }
  doc.checked_at = OFFLINE ? doc.checked_at : TODAY;
  doc.fill = { verified: ok, total };
  fs.writeFileSync(P, JSON.stringify(doc, null, 2) + '\n');
  report.push(`${f}: 확인 ${ok}/${total}`);
}
console.log('[꿀팁 확인] ' + (report.join(', ') || '파일 없음'));
