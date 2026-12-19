// 끝 꼬리표(대표 2026-12-19 "항상 맨 마지막에 '크루즈알리미' 이런 거 작게, 그리고 빠르게 얘기하는 걸 만들고").
// 모든 편 마지막 TAG 초: 화면 아래 작은 "크루즈알리미" + 빠르게 말하는 "크루즈알리미!" + 소리 로고 1개.
//   endtagHtml(at) → 맨 위에 얹을 요소, endtagTw(at) → GSAP, endtagAudio({voice, at}) → 효과음 자리
//   makeTagVoice(out) → 내레이션과 같은 고정 화자로 꼬리표 목소리(목소리 파일은 저장소에 안 올림)
import { execFileSync } from "child_process";
import { existsSync, mkdtempSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { tmpdir } from "os";
import { fileURLToPath } from "url";

export const SFT_SPEAKER = "韩语女"; // 12-19 대장 결정 4: 알리미 고정 목소리(복제 아님)

// 12-19 컨셉 B(대장): 꼬리표 문장 "다음 알림도 받으려면 팔로우. 크루즈알리미!" — 작게·빠르게(1.35배). 빠르게 읽어 약 2.0초라 2.3초
export const TAG = 2.3;
export const TAG_LEAD = "다음 알림도 받으려면 팔로우";
export const TAG_TEXT = "크루즈알리미";
export const TAG_SAY = "다음 알림도 받으려면 팔로우. 크루즈알리미!";

// 아래 안전 영역 안(y ≤ 1540): 1380~1530 사이 작은 두 줄 알약
export const endtagHtml = (at, dur = TAG) => `<div id="endtag" class="clip" data-start="${at}" data-duration="${dur}" data-track-index="9" style="position:absolute;left:0;right:0;top:1380px;display:flex;justify-content:center;z-index:60"><div id="endtag-in" style="padding:10px 26px;border-radius:999px;background:rgba(0,0,0,.62);color:#fff;font-weight:800;font-size:40px;letter-spacing:-0.01em;line-height:1.3;text-align:center"><div style="font-weight:700;opacity:.9">${TAG_LEAD}</div><div>${TAG_TEXT}</div></div></div>`;

export const endtagTw = (at) => `tl.fromTo("#endtag-in",{scale:0.6,opacity:0,y:16},{scale:1,opacity:1,y:0,duration:0.22,ease:"back.out(2.6)"},${at});\n`;

// 소리: 로고 소리는 꼬리표가 뜨는 순간, 목소리는 0.12초 뒤
export const endtagCues = (at) => [{ at: at - 0.02, role: "logo", key: "chime" }, { at: at + 0.12, role: "tag-voice" }];

// 12-19 대장 결정 4: 꼬리표 목소리도 내레이션과 같은 고정 화자(CosyVoice-300M-SFT 韩语女) — edge-tts 는 안 쓴다.
// 자동 편은 make.mjs 가 vo-script 의 tag 줄로 함께 합성한다. 이 함수는 예전 손 편(build.mjs)용으로 같은 화자를 따로 부른다.
export function makeTagVoice(outWav, py = process.env.COSY_PY) {
  if (existsSync(outWav)) return outWav;
  const KIT = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(tmpdir(), "tag-"));
  writeFileSync(join(tmp, "vo-script.json"), JSON.stringify({ tag: TAG_SAY }));
  execFileSync(py, [join(KIT, "voice.py"), tmp, "-", "-"], { stdio: "pipe", env: { ...process.env, CRUISE_VO_SFT: process.env.CRUISE_VO_SFT || SFT_SPEAKER } });
  // 작게(-6dB), 앞뒤 무음 자르기
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", join(tmp, "assets", "vo", "tag.wav"), "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,volume=-6dB", "-ar", "48000", "-ac", "2", outWav]);
  return outWav;
}
