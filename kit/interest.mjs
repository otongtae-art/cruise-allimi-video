// 관심 이름(대장 12-23, 유입과_묶기_기획안 5장): 편마다 정보 파일 맨 위 interest 칸에 하나. 주간 보고에서 관심별로 묶는 데 쓴다.
// 영상·표지·게시글에는 나오지 않는다. 클라우드 게시는 이 칸 때문에 멈추지 않는다(막는 곳은 예약 점검 check.mjs 뿐).
export const FIRST = "처음 타는 분";
export const INTERESTS = ["부산·인천 출발", "일본", "동남아", "유럽", "알래스카·미주", "100만원 아래", FIRST];
const BY_REGION = { 일본: "일본", 동남아: "동남아", 지중해: "유럽", 북유럽: "유럽", "대서양 유럽": "유럽", 알래스카: "알래스카·미주", 카리브: "알래스카·미주", 멕시코: "알래스카·미주", "캐나다·뉴잉글랜드": "알래스카·미주" };

// 자동 편(cloud/write.mjs)의 관심 이름. 이야기 편은 내용을 보고 사람이 고른다 → null
export function interestOf(d = {}) {
  if (d.brief?.story) return null;
  if (d.kind === "tip" || d.kind === "guide") return FIRST;
  if (/^(부산|인천)/.test(d.embark_port || d.sailings?.[0]?.embark_port || "")) return "부산·인천 출발";
  if (BY_REGION[d.auto?.region]) return BY_REGION[d.auto.region];
  const krw = (d.fares || []).map((f) => (f.currency === "KRW" ? f.amount : f.krw_approx?.amount)).filter((x) => x > 0);
  return krw.length && Math.min(...krw) < 1e6 ? "100만원 아래" : FIRST;
}
export function interestProblem(d = {}) {
  if (!d.interest) return `관심 이름(interest) 없음 — ${INTERESTS.join(" / ")} 중 하나`;
  return INTERESTS.includes(d.interest) ? null : `관심 이름이 목록에 없음: ${d.interest}`;
}

// 스레드 글에 우리 사이트 주소가 있으면 들어온 길 이름표가 있어야 한다(기획안 3장)
export const threadsUrl = (slug) => `https://cruise-allimi.vercel.app/v/${slug}?src=threads-post&campaign=${slug}`;
export function threadsProblem(d = {}) {
  for (const raw of String(d.posts?.threads_text || "").match(/(?:https?:\/\/)?(?:cruise-allimi|cruiselog-landing)\.vercel\.app[^\s)]*/g) || []) {
    const q = new URL(raw.startsWith("http") ? raw : `https://${raw}`).searchParams;
    if (q.get("src") !== "threads-post" || q.get("campaign") !== d.slug) return `스레드 글 주소에 들어온 길 이름표가 없음: ${raw} → ${threadsUrl(d.slug)}`;
  }
  return null;
}
