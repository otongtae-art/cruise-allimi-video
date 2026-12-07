// 콘텐츠_기준.md 2장 "반드시 들어갈 것" 검사 — 정보 파일 하나를 보고 종류별 필수 칸이 다 찼는지 판정한다.
// 금액은 DATA_FORMAT.md 8장 조건 칸(amount·currency·per·occupancy·cabin·tax_included·checked_at·source)이 다 차야 "금액 있음"으로 본다.
export const FARE_KEYS = ['amount', 'currency', 'per', 'occupancy', 'cabin', 'tax_included', 'checked_at', 'source'];
export const fareComplete = (f) => !!f && FARE_KEYS.every((k) => f[k] !== undefined && f[k] !== null && f[k] !== '');

const has = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
const row = (item, ok, detail = '') => ({ item, ok: !!ok, detail });

export function check(info) {
  const t = { 1: '①', 2: '②', 3: '③', 4: '④', 5: '⑤', 6: '⑥' }[info.brief?.type] || info.brief?.type;
  const items = [];
  const S = info.sailings || [];
  const sailOk = (s) => has(s.ship) && has(s.embark_port) && has(s.depart_date) && has(s.nights);
  if (t === '①') {
    const s = S[0] || {};
    items.push(row('배 이름', has(s.ship), s.ship));
    items.push(row('출발 항구', has(s.embark_port), s.embark_port));
    items.push(row('날짜', has(s.depart_date), s.depart_date));
    items.push(row('기간', has(s.nights), s.nights && s.nights + '박'));
    items.push(row('주요 기항지', (s.route || []).length >= 2, (s.route || []).join('→')));
    const f = (info.fares || []).find(fareComplete);
    items.push(row('시작 금액(조건 포함) 또는 예약 열리는 날', !!f || has(info.booking_opens), f ? `${f.amount} ${f.currency} ${f.per} ${f.occupancy} ${f.cabin}` : (info.booking_opens || '조건 다 찬 금액 없음')));
  } else if (t === '②') {
    const picks = info.picks || [];
    items.push(row('고른 기준 한 줄', has(info.pick_rule), info.pick_rule));
    items.push(row('후보 2개 이상', picks.length >= 2, picks.length + '개'));
    picks.forEach((p, i) => {
      items.push(row(`후보${i + 1} 배·날짜·기간`, has(p.ship) && has(p.depart_date) && has(p.nights), `${p.ship} ${p.depart_date} ${p.nights}박`));
      items.push(row(`후보${i + 1} 금액(조건 포함)`, fareComplete(p.fare), p.fare ? `${p.fare.amount} ${p.fare.currency}` : (p.ref_price ? `참고가 ${p.ref_price.text} — 조건 칸 비어 있음` : '없음')));
      items.push(row(`후보${i + 1} 누구에게 맞는지`, has(p.fits), p.fits));
    });
  } else if (t === '③') {
    const ok = S.filter(sailOk);
    items.push(row('일정 3개 이상(날짜·항구·배·기간)', ok.length >= 3, `${ok.length}/${S.length}개`));
    const priced = S.filter((s) => s.fare && fareComplete(s.fare)).length;
    items.push(row('금액이 있는 것은 금액', true, `조건 다 찬 금액 ${priced}개, 참고가만 ${S.filter((s) => s.ref_price).length}개`));
  } else if (t === '④') {
    const f = (info.fares || []).filter(fareComplete);
    items.push(row('금액', f.length > 0, f.map((x) => `${x.amount} ${x.currency}`).join(', ')));
    items.push(row('조건(1인/객실·기준 인원·선실·세금)', f.length > 0, f[0] ? `${f[0].per}, ${f[0].occupancy}, ${f[0].cabin}, 세금 ${f[0].tax_included ? '포함' : '별도'}` : ''));
    items.push(row('포함 항목', has(info.included), (info.included || []).map((x) => x.text || x).join(', ')));
    items.push(row('불포함 항목', has(info.not_included), (info.not_included || []).map((x) => x.text || x).join(' / ')));
    items.push(row('해당 날짜', f.some((x) => has(x.valid_for)), f.map((x) => x.valid_for).join(', ')));
  } else if (t === '⑤') {
    const nums = (info.facts || []).filter((x) => has(x.value));
    items.push(row('핵심 숫자 3개 이상', nums.length >= 3, nums.map((x) => x.text).join(', ')));
    const kc = info.korea_calls || [];
    items.push(row('한국에서 탈 수 있는 일정(날짜·항구)', kc.some((k) => k.embark), `한국 출발 ${kc.filter((k) => k.embark).length}건, 한국 기항 ${kc.length}건`));
  }
  const factCount = (info.brief?.facts || []).length;
  items.push(row('알려 줄 사실 3개 이상', factCount >= 3, factCount + '개'));
  return { type: t, pass: items.every((x) => x.ok), items };
}
