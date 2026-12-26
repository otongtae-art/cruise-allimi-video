// 공개 저장소 새는 것 검사(2026-12-05 대표 결정: 공개 저장소 + 목소리 견본은 암호로 잠근 파일)
// 실행 단계 맨 앞과 맨 끝(보관함 push 직전)에 돈다. 하나라도 걸리면 exit 1 → 그 실행은 아무것도 push·업로드하지 않는다.
//  1) 저장소·보관함에 추적되는 파일 중: 소리 원본(wav·m4a·mp3·flac), .env, 견본 대본(prompt.txt·rec*.txt), 비밀 열쇠 파일
//  2) 글 안의 토큰 모양: Google API 키(AIza…), Meta 토큰(EAA…), GitHub 토큰(ghp_·github_pat_), 개인 키 머리글, 'VOICE_KEY=' 같은 값
//  3) 사람 관련 기록(공개 금지): DM 발송·댓글 단 사람·인스타 사용자 id 칸(recipient·sender·username·igsid·comment_from)
//  4) 이번 실행이 릴리스에 올릴 파일 목록(CRUISE_UPLOADS, 줄바꿈 구분): 소리 원본·암호 안 걸린 견본 이름
// 사용: node cloud/leakcheck.mjs <검사할 폴더> [<폴더> ...]   (git 이 있으면 추적 파일만, 없으면 폴더 전체)
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, basename, extname } from "node:path";

const BAD_FILE = [/\.(wav|m4a|mp3|flac|ogg)$/i, /(^|\/)\.env(\.|$)/, /(^|\/)prompt\.(txt|wav)$/, /(^|\/)rec\d*(_norm)?\.(txt|wav|m4a)$/, /\.(pem|key|p12)$/i];
// 저장소에 넣어도 되는 소리: 코드로 합성한 효과음(kit/sfx, earshot make, MIT)만
const ALLOW_FILE = [/^(kit\/)?sfx\/[\w.-]+\.wav$/]; // 저장소 뿌리에서 보면 kit/sfx, kit 폴더만 보면 sfx
const BAD_TEXT = [
  [/AIza[0-9A-Za-z_\-]{30,}/, "Google API 키"],
  [/EAA[A-Za-z0-9]{40,}/, "Meta(인스타) 토큰"],
  [/\bTH[A-Z]{2}[A-Za-z0-9_\-]{60,}/, "스레드 토큰"],
  [/GOCSPX-[A-Za-z0-9_\-]{20,}|ya29\.[A-Za-z0-9_\-]{30,}|\b1\/\/0[A-Za-z0-9_\-]{30,}/, "구글(유튜브) 연결 값"],
  [/gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/, "GitHub 토큰"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "개인 키"],
  [/[A-Za-z]:[\\/]+Users[\\/]+|\/home\/(?!runner\b)[a-z]/, "이 PC 사용자 경로"],
  [/(VOICE_KEY|GEMINI_API_KEY|INSTAGRAM_TOKEN|YT_CLIENT_SECRET|YT_REFRESH_TOKEN|THREADS_TOKEN|THREADS_KEY)\s*[=:]\s*["']?[A-Za-z0-9_\-]{12,}/, "비밀값 대입"],
  [/"(recipient|recipient_id|sender|sender_id|username|igsid|comment_from|from_user)"\s*:/, "사람 관련 칸(공개 금지)"],
];
const TEXT_EXT = new Set([".js", ".mjs", ".cjs", ".json", ".md", ".txt", ".yml", ".yaml", ".csv", ".html", ".py", ".sh", ".ts", ""]);

function files(dir) {
  try { return execFileSync("git", ["-C", dir, "ls-files"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean); } catch {}
  const out = [];
  const walk = (d, rel) => { for (const n of readdirSync(d)) { if (n === ".git" || n === "node_modules") continue; const p = join(d, n), r = rel ? `${rel}/${n}` : n; statSync(p).isDirectory() ? walk(p, r) : out.push(r); } };
  walk(dir, "");
  return out;
}

const problems = [];
for (const dir of process.argv.slice(2)) {
  if (!existsSync(dir)) continue;
  for (const f of files(dir)) {
    if (BAD_FILE.some((r) => r.test(f)) && !ALLOW_FILE.some((r) => r.test(f))) problems.push(`${dir}/${f}: 올리면 안 되는 파일`);
    if (!TEXT_EXT.has(extname(f).toLowerCase())) continue;
    let s; try { s = readFileSync(join(dir, f), "utf8"); } catch { continue; }
    if (s.length > 5e6) continue;
    for (const [re, why] of BAD_TEXT) if (re.test(s)) problems.push(`${dir}/${f}: ${why}`);
  }
}
for (const u of (process.env.CRUISE_UPLOADS || "").split("\n").map((x) => x.trim()).filter(Boolean)) {
  const n = basename(u);
  if (/\.(wav|m4a|flac)$/i.test(n) || /^(prompt|rec\d*)/.test(n)) problems.push(`업로드 목록: ${n} — 소리 원본·견본은 올리지 않음`);
  if (/voice/i.test(n) && !/\.enc$/.test(n)) problems.push(`업로드 목록: ${n} — 목소리 견본은 .enc(암호) 로만`);
}
// 값 자체는 찍지 않는다(어느 파일·어떤 종류인지만)
if (problems.length) { console.log(`새는 것 검사: 문제 ${problems.length}건 — 이번 실행은 push·업로드하지 않음`); problems.forEach((p) => console.log(" - " + p)); process.exit(1); }
console.log("새는 것 검사: 통과");
