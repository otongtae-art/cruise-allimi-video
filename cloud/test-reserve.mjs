// 게시 우선순위 시험(12-22 대장) — 가짜 저장소·보관함으로, 게시·네트워크 없음.  node cloud/test-reserve.mjs
//   1) 오늘 예약 있음  2) 보관함만 있음  3) 둘 다 없음(→ 자동, 바뀌어 남은 자동 편 다시 쓰기 포함)  4) 늦게 들어옴(19:40 전 바꿈 / 뒤엔 안 바꿈)  5) 요금 바뀜·출발일 지남(→ 다음 편 + 알림)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { pick, swapIn, swapLikely, reusable, noteSkipped, findPrerendered } from "./reserve.mjs";

const TODAY = "2027-01-10";
let n = 0;
function fake({ dated = null, box = {}, catalog = [], days = {}, posts = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cruise-rsv-")), queue = path.join(root, "queue");
  const w = (f, o) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), JSON.stringify(o)); };
  const data = (name, o = {}) => w(`data/${name}.json`, { ship: "MSC 벨리시마", depart_date: "2027-02-01", slug: name, fares: [{ amount: 539, currency: "USD", price_kind: "from" }], ...o });
  for (const nm of ["a", "b", "c", "d", "auto", "old"]) data(nm);
  data("gone", { depart_date: "2027-01-05" });
  data("nofare", { fares: [] });
  if (dated) w(`reserve/${TODAY}.json`, dated);
  for (const [f, o] of Object.entries(box)) w(`reserve/ready/${f}`, o);
  w("data/catalog/sailings.json", { today: TODAY, sailings: catalog.length ? catalog : [{ ship: "MSC 벨리시마", depart_date: "2027-02-01", fares: [{ amount: 539, currency: "USD", kind: "from" }] }] });
  for (const [d, o] of Object.entries(days)) w(`queue/${d}.json`, o);
  w("queue/ledger/posts.json", posts);
  return { root, queue };
}
const ok = (name, fn) => { fn(); n++; console.log(`  통과 ${name}`); };

