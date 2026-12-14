// 인스타 토큰 만료 확인(2026-12-14). 토큰 값은 절대 찍지 않는다. 만료까지 남은 날만 찍는다.
// 7일 안으로 남으면(또는 이미 안 되면) 저장소 이슈를 하나 열어 대표에게 알린다(같은 제목 이슈가 열려 있으면 새로 안 연다).
import { execFileSync } from "node:child_process";
const T = process.env.INSTAGRAM_ACCESS_TOKEN;
const WARN_DAYS = 7;
const day = (s) => (s ? new Date(s * 1000).toISOString().slice(0, 10) : "없음(만료 없음)");
async function info() {
  if (!T) return { ok: false, why: "토큰 비어 있음" };
  const base = T.startsWith("EAA") ? "https://graph.facebook.com/v21.0" : "https://graph.instagram.com";
  const u = `${base}/debug_token?input_token=${encodeURIComponent(T)}&access_token=${encodeURIComponent(T)}`;
  const r = await fetch(u).then((x) => x.json()).catch((e) => ({ error: { message: String(e) } }));
  if (r.error || !r.data) return { ok: false, why: `확인 실패: ${(r.error?.message || "응답 없음").slice(0, 120)}` };
  const d = r.data;
  return { ok: !!d.is_valid, why: d.is_valid ? "" : "토큰이 더 이상 유효하지 않음", expires_at: d.expires_at || 0, data_access_expires_at: d.data_access_expires_at || 0, scopes: (d.scopes || []).length, scopeNames: d.scopes || [] };
}
const i = await info();
const now = Date.now() / 1000;
const left = (s) => (s ? Math.floor((s - now) / 86400) : Infinity);
const minLeft = Math.min(left(i.expires_at), left(i.data_access_expires_at));
if (i.scopeNames?.length) console.log(`권한 이름: ${i.scopeNames.join(",")}`);
console.log(`토큰 유효: ${i.ok} · 만료 ${day(i.expires_at)} (남은 ${left(i.expires_at)}일) · 데이터 접근 만료 ${day(i.data_access_expires_at)} (남은 ${left(i.data_access_expires_at)}일) · 권한 ${i.scopes ?? "?"}개 ${i.why || ""}`);
if (process.env.GITHUB_STEP_SUMMARY) execFileSync("bash", ["-c", `echo "토큰 만료 ${day(i.expires_at)}, 남은 ${left(i.expires_at)}일" >> "$GITHUB_STEP_SUMMARY"`]);
// 쓰는 기능도 같이 확인(읽기만): 계정 조회, 릴스 음원 목록. 사람 정보는 안 찍는다
if (i.ok && process.env.INSTAGRAM_USER_ID) {
  const base = T.startsWith("EAA") ? "https://graph.facebook.com/v21.0" : "https://graph.instagram.com";
  const uid = process.env.INSTAGRAM_USER_ID, tk = encodeURIComponent(T);
  const acct = await fetch(`${base}/${uid}?fields=username&access_token=${tk}`).then((x) => x.json()).catch(() => ({}));
  const aud = await fetch(`${base}/ig_audio?audio_type=music&user_id=${uid}&access_token=${tk}`).then((x) => x.json()).catch(() => ({}));
  if (Array.isArray(aud.audio) && aud.audio[0]) console.log(`음원 항목 칸: ${Object.keys(aud.audio[0]).join(",")} · 길이 예: ${JSON.stringify(Object.fromEntries(Object.entries(aud.audio[0]).filter(([k]) => /dur|len|time/i.test(k))))}`);
  console.log(`계정 조회: ${acct.username ? "됨(" + acct.username + ")" : "안 됨 " + (acct.error?.message || "").slice(0, 100)} · 릴스 음원: ${Array.isArray(aud.audio) ? aud.audio.length + "곡" : "안 됨 " + (aud.error?.message || "").slice(0, 100)}`);
}
if (i.ok && minLeft > WARN_DAYS && process.env.GH_TOKEN && process.env.GITHUB_REPOSITORY) {
  // 갱신됐으면 열려 있던 알림 이슈를 닫는다
  try {
    const nums = execFileSync("gh", ["issue", "list", "-R", process.env.GITHUB_REPOSITORY, "--state", "open", "--search", '"인스타 토큰 갱신 필요" in:title', "--json", "number", "-q", ".[].number"]).toString().trim().split(/\s+/).filter(Boolean);
    for (const n of nums) execFileSync("gh", ["issue", "close", n, "-R", process.env.GITHUB_REPOSITORY, "-c", `토큰 갱신 확인: ${day(i.expires_at)}까지`], { stdio: "inherit" });
  } catch { console.log("::warning::알림 이슈를 못 닫았어요"); }
}
if (!i.ok || minLeft <= WARN_DAYS) {
  const title = "인스타 토큰 갱신 필요(크루즈알리미 자동 게시)";
  const body = `${i.ok ? `토큰이 ${Math.max(minLeft, 0)}일 뒤 끝나요.` : `토큰이 안 돼요: ${i.why}`}\n\n새 토큰을 그래프 API 탐색기에서 받고 액세스 토큰 디버거에서 '액세스 토큰 연장'으로 60일짜리로 늘린 뒤, 저장소 Settings > Secrets > INSTAGRAM_ACCESS_TOKEN 에 넣어 주세요. 토큰은 여기 붙이지 마세요.`;
  if (process.env.GH_TOKEN && process.env.GITHUB_REPOSITORY) {
    try {
      const open = execFileSync("gh", ["issue", "list", "-R", process.env.GITHUB_REPOSITORY, "--state", "open", "--search", `"${title}" in:title`, "--json", "number", "-q", "length"]).toString().trim();
      if (open === "0") execFileSync("gh", ["issue", "create", "-R", process.env.GITHUB_REPOSITORY, "--title", title, "--body", body], { stdio: "inherit" });
    } catch (e) { console.log("::warning::알림 이슈를 못 열었어요"); }
  }
  console.log(`::warning::${title}`);
}
