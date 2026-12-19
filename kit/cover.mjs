// 편마다 표지 자동 생성 — v5(2026-12-17 대표 "썸네일들도 다 중요한거 알지? 후킹 개쩌는 섬네일로 자극적이고", 견본: 대장 cruise-ep/engine/cover.mjs)
//  알림 카드(크루즈알리미 '알') + 큰 숫자 하나(릴스 160px↑, 썸네일 130px↑) + 빨간 도장 한 개(사실일 때만: 최저가·역대 최저가·내렸어요 등 근거 있는 배지)
//  + 크림 탑승권(항로·날짜·가격 빨강) + 실제 배 사진(kit/photos.mjs, 그 편의 배일 때만) + 아주 작은 사진 작가 줄.
//  '사진은 자료화면'·출처 문장은 쓰지 않는다(대표 12-16). 배 사진이 없으면 그 편에서 써도 되는 자료화면 한 장(배 이름을 붙이지 않음)
//  out/covers/reels-cover.jpg 1080×1920 (중요한 건 프로필 격자 3:4 안: 세로 300~1620, 가로 60~1020)
//  out/covers/thumb.jpg 1280×720 (유튜브 썸네일, 오른쪽 아래 재생시간 칸 비움)
//  out/covers/card-cover.jpg 1080×1350 (정리 카드 첫 장 — make.mjs 가 cards/01.jpg 로 쓴다)
//  검사용 HTML 은 out/cover-src/ 에 남는다 → kit/vgate.mjs coverCheck(표지 배치·줄바꿈·간격·안전 영역·재생시간 칸·훅 크기·금지어)
import { writeFileSync, mkdirSync, existsSync, rmSync, statSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { esc } from "./gfx.mjs";
import { widthEm } from "./kit.mjs";
import { PHOTOS, photoCredit } from "./photos.mjs";

const KIT = dirname(fileURLToPath(import.meta.url));
const ROOT = join(KIT, "..");
const CHROME = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
export const COVER_CROP = [0, 240, 1080, 1680], COVER_SAFE = [60, 300, 1020, 1620]; // 3:4 가운데 잘림, 그 안 여백 60px
const hl = (t) => esc(String(t)).replace(/\[(.+?)\]/g, '<em>$1</em>');
const comma = (n) => Number(n).toLocaleString("en-US");
const fitPx = (t, max, width) => Math.min(max, Math.floor(width / Math.max(0.5, widthEm(String(t).replace(/\[|\]/g, "")))));

// 자료화면 한 장(배 사진이 없을 때). 편의 clip_scope 안 클립에서 고른다
function pickClip(p) {
  const names = [...new Set(p.beats.flatMap((b) => [b.clip, ...(b.broll || [])]).filter(Boolean).map((c) => basename(c)))];
  const OUTSIDE = ["ship-aerial-dock", "anthem-docked", "ship-open-sea", "msc-splendida-sea", "ship-blue-day", "ship-sunrise-harbor", "ship-cloudy", "ship-dusk-lit", "sea-travel-ship"];
  const ship = p.clipScope ? (OUTSIDE.map((o) => o + ".mp4").find((o) => names.includes(o)) || names[0] || "deck-horizon.mp4")
    : OUTSIDE.map((o) => o + ".mp4").find((o) => names.includes(o)) || names.find((n) => /^(ship|anthem|msc|sea-travel)/.test(n)) || OUTSIDE[0] + ".mp4";
  const graded = join(ROOT, "sources/pexels-graded", ship);
  return { clip: ship, file: existsSync(graded) ? graded : join(ROOT, "sources/pexels", ship) };
}

// 정보 파일 → 표지 재료. 숫자·도장은 모두 데이터(훅 장면·근거 칸)에서만 가져온다
export function coverSpec(data, p) {
  const v = data.video || {}, sc = (v.scenes || [])[0] || {}, ev = [].concat(v.hook_evidence || []);
  const s = (data.sailings || [])[0], fare = (data.fares || [])[0];
  const alert = sc.alert || {};
  // 큰 숫자: 훅 장면 숫자에서 '약'·'?!' 를 떼고, 끝 단위(만 원·박·곳·톤·명·m·원)는 작게
  let num = String(sc.num || "").replace(/^1인\s*/, "").replace(/^약\s*/, "").replace(/[?!]+$/, "").replace(/^US\$/, "$").trim();
  if (!num && fare?.amount != null) num = `$${comma(fare.amount)}`;
  const m = num.match(/^(.*?\d)\s*(만\s*원|원|박|곳|톤|명|m|배)$/);
  let big = m ? m[1] : num, unit = m ? m[2].replace(/\s+/g, " ") : "";
  if (/^1박 /.test(num)) { big = num.replace(/^1박\s*/, "").replace(/\s*(만\s*원|원)$/, ""); unit = /만/.test(num) ? "만 원/박" : "/박"; }
  // 도장: 근거가 있는 센 말만(최저 요금·역대 최저·가격 기록), 없으면 훅 배지(1위·1박 차이 같은 데이터 꼬리표). '1인'·'질문' 같은 빈 꼬리표는 도장으로 안 씀
  const stamp = ev.some((e) => e.kind === "역대 최저") ? "역대 최저가" : ev.some((e) => e.kind === "최저 요금") ? "최저가" : ev.some((e) => e.kind === "가격 기록") ? "내렸어요"
    : (data.sailings || []).length === 1 && fare?.price_kind === "from" ? "최저가" // 대표 12-16 정의: 그 일정의 가장 싼 방 '…부터' 값
    : sc.num_badge && !/^(1인|질문|하루에|1박에)$/.test(sc.num_badge) ? sc.num_badge : "";
  const say1 = String(sc.say || "").split(/(?<=[.?!])\s/)[0].replace(/[.]$/, "");
  const noti = say1 && say1.length <= 30 ? say1 : (sc.num_title || data.title || "").replace(/\[|\]/g, "");
  const kick = sc.num_title || data.title || "";
  const stops = s?.route ? s.route.filter((x, i, a) => x && x !== a[i - 1]) : [];
  const route = stops.length > 5 ? [stops[0], stops[1], "…", stops.at(-2), stops.at(-1)].join(" → ") : stops.join(" → ");
  const ymd = s?.depart_date ? s.depart_date.split("-").map(Number) : null;
  const pass = s ? { lab: "크루즈알리미 · 탑승권" /* 12-19 대장: 화면에는 한국어만 */, route: route || `${s.embark_port} 출발`, date: `${ymd ? `${ymd[0]}.${ymd[1]}.${ymd[2]}` : ""}${s.nights ? ` · ${s.nights}박` : ""}`, fare: fare?.amount != null && fare.currency === "USD" ? `$${comma(fare.amount)}~` : "" }
    : { lab: `크루즈알리미 · ${alert.kind || "알림"}`, route: String(alert.line || data.title || "").replace(/\[|\]/g, ""), date: [].concat(sc.num_sub || [])[0] || "", fare: "" };
  const sub = s ? `${s.ship} · ${s.embark_port} 출발 ${s.nights}박` : String(data.title || "").replace(/\[|\]/g, "");
  // 사진: 이 편의 배 사진(외관 먼저). 화면·말에 나오는 배 이름(clip_scope.lines, 배 칸)과 같을 때만
  const ships = [...new Set([...(v.clip_scope?.lines || []), data.ship, ...(data.sailings || []).map((x) => x.ship)].filter(Boolean))];
  const photo = PHOTOS.filter((q) => ships.includes(q.ship)).sort((a, b) => (a.kind === "onboard") - (b.kind === "onboard"))[0] || null;
  return { noti, kick, big, unit, stamp, pass, sub, photo, kind: alert.kind || "" };
}

const CSS = (W, H, bg) => `@font-face{font-family:P;src:url("${pathToFileURL(join(KIT, "fonts/PretendardVariable.ttf")).href}");font-weight:100 900}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#0d2229;font-family:P,sans-serif;color:#fff;word-break:keep-all;overflow-wrap:break-word}
#bg{position:absolute;inset:0;background:url("${pathToFileURL(bg).href}") center/cover no-repeat}
#sh{position:absolute;inset:0}
em{font-style:normal;color:#ffcf4a}
.noti{position:absolute;background:rgba(246,246,248,.93);color:#111;border-radius:40px;box-shadow:0 20px 60px rgba(0,0,0,.4)}
.nrow{display:flex;align-items:center;gap:16px}
.nic{width:56px;height:56px;border-radius:15px;background:#e2553a;color:#fff;font-weight:900;font-size:30px;display:flex;align-items:center;justify-content:center}
.napp{font-weight:700;font-size:28px;opacity:.6;flex:1}.nnow{font-size:26px;opacity:.5}
.ntt{font-weight:800;letter-spacing:-1px;line-height:1.22;text-wrap:balance}
.kick{position:absolute;font-weight:800;letter-spacing:-1.5px;text-shadow:0 4px 18px rgba(0,0,0,.6);line-height:1.15;white-space:nowrap}
.big{position:absolute;font-weight:900;line-height:.9;letter-spacing:-.05em;text-shadow:0 10px 40px rgba(0,0,0,.55);white-space:nowrap}
.big small{font-size:.42em;letter-spacing:-.02em}
.stamp{position:absolute;border:9px solid #e2553a;color:#e2553a;background:rgba(246,241,231,.96);font-weight:900;line-height:1;letter-spacing:1px;border-radius:14px;transform:rotate(-9deg);white-space:nowrap;box-shadow:0 12px 30px rgba(0,0,0,.35)}
.pass{position:absolute;background:#f6f1e7;color:#14262c;border-radius:30px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
.pass .lab{font-weight:700;font-size:24px;letter-spacing:3px;opacity:.5;white-space:nowrap}
.pass .rt{font-weight:900;letter-spacing:-1.5px;line-height:1.1;white-space:nowrap}
.pass .row{display:flex;justify-content:space-between;align-items:flex-end;gap:20px}
.pass .dt{font-weight:800;opacity:.8;white-space:nowrap}
.pass .fr{font-weight:900;color:#e2553a;letter-spacing:-2px;line-height:1;white-space:nowrap}
.sub{position:absolute;font-weight:800;letter-spacing:-1px;text-shadow:0 4px 14px rgba(0,0,0,.6);white-space:nowrap}
.cr{position:absolute;font-size:24px;font-weight:600;color:rgba(255,255,255,.75);white-space:nowrap}
.more{position:absolute;font-size:30px;font-weight:800}`;

const noti = (c) => `<div class="noti"><div class="nrow"><div class="nic">알</div><div class="napp">크루즈알리미</div><div class="nnow">지금</div></div><div class="ntt">${hl(c.noti)}</div></div>`;
const bigHtml = (c) => `<div class="big">${esc(c.big)}${c.unit ? `<small>${esc(c.unit)}</small>` : ""}</div>`;
const bigEm = (c) => widthEm(c.big) * 0.97 + (c.unit ? widthEm(c.unit) * 0.42 : 0);
const passHtml = (c, rt) => `<div class="pass"><div class="lab">${esc(c.pass.lab)}</div><div class="rt" style="font-size:${rt}px">${esc(c.pass.route)}</div><div class="row"><div class="dt">${esc(c.pass.date)}</div><div class="fr">${esc(c.pass.fare)}</div></div></div>`;

function pages(c, bg, credit) {
  const bigR = Math.max(160, Math.min(300, Math.floor(930 / Math.max(0.5, bigEm(c))))), bigT = Math.max(130, Math.min(225, Math.floor(740 / Math.max(0.5, bigEm(c)))));
  const rt = fitPx(c.pass.route, 56, 860), kickR = fitPx(c.kick, 64, 930), kickT = fitPx(c.kick, 54, 760), sub = fitPx(c.sub, 44, 980);
  const stamp = c.stamp ? `<div class="stamp">${esc(c.stamp)}</div>` : "";
  const cr = credit ? `<div class="cr">${esc(credit)}</div>` : "";
  const reels = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${CSS(1080, 1920, bg)}
#sh{background:linear-gradient(180deg,rgba(6,18,24,.55) 0%,rgba(6,18,24,.15) 30%,rgba(6,18,24,.25) 55%,rgba(6,18,24,.85) 82%)}
.noti{left:70px;width:940px;top:320px;padding:26px 32px 30px}.ntt{margin-top:12px;font-size:46px}
.kick{left:76px;top:640px;font-size:${kickR}px}
.big{left:62px;top:740px;font-size:${bigR}px}
.stamp{right:84px;top:1060px;font-size:66px;padding:16px 26px}
.pass{left:70px;width:940px;top:1250px;padding:30px 40px 30px}
.pass .rt{margin-top:10px}.pass .row{margin-top:22px}.pass .dt{font-size:34px}.pass .fr{font-size:84px}
.cr{left:76px;top:1576px}
</style></head><body><div id="bg"></div><div id="sh"></div>
${noti(c)}<div class="kick">${hl(c.kick)}</div>${bigHtml(c)}${stamp}${passHtml(c, rt)}${cr}</body></html>`;
  const thumb = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${CSS(1280, 720, bg)}
#sh{background:linear-gradient(90deg,rgba(6,18,24,.88) 0%,rgba(6,18,24,.6) 45%,rgba(6,18,24,.05) 75%)}
.kick{left:56px;top:54px;font-size:${kickT}px}
.big{left:46px;top:150px;font-size:${bigT}px}
.stamp{left:60px;top:420px;font-size:54px;padding:12px 22px;transform:rotate(-6deg)}
.sub{left:58px;top:548px;font-size:${sub}px}
.cr{left:58px;top:650px}
</style></head><body><div id="bg"></div><div id="sh"></div>
<div class="kick">${hl(c.kick)}</div>${bigHtml(c)}${stamp}<div class="sub">${hl(c.sub)}</div>${cr}</body></html>`;
  const bigC = Math.max(160, Math.min(260, Math.floor(930 / Math.max(0.5, bigEm(c)))));
  const card = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${CSS(1080, 1350, bg)}
#sh{background:linear-gradient(180deg,rgba(6,18,24,.55) 0%,rgba(6,18,24,.2) 35%,rgba(6,18,24,.85) 80%)}
.noti{left:70px;width:940px;top:70px;padding:26px 32px 30px}.ntt{margin-top:12px;font-size:44px}
.kick{left:76px;top:360px;font-size:${kickR}px}
.big{left:62px;top:450px;font-size:${bigC}px}
.stamp{right:84px;top:720px;font-size:60px;padding:14px 24px}
.pass{left:70px;width:940px;top:880px;padding:28px 40px 28px}
.pass .rt{margin-top:8px}.pass .row{margin-top:18px}.pass .dt{font-size:32px}.pass .fr{font-size:76px}
.cr{left:76px;top:1270px}.more{right:80px;top:1262px}
</style></head><body><div id="bg"></div><div id="sh"></div>
${noti(c)}<div class="kick">${hl(c.kick)}</div>${bigHtml(c)}${stamp}${passHtml(c, rt)}${cr}<div class="more">넘겨서 보기 →</div></body></html>`;
  return { reels, thumb, card };
}

function shoot(html, w, h, jpg, src) {
  const f = join(src, basename(jpg, ".jpg")), png = f + ".png";
  writeFileSync(f + ".html", html);
  execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--allow-file-access-from-files", `--window-size=${w},${h}`, "--virtual-time-budget=3000", `--screenshot=${resolve(png)}`, pathToFileURL(resolve(f + ".html")).href], { stdio: "ignore" });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", png, "-vf", `crop=${w}:${h}:0:0`, "-q:v", "2", "-pix_fmt", "yuvj420p", jpg]);
  rmSync(png, { force: true });
  return { file: jpg, bytes: statSync(jpg).size };
}

export function buildCovers(p, outDir, data) {
  if (!CHROME) return [];
  const dir = join(outDir, "covers"), src = join(outDir, "cover-src");
  rmSync(dir, { recursive: true, force: true }); rmSync(src, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true }); mkdirSync(src, { recursive: true });
  const c = coverSpec(data || {}, p);
  let bg = join(src, "bg.jpg"), clip = null;
  if (c.photo && existsSync(join(ROOT, "sources/photos", c.photo.file))) copyFileSync(join(ROOT, "sources/photos", c.photo.file), bg);
  else { const k = pickClip(p); clip = k.clip; execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "1.5", "-i", k.file, "-frames:v", "1", "-q:v", "2", bg]); c.photo = null; }
  const credit = c.photo ? photoCredit(c.photo) : ""; // 기록용(manifest). 12-17 대표: 화면에는 그리지 않음
  const P = pages(c, bg, "");
  const text = [c.noti, c.kick, c.big + (c.unit || ""), c.stamp, c.pass.route, c.pass.date, c.pass.fare, c.sub].filter(Boolean).join(" / ");
  const meta = { design: "v5", text, stamp: c.stamp || null, photo: c.photo?.file || null, credit: credit || null, crop: COVER_CROP, ...(clip ? { clip } : {}) };
  const out = [
    { ...shoot(P.reels, 1080, 1920, join(dir, "reels-cover.jpg"), src), ...meta },
    { ...shoot(P.thumb, 1280, 720, join(dir, "thumb.jpg"), src), ...meta },
    { ...shoot(P.card, 1080, 1350, join(dir, "card-cover.jpg"), src), ...meta },
  ];
  writeFileSync(join(src, "spec.json"), JSON.stringify(c, null, 1));
  return out;
}
