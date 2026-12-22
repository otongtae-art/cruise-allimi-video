// 가벼운 점검(의존성 없음, 1분 안) — 냥이점집 marketing/instagram/due.mjs 와 같은 구조(2026-12-05 클라우드 이전 초안)
// 보관함(cruise-queue 브랜치)의 날짜별 JSON 만 읽고 "지금 무거운 일을 할 필요가 있나"를 GitHub 출력으로 알린다.
//   find=1     앞으로 7일 중 정보 파일(편)이 정해지지 않은 날이 있다 → 찾기·쓰기·검사(B, Gemini 무료)
//   make=1     오늘·내일 편 중 아직 영상이 안 만들어진 편이 있다 → 만들기(렌더)
//   publish=1  만들어진 편 중 올릴 시간이 됐는데 안 올린 편이 있다 → 올리기(지금은 연습 모드: 기록만)
//   empty=1    23시가 넘었는데 오늘 만들어진 편이 0 이다 → 빨간 실패로 알림
// 보관함 한 날 = [{ slot:"morning"|"evening", time:"HH:MM", data_file, status:"planned"|"made"|"posted"|"held", release, made_at, posted_at, note }]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { swapLikely } from "./reserve.mjs";

const QUEUE = process.env.CRUISE_QUEUE || path.join(path.dirname(fileURLToPath(import.meta.url)), "queue");
export const DEADLINE = { morning: "19:30", evening: "23:59" };
// 하루 몫 보충(12-16 대표 "오늘아침에 어제못한거 게시하고"): 그날만 from 시각부터 만든 편을 올리고, 하루 max 편까지 올린다. 지난 날짜는 효과 없음
export const CATCHUP = { "2026-12-16": { from: "09:00", max: 2 } };

// 게시 준비를 정한 시각 10분 전부터(대장 12-18: 19:50 칸이 19:57에 올라감 → 19:40 시작, 19:50 전에 올라가게)
export const PUBLISH_LEAD_MIN = 10;
export const plusMin = (hm, n) => { const [h, m] = String(hm).split(":").map(Number); const t = Math.min(h * 60 + m + n, 23 * 60 + 59); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
export function seoulNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
export const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const readDay = (date) => { try { return JSON.parse(fs.readFileSync(path.join(QUEUE, `${date}.json`), "utf8")); } catch { return null; } };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const now = seoulNow(), today = readDay(now.date) ?? [], tomorrow = readDay(addDays(now.date, 1)) ?? [];
  // 2026-12-14: 하루 한 편 자동 — 오늘 보관함이 아직 없고 아침 수집(06:20) 뒤면 쓰기·만들기. 쓰기가 보류되면 오늘 파일을 [] 로 남겨 다시 돌지 않는다
  // 만들기 검사에서 보류된 편만 있으면(하루 5번까지, 21:30 전) 다른 포맷으로 다시 쓴다 — 보류된 포맷은 workflow 가 --avoid 로 넘긴다
  const day = readDay(now.date);
  const retry = !!day && day.length > 0 && day.length < 5 && day.every((e) => e.status === "held") && now.time <= "21:30"; // 12-16: 게시 단계(19:52)에서 보류돼도 20:17·20:47 칸에서 다시 쓰고 만들어 22:47 칸에 게시(12-15 하루 빈 일) // 19:17 시계 칸까지(12-14: 16:58 보류 뒤 다음 칸이 19:17이라 재시도 못 함) — 만들기 ~40분, 게시는 20:17·20:47 칸
  const cu = CATCHUP[now.date], posted = today.filter((e) => e.status === "posted" && !e.practice).length;
  const extra = !!cu && !!day && posted > 0 && posted < cu.max && now.time <= "21:30" && !today.some((e) => ["planned", "made"].includes(e.status)) && today.filter((e) => e.status === "held").length < 5; // 보충하는 날: 아침 편을 올린 뒤 저녁 편을 하나 더 쓰고 만든다
  const find = now.time >= "07:00" && (!day || retry || extra);
  // 12-22: 늦게 들어온 완성 편(reserve/<오늘>·reserve/ready/)이 있고 오늘 칸이 아직 안 올린 자동 편이면 만들기 단계에서 바꾼다(cloud/reserve.mjs swapIn)
  const swap = swapLikely({ root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), queue: QUEUE, today: now.date, time: now.time, day: today });
  const make = swap || [...today, ...tomorrow].some((e) => e.status === "planned");
  // 실제 게시는 cloud/autopublish.on 이 있을 때만(대표가 첫 영상을 보고 켬). 없으면 만든 편은 made 로 남는다
  const autopublish = fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "autopublish.on"));
  const publish = autopublish && today.some((e) => e.status === "made" && (e.time <= plusMin(now.time, PUBLISH_LEAD_MIN) || (cu && posted < 1 && now.time >= cu.from)) && now.time <= (DEADLINE[e.slot] ?? "23:59")); // 보충하는 날은 첫 편을 from 시각부터
  const empty = now.time >= "23:00" && !today.some((e) => e.status === "made" || e.status === "posted");
  const out = { find: +find, make: +make, publish: +publish, empty: +empty };
  console.log(`${now.date} ${now.time} 점검: ${JSON.stringify(out)}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(out).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
}
