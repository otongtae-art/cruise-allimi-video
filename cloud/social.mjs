// 유튜브(youtube.mjs)·스레드(threads.mjs)가 같이 쓰는 것: 날짜, 장부 올리기, 알림 이슈(2026-12-26)
import fs from "node:fs";
import { execFileSync } from "node:child_process";

export const SITE = "cruise-allimi.vercel.app";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
export const seoulDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
export const realPost = (l) => !l.practice && !!l.ig_media_id; // 인스타에 진짜로 올라간 편

// 장부를 바로바로 cruise-queue 에 올린다(다른 실행과 겹치면 내 파일만 다시 얹음)
export function pushQueue(dir, files) {
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: ["ignore", "ignore", "inherit"] });
  return (why) => {
    git("add", ...files.filter((f) => fs.existsSync(`${dir}/${f}`)));
    try { git("diff", "--cached", "--quiet"); return; } catch {}
    git("-c", "user.name=cruise-allimi-bot", "-c", "user.email=noreply@github.com", "commit", "-q", "-m", `${why} [skip ci]`);
    for (let i = 1; ; i++) {
      try { git("pull", "--rebase", "-q", "origin", "cruise-queue"); git("push", "-q", "origin", "HEAD:cruise-queue"); return; }
      catch { if (i >= 3) throw new Error("장부를 저장하지 못해 멈춤"); execFileSync("sleep", ["5"]); }
    }
  };
}
// 같은 제목이 열려 있으면 새로 열지 않는다
export const openIssue = (title) => (body) => {
  console.log(`::warning::${body.split("\n")[0]}`);
  if (!process.env.GH_TOKEN || !process.env.GITHUB_REPOSITORY) return;
  const gh = (...a) => execFileSync("gh", ["-R", process.env.GITHUB_REPOSITORY, "issue", ...a]).toString().trim();
  try { if (gh("list", "--state", "open", "--search", `"${title}" in:title`, "--json", "number", "-q", "length") === "0") gh("create", "--title", title, "--body", body); } catch { console.log("::warning::알림 이슈를 못 열었어요"); }
};
