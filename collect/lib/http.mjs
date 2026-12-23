// 예의 바른 가져오기: robots.txt 확인 → 같은 사이트는 간격 두고 → 원문 해시 보관
// 로그인·쿠키·비밀값은 쓰지 않는다. 사람 개인정보를 담는 페이지(회원·예약 조회)는 주소 목록에 넣지 않는다.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const UA = process.env.COLLECT_UA || 'Mozilla/5.0 (compatible; cruise-info-collector/0.1; +robots-respecting)';
// 수집기임을 숨기지 않는다: 브라우저인 척하는 UA 는 쓰지 않는다. 방화벽이 이 UA 를 막는 사이트는 자동 수집 대상이 아니다(사람이 확인).

const lastHit = new Map();      // host → 마지막 요청 시각
const robotsCache = new Map();  // origin → {rules, delay}
export const log = [];          // 이번 실행의 요청 기록 (url, status, sha256, bytes)

// 기록에 남기는 주소에서 인증키 칸을 지운다(serviceKey, key, token 등)
export const redact = (u) => String(u).replace(/([?&](?:serviceKey|key|apikey|api_key|token|access_token)=)[^&]*/gi, '$1***');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseRobots(txt) {
  // User-agent: * 그룹만 본다(우리 UA 를 따로 적은 사이트는 없음 — 조사 2026-12-07)
  const groups = []; let cur = null; let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) continue;
    const k = m[1].toLowerCase(); const v = m[2].trim();
    if (k === 'user-agent') {
      if (!lastWasAgent) { cur = { agents: [], dis: [], allow: [], delay: 0 }; groups.push(cur); }
      cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue;
    }
    lastWasAgent = false; if (!cur) continue;
    if (k === 'disallow' && v) cur.dis.push(v);
    if (k === 'allow' && v) cur.allow.push(v);
    if (k === 'crawl-delay') cur.delay = Math.max(cur.delay, Number(v) || 0);
  }
  const star = groups.filter((g) => g.agents.includes('*'));
  return {
    dis: star.flatMap((g) => g.dis), allow: star.flatMap((g) => g.allow),
    delay: Math.max(0, ...star.map((g) => g.delay)),
  };
}

function pathMatch(rule, p) {
  const re = new RegExp('^' + rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
  return re.test(p);
}

export async function robotsAllows(url) {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let rules = { dis: [], allow: [], delay: 0 };
    try {
      const r = await fetch(u.origin + '/robots.txt', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
      const t = r.ok ? await r.text() : '';
      if (r.ok && !/<html/i.test(t.slice(0, 300))) rules = parseRobots(t);
      // 401/403 으로 robots.txt 자체를 막으면 전체 금지로 본다(구글 기준)
      if (r.status === 401 || r.status === 403) rules = { dis: ['/'], allow: [], delay: 0 };
    } catch { /* 못 받으면 제한 없음으로 본다 */ }
    robotsCache.set(u.origin, rules);
  }
  const { dis, allow, delay } = robotsCache.get(u.origin);
  const p = u.pathname + u.search;
  const d = dis.filter((r) => pathMatch(r, p)).sort((a, b) => b.length - a.length)[0];
  const a = allow.filter((r) => pathMatch(r, p)).sort((a, b) => b.length - a.length)[0];
  return { ok: !d || (!!a && a.length >= d.length), delay };
}

/**
 * 페이지 하나 가져오기. 반환 {status, text, sha256, fetched_at, url}
 * opts.minGapMs: 같은 사이트 요청 간격(기본 2000ms, robots crawl-delay 가 더 크면 그것)
 * opts.rawDir: 원문 보관 폴더(없으면 보관 안 함)
 * opts.method/body/contentType: 공개 목록이 POST 폼으로만 열리는 곳(2026-12-19 참좋은여행 상품 목록)
 */
export async function get(url, opts = {}) {
  const robots = await robotsAllows(url);
  if (!robots.ok) throw new Error('robots.txt 가 막은 주소: ' + redact(url));
  const host = new URL(url).host;
  const gap = Math.max(opts.minGapMs ?? 2000, robots.delay * 1000);
  const wait = (lastHit.get(host) || 0) + gap - Date.now();
  if (wait > 0) await sleep(wait);
  let lastErr;
  for (let i = 0; i < (opts.tries ?? 3); i++) { // tries: 1 이면 실패해도 다시 부르지 않는다(팬스타)
    lastHit.set(host, Date.now());
    try {
      const r = await fetch(url, {
        method: opts.method || 'GET',
        ...(opts.body ? { body: opts.body } : {}),
        headers: {
          ...(opts.body ? { 'content-type': opts.contentType || 'application/x-www-form-urlencoded; charset=UTF-8' } : {}),
          ...(opts.headers || {}),
          'user-agent': UA,
          'accept-language': 'ko-KR,ko;q=0.9,en;q=0.8',
          accept: opts.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(opts.timeoutMs || 30000),
      });
      const text = await r.text();
      const sha256 = crypto.createHash('sha256').update(text).digest('hex');
      const fetched_at = new Date().toISOString();
      log.push({ url: redact(url), status: r.status, sha256, bytes: text.length, fetched_at });
      if (r.status === 429 && opts.noRetry429) return { status: 429, text, sha256, fetched_at, url: r.url || url }; // 막힘 신호면 다시 부르지 않는다
      if (r.status >= 500 || r.status === 429) { lastErr = new Error('HTTP ' + r.status); await sleep(3000 * (i + 1)); continue; }
      if (opts.rawDir && r.ok) {
        fs.mkdirSync(opts.rawDir, { recursive: true });
        fs.writeFileSync(path.join(opts.rawDir, sha256.slice(0, 16) + '.html'), text);
      }
      return { status: r.status, text, sha256, fetched_at, url: r.url || url };
    } catch (e) { lastErr = e; await sleep(2000 * (i + 1)); }
  }
  throw lastErr;
}
