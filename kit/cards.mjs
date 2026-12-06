// 정리 카드: 1080×1350(4:5) JPEG 여러 장. 영상과 같은 그래픽 부품(gfx.mjs)을 쓴다.
// 순서: 표지 → 장면별 카드 → 마무리 카드(정리본 안내). 크롬(헤드리스)으로 찍고 ffmpeg 로 JPEG 로 바꾼다.
import { writeFileSync, mkdirSync, existsSync, rmSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GFX_CSS, gfxHtml, C, esc } from "./gfx.mjs";
import { mark, widthEm } from "./kit.mjs";

const KIT = dirname(fileURLToPath(import.meta.url));
const CW = 1080, CH = 1350, M = 80, BW = CW - M * 2;
const CHROME = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => p && existsSync(p));
const fit = (t, max, width) => Math.min(max, Math.floor(width / Math.max(1, widthEm(t))));
const hl = (t) => esc(t).replace(/\[(.+?)\]/g, `<span style="color:${C.yellow}">$1</span>`);

function page(inner, n, total) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
@font-face{font-family:"Noto Sans KR";src:url('${pathToFileURL(join(KIT, "fonts/NotoSansKR-VF.ttf")).href}');font-weight:100 900}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${CW}px;height:${CH}px;overflow:hidden;background:${C.navy};font-family:"Noto Sans KR",sans-serif;color:#fff}
#bg{position:absolute;inset:0;background:linear-gradient(180deg,#0a2c3b 0%,${C.navy} 40%,#104a61 100%)}
#top{position:absolute;left:${M}px;top:64px;right:${M}px;display:flex;justify-content:space-between;align-items:center}
#logo{display:flex;align-items:center;gap:12px;font-size:34px;font-weight:900;letter-spacing:-1px}
#logo .dot{width:52px;height:52px;display:flex;border-radius:12px;overflow:hidden;box-shadow:0 0 0 2px rgba(255,255,255,.9)}
#pg{font-size:28px;font-weight:700;color:rgba(255,255,255,.7)}
#col{position:absolute;left:${M}px;top:170px;width:${BW}px;height:${CH - 170 - 120}px;display:flex;flex-direction:column;gap:26px;font-size:40px}
#kk{font-size:32px;font-weight:800;color:${C.peach};line-height:1.2}
#tt{font-weight:900;line-height:1.18;word-break:keep-all;letter-spacing:-.04em}
#src{position:absolute;left:${M}px;bottom:58px;width:${BW}px;font-size:28px;font-weight:600;color:rgba(255,255,255,.78);word-break:keep-all;line-height:1.4}
${GFX_CSS}
</style></head><body><div id="bg"></div>
<div id="top"><div id="logo"><div class="dot">${mark(52)}</div>크루즈알리미</div><div id="pg">${n} / ${total}</div></div>
${inner}</body></html>`;
}

export function buildCards(p, outDir) {
  const tmp = join(outDir, "_html");
  mkdirSync(tmp, { recursive: true });
  const total = p.cards.length + 2;
  const pages = [];
  // 표지
  const tw = fit(p.cover.title, 104, BW);
  pages.push(page(`${p.cover.ad ? `<div style="position:absolute;left:${M}px;top:140px;max-width:${BW}px;font-size:30px;font-weight:900;color:${C.ink};background:${C.yellow};padding:6px 18px 8px;border-radius:10px">${esc(p.cover.ad)}</div>` : ""}<div id="col" style="justify-content:center;gap:34px">
    ${p.cover.kicker ? `<div><span style="background:${C.coral};font-size:34px;font-weight:900;padding:8px 22px 10px;border-radius:99px">${esc(p.cover.kicker)}</span></div>` : ""}
    <div id="tt" style="font-size:${tw >= 76 ? tw : 84}px">${hl(p.cover.title)}</div>
    ${p.cover.sub ? `<div style="font-size:40px;font-weight:600;line-height:1.4;color:rgba(255,255,255,.88);word-break:keep-all">${esc(p.cover.sub)}</div>` : ""}
  </div><div id="src">넘겨서 보기 →</div>`, 1, total));
  // 장면 카드
  p.cards.forEach((c, i) => {
    const g = gfxHtml(c.gfx, `c${i}`, BW);
    const ts = fit(c.title || "", 68, BW);
    pages.push(page(`<div id="col"><div>${c.kicker ? `<div id="kk">${esc(c.kicker)}</div>` : ""}<div id="tt" style="font-size:${ts >= 52 ? ts : 56}px">${hl(c.title || "")}</div></div><div style="flex:1;display:flex;flex-direction:column;justify-content:center;padding-bottom:40px">${g.html}</div></div>`, i + 2, total));
  });
  // 마무리 카드(2026-12-02: 화면·카드에 출처를 적지 않는다 — 출처는 사이트 정보 페이지와 유튜브 설명란에만)
  pages.push(page(`<div id="col" style="justify-content:center;gap:40px"><div><div id="kk">더 자세한 정리</div><div id="tt" style="font-size:64px">${hl(p.lastLine)}</div></div>
    <div class="g-note">일정·요금·조건은 바뀔 수 있습니다. 예약 전에 다시 확인하세요.</div>
  </div>`, total, total));

  const files = [];
  pages.forEach((html, i) => {
    const name = String(i + 1).padStart(2, "0");
    const h = join(tmp, `${name}.html`), png = join(tmp, `${name}.png`), jpg = join(outDir, `${name}.jpg`);
    writeFileSync(h, html);
    execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${CW},${CH}`, "--virtual-time-budget=3000", `--screenshot=${resolve(png)}`, pathToFileURL(resolve(h)).href], { stdio: "ignore" });
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", png, "-vf", `crop=${CW}:${CH}:0:0`, "-q:v", "2", "-pix_fmt", "yuvj420p", jpg]);
    files.push({ file: jpg, bytes: statSync(jpg).size });
  });
  rmSync(tmp, { recursive: true, force: true });
  return files;
}
