// 이야기 편 예외(kit/brief.mjs storyOk) 시험 — 12-22 대장. 네트워크·게시 없음.  node kit/test-story.mjs
//   조건을 하나씩 뺀 이야기 편은 막히고, 다 갖춘 편은 통과하고, 이야기 아닌 옛 예약 편 판정은 예외 전후가 같아야 한다.
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkBrief, storyOk, sourceKindProblems } from "./brief.mjs";

const FILE = "data/zz-test-story.json";
const GATE = "video-gate PASS 2026-12-22 FAIL 0 WARN 0 (eyes signed)";
const rv = (over = {}) => ({ ready: true, data_file: FILE, video: { url: "https://example.invalid/x.mp4", sha256: "ab".repeat(32), gate: GATE }, ...over });
const src = { id: "s1", name: "공식", url: "https://www.msccruises.com/", official_kind: "cruise_line", checked_at: "2026-12-22" };
// 본문 장면: 숫자 있는 장면 3개 + 숫자 없는 이야기 장면 2개
function story(over = {}) {
  const d = {
    kind: "guide", slug: "zz-test-story", title: "시험", sources: [src],
    facts: [{ label: "a", text: "길이 316m", src: "s1" }],
    brief: { type: 6, type_name: "질문", story: true, promise: "배 길이", promise_keys: ["316"], end: "정리 페이지",
      example: "MSC 벨리시마 316m", facts: [1, 2, 3].map((i) => ({ text: `사실 ${i}`, src: "s1" })) },
    video: { template: "schedule", scenes: [
      { use: "hook", say: "이 배를 세우면?" },
      { use: "v3", src: "s1", say: "길이가 316미터예요.", chunks: [{ big: "316m" }] },
      { use: "v3", src: "s1", say: "비밀은 오뚝이예요." },
      { use: "v3", src: "s1", say: "63빌딩보다 67미터 높아요.", chunks: [{ big: "+67m" }] },
      { use: "v3", src: "s1", say: "어느 쪽이에요?" },
      { use: "v3", src: "s1", say: "손님은 5,655명까지 타요.", chunks: [{ big: "5,655명" }] },
    ] },
  };
  return over(d) || d;
}
const run = (d, reserves = [rv()]) => checkBrief(d, { file: FILE, reserves });
const scenes = (r) => r.filter((x) => /장면\d+에 구체적인 사실/.test(x));

let n = 0; const ok = (name, fn) => { fn(); n++; console.log(`  통과 ${name}`); };
console.log("이야기 편 예외 시험");
ok("1) 다 갖춘 이야기 편 → 통과", () => assert.deepEqual(run(story((d) => d)), []));
ok("2) brief.story 없음 → 장면 규칙으로 막힘", () => assert.equal(scenes(run(story((d) => { delete d.brief.story; }))).length, 2));
ok("3) 예약함에 영상 없음(자동 편과 같음) → 막힘", () => { assert.equal(scenes(run(story((d) => d), [])).length, 2); assert.equal(scenes(run(story((d) => d), [rv({ video: undefined })])).length, 2); });
ok("4) 예약 영상이 다른 정보 파일 → 막힘", () => assert.equal(scenes(run(story((d) => d), [rv({ data_file: "data/other.json" })])).length, 2));
ok("5) gate 에 PASS 없음 → 막힘", () => assert.equal(scenes(run(story((d) => d), [rv({ video: { ...rv().video, gate: "video-gate FAIL 1 (eyes signed)" } })])).length, 2));
ok("6) gate 에 eyes signed 없음 → 막힘", () => assert.equal(scenes(run(story((d) => d), [rv({ video: { ...rv().video, gate: "video-gate PASS FAIL 0" } })])).length, 2));
ok("7) 출처 있는 사실 2개 → 막힘", () => assert.ok(run(story((d) => { d.brief.facts.pop(); })).some((x) => /사실이 2개/.test(x))));
ok("8) 숫자 있는 본문 장면 2개 → 막힘", () => assert.ok(run(story((d) => { d.video.scenes[5].say = "많이 타요."; d.video.scenes[5].chunks = []; })).some((x) => /본문 장면이 2개/.test(x))));
ok("9) 약속 낱말이 본문에 없음 → 막힘", () => assert.ok(run(story((d) => { d.brief.promise_keys = ["555"]; })).some((x) => /훅 약속 '555'/.test(x))));
ok("10) 예약된 12-23~26 편 판정은 예외 전후 같음", () => {
  for (const day of ["2026-12-23", "ready/010-korea-ports-2027", "ready/020-whats-included", "ready/030-cabin-types"]) {
    const r = JSON.parse(fs.readFileSync(`reserve/${day}.json`, "utf8"));
    const d = JSON.parse(fs.readFileSync(r.data_file, "utf8"));
    assert.equal(d.brief?.story, undefined, `${day} 편에 story 칸이 생김`);
    assert.deepEqual(checkBrief(d, { file: r.data_file }), checkBrief(d), `${day} 판정이 바뀜`);
    assert.equal(storyOk(d, { file: r.data_file }).ok, false);
  }
});
const paper = { id: "p1", name: "논문", url: "https://os.copernicus.org/articles/17/1285/2021/", official_kind: "peer_reviewed", checked_at: "2026-12-22" };
ok("11) 논문 출처: 이야기 편 일반 사실 → 통과", () => assert.deepEqual(sourceKindProblems(story((d) => { d.sources.push(paper); })), []));
ok("12) 논문 출처: 이야기 편 아님 → 막힘", () => assert.ok(sourceKindProblems(story((d) => { d.sources.push(paper); delete d.brief.story; })).some((x) => /이야기 편/.test(x))));
ok("13) 논문 출처를 요금·일정 근거로 → 막힘", () => {
  assert.ok(sourceKindProblems(story((d) => { d.sources.push(paper); d.fares = [{ amount: 1, currency: "USD", source: "p1" }]; })).some((x) => /요금·일정/.test(x)));
  assert.ok(sourceKindProblems(story((d) => { d.sources.push(paper); d.sailings = [{ ship: "x", src: "p1" }]; })).some((x) => /요금·일정/.test(x)));
});
ok("14) 다른 종류(research 등) → 그대로 막힘, 공식 4종은 통과", () => {
  assert.ok(sourceKindProblems(story((d) => { d.sources.push({ ...paper, official_kind: "research" }); })).some((x) => /공식 출처 종류가 아님/.test(x)));
  for (const k of ["cruise_line", "cruise_line_kr_agent", "port", "government"]) assert.deepEqual(sourceKindProblems({ sources: [{ id: "a", official_kind: k }] }), []);
});
console.log(`${n}/14 통과`);
