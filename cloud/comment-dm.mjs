// 댓글 → DM 자동 응답(2026-12-14, 대표 지시 "전부 자동화"). .github/workflows/cruise-comments.yml 이 15분마다 부른다.
// 하는 일: 최근 7일 안 우리 릴스 댓글 중 '정리본'이 들어간 댓글에 ① 비공개 답장(DM) 1번 ② 공개 답글 1번.
// 켜기: cloud/comment-dm.on 파일이 있을 때만 실제로 보낸다. 없으면 읽기만 하고 "보낼 대상 N개"만 찍는다(점검 모드).
// 공개 저장소 규칙: 사람 정보(아이디·댓글 내용·댓글 id)는 찍지도 저장하지도 않는다. 이미 처리했는지는
//   그 댓글 아래 우리 계정 답글이 있는지로 본다(저장소에 기록을 남기지 않기 위해).
// 인스타 규칙: 댓글 하나에 비공개 답장은 1번, 댓글 단 지 7일 안에만.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { apiBase } from "./instagram.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const KEYWORD = "정리본";
export const PUBLIC_REPLY = "DM으로 정리본 보내드렸어요 🚢";
export const DM_TEXT = [
  "정리본 요청 고마워요 🚢 한국인이 갈 수 있는 크루즈 출발 일정·가격·준비물을 한곳에 모았어요.",
  "👇 지금 바로 보기",
  "https://cruise-allimi.vercel.app",
].join("\n");
const WINDOW_MS = 7 * 24 * 3600 * 1000 - 3600 * 1000; // 7일보다 1시간 짧게(경계 실패 방지)
const MAX_PER_RUN = 30;

export const matches = (text) => String(text || "").replace(/[\s!?.~,ㅋㅎ^]+/g, "").includes(KEYWORD);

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

export async function run({ token = process.env.INSTAGRAM_ACCESS_TOKEN, igUserId = process.env.INSTAGRAM_USER_ID, pageId = process.env.INSTAGRAM_PAGE_ID, live = fs.existsSync(path.join(HERE, "comment-dm.on")), now = Date.now() } = {}) {
  if (!token || !igUserId) { console.log("::warning::INSTAGRAM_ACCESS_TOKEN·INSTAGRAM_USER_ID 없음 — 댓글 확인을 건너뜀"); return { todo: 0, sent: 0, blocked: true }; }
  const base = apiBase(token), fbLogin = String(token).startsWith("EAA");
  let me;
  try { me = await api("GET", `${base}/${igUserId}`, { fields: "username" }, token); }
  catch (e) {
    // 토큰이 막히거나 끝났으면 15분마다 빨간 실패 메일이 가지 않게 경고만 남기고 끝낸다(대표가 새 토큰을 넣으면 다시 돈다)
    console.log(`::warning::인스타 토큰을 쓸 수 없어 댓글 확인을 건너뜀 — ${String(e.message).replace(/\d{10,}/g, "…")}`);
    return { todo: 0, sent: 0, blocked: true };
  }
  const media = (await api("GET", `${base}/${igUserId}/media`, { fields: "id,timestamp", limit: "15" }, token)).data || [];
  const recent = media.filter((m) => now - Date.parse(m.timestamp) < 37 * 24 * 3600 * 1000);
  let todo = [], seen = 0;
  for (const m of recent) {
    let after = null;
    do {
      const p = { fields: "id,text,timestamp,username,replies{username}", limit: "50" };
      if (after) p.after = after;
      const r = await api("GET", `${base}/${m.id}/comments`, p, token);
      for (const c of r.data || []) {
        seen++;
        if (c.username === me.username) continue;
        if (now - Date.parse(c.timestamp) > WINDOW_MS) continue;
        if (!matches(c.text)) continue;
        if ((c.replies?.data || []).some((x) => x.username === me.username)) continue; // 이미 처리
        todo.push(c.id);
      }
      after = r.paging?.next ? r.paging?.cursors?.after : null;
    } while (after);
  }
  console.log(`[dm] 릴스 ${recent.length}개 · 댓글 ${seen}개 확인 · 보낼 대상 ${todo.length}개 · ${live ? "실제 보냄" : "점검 모드(보내지 않음)"}`);
  if (!live) return { todo: todo.length, sent: 0 };
  let sent = 0, failed = 0;
  for (const id of todo.slice(0, MAX_PER_RUN)) {
    try {
      const target = fbLogin ? pageId : igUserId;
      if (!target) throw new Error("페이스북 로그인 토큰은 INSTAGRAM_PAGE_ID 가 필요해요");
      try { await api("POST", `${base}/${fbLogin ? target : "me"}/messages`, { recipient: { comment_id: id }, message: { text: DM_TEXT } }, token); }
      catch (e) { if (!/already|once|10903|2534023/i.test(String(e.message))) throw e; } // 이미 비공개 답장을 보낸 댓글이면 공개 답글만 단다
      await api("POST", `${base}/${id}/replies`, { message: PUBLIC_REPLY }, token);
      sent++;
    } catch (e) { failed++; console.error(`[dm] 실패: ${String(e.message).replace(/\d{10,}/g, "…")}`); }
  }
  console.log(`[dm] 보냄 ${sent} · 실패 ${failed}`);
  if (failed && !sent) process.exit(1);
  return { todo: todo.length, sent };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--self-test") {
    const ok = [matches("정리본"), matches("정리 본!!"), matches("정리본 주세요"), !matches("정리해주세요")].every(Boolean);
    console.log(ok ? "self-test ok" : "self-test FAIL"); process.exit(ok ? 0 : 1);
  }
  await run();
}
