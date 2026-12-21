// 대표에게 보일 미리보기판 — 게시용 파일(목소리+효과음, 음악 없음)에 게시 때처럼 음악을 작게 깐 사본.
//   node kit/q3preview.mjs <편 폴더 이름>   → episodes/<편>/out/<id>-reels-preview.mp4
// 음악: kit/bgm.mjs 로 합성한 오리지널(저작권 없음). 크기는 릴스 음원 비율(cloud/instagram.mjs IG_AUDIO: 원본 100 · 음원 30)과 같게.
// 미리보기 전용: 게시·예약·검사(gate.py)·서명에는 쓰지 않는다. 검사·서명은 게시용 *-reels.mp4 기준(12-21 대장).
import { readdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { makeBgm } from "./bgm.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ep = process.argv[2];
const out = join(ROOT, "episodes", ep, "out");
const src = readdirSync(out).find((f) => /-reels\.mp4$/.test(f));
if (!src) { console.error("게시용 *-reels.mp4 없음:", out); process.exit(2); }
const id = src.replace(/-reels\.mp4$/, "");
const dur = +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(out, src)]).toString().trim();
const tmp = mkdtempSync(join(tmpdir(), "q3prev-"));
const bgm = join(tmp, "bgm.wav");
makeBgm(dur + 1, bgm, id);
const dst = join(out, `${id}-reels-preview.mp4`);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", join(out, src), "-i", bgm, "-filter_complex",
  `[1:a]volume=0.3,afade=t=in:d=0.4,afade=t=out:st=${(dur - 0.8).toFixed(2)}:d=0.8[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]`,
  "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", dst]);
rmSync(tmp, { recursive: true, force: true });
console.log(dst);
