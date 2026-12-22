// 프린세스 진단(12-23): 클라우드에서 요금·펼치기 단추가 안 나오는 까닭을 본다. 3쪽만 열고, 막히면 멈춘다(우회 없음). 저장·커밋 없음
import { createRequire } from 'node:module';
import { robotsAllows } from './lib/http.mjs';
import { parseDetail, skipReq } from './adapters/princess.mjs';
const req = createRequire(process.env.COLLECT_PLAYWRIGHT.replace(/[\\/]?$/, '/') + 'package.json');
const { chromium } = req('playwright-core');
const UA = 'Mozilla/5.0 (compatible; cruise-info-collector/0.1; +robots-respecting)';
const b = await chromium.launch(); const p = await b.newPage({ userAgent: UA });
await p.route('**/*', (r) => (skipReq(r.request().resourceType(), r.request().url()) ? r.abort() : r.continue()));
const clean = (u) => { const x = new URL(u); return x.host + x.pathname; }; // 물음표 뒤(열쇠가 있을 수 있음)는 남기지 않는다
let bad = [], api = [];
p.on('response', (r) => { const t = r.request().resourceType(); if (r.status() >= 400) bad.push(`${r.status()} ${clean(r.url())}`); else if (['xhr', 'fetch'].includes(t) && /princess/.test(r.url())) api.push(`${r.status()} ${clean(r.url())}`); });
p.on('requestfailed', (r) => { if (!skipReq(r.resourceType(), r.url())) bad.push(`${r.failure()?.errorText} ${clean(r.url())}`); });
for (const c of ['M710', 'H702', 'Y703']) {
  const url = 'https://www.princess.com/itinerary-details?voyageCode=' + c;
  if (!(await robotsAllows(url)).ok) { console.log('robots 금지'); break; }
  bad = []; api = []; const t0 = Date.now(); const el = () => ((Date.now() - t0) / 1000).toFixed(1) + '초';
  const r = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  console.log(`== ${c} HTTP ${r?.status()}`); if ([401, 403, 429].includes(r?.status())) break;
  console.log('요금 문장', await p.waitForFunction(() => /Prices are an average|Price in USD, avg/.test(document.body.innerText), null, { timeout: 15000 }).then(el, () => '15초 안에 없음'));
  console.log('일정표', await p.waitForFunction(() => /DAY 1\s/.test(document.body.innerText), null, { timeout: 7000 }).then(el, () => '없음'));
  const dlg = () => p.evaluate(() => [...document.querySelectorAll('dialog[open],[role=dialog],[aria-modal=true]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => ({ tag: e.tagName, id: e.id, cls: String(e.className).slice(0, 80), text: e.innerText.replace(/\s+/g, ' ').slice(0, 400), buttons: [...e.querySelectorAll('button,a')].map((x) => (x.getAttribute('aria-label') || x.innerText || '').trim().slice(0, 40)).slice(0, 12) })));
  await p.waitForTimeout(3000); console.log('떠 있는 창:', JSON.stringify(await dlg(), null, 1));
  console.log('펼치기', await p.click('text=View Full Itinerary', { timeout: 3000 }).then(() => '눌림', (e) => e.message.replace(/\s+/g, ' ').slice(-500)));
  await p.waitForTimeout(1500); const t = (await p.innerText('body')).replace(/\s+/g, ' ');
  const i = t.indexOf('Select Stateroom Type'); console.log('요금 칸:', t.slice(i, i + 350)); const d = parseDetail(t, c, url); console.log('읽은 결과:', d ? `${d.nights}박 요금 ${d.fares.length}개 일정 ${d.itinerary.length}일 ${d.route.join('>')} | ${d.cond}` : '못 읽음'); console.log('날:', [...t.matchAll(/DAY (\d+) /g)].map((m) => m[1]).join(','));
  console.log('실패한 요청:', [...new Set(bad)].slice(0, 25).join('\n   ')); console.log('성공한 자료 요청:', [...new Set(api)].slice(0, 25).join('\n   '));
  await p.waitForTimeout(3000);
}
await b.close();
