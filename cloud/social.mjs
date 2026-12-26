// 유튜브(youtube.mjs)·스레드(threads.mjs)가 같이 쓰는 것: 날짜, 장부 올리기, 알림 이슈(2026-12-26)
import fs from "node:fs";
import { execFileSync } from "node:child_process";

export const SITE = "cruise-allimi.vercel.app";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
export const seoulDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
export const realPost = (l) => !l.practice && !!l.ig_media_id; // 인스타에 진짜로 올라간 편

// 장부를 바로바로 cruise-queue 에 올린다(다른 실행과 겹치면 내 파일만 다시 얹음)
export function pushQueue(dir, files, wait = 5) {
  // 이름은 모든 명령에 붙인다: 러너에는 정해진 이름이 없고, 다른 실행이 먼저 올려 되얹을 때(rebase)도 이름이 있어야 한다
  const git = (...a) => execFileSync("git", ["-C", dir, "-c", "user.name=cruise-allimi-bot", "-c", "user.email=noreply@github.com", ...a], { stdio: ["ignore", "ignore", "inherit"] });
  return (why) => {
    git("add", ...files.filter((f) => fs.existsSync(`${dir}/${f}`)));
    try { git("diff", "--cached", "--quiet"); return; } catch {}
    git("commit", "-q", "-m", `${why} [skip ci]`);
    for (let i = 1; ; i++) {
      try { git("pull", "--rebase", "-q", "origin", "cruise-queue"); git("push", "-q", "origin", "HEAD:cruise-queue"); return; }
      catch {
        try { execFileSync("git", ["-C", dir, "rebase", "--abort"], { stdio: "ignore" }); } catch {} // 되얹다 멈춘 채로 두면 다음 저장도 모두 막힌다
        if (i >= 3) throw new Error("장부를 저장하지 못해 멈춤");
        execFileSync("sleep", [String(wait)]);
      }
    }
  };
}
// 알림 = 저장소 이슈(깃허브가 대표에게 메일을 보낸다). 봇이 부른 실행은 실패해도 메일이 가지 않아 이것이 하나뿐인 알림이다.
//   alert(글): 까닭(첫 줄)마다 이슈 하나. 같은 까닭이 이미 열려 있을 때만 새로 열지 않는다(다른 까닭의 알림을 막지 않게)
//   good(무엇): 다시 잘 되면 그 이슈를 닫는다. 안 닫으면 몇 달 뒤 같은 일이 또 생겨도 알림이 가지 않는다
const runGh = (...a) => execFileSync("gh", ["issue", ...a, "-R", process.env.GITHUB_REPOSITORY], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
export function issues(base, gh = process.env.GH_TOKEN && process.env.GITHUB_REPOSITORY ? runGh : null) {
  const opened = () => JSON.parse(gh("list", "--state", "open", "-L", "300", "--json", "number,title")).filter((i) => i.title.startsWith(`${base}: `));
  return {
    alert(body) {
      const first = body.split("\n")[0], title = `${base}: ${first}`.slice(0, 200).trim();
      console.log(`::warning::${first}`);
      if (gh) try { if (!opened().some((i) => i.title === title)) gh("create", "--title", title, "--body", body); } catch { console.log("::warning::알림 이슈를 못 열었어요"); }
    },
    good(re) {
      if (gh) try { for (const i of opened()) if (re.test(i.title.slice(base.length))) gh("close", String(i.number), "--comment", "다시 잘 돼서 닫아요."); } catch { console.log("::warning::지난 알림 이슈를 못 닫았어요"); }
    },
  };
}
