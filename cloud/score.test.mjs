// 성적 적기 시험: node --test cloud/score.test.mjs   (인스타에는 가지 않는다)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { add, run, text } from "./score.mjs";

const ENV = { INSTAGRAM_ACCESS_TOKEN: "EAAtestvalue", INSTAGRAM_USER_ID: "17" };
const at = (d, h = 9, m = 30) => new Date(Date.UTC(2026, 11, d, h, m)); // 18:30 KST
const post = (id, d, likes = 0, comments = 0) => ({ id, timestamp: `2026-12-${d}T10:44:28+0000`, like_count: likes, comments_count: comments }); // 19:44 KST
const J = (status, j) => ({ ok: status < 400, status, json: async () => j });
const world = (t, { me = { followers_count: 3 }, media = [], site = { website: "https://cruise-allimi.vercel.app/" }, views = () => J(400, { error: { code: 10, message: "Application does not have permission" } }), fail } = {}) => {
  const queue = fs.mkdtempSync(path.join(os.tmpdir(), "score-")), urls = []; t.after(() => fs.rmSync(queue, { recursive: true, force: true }));
  const fetchFn = async (u) => { urls.push(String(u)); if (fail) return fail(u); if (u.pathname.endsWith("/insights")) return views(u.pathname.split("/").at(-2)); if (u.pathname.endsWith("/media")) return J(200, { data: media }); return u.searchParams.get("fields") === "website" ? (site ? J(200, site) : J(400, { error: { code: 100, message: "x" } })) : J(200, me); };
  return { queue, urls, fetchFn, book: () => JSON.parse(fs.readFileSync(path.join(queue, "ledger", "score.json"), "utf8")) };
};

test("처음 적으면 팔로워·프로필 링크·편마다 숫자가 남고, 저장을 부른다", async (t) => {
  const w = world(t, { media: [post("9", 25, 4, 1), post("1", 10, 7, 2)] }), saved = [];
  await run({ env: ENV, fetchFn: w.fetchFn, queue: w.queue, saveQueue: (s) => saved.push(s), now: at(26) });
  assert.equal(w.urls.filter((u) => u.includes("/insights")).length, 1); // 권한이 없으면 한 번만 물어본다
  assert.deepEqual(w.book(), { site: "https://cruise-allimi.vercel.app/", followers: { "2026-12-26": 3 }, posts: { 1: { at: "2026-12-10", last: [7, 2] }, 9: { at: "2026-12-25", last: [4, 1], d1: [4, 1] } } });
  assert.deepEqual(saved, ["인스타 성적 2026-12-26"]);
});
test("올린 지 1·3·7·28일째 값은 한 번만 적히고, 하루 거르면 다음 날 것으로 채운다", () => {
  let b = {}; const seen = {};
  for (const d of [26, 27, 29, 31, 32, 33, 52, 53, 54]) { b = add(b, { me: { followers_count: d }, media: [post("9", 25, d, 0)] }, at(d)); seen[d] = b.posts[9]; }
  assert.deepEqual([b.posts[9].d1, b.posts[9].d3, b.posts[9].d7, b.posts[9].d28, b.posts[9].last], [[26, 0], [29, 0], [32, 0], [53, 0], [54, 0]]); // 28일에 못 적은 3일째는 29일 것
  assert.equal(seen[27].d3, undefined); assert.equal(Object.keys(b.followers).length, 9);
});
test("너무 늦으면 그 칸은 비워 둔다(다른 나이의 값을 섞지 않는다)", () => {
  const b = add({}, { me: { followers_count: 1 }, media: [post("9", 14, 5, 5)] }, at(26));
  assert.deepEqual(b.posts[9], { at: "2026-12-14", last: [5, 5] });
});
test("좋아요 수를 숨긴 편, 프로필 링크를 못 읽은 날도 멈추지 않는다", async (t) => {
  const w = world(t, { media: [{ id: "9", timestamp: "2026-12-25T10:44:28+0000", comments_count: 2 }, { id: "8" }], site: null });
  await run({ env: ENV, fetchFn: w.fetchFn, queue: w.queue, now: at(26) });
  assert.deepEqual(w.book().posts, { 9: { at: "2026-12-25", last: [null, 2], d1: [null, 2] } }); assert.equal(w.book().site, null);
  assert.equal(add({ site: "https://a" }, { me: { followers_count: 1 }, media: [], site: null }, at(27)).site, "https://a"); // 지난번 값
});
test("프로필 링크가 비어 있으면 빈칸, 있으면 그 주소를 적는다", async (t) => {
  for (const [site, want] of [[{ id: "17" }, ""], [{ website: "https://example.com" }, "https://example.com"]]) { const w = world(t, { site }); await run({ env: ENV, fetchFn: w.fetchFn, queue: w.queue, now: at(26) }); assert.equal(w.book().site, want); }
});
test("성적 보기 권한이 생기면 조회수가 세 번째 숫자로 적히고, 한 편이 안 돼도 나머지는 적힌다", async (t) => {
  const views = (id) => (id === "8" ? J(500, { error: { code: 2, message: "잠깐" } }) : J(200, { data: [{ name: "views", values: [{ value: 120 }] }] }));
  const w = world(t, { views, media: [post("9", 25, 4, 1), post("8", 24, 1, 0), post("7", 23, 2, 2), { id: "1", timestamp: "2026-10-01T10:00:00+0000", like_count: 1, comments_count: 0 }] });
  await run({ env: ENV, fetchFn: w.fetchFn, queue: w.queue, now: at(26) });
  const p = w.book().posts; assert.deepEqual([p[9].last, p[8].last, p[7].d3, p[1].last], [[4, 1, 120], [1, 0], [2, 2, 120], [1, 0]]);
  assert.equal(w.urls.filter((u) => u.includes("/1/insights")).length, 0); // 오래된 편은 묻지 않는다
});
test("인스타가 거절하면 아무것도 적지 않고, 토큰은 까닭에도 나오지 않는다", async (t) => {
  const w = world(t, { fail: () => J(400, { error: { code: 190, message: "Invalid token EAAtestvalue access_token=EAAtestvalue" } }) });
  await assert.rejects(run({ env: ENV, fetchFn: w.fetchFn, queue: w.queue, now: at(26) }), (e) => /^190: /.test(e.message) && !/testvalue/.test(e.message));
  assert.equal(fs.existsSync(path.join(w.queue, "ledger")), false);
  await assert.rejects(run({ env: {}, fetchFn: w.fetchFn, queue: w.queue }), /비어 있음/);
  const w2 = world(t, { me: {} }); await assert.rejects(run({ env: ENV, fetchFn: w2.fetchFn, queue: w2.queue, now: at(26) }), /팔로워 수/);
});
test("같은 날 두 번 불러도 같고, 글은 편마다 한 줄이라 바뀐 곳만 보인다", () => {
  const x = { me: { followers_count: 3 }, media: [post("9", 25, 4, 1), post("1", 10, 7, 2)], site: "" }, a = add({}, x, at(26));
  assert.equal(text(add(a, x, at(26))), text(a)); assert.deepEqual(JSON.parse(text(a)), a); assert.equal(text(a).split("\n").filter((l) => /"at"/.test(l)).length, 2);
  assert.deepEqual(JSON.parse(text(add({}, { me: { followers_count: 0 }, media: [] }, at(26)))).posts, {});
});
