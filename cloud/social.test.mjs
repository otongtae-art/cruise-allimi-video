// node --test cloud/social.test.mjs — 이 컴퓨터 안의 임시 저장소와 가짜 이슈로만 돈다
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { issues, pushQueue } from "./social.mjs";

// 러너와 같은 조건: git 에 정해진 이름이 없고 짐작도 못 한다
function repo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "q-test-")), cfg = path.join(dir, "empty"), keep = { ...process.env };
  fs.writeFileSync(cfg, "");
  Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: cfg, GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "user.useConfigOnly", GIT_CONFIG_VALUE_0: "true" });
  t.after(() => { process.env = keep; fs.rmSync(dir, { recursive: true, force: true }); });
  const g = (d, ...a) => execFileSync("git", ["-C", d, "-c", "user.name=o", "-c", "user.email=o@x", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  const bare = path.join(dir, "r.git"), url = `file:///${bare.replace(/\\/g, "/").replace(/^\//, "")}`, seed = path.join(dir, "seed");
  execFileSync("git", ["init", "-q", "--bare", "-b", "cruise-queue", bare]); execFileSync("git", ["init", "-q", "-b", "cruise-queue", seed]);
  const put = (d, f, x) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), x); };
  put(seed, "ledger/posts.json", "[]\n"); g(seed, "add", "-A"); g(seed, "commit", "-qm", "seed"); g(seed, "remote", "add", "origin", url); g(seed, "push", "-q", "origin", "cruise-queue");
  const clone = (n) => { const d = path.join(dir, n); execFileSync("git", ["clone", "-q", "--depth", "1", "--branch", "cruise-queue", url, d], { stdio: "ignore" }); return d; };
  return { bare, g, put, clone, show: (f) => g(bare, "show", `cruise-queue:${f}`) };
}
test("다른 실행이 먼저 올렸어도 내 장부를 얹어 올린다(이름이 없는 러너에서)", (t) => {
  const r = repo(t), mine = r.clone("mine"), other = r.clone("other"), save = pushQueue(mine, ["ledger/threads.json", "state/none"], 0);
  r.put(other, "state/dm.json", "{}\n"); r.g(other, "add", "-A"); r.g(other, "commit", "-qm", "other"); r.g(other, "push", "-q", "origin", "HEAD:cruise-queue");
  r.put(mine, "ledger/threads.json", "[1]\n"); save("첫 저장");
  r.put(mine, "ledger/threads.json", "[2]\n"); save("둘째 저장"); save("바뀐 것 없음");
  assert.equal(r.show("ledger/threads.json"), "[2]");
  assert.equal(r.show("state/dm.json"), "{}");
  assert.equal(r.g(r.bare, "log", "--format=%s", "cruise-queue").split("\n").length, 4);
});
test("올리기가 막히면 멈춘다고 알리고, 되얹던 흔적을 남기지 않는다", (t) => {
  const r = repo(t), mine = r.clone("mine"), other = r.clone("other"), save = pushQueue(mine, ["ledger/threads.json"], 0);
  // 같은 파일을 남이 다르게 고친 경우: 되얹기가 충돌로 멈춘다
  r.put(other, "ledger/threads.json", "[9]\n"); r.g(other, "add", "-A"); r.g(other, "commit", "-qm", "other"); r.g(other, "push", "-q", "origin", "HEAD:cruise-queue");
  r.put(mine, "ledger/threads.json", "[1]\n");
  assert.throws(() => save("막힘"), /장부를 저장하지 못해/);
  assert.ok(!fs.existsSync(path.join(mine, ".git", "rebase-merge")) && !fs.existsSync(path.join(mine, ".git", "rebase-apply")));
  assert.equal(r.show("ledger/threads.json"), "[9]");
});
test("깃허브가 잠깐 안 되다 풀리면 밀린 것까지 올라간다", (t) => {
  const r = repo(t), mine = r.clone("mine"), save = pushQueue(mine, ["ledger/youtube.json"], 0), url = r.g(mine, "remote", "get-url", "origin");
  r.put(mine, "ledger/youtube.json", "[1]\n"); r.g(mine, "remote", "set-url", "origin", `${url}-none`);
  assert.throws(() => save("막힘"), /장부를 저장하지 못해/);
  r.g(mine, "remote", "set-url", "origin", url); r.put(mine, "ledger/youtube.json", "[2]\n"); save("풀림");
  assert.equal(r.show("ledger/youtube.json"), "[2]");
});
test("알림: 까닭이 다르면 따로 열고, 같은 까닭은 한 번만, 다시 잘 되면 그 까닭만 닫는다", () => {
  const box = [{ number: 1, title: "크루즈 일정 목록 일부 소스 실패", open: true }, { number: 2, title: "스레드 확인 필요", open: true }];
  const gh = (cmd, ...a) => {
    const of = (k) => a[a.indexOf(k) + 1];
    if (cmd === "list") return JSON.stringify(box.filter((i) => i.open).map(({ number, title }) => ({ number, title })));
    if (cmd === "create") box.push({ number: box.length + 1, title: of("--title"), body: of("--body"), open: true });
    if (cmd === "close") box.find((i) => i.number === Number(a[0])).open = false;
    return "";
  };
  const say = console.log; console.log = () => {};
  try {
    const { alert, good } = issues("스레드 확인 필요", gh), open = () => box.filter((i) => i.open).map((i) => i.number);
    alert("글을 못 올렸어요.\n까닭: 1"); alert("글을 못 올렸어요.\n까닭: 2"); alert("연결이 끊겼어요.\n(x)");
    assert.deepEqual(box.slice(2).map((i) => i.title), ["스레드 확인 필요: 글을 못 올렸어요.", "스레드 확인 필요: 연결이 끊겼어요."]);
    good(/끊겼어요/);
    assert.deepEqual(open(), [1, 2, 3]); // 남의 이슈와 다른 까닭은 그대로
    alert("연결이 끊겼어요.\n(몇 달 뒤)");
    assert.equal(box.length, 5);
    issues("스레드 확인 필요", () => { throw new Error("깃허브가 답하지 않음"); }).alert("그래도 멈추지 않는다");
    issues("스레드 확인 필요", null).good(/x/);
  } finally { console.log = say; }
});
