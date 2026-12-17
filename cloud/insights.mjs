// 우리 계정 릴스 성과 뽑기(2026-12-18 대장 성장 기획용, 인스타 세션).
// 저장소와 실행 기록이 공개라서 결과는 화면에 그대로 찍지 않는다: 실행할 때 받은 공개 키(INSIGHTS_PUBKEY, RSA PEM 의 base64)로
// 암호화한 한 줄만 찍는다. 개인 키는 요청한 PC 에만 있다. 토큰은 Secrets 에서만 읽고 찍지 않는다.
// 남기는 것: 우리 게시물 id·숫자·우리 캡션 첫 줄. 댓글은 '크루즈' 개수와 우리 답글 개수만 센다(사람 아이디·댓글 글은 안 담음).
import { publicEncrypt, randomBytes, createCipheriv, constants } from "node:crypto";
import { apiBase } from "./instagram.mjs";

const token = process.env.INSTAGRAM_ACCESS_TOKEN, ig = process.env.INSTAGRAM_USER_ID;
const scrub = (s) => String(s).replace(/access_token=[^&\s]+/g, "access_token=***").replace(/EAA\w+/g, "EAA***").slice(0, 200);

async function get(path, params = {}) {
  const u = new URL(`${apiBase(token)}/${path}`);
  for (const [k, v] of Object.entries({ ...params, access_token: token })) u.searchParams.set(k, v);
  const r = await fetch(u);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`${j.error?.code ?? r.status}: ${scrub(j.error?.message || "응답 없음")}`);
  return j;
}
const tryGet = async (path, params) => { try { return { ok: await get(path, params) }; } catch (e) { return { err: e.message }; } };

const KEYWORD = "크루즈";
const MEDIA_METRICS = ["views", "reach", "likes", "comments", "saved", "shares", "total_interactions", "follows", "profile_visits", "ig_reels_avg_watch_time", "ig_reels_video_view_total_time", "reels_skip_rate"];

export async function collect() {
  const out = { at: new Date().toISOString(), account: {}, media: [], errors: [] };
  const me = await get(ig, { fields: "username,followers_count,follows_count,media_count" });
  out.account = { followers_count: me.followers_count, follows_count: me.follows_count, media_count: me.media_count };
  const until = Math.floor(Date.now() / 1000), since = until - 14 * 86400;
  // 최근 14일 팔로워 증감(하루 단위, 팔로워 100명 미만 계정은 메타가 안 줄 수 있음)
  const fc = await tryGet(`${ig}/insights`, { metric: "follower_count", period: "day", since, until });
  out.account.follower_count_daily = fc.ok?.data?.[0]?.values || null; if (fc.err) out.errors.push(`follower_count: ${fc.err}`);
  // 도달 중 팔로워/비팔로워
  const rb = await tryGet(`${ig}/insights`, { metric: "reach", period: "day", metric_type: "total_value", breakdown: "follow_type", since, until });
  out.account.reach_follow_type_14d = rb.ok?.data?.[0]?.total_value || null; if (rb.err) out.errors.push(`reach follow_type: ${rb.err}`);
  const fu = await tryGet(`${ig}/insights`, { metric: "follows_and_unfollows", period: "day", metric_type: "total_value", breakdown: "follow_type", since, until });
  out.account.follows_and_unfollows_14d = fu.ok?.data?.[0]?.total_value || null; if (fu.err) out.errors.push(`follows_and_unfollows: ${fu.err}`);
  const ta = await tryGet(`${ig}/insights`, { metric: "reach,views,profile_views,accounts_engaged", period: "day", metric_type: "total_value", since, until });
  out.account.totals_14d = ta.ok?.data?.map((d) => ({ name: d.name, value: d.total_value?.value })) || null; if (ta.err) out.errors.push(`account totals: ${ta.err}`);

  let after = null; const media = [];
  do {
    const p = { fields: "id,timestamp,media_type,media_product_type,caption,permalink,like_count,comments_count", limit: "50" };
    if (after) p.after = after;
    const r = await get(`${ig}/media`, p);
    media.push(...(r.data || []));
    after = r.paging?.next ? r.paging?.cursors?.after : null;
  } while (after && media.length < 200);

  for (const m of media) {
    const row = { id: m.id, timestamp: m.timestamp, type: m.media_product_type || m.media_type, first_line: String(m.caption || "").split("\n")[0].slice(0, 120), permalink: m.permalink, like_count: m.like_count, comments_count: m.comments_count, metrics: {}, metric_errors: [] };
    for (const k of MEDIA_METRICS) {
      const r = await tryGet(`${m.id}/insights`, { metric: k });
      if (r.ok) row.metrics[k] = r.ok.data?.[0]?.values?.[0]?.value ?? r.ok.data?.[0]?.total_value?.value ?? null;
      else row.metric_errors.push(`${k}: ${r.err.slice(0, 80)}`);
    }
    // 댓글: '크루즈' 개수와 그중 우리 계정이 답글 단 개수(=DM 처리한 것). 사람 정보는 담지 않는다
    let kw = 0, handled = 0, ca = null;
    try {
      do {
        const p = { fields: "text,username,replies{username}", limit: "50" };
        if (ca) p.after = ca;
        const r = await get(`${m.id}/comments`, p);
        for (const c of r.data || []) {
          if (c.username === me.username) continue;
          if (!String(c.text || "").includes(KEYWORD)) continue;
          kw++;
          if ((c.replies?.data || []).some((x) => x.username === me.username)) handled++;
        }
        ca = r.paging?.next ? r.paging?.cursors?.after : null;
      } while (ca);
    } catch (e) { row.metric_errors.push(`comments: ${e.message.slice(0, 80)}`); }
    Object.assign(row, { keyword_comments: kw, keyword_handled: handled });
    out.media.push(row);
  }
  return out;
}

// 하이브리드 암호화: 무작위 AES-256-GCM 키로 본문, 그 키를 RSA-OAEP(sha256) 공개 키로
export function seal(obj, pubPem) {
  const key = randomBytes(32), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  const ek = publicEncrypt({ key: pubPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, key);
  return [ek, iv, c.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("insights.mjs")) {
  const pub = Buffer.from(process.env.INSIGHTS_PUBKEY || "", "base64").toString("utf8");
  if (!token || !ig) { console.error("토큰·계정 id 없음"); process.exit(1); }
  if (!/BEGIN PUBLIC KEY/.test(pub)) { console.error("공개 키 없음 — 결과를 평문으로 찍지 않으므로 끝냄"); process.exit(1); }
  const out = await collect();
  console.log(`[insights] 게시물 ${out.media.length}개 · 오류 ${out.errors.length}개`);
  console.log("SEALED " + seal(out, pub));
}