console.log("게시 우선순위 시험");
ok("1) 오늘 예약 있음 → 오늘 예약(보관함보다 먼저)", () => {
  const f = fake({ dated: { ready: true, data_file: "data/a.json" }, box: { "01-b.json": { ready: true, data_file: "data/b.json" } } });
  const r = pick({ ...f, today: TODAY });
  assert.equal(r.pick.file, `reserve/${TODAY}.json`); assert.equal(r.pick.data_file, "data/a.json");
});
ok("2) 보관함만 있음 → 번호 순 첫 편, 이미 올린 편은 건너뜀", () => {
  const f = fake({ box: { "02-c.json": { ready: true, data_file: "data/c.json" }, "01-b.json": { ready: true, data_file: "data/b.json" }, "00-a.json": { ready: true, data_file: "data/a.json" } }, posts: [{ data_file: "data/a.json", practice: false }] });
  const r = pick({ ...f, today: TODAY });
  assert.equal(r.pick.file, "reserve/ready/01-b.json");
  assert.equal(r.skipped.length, 0, "다 쓴 보관함 편은 알림 안 쌓음");
  const g = fake({ box: { "01-b.json": { ready: false, data_file: "data/b.json" }, "02-c.json": { ready: true, data_file: "data/c.json" } } });
  assert.equal(pick({ ...g, today: TODAY }).pick.file, "reserve/ready/02-c.json", "ready 아닌 편은 건너뜀");
});
ok("3) 둘 다 없음 → 완성 편 없음(자동 편), 바뀌어 남은 자동 편이 있으면 그것 먼저", () => {
  const f = fake();
  assert.equal(pick({ ...f, today: TODAY }).pick, null);
  assert.equal(reusable({ ...f, today: TODAY }), null);
  const g = fake({ days: { "2027-01-08": [{ slot: "evening", data_file: "data/old.json", status: "swapped", release: "cruise-2027-01-08-evening-r1" }] } });
  const ru = reusable({ ...g, today: TODAY });
  assert.equal(ru.entry.data_file, "data/old.json"); assert.equal(ru.date, "2027-01-08");
  const h = fake({ days: { "2027-01-08": [{ slot: "evening", data_file: "data/gone.json", status: "swapped", release: "r" }] } });
  assert.equal(reusable({ ...h, today: TODAY }), null, "출발일 지난 자동 편은 다시 안 씀");
});
ok("4) 늦게 들어옴 → 19:40 전이면 완성 편으로 바꾸고 자동 편은 swapped 로 남김, 뒤에는 안 바꿈", () => {
  const day = () => [{ slot: "evening", time: "19:50", data_file: "data/auto.json", status: "made", release: "cruise-2027-01-10-evening-r9" }];
  const f = fake({ box: { "01-b.json": { ready: true, data_file: "data/b.json" } } });
  const d1 = day();
  assert.equal(swapLikely({ ...f, today: TODAY, time: "15:00", day: d1 }), true);
  const s = swapIn({ ...f, today: TODAY, time: "15:00", day: d1 });
  assert.equal(s.swapped, true);
  assert.equal(d1[0].status, "swapped"); assert.equal(d1[0].release, "cruise-2027-01-10-evening-r9", "자동 편 릴리스는 그대로");
  assert.deepEqual([d1[1].data_file, d1[1].status, d1[1].reserved], ["data/b.json", "planned", true]);
  const d2 = day();
  assert.equal(swapIn({ ...f, today: TODAY, time: "19:41", day: d2 }).swapped, false, "게시 준비 뒤에는 안 바꿈");
  const d3 = [{ ...day()[0], status: "posted" }];
  assert.equal(swapIn({ ...f, today: TODAY, time: "15:00", day: d3 }).swapped, false, "이미 올렸으면 안 바꿈");
  const d4 = [{ ...day()[0], reserved: true }];
  assert.equal(swapIn({ ...f, today: TODAY, time: "15:00", day: d4 }).swapped, false, "오늘 칸이 이미 완성 편이면 안 바꿈");
});
ok("5) 요금 바뀜·출발일 지남 → 그 편은 안 올리고 다음 편, 알림 남김(요금 없는 편은 요금 검사 건너뜀)", () => {
  const f = fake({ dated: { ready: true, data_file: "data/a.json" }, box: { "01-gone.json": { ready: true, data_file: "data/gone.json" }, "02-nofare.json": { ready: true, data_file: "data/nofare.json" } },
    catalog: [{ ship: "MSC 벨리시마", depart_date: "2027-02-01", fares: [{ amount: 612, currency: "USD", kind: "from" }] }] });
  const r = pick({ ...f, today: TODAY });
  assert.equal(r.pick.file, "reserve/ready/02-nofare.json", "요금 없는 편은 요금 검사 건너뜀");
  assert.match(r.skipped[0].why, /요금이 현재 자료와 다름/); assert.match(r.skipped[1].why, /출발일이 지남/);
  noteSkipped({ queue: f.queue, today: TODAY, skipped: r.skipped }); noteSkipped({ queue: f.queue, today: TODAY, skipped: r.skipped });
  const al = JSON.parse(fs.readFileSync(path.join(f.queue, "alerts", `${TODAY}.json`), "utf8"));
  assert.equal(al.length, 2, "알림은 같은 편·같은 이유 한 번만");
  // 알림 남긴 편은 점검(due)이 다시 make=1 을 부르지 않음
  const day = [{ slot: "evening", time: "19:50", data_file: "data/auto.json", status: "made" }];
  const g = fake({ box: { "01-gone.json": { ready: true, data_file: "data/gone.json" } } });
  noteSkipped({ queue: g.queue, today: TODAY, skipped: [{ file: "reserve/ready/01-gone.json", why: "출발일이 지남" }] });
  assert.equal(swapLikely({ ...g, today: TODAY, time: "15:00", day }), false);
});
const V = (k) => ({ url: `https://x/${k}.mp4`, sha256: k });
ok("6) 완성 영상 찾기: 날짜 예약 먼저, 없으면 보관함, 둘 다 없으면 없음", () => {
  const box = { "01-b.json": { ready: true, data_file: "data/b.json", video: V("box-b"), cover: { reels: V("cv") } } };
  const both = fake({ dated: { ready: true, data_file: "data/b.json", video: V("dated-b") }, box });
  assert.equal(findPrerendered({ root: both.root, dataFile: "data/b.json" }).sha256, "dated-b");
  const only = fake({ dated: { ready: true, data_file: "data/a.json", video: V("dated-a") }, box });
  const r = findPrerendered({ root: only.root, dataFile: "data/b.json" });
  assert.deepEqual([r.sha256, r.reserve, r.cover.reels.sha256, r.repost], ["box-b", "ready/01-b.json", "cv", false]);
  assert.equal(findPrerendered({ root: only.root, dataFile: "data/c.json" }), null, "예약에 없는 편은 없음");
  assert.equal(findPrerendered({ root: fake().root, dataFile: "data/b.json" }), null, "예약 폴더가 없어도 안 멈춤");
});
ok("7) 보관함 편도 요금 바뀜·출발일 지남·쓸 수 있는 날 지남이면 다음 편", () => {
  const f = fake({ box: { "01-gone.json": { ready: true, data_file: "data/gone.json" }, "02-a.json": { ready: true, data_file: "data/a.json" }, "03-b.json": { ready: true, data_file: "data/nofare.json", use_until: "2027-01-09" }, "04-c.json": { ready: true, data_file: "data/nofare.json", use_until: TODAY } },
    catalog: [{ ship: "MSC 벨리시마", depart_date: "2027-02-01", fares: [{ amount: 612, currency: "USD", kind: "from" }] }] });
  const r = pick({ ...f, today: TODAY });
  assert.equal(r.pick.file, "reserve/ready/04-c.json", "기한 마지막 날까지는 씀");
  assert.deepEqual(r.skipped.map((x) => x.file), ["reserve/ready/01-gone.json", "reserve/ready/02-a.json"], "기한 지난 편은 알림 안 쌓음");
});
console.log(`${n}/7 통과`);
