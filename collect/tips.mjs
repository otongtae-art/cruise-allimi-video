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
// 12-22: 한글을 지우지 않는다(지우면 한국어 인용이 빈 글자가 되어 늘 '있다'로 나왔음). ∙·• 같은 가운뎃점은 공백으로
const key = (t) => norm(t).replace(/&#8729;|&#183;|[∙·•]/g, ' ').toLowerCase().replace(/[^a-z0-9가-힣$€£%.,/ ]/g, '').replace(/\s+/g, ' ').trim();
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

// 공식 페이지에 인용 문장이 그대로 있는지. unknown = 이번에 못 봄(접속 실패·브라우저 없음) → 지난 결과 유지
async function checkQuote(url, quote) {
  if (!pages.has(url)) {
    let rec = { text: '', sha256: null, status: 'error' };
    try {
      const rb = await robotsAllows(url);
      if (!rb.ok) rec.status = 'robots 금지';
      else {
        const host = new URL(url).host; const wait = 3000 - (Date.now() - (lastHost.get(host) || 0)); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        const r = await get(url, { minGapMs: 3000 }); lastHost.set(host, Date.now());
        if (r.status >= 400) rec.status = 'HTTP ' + r.status;
        else {
          // 페이지 글자 + 스크립트 안 JSON 에 든 글자(도움말 페이지가 본문을 JSON 으로 싣는 경우)
          const BS = String.fromCharCode(92);
          const inScript = String(r.text).split(BS + 'u003c').join('<').split(BS + 'u003e').join('>').split(BS + 'u0026').join('&').split(BS + '"').join('"').split(BS + 'n').join(' ');
          const text = norm(r.text) + ' ' + norm(inScript.replace(/<\/?script[^>]*>/gi, ' '));
          rec = { text, status: 'ok', sha256: crypto.createHash('sha256').update(norm(r.text)).digest('hex') };
        }
      }
    } catch (e) { rec.status = e.message.slice(0, 80); }
    pages.set(url, rec);
  }
  const rec = pages.get(url);
  let found = !!(rec.text && quote && key(rec.text).includes(key(quote)));
  let unknown = rec.status !== 'ok' && rec.status !== 'robots 금지'; // 받기 실패(일시적일 수 있음) → 지난 결과 유지
  if (!found && rec.status === 'ok' && quote) {
    if (!rec.browser) {
      rec.browser = 'none';
      try { const t = await browserText(url); /* 쿠키 창만 보인 짧은 화면은 못 봄 */ if (t && t.length > 1500) { rec.text = rec.text + ' ' + t; rec.browser = 'ok'; } } catch { /* 브라우저 없음·막힘 */ }
    }
    found = key(rec.text).includes(key(quote));
    if (!found && rec.browser !== 'ok') unknown = true; // 브라우저로 못 봤으면 판단 보류
  }
  return { rec, found, unknown };
}

const files = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith('.json')) : [];
const pages = new Map(); // url → { text, sha256, status }
const lastHost = new Map();
const report = [];
const changes = []; // 이번에 verified 가 true → false 로 바뀐 항목(주간보고 목록)
const CHANGES = path.join(DIR, '_changes.jsonl');
for (const f of files.filter((x) => !x.startsWith('_'))) {
  const P = path.join(DIR, f); const doc = JSON.parse(fs.readFileSync(P, 'utf8'));
  const before = new Map((doc.items || []).map((x) => [x.id, !!x.verified]));
  for (const it of doc.items || []) {
    if (it.topic === 'summary') continue; // 요약은 아래에서 근거로 다시 계산
    // 이야기 창고(data/stories, 12-22): 항목마다 사실 여러 개. 하나라도 문장이 바뀌면 그 항목 verified=false,
    // 못 읽은 사실만 있으면(접속 실패·차단) 지난 verified 를 그대로 두고 '확인 못 함'으로 적는다
    if (Array.isArray(it.facts)) {
      if (OFFLINE) continue;
      let changed = 0, unk = 0;
      for (const fct of it.facts) {
        const q = fct.quote_check || fct.quote;
        if (!fct.url || !q) { fct.check = 'unknown'; fct.check_note = '주소나 인용 없음'; unk++; continue; }
        if (words(q) > 15) { fct.check = 'changed'; fct.check_note = '인용이 15단어를 넘음'; changed++; continue; }
        const { rec, found, unknown } = await checkQuote(fct.url, q);
        if (unknown || rec.status === 'robots 금지') { fct.check = 'unknown'; fct.check_note = `이번에 못 봄(${rec.status === 'ok' ? '브라우저 없음·막힘' : rec.status})`; unk++; continue; }
        fct.checked_at = TODAY; fct.check = found ? 'ok' : 'changed';
        if (found) delete fct.check_note; else { fct.check_note = '인용 문장이 지금 페이지에 없음(바뀌었을 수 있음, 사람이 다시 봄)'; changed++; }
      }
      if (changed) { it.verified = false; it.note_check = `문장이 바뀐 사실 ${changed}개`; }
      else if (unk) it.note_check = `확인 못 한 사실 ${unk}개(지난 결과 유지)`;
      else { it.verified = true; delete it.note_check; it.checked_at = TODAY; }
      continue;
    }
    if (it.quote_en && words(it.quote_en) > 15) { it.verified = false; it.note = '인용이 15단어를 넘음'; continue; }
    if (it.manual) continue; // 사람이 공식 페이지를 보고 확인한 값
    if (OFFLINE || !it.url) continue;
    const { rec, found, unknown } = await checkQuote(it.url, it.quote_en);
    if (unknown) { it.note = `이번에 못 봄(${rec.status === 'ok' ? '브라우저 없음·막힘' : rec.status}), 지난 결과 유지`; continue; }
    const prevSha = it.sha256;
    it.checked_at = TODAY; it.sha256 = rec.sha256 || it.sha256 || null; it.verified = found;
    if (found) delete it.note; else it.note = rec.status !== 'ok' ? `페이지 못 받음: ${rec.status}` : '근거 문구가 지금 페이지에 없음(값이 바뀌었을 수 있음, 사람이 다시 봄)';
    if (prevSha && rec.sha256 && prevSha !== rec.sha256) it.page_changed_at = TODAY;
  }
  // 같은 conflict 무리 안에서 공식 페이지끼리 값이 다르면 모두 보류(같아지면 다음 확인 때 풀림)
  const groups = {};
  for (const it of doc.items || []) if (it.conflict) (groups[it.conflict] ||= []).push(it);
  for (const [g, list] of Object.entries(groups)) {
    const vals = new Set(list.map((x) => String(x.value)));
    for (const it of list) {
      if (vals.size > 1) { if (it.verified) it.note = `공식 페이지끼리 값이 다름(${[...vals].join(' / ')}) → 같아질 때까지 안 씀`; it.verified = false; it.held = g; }
      else delete it.held;
    }
  }
  // 요약(입국 등): from 근거가 모두 verified 또는 manual 일 때만 verified
  const byId = new Map((doc.items || []).map((x) => [x.id, x]));
  for (const it of doc.items || []) {
    if (it.topic !== 'summary' || !Array.isArray(it.from)) continue;
    const src = it.from.map((id) => byId.get(id));
    it.verified = src.every((x) => x && (x.verified || x.manual));
    it.checked_at = src.map((x) => x?.checked_at).filter(Boolean).sort()[0] || it.checked_at || null;
    if (!it.verified) it.waiting_on = src.filter((x) => !x || !(x.verified || x.manual)).map((x) => x?.id); else delete it.waiting_on;
  }
  let ok = 0;
  for (const it of doc.items || []) {
    if (it.verified || it.manual) ok++;
    if (before.get(it.id) && !it.verified && !it.manual) { it.changed_at = TODAY; changes.push({ file: f, id: it.id, fact_ko: it.fact_ko || it.question, url: it.url || it.facts?.find((x) => x.check === 'changed')?.url, why: it.note || it.note_check || (it.waiting_on ? '근거 미확인: ' + it.waiting_on.join(',') : '') }); }
  }
  if (!OFFLINE) doc.checked_at = TODAY;
  doc.fill = { verified: ok, total: (doc.items || []).length };
  fs.writeFileSync(P, JSON.stringify(doc, null, 2) + '\n');
  report.push(`${f}: 확인 ${ok}/${doc.fill.total}`);
}
if (!OFFLINE) fs.appendFileSync(CHANGES, JSON.stringify({ date: TODAY, changed: changes }) + '\n');
console.log('[꿀팁 확인] ' + (report.join(', ') || '파일 없음'));
console.log(changes.length ? `[바뀐 항목 ${changes.length}개]\n` + changes.map((c) => `- ${c.file} ${c.id}: ${c.fact_ko} — ${c.why}`).join('\n') : '[바뀐 항목 없음]');
