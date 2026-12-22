// 댓글 → DM 자동 응답(2026-12-14, 대표 지시 "전부 자동화"). .github/workflows/cruise-comments.yml 이 15분마다 부른다.
// 하는 일: 최근 7일 안 우리 릴스 댓글 중 '크루즈'가 들어간 댓글에 ① 비공개 답장(DM) 1번 ② 공개 답글 1번.
// 켜기(2026-12-14 바뀜): 보낼 길(인스타에 연결된 페이스북 페이지)이 생기면 자동으로 보낸다. 메타가 막으면(개발 모드·검수 전) 그 실행은 멈추고 다음에 다시.
//   첫 DM 이 실제로 가면 보관함 state/dm.json ok:true → write.mjs 가 다음 편부터 끝 안내를 '크루즈 댓글'로 바꾼다(사람 손 없이).
// 2026-12-14 대표(반값노트 방식): DM 에 정보 본문을 넣지 않는다. 첫 DM 은 '팔로우하고 버튼 누르기' 카드(postback CRUISE:<slug>).
//   버튼을 누르면 Vercel ig-webhook 이 팔로우를 확인하고 '크루즈 일정 보기' 버튼(그 편 /v/<slug>, 없으면 /v)을 보낸다.
//   DM 내용은 그 게시물의 정리본(cloud/dm-pack.mjs, 영상과 같은 정보 파일). cloud/comment-dm.on 은 강제로 켤 때만.
// 공개 저장소 규칙: 사람 정보(아이디·댓글 내용·댓글 id)는 찍지도 저장하지도 않는다. 이미 처리했는지는
//   그 댓글 아래 우리 계정 답글이 있는지로 본다(저장소에 기록을 남기지 않기 위해).
// 인스타 규칙: 댓글 하나에 비공개 답장은 1번, 댓글 단 지 7일 안에만.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { apiBase, checkDm, alertKind, isStory } from "./instagram.mjs";
import { SITE } from "./dm-pack.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const QUEUE = process.env.CRUISE_QUEUE || path.join(HERE, "..", "queue");
const STATE = path.join(QUEUE, "state", "dm.json"); // { ok, since, checked_at, why } — 사람 정보 없음. write.mjs 가 끝 안내를 고를 때 읽는다
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
export const dmState = () => readJson(STATE, { ok: false });
function saveState(st) { const cur = dmState(); if (cur.ok === st.ok && (cur.why || "") === (st.why || "")) return; fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify({ ...cur, ...st, changed_at: new Date().toISOString() }, null, 1) + "\n"); }
// 끝 링크(2026-12-14 대장): 그 편 정리본 페이지 SITE/v/<slug> — slug 는 정보 파일의 slug 칸, 없으면 파일 이름. 페이지가 없으면 /v 목록
// 게시물 id → 그 편 정리 페이지 slug(페이지가 실제로 있을 때만, 없으면 "" → 버튼이 /v 목록으로)
// 반환 { slug, kind } — kind 는 DM 알림 카드 딱지(가격/출발/처음), 정보 파일이 없으면 ""
async function slugFor(mediaId, { pageCheck = pageExists } = {}) {
  const led = readJson(path.join(QUEUE, "ledger", "posts.json"), []).find((l) => !l.practice && l.ig_media_id === mediaId);
  if (!led) return { slug: "", kind: "", story: false };
  const data = readJson(path.join(QUEUE, led.data_file), null) ?? readJson(path.join(HERE, "..", led.data_file), null);
  if (!data) return { slug: "", kind: "", story: false };
  const url = summaryUrl(led.data_file, data);
  return { slug: (await pageCheck(url)) ? slugOf(data, led.data_file) : "", kind: alertKind(data), story: isStory(data) };
}
// 첫 DM(비공개 답장): 그 릴스 사실 한 줄 + 팔로우 안내 + 버튼 하나. 정보 본문은 페이지에서 본다
export const GATE_SUB = "@cruise_allimi 팔로우하고 아래 버튼을 누르면 일정 페이지가 열려요.";
// 이야기 편: 첫 줄은 이야기 속 배, 페이지 아래 출발 일정은 다른 배일 수 있어 '일정 페이지'라고 하지 않는다(대장 12-23)
export const GATE_SUB_STORY = "@cruise_allimi 팔로우하고 아래 버튼을 누르면 정리 페이지가 열려요.";
export const GATE_BUTTON = "팔로우했어요";
// 캡션 첫 사실 줄. 컨셉 B 캡션의 "띵! 크루즈 ○○ 알림, " 머리는 떼고(DM 카드는 딱지를 따로 붙임)
export const factOf = (caption) => (String(caption || "").split("\n").map((x) => x.trim()).find((x) => x && !x.startsWith("[광고]") && !x.startsWith("#")) || "크루즈알리미 일정 정리").replace(/^띵!\s*크루즈\s*[^,]{0,12}알림,\s*/, "").slice(0, 80);
// 첫 DM 은 글자 120자 이하·버튼 1개, 링크는 버튼 누른 뒤 두 번째 메시지(기획안 v2 1장 DM 설계, Inrō 자료). 제목을 줄여 맞춘다
export const DM_FIRST_MAX = 120;
const fit = (t, n) => (t.length <= n ? t : t.slice(0, Math.max(0, n - 1)).trimEnd() + "…");
// 첫 DM 은 알림 카드 모양(컨셉 B): 제목 "[가격 알림] <사실>" — 딱지는 가격/출발/처음, 모르면 "크루즈 알림"
const tagOf = (kind) => `[${kind ? `${kind} 알림` : "크루즈 알림"}] `;
const gateTitle = (caption, kind) => fit(tagOf(kind) + factOf(caption), DM_FIRST_MAX - GATE_SUB.length - 1);
export function gateMessage(caption, slug, kind = "", story = false) {
  return { attachment: { type: "template", payload: { template_type: "generic", elements: [{ title: gateTitle(caption, kind), subtitle: story ? GATE_SUB_STORY : GATE_SUB, buttons: [{ type: "postback", title: GATE_BUTTON, payload: `CRUISE:${slug || ""}` }] }] } } };
}
// 카드가 안 될 때 글로만: 답장으로 '크루즈'를 보내면 웹훅이 같은 흐름으로 이어 받는다
const GATE_TEXT_TAIL = "@cruise_allimi 팔로우하고 이 메시지에 '크루즈'라고 답장하면 일정 페이지 버튼을 보내 드려요.";
export const gateText = (caption, kind = "") => `${fit(tagOf(kind) + factOf(caption), DM_FIRST_MAX - GATE_TEXT_TAIL.length - 1)}\n${GATE_TEXT_TAIL}`;
// 홈페이지 _build/episodes.py slug_of 와 같은 규칙: 소문자, 영문·숫자·하이픈 밖은 하이픈, 앞뒤 하이픈 제거, 숫자만이면 e- 붙임
export function slugOf(data = {}, dataFile = "") {
  const raw = String(data.slug || path.basename(String(dataFile || "")).replace(/\.[^.]*$/, "") || data.id || "");
  const slug = raw.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return /^\d+$/.test(slug) ? `e-${slug}` : slug;
}
export const summaryUrl = (dataFile, data = {}) => `${SITE}/v/${slugOf(data, dataFile)}`;
// 없는 slug 도 사이트가 목록을 200 으로 보여 주므로, 200 + canonical 이 그 주소로 끝나는지까지 본다
export async function pageExists(url, fetchFn = fetch) {
  try {
    const r = await fetchFn(url, { redirect: "follow" });
    if (r.status !== 200) return false;
    const html = await r.text();
    const slug = url.split("/v/")[1];
    const canon = html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i)?.[1] || "";
    return !!slug && canon.endsWith(`/v/${slug}`);
  } catch { return false; }
}
// 권한·개발 모드 때문에 막힌 오류(이때는 다음 실행에서 다시 시도, 같은 실행에선 더 안 보냄)
const NOT_ALLOWED = /\(#(3|10|200|230|190)\)|permission|capability|not allowed|2534022|2018278|development/i;
// 2026-12-14 대표: 키워드 '정리본' → '크루즈'. 우리 계정 댓글은 빼고, '크루즈'가 들어간 댓글이면 보낸다
export const KEYWORD = "크루즈";
// 이미 올린 릴스(캡션을 API 로 고칠 수 없음)에는 우리 계정이 안내 댓글을 한 번 단다. DM 이 실제로 나가는 실행(live)에서만 — 약속과 발송이 같이 켜지게
export const CTA_COMMENT = "알림 전문은 댓글에 '크루즈' 남겨 주세요. 팔로우하면 DM으로 바로 보내 드려요."; // 컨셉 B(12-19)
// 2026-12-14 휴머나이즈(인스타 세션): 이모지·감탄 없이 짧게
export const PUBLIC_REPLY = "DM 보냈어요. 팔로우하면 일정 페이지 버튼이 열려요.";
// 공개 답글은 편마다·댓글마다 돌려 쓴다(기획안 v2 1장 "같은 말 반복 금지"). 시작 위치는 게시물마다, 그 뒤는 이미 단 답글 수만큼 넘김
export const PUBLIC_REPLIES = [
  PUBLIC_REPLY,
  "일정 정리 DM 드렸어요. 팔로우하고 버튼을 누르면 열려요.",
  "메시지함 확인해 주세요. 팔로우한 분께 일정 페이지가 바로 열려요.",
  "보내 드렸어요. 배·날짜·요금은 DM 버튼에서 볼 수 있어요.",
  "DM 확인해 주세요. 팔로우하면 일정 페이지 버튼이 열려요.",
  "방금 DM 드렸어요. 버튼 누르면 이 일정 정리가 열려요.",
];
const hashN = (t) => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
// 이야기 편: 이야기 속 배와 출발 알림 배가 다를 수 있어 "이 일정"·"배·날짜·요금"을 말하지 않는다(대장 12-23)
export const PUBLIC_REPLIES_STORY = [
  "DM 보냈어요. 팔로우하면 정리 페이지 버튼이 열려요.",
  "메시지함 확인해 주세요. 팔로우한 분께 정리 페이지가 바로 열려요.",
  "방금 DM 드렸어요. 버튼 누르면 이 편 정리와 출발 알림이 열려요.",
  "DM 확인해 주세요. 팔로우하고 버튼을 누르면 열려요.",
];
export const replyFor = (mid, nth, story = false) => { const L = story ? PUBLIC_REPLIES_STORY : PUBLIC_REPLIES; return L[(hashN(mid) + nth) % L.length]; };
// '아무 댓글' 시험(기획안 v2 9장 1번, 기본 끔): 게시 때 cloud/comment-any.on 이 있었던 편(장부 comment_mode:"any")은 키워드 없이 모든 새 댓글에 같은 흐름
export const CTA_COMMENT_ANY = "알림 전문은 아무 댓글이나 남겨 주세요. 팔로우하면 DM으로 바로 보내 드려요.";
export const modeFor = (mediaId, ledger) => (ledger.find((l) => !l.practice && l.ig_media_id === mediaId)?.comment_mode === "any" ? "any" : "keyword");
const WINDOW_MS = 7 * 24 * 3600 * 1000 - 3600 * 1000; // 7일보다 1시간 짧게(경계 실패 방지)
const MAX_PER_RUN = 30;

export const matches = (text, mode = "keyword") => mode === "any" ? String(text || "").trim().length > 0 : String(text || "").replace(/[\s!?.~,ㅋㅎ^]+/g, "").includes(KEYWORD);

async function api(method, url, params, token) {
  const u = new URL(url);
  let body;
  if (method === "GET") { for (const [k, v] of Object.entries(params || {})) u.searchParams.set(k, v); u.searchParams.set("access_token", token); }
  else body = JSON.stringify({ ...params, access_token: token });
  const r = await fetch(u, { method, headers: body ? { "content-type": "application/json" } : {}, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) { const e = new Error(`${method} ${u.pathname} ${r.status} ${j.error?.code ?? ""} ${j.error?.error_subcode ?? ""} ${String(j.error?.message ?? "").slice(0, 120)}`); e.code = j.error?.code; throw e; }
  return j;
}

export async function run({ token = process.env.INSTAGRAM_ACCESS_TOKEN, igUserId = process.env.INSTAGRAM_USER_ID, pageId = process.env.INSTAGRAM_PAGE_ID, live = null, now = Date.now() } = {}) {
  if (!token || !igUserId) { console.log("::warning::INSTAGRAM_ACCESS_TOKEN·INSTAGRAM_USER_ID 없음 — 댓글 확인을 건너뜀"); return { todo: 0, sent: 0, blocked: true }; }
  const base = apiBase(token), fbLogin = String(token).startsWith("EAA");
  let me;
  try { me = await api("GET", `${base}/${igUserId}`, { fields: "username" }, token); }
  catch (e) {
    // 토큰이 막히거나 끝났으면 15분마다 빨간 실패 메일이 가지 않게 경고만 남기고 끝낸다(대표가 새 토큰을 넣으면 다시 돈다)
    console.log(`::warning::인스타 토큰을 쓸 수 없어 댓글 확인을 건너뜀 — ${String(e.message).replace(/\d{10,}/g, "…")}`);
    return { todo: 0, sent: 0, blocked: true };
  }
  // 페이스북 로그인 토큰은 인스타 계정에 연결된 페이지로 보낸다. 페이지는 /me/accounts 에서 자동으로 찾는다(INSTAGRAM_PAGE_ID 가 있으면 그것)
  let page = null;
  if (fbLogin) {
    try {
      const acc = (await api("GET", `${base}/me/accounts`, { fields: "id,access_token,instagram_business_account", limit: "50" }, token)).data || [];
      page = acc.find((a) => (pageId && a.id === pageId) || a.instagram_business_account?.id === igUserId) || null;
    } catch (e) { console.log(`::warning::페이지 목록을 못 읽음 — ${String(e.message).replace(/\d{10,}/g, "…")}`); }
    // 페이지가 없으면: 통합 로그인(Facebook Login for Business) EAA 토큰은 페이지 없이 POST /{ig-user-id}/messages 로 비공개 답장을 보낸다
    // (developers.facebook.com/docs/instagram-platform/private-replies, instagram_manage_messages 필요). 검수 전이라 이 길은 comment-dm.on 이 있을 때만 쓴다
    if (!page) console.log("[dm] 연결된 페이스북 페이지 없음 — 통합 로그인 길(/{ig-user-id}/messages)로 보냄(comment-dm.on 있을 때만)");
  }
  // 보내기: comment-dm.on 이 있거나, 보낼 길(연결된 페이지)이 있으면 자동으로 시도한다. 메타가 막으면(개발 모드·검수 전) 그 실행은 멈추고 다음에 다시
  if (live === null) live = fs.existsSync(path.join(HERE, "comment-dm.on")) || !fbLogin || !!page;
  const media = (await api("GET", `${base}/${igUserId}/media`, { fields: "id,timestamp,caption", limit: "15" }, token)).data || [];
  const recent = media.filter((m) => now - Date.parse(m.timestamp) < 37 * 24 * 3600 * 1000);
  let todo = [], seen = 0, needCta = [];
  const ledger = readJson(path.join(QUEUE, "ledger", "posts.json"), []);
  const done = new Map(); // 게시물별 이미 단 공개 답글 수(답글 문구 돌려쓰기 시작점)
  for (const m of recent) {
    let hasCta = false;
    const mode = modeFor(m.id, ledger);
    m.mode = mode;
    let after = null;
    do {
      const p = { fields: "id,text,timestamp,username,replies{username}", limit: "50" };
      if (after) p.after = after;
      const r = await api("GET", `${base}/${m.id}/comments`, p, token);
      for (const c of r.data || []) {
        seen++;
        if (c.username === me.username) { if (/남기면|남겨 주세요/.test(String(c.text || ""))) hasCta = true; continue; }
        if ((c.replies?.data || []).some((x) => x.username === me.username)) { done.set(m.id, (done.get(m.id) || 0) + 1); continue; } // 이미 처리
        if (now - Date.parse(c.timestamp) > WINDOW_MS) continue;
        if (!matches(c.text, mode)) continue;
        todo.push({ id: c.id, mid: m.id, caption: m.caption });
      }
      after = r.paging?.next ? r.paging?.cursors?.after : null;
    } while (after);
    if (!hasCta) needCta.push({ id: m.id, mode });
  }
  console.log(`[dm] 릴스 ${recent.length}개 · 댓글 ${seen}개 확인 · 보낼 대상 ${todo.length}개 · ${live ? "실제 보냄" : "점검 모드(보내지 않음)"}`);
  if (!live) return { todo: todo.length, sent: 0 };
  let cta = 0;
  for (const { id: mid, mode } of needCta) {
    try { await api("POST", `${base}/${mid}/comments`, { message: mode === "any" ? CTA_COMMENT_ANY : CTA_COMMENT }, token); cta++; }
    catch (e) { console.log(`::warning::안내 댓글 못 담 — ${String(e.message).replace(/\d{10,}/g, "…")}`); break; }
  }
  if (cta) console.log(`[dm] 안내 댓글 ${cta}개 달았음`);
  let sent = 0, failed = 0;
  const slugs = new Map();
  const send = (message, id) => fbLogin && page ? api("POST", `${base}/${page.id}/messages`, { recipient: { comment_id: id }, message }, page.access_token)
    : api("POST", `${base}/${fbLogin ? igUserId : "me"}/messages`, { recipient: { comment_id: id }, message }, token);
  for (const { id, mid, caption } of todo.slice(0, MAX_PER_RUN)) {
    if (!slugs.has(mid)) slugs.set(mid, await slugFor(mid));
    try {
      const { slug, kind, story } = slugs.get(mid);
      const bad = checkDm([factOf(caption), GATE_SUB, GATE_BUTTON, gateText(caption, kind)].join("\n"));
      if (bad.length) throw new Error(`DM 문구 검사: ${bad.join(", ")}`);
      try {
        try { await send(gateMessage(caption, slug, kind, story), id); }
        catch (e) { if (NOT_ALLOWED.test(String(e.message)) || /already|once|10903|2534023/i.test(String(e.message))) throw e; await send({ text: gateText(caption, kind) }, id); } // 카드가 안 되면 글로
      } catch (e) { if (!/already|once|10903|2534023/i.test(String(e.message))) throw e; } // 이미 비공개 답장을 보낸 댓글이면 공개 답글만 단다
      const nth = done.get(mid) || 0; done.set(mid, nth + 1);
      await api("POST", `${base}/${id}/replies`, { message: replyFor(mid, nth, slugs.get(mid)?.story) }, token);
      sent++;
      if (!dmState().ok) { saveState({ ok: true, since: new Date().toISOString(), why: "" }); console.log("[dm] 첫 DM 성공 — 다음 편부터 끝 안내가 '크루즈 댓글'로 바뀜"); }
    } catch (e) {
      const msg = String(e.message).replace(/\d{10,}/g, "…");
      if (NOT_ALLOWED.test(msg)) { saveState({ ok: false, why: msg.slice(0, 160) }); console.log(`::warning::메타가 아직 DM 을 막음(개발 모드·검수 전일 수 있음) — ${msg}`); break; }
      failed++; console.error(`[dm] 실패: ${msg}`);
    }
  }
  console.log(`[dm] 보냄 ${sent} · 실패 ${failed}`);
  if (failed && !sent) process.exit(1);
  return { todo: todo.length, sent };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--self-test") {
    const fake = (html, status = 200) => async () => ({ status, text: async () => html });
    const u = summaryUrl("data/pick-diamond-princess-japan-2027-07.json", { slug: "pick-diamond-princess-japan-9n" });
    const pages = [u === `${SITE}/v/pick-diamond-princess-japan-9n`, summaryUrl("data/a-b.json") === `${SITE}/v/a-b`,
      slugOf({ slug: "Cruise_Top 3!" }) === "cruise-top-3", slugOf({}, "data/123.json") === "e-123",
      await pageExists(u, fake('<link rel="canonical" href="https://x/v/pick-diamond-princess-japan-9n">')),
      !(await pageExists(u, fake('<link rel="canonical" href="https://x/v">'))), !(await pageExists(u, fake("", 404)))];
    const cap = "다이아몬드 프린세스 2027년 7월 2일 요코하마 출발 9박, 1인 US$1,249부터\n\n본문\n#크루즈";
    const g = gateMessage(cap, "pick-diamond-princess-japan-9n").attachment.payload.elements[0];
    const ok = [...pages, matches("크루즈"), matches("크 루 즈!!"), matches("크루즈 정보 주세요"), !matches("정리본"),
      g.title.startsWith("[크루즈 알림] 다이아몬드 프린세스 2027년") && gateMessage(cap, "s", "가격").attachment.payload.elements[0].title.startsWith("[가격 알림] 다이아몬드") && factOf("띵! 크루즈 출발 알림, 부산 출발 4박\n x") === "부산 출발 4박" && factOf("띵! 크루즈 처음 타요 알림, 폭 43m\n x") === "폭 43m" && factOf("띵! 크루즈 알림, 폭 43m") === "폭 43m" && g.title.length <= 80, g.subtitle.length <= 80, g.buttons[0].title.length <= 20,
      g.buttons[0].payload === "CRUISE:pick-diamond-princess-japan-9n", gateMessage("", "").attachment.payload.elements[0].buttons[0].payload === "CRUISE:",
      checkDm(gateText(cap)).length === 0, checkDm(PUBLIC_REPLY).length === 0, checkDm(CTA_COMMENT).length === 0, !matches("좋아요"),
      // v2: 첫 DM 120자 이하·버튼 1개 · 아무 댓글 모드 · 답글 돌려쓰기
      ...(() => { const long = "가".repeat(200); const e = gateMessage(long, "s").attachment.payload.elements[0]; return [e.title.length + 1 + e.subtitle.length <= DM_FIRST_MAX, e.buttons.length === 1, gateText(long).length <= DM_FIRST_MAX, gateText(cap).length <= DM_FIRST_MAX]; })(),
      matches("좋아요", "any"), matches("👍", "any"), !matches("  ", "any"), !matches("좋아요", "keyword"),
      modeFor("1", [{ ig_media_id: "1", comment_mode: "any" }]) === "any", modeFor("2", [{ ig_media_id: "1", comment_mode: "any" }]) === "keyword",
      new Set(PUBLIC_REPLIES).size === PUBLIC_REPLIES.length, PUBLIC_REPLIES.every((t) => checkDm(t).length === 0), checkDm(CTA_COMMENT_ANY).length === 0,
      replyFor("m1", 0) !== replyFor("m1", 1), PUBLIC_REPLIES_STORY.includes(replyFor("m1", 0, true)), PUBLIC_REPLIES_STORY.every((t) => !/이 일정|배·날짜·요금/.test(t) && checkDm(t).length === 0), gateMessage(cap, "s", "처음 타요", true).attachment.payload.elements[0].subtitle === GATE_SUB_STORY, checkDm(GATE_SUB_STORY).length === 0,
      (gateMessage(cap, "s", "처음 타요", true).attachment.payload.elements[0].title.length + 1 + GATE_SUB_STORY.length) <= DM_FIRST_MAX, replyFor("m1", 0) !== replyFor("m2", 0) || replyFor("m1", 1) !== replyFor("m2", 1)].every(Boolean);
    console.log(ok ? "self-test ok" : "self-test FAIL"); process.exit(ok ? 0 : 1);
  }
  await run();
}
