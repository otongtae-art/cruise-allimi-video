// 한국 사람 기준 정보: 출발 항구 도시까지 인천 직항이 있는지, 시차, 원화 환산용 환율.
// 조사(2026-12-07):
// - 직항: 위키백과 영어판 'Incheon International Airport'의 "Airlines and destinations" 절. 일반 문서 경로라 robots 허용.
//   CC BY-SA. 항공사 공식 시간표가 아니므로 "참고"로만 쓰고 기준일을 적는다. 계절편이 섞일 수 있다.
//   공식 대안: 공공데이터포털 인천국제공항공사 운항 정보 API(인증키 필요 → 대표 가입 뒤).
// - 환율: frankfurter.app(유럽중앙은행 기준환율, 무료·키 없음). 은행 고시 환율과 조금 다르다 → "대략 환산"으로만.
//   공식 대안: 한국은행 ECOS / 한국수출입은행 환율 API(둘 다 인증키 필요 → 대표 가입 뒤).
import { get } from '../lib/http.mjs';

export const SOURCES = {
  wiki_icn: { id: 'wiki-icn', name: '위키백과 Incheon International Airport — Airlines and destinations', short: '위키백과(인천공항 취항지)', url: 'https://en.wikipedia.org/wiki/Incheon_International_Airport#Airlines_and_destinations', tier: 'reference', license: 'CC BY-SA 4.0' },
  exim: { id: 'exim-usd', name: '한국수출입은행 — 환율정보(매매기준율) 오픈 API', short: '한국수출입은행', url: 'https://www.koreaexim.go.kr/ir/HPHKIR020M01?apino=2', official_kind: 'government', tier: 'official' },
  fx: { id: 'fx-ecb', name: '유럽중앙은행 기준환율(frankfurter.app)', short: '유럽중앙은행 기준환율', url: 'https://api.frankfurter.app/latest?from=USD', tier: 'reference' },
};

// 항구(한국어 이름) → 가까운 공항 도시. airport: 위키 목록에서 찾을 낱말, tz: 시차 계산용
// transfer: 공항에서 항구까지(사실로 확인된 거리만 적음. 모르면 비움)
export const GATEWAY = {
  '바르셀로나': { airport: 'Barcelona', city: '바르셀로나', tz: 'Europe/Madrid' },
  '치비타베키아': { airport: 'Rome–Fiumicino', city: '로마', tz: 'Europe/Rome' },
  '로마': { airport: 'Rome–Fiumicino', city: '로마', tz: 'Europe/Rome' },
  '피레우스': { airport: 'Athens', city: '아테네', tz: 'Europe/Athens' },
  '아테네': { airport: 'Athens', city: '아테네', tz: 'Europe/Athens' },
  '이스탄불': { airport: 'Istanbul', city: '이스탄불', tz: 'Europe/Istanbul' },
  '베네치아': { airport: 'Venice', city: '베네치아', tz: 'Europe/Rome' },
  '코펜하겐': { airport: 'Copenhagen', city: '코펜하겐', tz: 'Europe/Copenhagen' },
  '암스테르담': { airport: 'Amsterdam', city: '암스테르담', tz: 'Europe/Amsterdam' },
  '사우샘프턴': { airport: 'London–Heathrow', city: '런던', tz: 'Europe/London' },
  '오슬로': { airport: 'Oslo', city: '오슬로', tz: 'Europe/Oslo' },
  '시애틀': { airport: 'Seattle', city: '시애틀', tz: 'America/Los_Angeles' },
  '밴쿠버': { airport: 'Vancouver', city: '밴쿠버', tz: 'America/Vancouver' },
  '앵커리지': { airport: 'Anchorage', city: '앵커리지', tz: 'America/Anchorage' },
  '휘티어': { airport: 'Anchorage', city: '앵커리지', tz: 'America/Anchorage' },
  '수어드': { airport: 'Anchorage', city: '앵커리지', tz: 'America/Anchorage' },
  '로스앤젤레스': { airport: 'Los Angeles', city: '로스앤젤레스', tz: 'America/Los_Angeles' },
  '포트로더데일': { airport: 'Fort Lauderdale', city: '포트로더데일', tz: 'America/New_York' },
  '마이애미': { airport: 'Miami', city: '마이애미', tz: 'America/New_York' },
  '포트커내버럴': { airport: 'Orlando', city: '올랜도', tz: 'America/New_York' },
  '뉴욕': { airport: 'New York–JFK', city: '뉴욕', tz: 'America/New_York' },
  '시드니': { airport: 'Sydney', city: '시드니', tz: 'Australia/Sydney' },
  '브리즈번': { airport: 'Brisbane', city: '브리즈번', tz: 'Australia/Brisbane' },
  '멜버른': { airport: 'Melbourne', city: '멜버른', tz: 'Australia/Melbourne' },
  '오클랜드': { airport: 'Auckland', city: '오클랜드', tz: 'Pacific/Auckland' },
  '싱가포르': { airport: 'Singapore', city: '싱가포르', tz: 'Asia/Singapore' },
  '방콕': { airport: 'Bangkok–Suvarnabhumi', city: '방콕', tz: 'Asia/Bangkok' },
  '램차방': { airport: 'Bangkok–Suvarnabhumi', city: '방콕', tz: 'Asia/Bangkok' },
  '홍콩': { airport: 'Hong Kong', city: '홍콩', tz: 'Asia/Hong_Kong' },
  '도쿄': { airport: 'Tokyo–Narita', city: '도쿄', tz: 'Asia/Tokyo' },
  '요코하마': { airport: 'Tokyo–Narita', city: '도쿄', tz: 'Asia/Tokyo' },
  '고베': { airport: 'Osaka–Kansai', city: '오사카', tz: 'Asia/Tokyo' },
  '오사카': { airport: 'Osaka–Kansai', city: '오사카', tz: 'Asia/Tokyo' },
  '후쿠오카': { airport: 'Fukuoka', city: '후쿠오카', tz: 'Asia/Tokyo' },
  '지룽': { airport: 'Taipei–Taoyuan', city: '타이베이', tz: 'Asia/Taipei' },
  '상하이': { airport: 'Shanghai–Pudong', city: '상하이', tz: 'Asia/Shanghai' },
  '호놀룰루': { airport: 'Honolulu', city: '호놀룰루', tz: 'Pacific/Honolulu' },
};

