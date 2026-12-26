// 인스타 성적 적기(2026-12-26). 시계(cruise-clock)가 매일 18:30 KST(그날 게시 전)에 부른다.
// 누구나 인스타 화면에서 볼 수 있는 숫자(팔로워·좋아요·댓글·조회수)만 쌓는다. 저장소가 공개라 사람 아이디·댓글 글·토큰은 적지도 찍지도 않는다.
// 조회수는 '인스타 성적 보기' 권한(instagram_manage_insights)이 있어야 읽힌다. 권한이 생기면 다음 날부터 저절로 세 번째 숫자로 적힌다.
// 쌓는 곳: cruise-queue 브랜치 ledger/score.json
//   followers {"2026-12-26": 3} · site 프로필에 걸린 링크(없으면 "", 못 읽으면 지난번 값)
//   posts {"<게시물 번호>": {at: 올린 날, d1·d3·d7·d28: [좋아요, 댓글, 조회수], last: [좋아요, 댓글, 조회수]}}  ← 편끼리는 같은 나이(올린 지 며칠째)끼리 견준다
// 보는 곳: 대장 PC 의 `node 현황.mjs`. 게시에는 손대지 않는다. 하루 못 적으면 다음 날 적고, 토큰이 죽은 것은 cruise-token 이 알린다.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { apiBase } from "./instagram.mjs";
import { pushQueue, readJson, seoulDay } from "./social.mjs";

const AGES = [1, 3, 7, 28], VIEW_DAYS = 35; // 조회수는 한 편에 한 번씩 물어야 해서 최근 편만
export function add(book, { me, media, site = null }, now = new Date()) {
  if (!Number.isInteger(me?.followers_count)) throw new Error("팔로워 수를 읽지 못함");
  const out = { site: site ?? book.site ?? null, followers: { ...book.followers, [seoulDay(now)]: me.followers_count }, posts: { ...book.posts } };
  for (const m of media) {
    const t = Date.parse(m.timestamp), v = [m.like_count ?? null, m.comments_count ?? null, ...(Number.isInteger(m.views) ? [m.views] : [])]; // 좋아요 수를 숨긴 편은 null
    if (!m.id || !Number.isFinite(t)) continue;
    const p = { at: seoulDay(new Date(t)), ...out.posts[m.id], last: v }, age = Math.round((now - t) / 864e5);
    for (const a of AGES) if ((age === a || age === a + 1) && !p[`d${a}`]) p[`d${a}`] = v; // 하루 걸러도 다음 날 것으로 채운다
    out.posts[m.id] = p;
  }
  return out;
}
const lines = (o) => Object.entries(o).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n");
export const text = (b) => `{\n "site": ${JSON.stringify(b.site)},\n "followers": ${JSON.stringify(b.followers)},\n "posts": {\n${lines(b.posts)}\n }\n}\n`;

export async function run({ env = process.env, fetchFn = fetch, queue, saveQueue = () => {}, now = new Date() }) {
  const token = env.INSTAGRAM_ACCESS_TOKEN, ig = env.INSTAGRAM_USER_ID;
  if (!token || !ig) throw new Error("인스타 연결 값이 비어 있음");
  const get = async (p, params) => {
    const u = new URL(`${apiBase(token)}/${p}`);
    for (const [k, v] of Object.entries({ ...params, access_token: token })) u.searchParams.set(k, v);
    const r = await fetchFn(u), j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(`${j.error?.code ?? r.status}: ${String(j.error?.message || "응답 없음").replaceAll(token, "***").replace(/access_token=[^&\s]+|EAA\w+/g, "***").slice(0, 160)}`);
    return j;
  };
  const [me, list, site] = await Promise.all([
    get(ig, { fields: "followers_count" }),
    get(`${ig}/media`, { fields: "id,timestamp,like_count,comments_count", limit: "50" }),
    get(ig, { fields: "website" }).then((j) => j.website || "", () => null), // 못 읽으면 지난번 값을 둔다
  ]);
  const media = list.data || [];
  for (const m of media.filter((x) => now - Date.parse(x.timestamp) < VIEW_DAYS * 864e5)) {
    try { m.views = (await get(`${m.id}/insights`, { metric: "views" })).data?.[0]?.values?.[0]?.value; }
    catch (e) { if (/^(10|200): /.test(e.message)) break; } // 권한이 없으면 나머지도 같다. 한 편만 안 되는 것은 건너뛴다
  }
  const file = path.join(queue, "ledger", "score.json"), book = add(readJson(file, {}), { me, media, site }, now);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text(book));
  await saveQueue(`인스타 성적 ${seoulDay(now)}`);
  console.log(`[score] 적음: 게시물 ${media.length}개, 조회수 ${media.some((m) => Number.isInteger(m.views)) ? "읽힘" : "권한 없음"}`);
  return book;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const queue = process.env.CRUISE_QUEUE || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "queue");
  await run({ queue, saveQueue: pushQueue(queue, ["ledger/score.json"]) }).catch((e) => { console.error(`[score] ${e.message}`); process.exit(1); });
}
