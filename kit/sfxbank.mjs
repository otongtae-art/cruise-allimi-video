// 실제 녹음 효과음 은행(대표 2026-12-19 "효과음들은 다운받아서 사용해, 만들지 말고").
// kit/sfxbank.json 의 원본 주소에서 받아 자르고(trim·gain·loop) kit/sfxbank-cache/<key>.wav 에 둔다. 파일은 저장소에 안 올림(*.wav, Mixkit 재배포 금지).
//   node kit/sfxbank.mjs fetch        모든 소리 받아 두기
//   import { sfx, bank } from "./sfxbank.mjs"; sfx("whoosh-a") → 자른 wav 경로(없으면 받음, 실패하면 null)
import { readFileSync, existsSync, mkdirSync, statSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";

const KIT = dirname(fileURLToPath(import.meta.url));
const CACHE = process.env.CRUISE_SFX_CACHE || join(KIT, "sfxbank-cache");
export const bank = JSON.parse(readFileSync(join(KIT, "sfxbank.json"), "utf8"));
const ok = (f) => existsSync(f) && statSync(f).size > 1000;

export function sfx(key) {
  const s = bank.sounds[key];
  if (!s) throw new Error(`효과음 은행에 없음: ${key}`);
  const out = join(CACHE, `${key}.wav`);
  if (ok(out)) return out;
  mkdirSync(join(CACHE, "raw"), { recursive: true });
  const raw = join(CACHE, "raw", `${s.src}-${s.id}${s.url.match(/\.\w+$/)[0]}`);
  try {
    if (!ok(raw)) execFileSync("curl", ["-fsSL", "--retry", "3", "-A", "Mozilla/5.0", "-o", raw, s.url], { stdio: "pipe" });
    const [a, b] = s.trim || [0, 0];
    const fade = Math.min(0.25, (b - a) * 0.3);
    const args = ["-loglevel", "error", "-y"];
    if (s.loop_to) args.push("-stream_loop", String(Math.ceil(s.loop_to / (b - a)) + 1));
    args.push("-i", raw, "-af", [
      `atrim=${a}:${b}`, "asetpts=N/SR/TB", ...(s.loop_to ? [] : []), `volume=${s.gain_db || 0}dB`, `afade=t=out:st=${Math.max(0, b - a - fade).toFixed(3)}:d=${fade.toFixed(3)}`,
    ].join(","), "-ar", "48000", "-ac", "2");
    if (s.loop_to) { args.splice(args.indexOf("-af") + 1, 1, `volume=${s.gain_db || 0}dB`); args.push("-t", String(s.loop_to)); }
    args.push(out);
    execFileSync("ffmpeg", args, { stdio: "pipe" });
    return ok(out) ? out : null;
  } catch (e) {
    console.error(`효과음 받기 실패 ${key}: ${String(e.message).slice(0, 120)}`);
    return null;
  }
}

export const dur = (f) => +parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString()).toFixed(3);

// 쓴 소리의 출처 목록(manifest·licenses.json 용). 화면에는 안 나간다
export const credits = (keys) => [...new Set(keys)].map((k) => { const s = bank.sounds[k]; return { key: k, title: s.title, author: s.author, source: s.src, page: s.page, url: s.url, license: bank.licenses[s.license] }; });

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "fetch") {
    let bad = 0;
    for (const k of Object.keys(bank.sounds)) { const f = sfx(k); console.log(f ? `ok  ${k}  ${dur(f)}s` : `FAIL ${k}`); if (!f) bad++; }
    process.exit(bad ? 1 : 0);
  } else console.error("사용: node kit/sfxbank.mjs fetch");
}
