// 크루즈 시계(2026-12-14, 대표 "문제 해결해서 다 돌라고 해").
// GitHub 예약(cron)이 이 저장소에서 거의 안 돌아서(cruise-video 15시간 동안 0번, cruise-comments 1번),
// 이 작업 하나가 깨어 있으면서 정해진 한국 시각에 다른 워크플로를 workflow_dispatch 로 직접 부른다.
// GITHUB_TOKEN 으로 부른 workflow_dispatch 는 새 실행을 만든다(GitHub 문서의 예외). 5시간 40분이 되면 자기 자신을 다시 부르고 끝낸다(사슬).
// cruise-clock.yml 의 예약은 사슬이 끊겼을 때 다시 잇는 백업이다. 사람 정보는 다루지 않는다.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const REPO = process.env.GITHUB_REPOSITORY;
const LIMIT_MIN = Number(process.env.CLOCK_LIMIT_MIN || 340);
const DRY = process.env.CLOCK_DRY === "1";
const started = Date.now();

function kst() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, h: Number(p.hour), m: Number(p.minute), wd: p.weekday, hm: `${p.hour}:${p.minute}` };
}

// 유튜브·스레드 스위치 파일(cloud/youtube.on · threads.on). 없으면 부르지 않는다
const isOn = (name) => existsSync(new URL(`./${name}.on`, import.meta.url));
const ON = { yt: isOn("youtube"), th: isOn("threads") };

// 할 일: 한국 시각에 맞으면 [워크플로, 입력]
export function jobsAt({ h, m, wd }, { yt = false, th = false } = ON) {
  const out = [];
  // 영상(쓰기·만들기·게시 점검): 아침 07~10시·저녁 19~20시 17·47분, 12:47·15:47·22:47, 그리고 19:52(19:50 게시 칸 바로 뒤)
  // 19:40: 19:50 게시 칸 준비를 10분 일찍 시작(대장 12-18, due.mjs PUBLISH_LEAD_MIN) → 19:50 전에 올라감. 19:52 는 놓쳤을 때 다시
  if (([7, 8, 9, 10, 19, 20].includes(h) && (m === 17 || m === 47)) || ([12, 15, 22].includes(h) && m === 47) || (h === 19 && (m === 40 || m === 52)))
    out.push(["cruise-video.yml", { step: "auto" }]);
  // 댓글 확인(보내기는 cloud/comment-dm.on 있을 때만): 15분마다
  if ([7, 22, 37, 52].includes(m)) out.push(["cruise-comments.yml", {}]);
  // 인스타 토큰 만료 확인: 매일 09:05(7일 안에 끝나면 저장소 이슈로 알림)
  if (h === 9 && m === 5) out.push(["cruise-token.yml", {}]);
  // 인스타 성적(팔로워·좋아요·댓글 수) 적기: 매일 18:30, 그날 편이 올라가기 전
  if (h === 18 && m === 30) out.push(["cruise-score.yml", {}]);
  // 꿀팁 사실 확인: 월요일 06:40
  if (wd === "Mon" && h === 6 && m === 40) out.push(["cruise-tips.yml", {}]);
  // 유튜브 쇼츠: 인스타 게시(19:50 칸, 늦으면 20:17·20:47·22:47) 뒤에 세 번 본다. 올렸으면 다음 번은 바로 끝난다
  if (yt && ((h === 20 && m === 27) || (h === 21 && m === 27) || (h === 23 && m === 7))) out.push(["cruise-youtube.yml", {}]);
  // 스레드: 점심에 일정 하나, 저녁에 그날 편. 두 번째는 첫 번째가 안 됐을 때만 일한다
  if (th && m === 7 && (h === 12 || h === 13)) out.push(["cruise-threads.yml", { mode: "alert" }]);
  if (th && m === 37 && (h === 20 || h === 21)) out.push(["cruise-threads.yml", { mode: "episode" }]);
  return out;
}

function dispatch(wf, inputs) {
  const args = ["workflow", "run", wf, "-R", REPO, "--ref", "main", ...Object.entries(inputs).flatMap(([k, v]) => ["-f", `${k}=${v}`])];
  if (DRY) return console.log(`(연습) gh ${args.join(" ")}`);
  for (let i = 1; i <= 3; i++) {
    try { execFileSync("gh", args, { stdio: "inherit" }); return true; }
    catch { console.log(`::warning::${wf} 부르기 실패(${i}/3)`); execFileSync("sleep", ["10"]); }
  }
  return false;
}

