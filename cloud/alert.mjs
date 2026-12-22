// 오늘 편이 보류·게시 실패면 저장소 이슈로 알린다(2026-12-14, 대표 "검수 없이 자동으로" — 자동 검사가 검수, 걸리면 알림).
// 사람 정보는 쓰지 않는다: 슬롯·포맷·보류 사유(우리 검사 결과)만. 같은 날 같은 이슈가 열려 있으면 아무것도 안 한다(시계가 여러 번 불러도 알림 한 번).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seoulNow, readDay } from "./due.mjs";

const now = seoulNow();
const day = readDay(now.date) ?? [];
const bad = day.filter((e) => e.status === "held" || e.status === "publish_failed" || /게시 실패/.test(e.note || ""));
// 12-22: 완성 편(예약·보관함)을 출발일 지남·요금 바뀜·검사 걸림으로 건너뛴 기록(cloud/reserve.mjs → queue/alerts/<날짜>.json)
const skipped = (() => { try { return JSON.parse(fs.readFileSync(path.join(process.env.CRUISE_QUEUE || path.join(path.dirname(fileURLToPath(import.meta.url)), "queue"), "alerts", `${now.date}.json`), "utf8")); } catch { return []; } })();
if (!bad.length && !skipped.length) { console.log(`[alert] ${now.date} 보류 없음`); process.exit(0); }
const repo = process.env.GITHUB_REPOSITORY;
const title = bad.length ? `크루즈알리미 ${now.date} 편 보류(게시 안 됨)` : `크루즈알리미 ${now.date} 완성 편 건너뜀(다음 편으로 넘어감)`;
const body = [
  ...(bad.length ? [`${now.date} 편이 자동 검사에서 걸려 인스타에 올리지 않았어요.`, "", ...bad.map((e) => `- ${e.slot} ${e.time} · ${e.format || ""} · ${e.status} · ${(e.note || "").slice(0, 200)}`), ""] : []),
  ...(skipped.length ? ["완성 편을 올리지 않고 다음 편으로 넘어갔어요:", ...skipped.map((x) => `- ${x.file} · ${String(x.why).slice(0, 200)}`), ""] : []),
  `실행: ${process.env.GITHUB_SERVER_URL || "https://github.com"}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID || ""}`,
].join("\n");
let open = [];
try { open = execFileSync("gh", ["issue", "list", "-R", repo, "--state", "open", "--search", `"${title}" in:title`, "--json", "number", "-q", ".[].number"]).toString().trim().split(/\s+/).filter(Boolean); } catch {}
if (open.length) { console.log(`[alert] 이미 열린 알림 #${open[0]} — 새로 안 엶`); process.exit(0); }
execFileSync("gh", ["issue", "create", "-R", repo, "-t", title, "-b", body], { stdio: "inherit" });
console.log(`::warning::${title}`);
