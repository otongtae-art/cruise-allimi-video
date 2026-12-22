// 버튼(postback 'CRUISE:<slug>') 또는 답장 '크루즈' 에 대한 답(2026-12-14 대표: 반값노트 방식, 인스타 세션)
// 팔로우 확인(is_user_follow_business) → 팔로워면 '크루즈 일정 보기' 버튼(그 편 /v/<slug>, 없으면 /v), 아니면 팔로우 안내 + 다시 확인 버튼.
// 확인을 못 하면(null) 막지 않고 링크를 준다(반값노트와 같음).
// 두 곳에서 쓴다: Vercel 웹훅(ig-webhook, 토큰이 있을 때 바로) / GitHub cruise-dm-reply 워크플로(웹훅이 암호화한 상자를 넘길 때).
// 공개 저장소: 사람 아이디는 워크플로 입력에 암호문(AES-256-GCM, 키 DM_KEY)으로만 오고, 기록에는 결과 종류만 찍는다.
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SITE = "https://cruise-allimi.vercel.app";
const PROFILE = "https://www.instagram.com/cruise_allimi/";
const KEYWORD = "크루즈";
const graphBase = (t) => `https://graph.${String(t).startsWith("EAA") ? "facebook" : "instagram"}.com/v27.0`;
const slugOk = (s) => /^[a-z0-9-]{1,120}$/.test(String(s || ""));
export const pageUrl = (slug) => (slugOk(slug) ? `${SITE}/v/${slug}` : `${SITE}/v`);

const card = (title, subtitle, buttons) => ({ attachment: { type: "template", payload: { template_type: "generic", elements: [{ title: title.slice(0, 80), subtitle: subtitle.slice(0, 80), buttons: buttons.slice(0, 3) }] } } });
// 이야기 편은 이야기 속 배와 페이지 아래 출발 알림 배가 다를 수 있어, 어느 편에나 맞는 말로 쓴다(대장 12-23)
export const linkCard = (slug) => card("크루즈알리미 정리 페이지", "버튼을 누르면 이 편 정리와 출발 일정을 볼 수 있어요.", [{ type: "web_url", url: pageUrl(slug), title: "정리 페이지 보기" }]);
export const retryCard = (slug) => card("아직 팔로우가 확인되지 않았어요", "@cruise_allimi 팔로우한 뒤 아래 버튼을 다시 눌러 주세요.", [
  { type: "web_url", url: PROFILE, title: "팔로우하러 가기" },
  { type: "postback", title: "팔로우했어요", payload: `CRUISE:${slugOk(slug) ? slug : ""}` },
]);

// 메시지 이벤트 → { sid, slug } 또는 null(답할 일 없음)
export function parseEvent(ev, igUserId) {
  const sid = String(ev?.sender?.id || "");
  if (!sid || sid === String(igUserId || "") || ev?.message?.is_echo) return null;
  const pl = String(ev?.postback?.payload || "");
  if (pl.startsWith("CRUISE:")) return { sid, slug: pl.slice(7) };
  if (String(ev?.message?.text || "").replace(/\s+/g, "").includes(KEYWORD)) return { sid, slug: "" };
  return null;
}

export async function isFollower(sid, { token, fetchFn = fetch }) {
  try {
    const r = await fetchFn(`${graphBase(token)}/${sid}?fields=is_user_follow_business&access_token=${encodeURIComponent(token)}`);
    const j = await r.json();
    return typeof j.is_user_follow_business === "boolean" ? j.is_user_follow_business : null;
  } catch { return null; }
}

async function send(sid, message, { token, igUserId, fetchFn = fetch }) {
  const r = await fetchFn(`${graphBase(token)}/${igUserId}/messages`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ recipient: { id: sid }, message, access_token: token }),
  });
  if (r.ok) return true;
  const j = await r.json().catch(() => ({}));
  console.log(`메시지 실패 ${r.status} ${j.error?.code ?? ""}`);
  return false;
}

// { sid, slug } 하나에 답하기 → 결과 종류
export async function reply({ sid, slug }, { token, igUserId, fetchFn = fetch }) {
  const opts = { token, igUserId, fetchFn };
  const f = await isFollower(sid, opts);
  if (f === false) return (await send(sid, retryCard(slug), opts)) ? "follow_required" : "send_failed";
  return (await send(sid, linkCard(slug), opts)) ? (f ? "link_sent" : "link_sent_unverified") : "send_failed";
}

// 웹훅 ↔ 워크플로 상자: AES-256-GCM, 키는 DM_KEY(64자 hex) 를 sha256 한 값
const keyOf = (k) => crypto.createHash("sha256").update(String(k)).digest();
export function seal(obj, k) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", keyOf(k), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}
export function open(box, k) {
  const b = Buffer.from(String(box), "base64url"), d = crypto.createDecipheriv("aes-256-gcm", keyOf(k), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--self-test") {
    const k = "ab".repeat(32), box = seal({ sid: "9", slug: "a-b", t: 1 }, k);
    let bad = false; try { open(box, "cd".repeat(32)); } catch { bad = true; }
    const ok = [open(box, k).sid === "9", bad, !box.includes("9\""), pageUrl("../x") === `${SITE}/v`, pageUrl("a-b") === `${SITE}/v/a-b`,
      parseEvent({ sender: { id: "9" }, postback: { payload: "CRUISE:a-b" } }, "1")?.slug === "a-b",
      parseEvent({ sender: { id: "9" }, message: { text: "크 루즈" } }, "1")?.slug === "",
      parseEvent({ sender: { id: "1" }, message: { text: "크루즈" } }, "1") === null,
      parseEvent({ sender: { id: "9" }, message: { text: "안녕" } }, "1") === null].every(Boolean);
    console.log(ok ? "self-test ok" : "self-test FAIL"); process.exit(ok ? 0 : 1);
  }
  // 워크플로: DM_BOX(입력) 를 DM_KEY 로 열어서 답한다. 10분 넘은 상자는 버린다
  const { DM_BOX, DM_KEY, INSTAGRAM_ACCESS_TOKEN: token, INSTAGRAM_USER_ID: igUserId } = process.env;
  if (!DM_BOX || !DM_KEY || !token || !igUserId) { console.log("::error::DM_BOX·DM_KEY·인스타 토큰 중 빠진 것 있음"); process.exit(1); }
  let job; try { job = open(DM_BOX, DM_KEY); } catch { console.log("::error::상자를 못 엶(키가 다름)"); process.exit(1); }
  if (!job?.sid || Date.now() - Number(job.t || 0) > 10 * 60 * 1000) { console.log("오래되었거나 빈 상자 — 건너뜀"); process.exit(0); }
  console.log(`[dm-reply] ${await reply({ sid: String(job.sid), slug: String(job.slug || "") }, { token, igUserId })}`);
}
