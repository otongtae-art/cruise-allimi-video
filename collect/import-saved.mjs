#!/usr/bin/env node
// "사람이 확인" 출처 가져오기 — 자동 수집이 안 되는 사이트(방화벽·robots·약관)를 사람이 브라우저로 열어
// 「다른 이름으로 저장(Ctrl+S, 웹페이지 HTML만)」한 파일을 같은 해석기로 읽어 상태 폴더에 넣는다.
// 실행: node collect/import-saved.mjs <저장한 파일.html> <원래 주소> ["확인한 사람·메모"]
// 지원: cruisetimetables.com 날짜 페이지·연도(기항) 페이지, cruisetmk 시크릿 딜 상세
// 다음 run.mjs 가 state/manual/*.json 을 읽어 정보 파일에 섞는다(출처마다 checked_by 가 남음).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { today } from './lib/html.mjs';
import { parseDayPage, parseYearPage } from './adapters/ctt.mjs';
import { parseDetail } from './adapters/tmk.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STATE = path.resolve(process.env.COLLECT_STATE || path.join(HERE, 'state'));
const [file, url, who = '사람이 브라우저로 열어 저장'] = process.argv.slice(2);
if (!file || !/^https:\/\//.test(url || '')) { console.error('쓰는 법: node collect/import-saved.mjs <저장한.html> <https://원래주소> ["확인한 사람"]'); process.exit(2); }
const html = fs.readFileSync(file, 'utf8');
const sha256 = crypto.createHash('sha256').update(html).digest('hex');
const meta = { url, checked_by: who, checked_at: today(), imported_at: new Date().toISOString(), sha256 };
let out;
if (/cruisetimetables\.com\/cruises-to-([a-z-]+)-\d{4}\.html/.test(url)) {
  const port = url.match(/cruises-to-([a-z]+)-/)[1];
  out = { kind: 'ctt-calls', ...meta, items: parseYearPage(html, port).map((r) => ({ ...r, fetched_at: meta.imported_at, sha256, page_url: url })) };
} else if (/cruisetimetables\.com\/(visiting|from)[a-z]+-\d{2}[a-z]{3}\d{4}\.html/.test(url)) {
  out = { kind: 'ctt-sailings', ...meta, items: parseDayPage(html, url).map((s) => ({ ...s, fetched_at: meta.imported_at, sha256 })) };
} else if (/cruisetmk\.(com|kr)\/wv\/secretdeal\/detail\?id=\d+/.test(url)) {
  out = { kind: 'tmk-deals', ...meta, items: [{ ...parseDetail(html, url), fetched_at: meta.imported_at, sha256 }] };
} else { console.error('지원하지 않는 주소예요: ' + url); process.exit(2); }
const dir = path.join(STATE, 'manual'); fs.mkdirSync(dir, { recursive: true });
const name = `${out.kind}-${sha256.slice(0, 10)}.json`;
fs.writeFileSync(path.join(dir, name), JSON.stringify(out, null, 2) + '\n');
console.log(`가져옴: ${out.items.length}건 → ${path.join(dir, name)}`);