// 감시(2026-12-19 대장 "21:10 예약 실행이 아예 안 떴다"): GitHub 예약은 빠지거나 늦는다.
// 30분마다 마지막 '성공' 실행이 너무 오래됐고 지금 돌거나 기다리는 실행도 없으면 직접 다시 띄운다.
export const WATCH = [
  { wf: "cruise-catalog.yml", maxHours: 14 },  // 하루 2~3번 도는 일정 목록
  { wf: "cruise-collect.yml", maxHours: 26 },  // 하루 1번 도는 매일 수집
  { wf: "cruise-score.yml", maxHours: 26 },    // 하루 1번 적는 인스타 성적(18:30 칸을 놓치면 20:42 에 다시)
];
export function needsKick(runs, maxHours, nowMs = Date.now()) {
  if (runs.some((r) => ["in_progress", "queued", "pending", "waiting", "requested"].includes(r.status))) return false;
  const ok = runs.filter((r) => r.conclusion === "success").map((r) => Date.parse(r.createdAt)).sort((a, b) => b - a)[0];
  return !ok || (nowMs - ok) / 36e5 > maxHours;
}
function watch() {
  for (const { wf, maxHours } of WATCH) {
    try {
      const runs = JSON.parse(execFileSync("gh", ["run", "list", "-R", REPO, "-w", wf, "-L", "20", "--json", "status,conclusion,createdAt"], { encoding: "utf8" }));
      if (needsKick(runs, maxHours)) { console.log(`::warning::${wf} 마지막 성공이 ${maxHours}시간보다 오래됨 → 다시 띄움`); dispatch(wf, {}); }
    } catch (e) { console.log(`::warning::${wf} 감시 확인 실패: ${e.message}`); }
  }
}

if (process.argv[1]?.endsWith("clock.mjs")) {
  if (process.argv[2] === "--self-test") {
    const t = (h, m, wd = "Tue") => jobsAt({ h, m, wd }).map((x) => x[0]).join(",");
    const ok = t(7, 17) === "cruise-video.yml" && t(19, 52) === "cruise-video.yml,cruise-comments.yml" && t(19, 50) === "" && t(19, 40) === "cruise-video.yml" && t(6, 40, "Mon") === "cruise-tips.yml" && t(3, 7) === "cruise-comments.yml" && t(12, 47) === "cruise-video.yml" && t(9, 5) === "cruise-token.yml" && t(18, 30) === "cruise-score.yml"
      && jobsAt({ h: 20, m: 27, wd: "Tue" }, { yt: true }).map((x) => x[0]).join() === "cruise-youtube.yml" && jobsAt({ h: 20, m: 27, wd: "Tue" }, {}).length === 0
      && jobsAt({ h: 12, m: 7, wd: "Tue" }, { th: true }).some((x) => x[0] === "cruise-threads.yml" && x[1].mode === "alert") && jobsAt({ h: 20, m: 37, wd: "Tue" }, { th: true }).some((x) => x[1].mode === "episode") && jobsAt({ h: 12, m: 7, wd: "Tue" }, {}).length === 1;
    const H = 36e5, now = Date.parse("2026-12-19T13:00:00Z"), at = (h) => new Date(now - h * H).toISOString();
    const ok2 = needsKick([{ status: "completed", conclusion: "success", createdAt: at(15) }], 14, now) === true
      && needsKick([{ status: "completed", conclusion: "success", createdAt: at(3) }], 14, now) === false
      && needsKick([{ status: "in_progress", conclusion: "", createdAt: at(1) }, { status: "completed", conclusion: "success", createdAt: at(20) }], 14, now) === false
      && needsKick([{ status: "completed", conclusion: "failure", createdAt: at(1) }], 14, now) === true;
    console.log(ok && ok2 ? "self-test ok" : "self-test FAIL"); process.exit(ok && ok2 ? 0 : 1);
  }
  const fired = new Set();
  console.log(`시계 시작 ${kst().date} ${kst().hm} KST, ${LIMIT_MIN}분 뒤 다음 시계로 넘김`);
  for (;;) {
    const now = kst(), key = `${now.date} ${now.hm}`;
    if (!fired.has(key)) {
      fired.add(key);
      for (const [wf, inputs] of jobsAt(now)) { console.log(`${key} KST → ${wf}`); dispatch(wf, inputs); }
      if (now.m === 12 || now.m === 42) watch(); // 30분마다 예약 실행 감시
    }
    if ((Date.now() - started) / 60000 >= LIMIT_MIN) {
      console.log("다음 시계 부르고 끝냄");
      if (!dispatch("cruise-clock.yml", {})) process.exit(1);
      break;
    }
    execFileSync("sleep", ["15"]);
  }
}
