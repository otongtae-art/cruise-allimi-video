// 일정 목록 수집에서 실패한 소스가 있으면 저장소 이슈로 알린다(cloud/alert.mjs 와 같은 방식).
// 같은 날 같은 제목 이슈가 열려 있으면 새로 열지 않는다. 다른 소스는 이미 갱신됐고, 실패한 소스는 지난 목록을 유지한다.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

let h;
try { h = JSON.parse(fs.readFileSync('data/catalog/health.json', 'utf8')); } catch (e) { h = { fails: ['health.json 을 읽지 못함(올리기 충돌 등): ' + e.message] }; }
if (!h.fails?.length) { console.log(`[catalog-alert] ${h.today} 실패 없음 (${h.count}편)`); process.exit(0); }
const repo = process.env.GITHUB_REPOSITORY;
const title = `크루즈 일정 목록 ${h.today} 일부 소스 실패`;
const body = [
  `${h.today} 일정 목록은 ${h.count}편으로 갱신됐고, 아래 소스는 지난 목록을 그대로 썼어요.`, '',
  ...h.fails.map((f) => `- ${f}`), '',
  `실행: ${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID || ''}`,
].join('\n');
let open = [];
try { open = execFileSync('gh', ['issue', 'list', '-R', repo, '--state', 'open', '--search', `"${title}" in:title`, '--json', 'number', '-q', '.[].number']).toString().trim().split(/\s+/).filter(Boolean); } catch {}
if (open.length) { console.log(`[catalog-alert] 이미 열린 알림 #${open[0]}`); process.exit(0); }
execFileSync('gh', ['issue', 'create', '-R', repo, '-t', title, '-b', body], { stdio: 'inherit' });
console.log(`::warning::${title}`);
