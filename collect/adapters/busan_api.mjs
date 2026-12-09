// 공공데이터포털 — 부산광역시_크루즈 선석스케줄 정보 (data.go.kr 15164308, 이용허락범위 제한 없음, 무료)
// 인증키(DATA_GO_KR_KEY)가 있어야 돈다. 키는 공공데이터포털 회원가입 + 활용신청으로 무료 발급(대표가 해야 함).
// 키는 출력·저장하지 않는다. 오류 메시지에 주소를 남길 때도 키는 지운다.
import { get } from '../lib/http.mjs';

export const SOURCE = {
  id: 'busan-berth', name: '부산광역시 크루즈 선석스케줄(공공데이터포털)', short: '부산시 선석스케줄', tier: 'official', official_kind: 'government',
  url: 'https://www.data.go.kr/data/15164308/openapi.do',
};
const API = 'https://apis.data.go.kr/6260000/CruiseBerthScheduleService/getCruiseBerthSchedule';

export async function run() {
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) return { berths: [], errors: [], skipped: '인증키(DATA_GO_KR_KEY) 없음 — 건너뜀' };
  const berths = []; const errors = [];
  for (let page = 1; page <= 20; page++) {
    const url = `${API}?serviceKey=${encodeURIComponent(key)}&pageNo=${page}&numOfRows=100&resultType=json`;
    try {
      const r = await get(url, { accept: 'application/json', minGapMs: 2000 });
      const j = JSON.parse(r.text);
      const body = j.getCruiseBerthSchedule || j.response?.body || j.body || j;
      const raw = body.item || body.items?.item || body.items || [];
      const list = Array.isArray(raw) ? raw : [raw];
      // 칸 이름은 문서 기준(입항지·선박명·입항예정일시·출항예정일시·승객정원 등). 실제 응답 칸 이름이 다르면 그대로 남긴다.
      for (const it of list) berths.push({ ...it, fetched_at: r.fetched_at });
      const total = Number(body.totalCount || body.total_count || 0);
      if (!list.length || berths.length >= total) break;
    } catch (e) { errors.push(`page ${page}: ${String(e.message).replace(key, '***')}`); break; }
  }
  return { berths, errors };
}
