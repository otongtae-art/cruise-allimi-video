// 저장소 data/*.json — 제작 세션이 선사·항만 공식 페이지로 확인해 둔 값(official_kind 있는 출처)을 수집 결과에 섞는다.
// 네트워크를 쓰지 않는다. 확인일이 오래된 값은 recheck_due 를 보고 '재확인 필요'로 표시한다.
import fs from 'node:fs';
import path from 'node:path';
import { KOREA_PORTS } from '../lib/names.mjs';

export function run({ dataDir, today }) {
  const sailings = []; const ships = {}; const sources = {};
  if (!fs.existsSync(dataDir)) return { sailings, ships, sources };
  for (const f of fs.readdirSync(dataDir).filter((x) => x.endsWith('.json'))) {
    let j; try { j = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')); } catch { continue; }
    const srcById = Object.fromEntries((j.sources || []).map((s) => [s.id, s]));
    for (const s of j.sources || []) sources[s.id] = { ...s, from_file: 'data/' + f };
    const stale = j.recheck_due && j.recheck_due < today;
    for (const s of j.sailings || []) {
      const src = srcById[s.src] || j.sources?.[0] || {};
      if (!src.official_kind) continue; // 공식 출처 붙은 것만
      sailings.push({
        id: `repo-${(s.ship || '').replace(/\s+/g, '')}-${s.depart_date}-${s.embark_port}`,
        source_id: 'repo', page_url: src.url, official_url: src.url, official_kind: src.official_kind, src_id: src.id,
        ship: s.ship, line: s.line, depart_date: s.depart_date, arrive_date: s.arrive_date || null, nights: s.nights ?? null,
        embark_port: s.embark_port, disembark_port: s.disembark_port, route: s.route || [], note: s.note || null,
        itinerary: (s.route || []).map((p, i) => ({ date: i === 0 ? s.depart_date : null, port: p })),
        korea_ports: [...new Set((s.route || []).filter((p) => KOREA_PORTS.has(p)))],
        korea_departure: KOREA_PORTS.has(s.embark_port),
        quote: src.quote || '', quote_found: null, checked_at: src.checked_at || j.checked_at, stale,
        from_file: 'data/' + f,
      });
    }
    if (j.kind === 'ship') ships[j.name_en || j.slug] = { file: 'data/' + f, j, stale };
  }
  return { sailings, ships, sources };
}
