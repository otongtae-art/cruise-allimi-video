// 편마다 표지 자동 생성(2026-12-05 대장 A-6): 큰 글 한 줄 + 배 사진(색 맞춘 자료화면에서 한 장)
//  out/covers/reels-cover.jpg 1080×1920 (글자는 가운데 안전 영역 192~888 × 288~1248 → 프로필 격자 3:4 로 잘려도 보임)
//  out/covers/thumb.jpg 1280×720 (유튜브 썸네일)
//  out/covers/card-cover.jpg 1080×1350 (정리 카드 첫 장 — make.mjs 가 cards/01.jpg 로 쓴다)
// 사진이 특정 배인 척하지 않게 구석에 '사진은 자료화면'을 적는다. 그라데이션·글로우·이모지 없음.
import { writeFileSync, mkdirSync, existsSync, rmSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { C, esc } from "./gfx.mjs";
import { mark, widthEm } from "./kit.mjs";

const KIT = dirname(fileURLToPath(import.meta.url));
const ROOT = join(KIT, "..");
const CHROME = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
const fit = (t, max, width) => Math.min(max, Math.floor(width / Math.max(1, widthEm(t))));
export const COVER_CROP = [0, 240, 1080, 1680], COVER_SAFE = [60, 300, 1020, 1620]; // 3:4 가운데 잘림, 그 안 여백 60px
const hl = (t) => esc(t).replace(/\[(.+?)\]/g, `<span style="color:${C.yellow}">$1</span>`);

// 배가 보이는 자료화면을 고른다: 훅 장면 → 배경 묶음 순서로, 이름에 배가 들어간 것 먼저
function pickShip(p) {
  const names = [...new Set(p.beats.flatMap((b) => [b.clip, ...(b.broll || [])]).filter(Boolean).map((c) => basename(c)))];
  // 배 바깥 모습이 다 보이는 컷을 먼저(갑판·물결만 보이는 컷은 뒤로)
  const OUTSIDE = ["ship-aerial-dock", "anthem-docked", "ship-open-sea", "msc-splendida-sea", "ship-blue-day", "ship-sunrise-harbor", "ship-cloudy", "ship-dusk-lit", "sea-travel-ship"];
  // 2026-12-14 대장: 편에 clip_scope 가 있으면 장면 클립은 이미 그 편에서 써도 되는 것만 → 그 안에서 고른다(다른 선사 배 사진을 표지에 쓰지 않음)
  const ship = p.clipScope ? (OUTSIDE.map((o) => o + ".mp4").find((o) => names.includes(o)) || names[0] || "deck-horizon.mp4")
    : OUTSIDE.map((o) => o + ".mp4").find((o) => names.includes(o)) || names.find((n) => /^(ship|anthem|msc|sea-travel)/.test(n)) || OUTSIDE[0] + ".mp4";
  pickShip.last = ship;
  const graded = join(ROOT, "sources/pexels-graded", ship);
  return existsSync(graded) ? graded : join(ROOT, "sources/pexels", ship);
}

function page(w, h, photo, inner) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
@font-face{font-family:"Noto Sans KR";src:url('${pathToFileURL(join(KIT, "fonts/NotoSansKR-VF.ttf")).href}');font-weight:100 900}
@font-face{font-family:"Pretendard";src:url('${pathToFileURL(join(KIT, "fonts/PretendardVariable.ttf")).href}');font-weight:100 900}
@font-face{font-family:"BlackHan";src:url('${pathToFileURL(join(KIT, "fonts/BlackHanSans-Regular.ttf")).href}')}
.v4a{font-family:"Pretendard",sans-serif;font-weight:900;color:#fff;white-space:nowrap;line-height:1.18;letter-spacing:-.02em;text-shadow:0 6px 16px rgba(0,0,0,.5)}
.v4n{font-family:"BlackHan",sans-serif;color:#FFD400;white-space:nowrap;line-height:1.1;text-shadow:0 8px 18px rgba(0,0,0,.55)}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${w}px;height:${h}px;overflow:hidden;background:${C.navy};font-family:"Noto Sans KR",sans-serif;color:#fff}
#ph{position:absolute;inset:0;background:url('${pathToFileURL(photo).href}') center/cover no-repeat}
#sh{position:absolute;inset:0;background:rgba(4,20,28,.34)}
.big{font-weight:900;color:${C.yellow};white-space:nowrap;line-height:1.06;paint-order:stroke fill;-webkit-text-stroke:var(--st) #000;text-shadow:0 var(--sd) 0 rgba(0,0,0,.4)}
.top{font-weight:900;color:#fff;white-space:nowrap;line-height:1.2;paint-order:stroke fill;-webkit-text-stroke:9px #000}
.logo{display:flex;align-items:center;gap:12px;background:rgba(13,59,78,.9);border-radius:16px;padding:6px 22px 6px 6px;font-size:34px;font-weight:900;letter-spacing:-1px}
.logo .dot{width:50px;height:50px;display:flex;border-radius:11px;overflow:hidden;box-shadow:0 0 0 2px rgba(255,255,255,.9)}
.ad{font-size:30px;font-weight:900;color:${C.ink};background:${C.yellow};padding:6px 18px 8px;border-radius:10px}
.stock{position:absolute;font-size:24px;font-weight:700;color:rgba(255,255,255,.85);background:rgba(0,0,0,.45);padding:3px 12px;border-radius:8px}
</style></head><body><div id="ph"></div><div id="sh"></div>${inner}</body></html>`;
}

function shoot(html, w, h, jpg, tmp) {
  const f = join(tmp, basename(jpg, ".jpg")), png = f + ".png";
  writeFileSync(f + ".html", html);
  execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--allow-file-access-from-files", `--window-size=${w},${h}`, "--virtual-time-budget=3000", `--screenshot=${resolve(png)}`, pathToFileURL(resolve(f + ".html")).href], { stdio: "ignore" });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", png, "-vf", `crop=${w}:${h}:0:0`, "-q:v", "2", "-pix_fmt", "yuvj420p", jpg]);
  return { file: jpg, bytes: statSync(jpg).size };
}

export function buildCovers(p, outDir) {
  if (!CHROME) return [];
  const dir = join(outDir, "covers"), tmp = join(dir, "_html");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const hook = p.beats[0] || {};
  const line = hook.key || p.cover.title, top = hook.strip || p.cover.kicker || "";
  // 사진: 색 맞춘 자료화면 1.5초 지점 한 장
  const photo = join(tmp, "photo.jpg");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "1.5", "-i", pickShip(p), "-frames:v", "1", "-q:v", "2", photo]);
  const ad = p.cover.ad ? `<div class="ad">${esc(p.cover.ad)}</div>` : "";
  const logo = `<div class="logo"><div class="dot">${mark(50)}</div>크루즈알리미</div>`;
  const out = [];
  // 1-a) 릴스 표지 3줄(대장 12-12): ① 배 이름(꿀팁은 선사+주제) ② 날짜·출발 항구·박수 ③ 핵심 숫자.
  //  프로필 격자는 가운데 3:4(1080×1440, y 240~1680)로 잘린다 → 글자 상자는 그 안 여백 60px(COVER_SAFE)에. 상자 좌표는 manifest 로 가서 gate 16 이 본다
  const L = p.cover.lines;
  if (L) {
    const W = 900, s1 = fit(L[0], 120, W), s2 = fit(L[1], 70, W), s3 = Math.floor(fit(L[2], 160, W) / 1.02); // v4 표지(2026-12-12): 남색 띠, 흰 글자 Pretendard, 숫자만 노랑 블랙한산스
    const H = Math.round(s1 * 1.2 + s2 * 1.25 + s3 * 1.15 + 2 * 24 + 80), y0 = Math.round(960 - H / 2), box = [90, y0, 990, y0 + H];
    const r = shoot(page(1080, 1920, photo, `
<div style="position:absolute;left:0;right:0;top:${y0}px;height:${H}px;background:rgba(11,31,58,.82)"></div>
<div style="position:absolute;left:192px;top:288px">${logo}</div>
<div style="position:absolute;left:90px;width:${W}px;top:${y0}px;height:${H}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;text-align:center">
  <div class="v4a" style="font-size:${s1}px">${esc(L[0])}</div>
  <div class="v4a" style="font-size:${s2}px;font-weight:700">${esc(L[1])}</div>
  <div class="v4n" style="font-size:${s3}px">${esc(L[2])}</div>
</div>
<div class="stock" style="left:192px;top:${y0 + H + 20}px">사진은 자료화면</div>`), 1080, 1920, join(dir, "reels-cover.jpg"), tmp);
    out.push({ ...r, lines: L, box, crop: COVER_CROP, clip: pickShip.last });
  } else
  // 1) 릴스 표지 1080×1920 — 글자는 가운데 696px 칸(3줄 재료가 없는 예전 편)
  {
    const s = fit(line, 220, 696), st = Math.round(s * 0.075);
    out.push(shoot(page(1080, 1920, photo, `
<div style="position:absolute;left:192px;top:288px;width:696px;display:flex;justify-content:space-between;align-items:center">${logo}${ad}</div>
<div style="position:absolute;left:192px;width:696px;top:400px;height:760px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px">
  ${top ? `<div class="top" style="font-size:${fit(top, 70, 696)}px">${hl(top)}</div>` : ""}
  <div class="big" style="font-size:${s}px;--st:${st}px;--sd:${Math.round(s * 0.06)}px">${esc(line)}</div>
</div>
<div class="stock" style="left:192px;top:1200px">사진은 자료화면</div>`), 1080, 1920, join(dir, "reels-cover.jpg"), tmp));
  }
  // 2) 썸네일 1280×720 — 왼쪽 정렬
  {
    const s = fit(line, 170, 1100), st = Math.round(s * 0.075);
    out.push(shoot(page(1280, 720, photo, `
<div style="position:absolute;left:70px;top:50px;display:flex;gap:18px;align-items:center">${logo}${ad}</div>
<div style="position:absolute;left:70px;width:1140px;top:150px;height:440px;display:flex;flex-direction:column;justify-content:center;gap:12px">
  ${top ? `<div class="top" style="font-size:${fit(top, 72, 1100)}px">${hl(top)}</div>` : ""}
  <div class="big" style="font-size:${s}px;--st:${st}px;--sd:${Math.round(s * 0.06)}px">${esc(line)}</div>
</div>
<div class="stock" style="right:30px;bottom:24px">사진은 자료화면</div>`), 1280, 720, join(dir, "thumb.jpg"), tmp));
  }
  // 3) 정리 카드 첫 장 1080×1350
  {
    const s = fit(line, 200, 920), st = Math.round(s * 0.075);
    out.push(shoot(page(1080, 1350, photo, `
<div style="position:absolute;left:80px;right:80px;top:64px;display:flex;justify-content:space-between;align-items:center">${logo}${ad}</div>
<div style="position:absolute;left:80px;width:920px;top:200px;height:900px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px">
  ${top ? `<div class="top" style="font-size:${fit(top, 70, 920)}px">${hl(top)}</div>` : ""}
  <div class="big" style="font-size:${s}px;--st:${st}px;--sd:${Math.round(s * 0.06)}px">${esc(line)}</div>
  ${p.cover.title ? `<div style="margin-top:18px;font-size:40px;font-weight:800;word-break:keep-all;text-wrap:balance;line-height:1.3;background:rgba(13,59,78,.9);padding:8px 22px 12px;border-radius:14px;text-align:center">${hl(p.cover.title)}</div>` : ""}
</div>
<div class="stock" style="left:80px;bottom:60px">사진은 자료화면</div>
<div style="position:absolute;right:80px;bottom:58px;font-size:30px;font-weight:800">넘겨서 보기 →</div>`), 1080, 1350, join(dir, "card-cover.jpg"), tmp));
  }
  rmSync(tmp, { recursive: true, force: true });
  return out;
}
