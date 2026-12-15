// 인스타 토큰 확인(2026-12-14). 토큰 값은 절대 찍지 않는다.
// 판정(2026-12-14 인스타 세션 고침): debug_token 은 앱 토큰(앱ID|시크릿)이 있어야 해서 통합 로그인 EAA 토큰으로는 (#100) 으로 실패한다.
//   그래서 유효성은 실제로 쓰는 호출로 본다: ① 계정 조회 ② 미디어 목록 ③ 게시 한도(content_publish_limit) ④ 릴스 음원 목록.
//   ①② 가 되면 쓸 수 있는 토큰. ③ 은 이 토큰 종류에서 경로가 없을 수 있어(Unknown path) 참고로만 찍는다. debug_token 이 되면(앱 토큰이 필요 없는 종류) 만료일도 같이 본다.
// 안 되거나 7일 안에 끝나면 저장소 이슈를 하나 연다(같은 제목이 열려 있으면 새로 안 연다). 되면 열린 알림 이슈를 닫는다.
import { execFileSync } from "node:child_process";
const T = process.env.INSTAGRAM_ACCESS_TOKEN;
const UID = process.env.INSTAGRAM_USER_ID;
const WARN_DAYS = 7;
const TITLE = "인스타 토큰 갱신 필요(크루즈알리미 자동 게시)";
const base = String(T || "").startsWith("EAA") ? "https://graph.facebook.com/v27.0" : "https://graph.instagram.com/v27.0";
const day = (s) => (s ? new Date(s * 1000).toISOString().slice(0, 10) : "없음(만료 없음)");
const clean = (m) => String(m || "").replace(/access_token=[^&\s]+/g, "access_token=***").slice(0, 120);
async function get(pathAndQuery) {
  const sep = pathAndQuery.includes("?") ? "&" : "?";
  return fetch(`${base}/${pathAndQuery}${sep}access_token=${encodeURIComponent(T)}`).then((x) => x.json()).catch((e) => ({ error: { message: String(e) } }));
}

export async function check() {
  if (!T) return { ok: false, why: "토큰 비어 있음" };
  if (!UID) return { ok: false, why: "INSTAGRAM_USER_ID 비어 있음" };
  // 만료일(되는 토큰 종류만). 실패해도 판정에는 쓰지 않는다
  const dbg = await get(`debug_token?input_token=${encodeURIComponent(T)}`);
  const d = dbg.data || {};
  const expiry = dbg.error ? null : { expires_at: d.expires_at || 0, data_access_expires_at: d.data_access_expires_at || 0, scopes: d.scopes || [], valid: !!d.is_valid };
  const acct = await get(`${UID}?fields=username`);
  const media = await get(`${UID}/media?fields=id&limit=1`);
  const limit = await get(`${UID}/content_publishing_limit?fields=config,quota_usage`);
  const audio = await get(`ig_audio?audio_type=music&user_id=${UID}`);
  const perms = String(T).startsWith("EAA") ? await get("me/permissions") : {};
  const granted = Array.isArray(perms.data) ? perms.data.filter((p) => p.status === "granted").map((p) => p.permission) : [];
  const checks = {
    계정: acct.username ? `됨(${acct.username})` : `안 됨 ${clean(acct.error?.message)}`,
    미디어: Array.isArray(media.data) ? "됨" : `안 됨 ${clean(media.error?.message)}`,
    게시한도: Array.isArray(limit.data) ? `됨(오늘 ${limit.data[0]?.quota_usage ?? "?"}/${limit.data[0]?.config?.quota_total ?? "?"}편)` : `안 됨 ${clean(limit.error?.message)}`,
    음원: Array.isArray(audio.audio) ? `${audio.audio.length}곡` : `안 됨 ${clean(audio.error?.message)}`,
  };
  const ok = !!acct.username && Array.isArray(media.data) && (!expiry || expiry.valid);
  const why = ok ? "" : Object.entries(checks).filter(([k, v]) => v.startsWith("안 됨") && k !== "게시한도" && k !== "음원").map(([k, v]) => `${k} ${v}`).join(" / ") || "토큰이 더 이상 유효하지 않음";
  if (granted.length) checks.권한 = granted.join(",");
  return { ok, why, checks, expiry, debugNote: dbg.error ? `만료일 확인 안 됨(${clean(dbg.error.message).slice(0, 60)}) — 실제 호출로 판정` : "" };
}

const gh = (args) => execFileSync("gh", ["-R", process.env.GITHUB_REPOSITORY, ...args]).toString().trim();
const ISSUE_ARGS = (n) => ["issue", n];

if (process.argv[1]?.endsWith("token-check.mjs")) {
  const i = await check();
  const now = Date.now() / 1000;
  const left = (s) => (s ? Math.floor((s - now) / 86400) : Infinity);
  const minLeft = i.expiry ? Math.min(left(i.expiry.expires_at), left(i.expiry.data_access_expires_at)) : Infinity;
  if (i.expiry?.scopes?.length) console.log(`권한 이름: ${i.expiry.scopes.join(",")}`);
  console.log(`토큰 쓸 수 있음: ${i.ok} · ${Object.entries(i.checks || {}).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  console.log(i.expiry ? `만료 ${day(i.expiry.expires_at)} (남은 ${left(i.expiry.expires_at)}일) · 데이터 접근 만료 ${day(i.expiry.data_access_expires_at)}` : i.debugNote);
  if (process.env.GITHUB_STEP_SUMMARY) execFileSync("bash", ["-c", `echo "토큰 쓸 수 있음: ${i.ok}, 만료 ${i.expiry ? day(i.expiry.expires_at) : "확인 안 됨"}" >> "$GITHUB_STEP_SUMMARY"`]);
  const can = process.env.GH_TOKEN && process.env.GITHUB_REPOSITORY;
  if (i.ok && minLeft > WARN_DAYS && can) {
    try {
      const nums = gh(["issue", "list", "--state", "open", "--search", `"${TITLE}" in:title`, "--json", "number", "-q", ".[].number"]).split(/\s+/).filter(Boolean);
      for (const n of nums) gh([...ISSUE_ARGS("close"), n, "-c", "토큰 확인: 계정·미디어 조회가 정상이에요(debug_token 은 이 토큰 종류에서 앱 토큰이 필요해 건너뜀)."]);
    } catch { console.log("::warning::알림 이슈를 못 닫았어요"); }
  }
  if (!i.ok || minLeft <= WARN_DAYS) {
    const body = `${i.ok ? `토큰이 ${Math.max(minLeft, 0)}일 뒤 끝나요.` : `토큰이 안 돼요: ${i.why}`}\n\n새 토큰을 받아 저장소 Settings > Secrets > INSTAGRAM_ACCESS_TOKEN 에 넣어 주세요. 토큰은 여기 붙이지 마세요.`;
    if (can) {
      try {
        const open = gh(["issue", "list", "--state", "open", "--search", `"${TITLE}" in:title`, "--json", "number", "-q", "length"]);
        if (open === "0") gh(["issue", "create", "--title", TITLE, "--body", body]);
      } catch { console.log("::warning::알림 이슈를 못 열었어요"); }
    }
    console.log(`::warning::${TITLE}`);
  }
}