/** 한국 기준 시차(시간). +면 한국보다 늦음 표시용: 한국 정오일 때 그곳 시각 차이 */
export function hoursFromKorea(tz, date) {
  const d = new Date(`${date}T12:00:00Z`);
  const off = (zone) => { const p = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d); const g = (t) => Number(p.find((x) => x.type === t).value); return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute')) - d.getTime()) / 36e5; };
  return off(tz) - off('Asia/Seoul');
}

/** 위키 인천공항 문서에서 취항지 절의 글자만 */
export function destinationsText(html) {
  const i = html.indexOf('id="Airlines_and_destinations"'); if (i < 0) return '';
  const j = html.indexOf('id="Cargo"', i);
  return html.slice(i, j > 0 ? j : i + 400000).replace(/<sup[\s\S]*?<\/sup>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#160;|&nbsp;/g, ' ').replace(/\s+/g, ' ');
}

export async function run({ rawDir } = {}) {
  const errors = []; let destText = ''; let fx = null; let wikiAt = null;
  try {
    const r = await get(SOURCES.wiki_icn.url.split('#')[0], { rawDir });
    destText = destinationsText(r.text); wikiAt = r.fetched_at;
    if (destText.length < 5000) errors.push('위키 취항지 절을 못 찾음(문서 구조 바뀜?)');
  } catch (e) { errors.push('wiki-icn ' + e.message); }
  try {
    const r = await get('https://api.frankfurter.app/latest?from=USD&to=KRW,EUR,GBP,AUD,JPY,CAD', { accept: 'application/json' });
    const j = JSON.parse(r.text);
    // 1 외화당 원화: USD 는 바로, 나머지는 KRW/외화
    const krw = j.rates.KRW;
    fx = { date: j.date, base: 'ECB', per: { USD: krw, ...Object.fromEntries(Object.entries(j.rates).filter(([k]) => k !== 'KRW').map(([k, v]) => [k, Math.round((krw / v) * 100) / 100])) }, fetched_at: r.fetched_at };
  } catch (e) { errors.push('fx ' + e.message); }
  const direct = {};
  if (destText) for (const [port, g] of Object.entries(GATEWAY)) direct[port] = destText.includes(g.airport);
  // 수출입은행 매매기준율(공식). 인증키(EXIM_KEY, 무료 가입)가 있을 때만. 홈페이지 환율 화면은 봇 확인(쿠키 되돌림)이 있어 열지 않는다.
  // 키가 주소에 들어가므로 get()(요청 기록에 주소가 남음) 대신 fetch 를 쓰고, 기록·오류에는 키 없는 주소만 남긴다
  let fxExim = null;
  if (process.env.EXIM_KEY) {
    for (let back = 0; back < 6 && !fxExim; back++) { // 주말·공휴일·오전 11시 전은 빈 결과 → 하루씩 앞으로
      const d = new Date(Date.now() + 9 * 3600e3 - back * 864e5).toISOString().slice(0, 10);
      try {
        if (back) await new Promise((r) => setTimeout(r, 2000));
        const r = await fetch(`https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON?authkey=${encodeURIComponent(process.env.EXIM_KEY)}&searchdate=${d.replace(/-/g, '')}&data=AP01`, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; cruise-info-collector/0.1; +robots-respecting)', accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
        const j = await r.json().catch(() => null);
        if (!Array.isArray(j) || !j.length) continue;
        const per = {};
        for (const x of j) { const m = String(x.cur_unit).match(/^([A-Z]{3})(?:\((\d+)\))?$/); const v = Number(String(x.deal_bas_r).replace(/,/g, '')); if (m && v) per[m[1]] = Math.round((v / Number(m[2] || 1)) * 100) / 100; }
        if (per.USD) fxExim = { date: d, base: '수출입은행 매매기준율', src: 'exim-usd', per, fetched_at: new Date().toISOString() };
      } catch (e) { errors.push('exim ' + d + ' ' + e.name); }
    }
    if (!fxExim) errors.push('exim 최근 6일 결과 없음');
  }
  return { direct, fx, fx_exim: fxExim, wiki_checked_at: wikiAt?.slice(0, 10) || null, errors };
}

/** 항구 하나의 한국 기준 정보 */
export function accessOf(port, date, info) {
  const g = GATEWAY[port]; if (!g) return null;
  const h = hoursFromKorea(g.tz, date);
  const direct = info?.direct?.[port];
  return {
    gateway_city: g.city, gateway_airport: g.airport,
    direct_from_icn: direct === undefined ? null : direct,
    direct_text: direct === undefined ? null : direct ? `인천에서 ${g.city} 직항 있음` : `인천에서 ${g.city} 직항 없음(경유)`,
    direct_src: 'wiki-icn', direct_checked_at: info?.wiki_checked_at || null,
    time_diff_h: h, time_diff_text: h === 0 ? '시차 없음' : `한국보다 ${Math.abs(h)}시간 ${h < 0 ? '늦음' : '빠름'}`,
  };
}
export const krwOf = (amount, cur, fx) => (fx?.per?.[cur] ? Math.round((amount * fx.per[cur]) / 10000) * 10000 : null);
