// 원본: ~/.claude/skills/video-gate/layout.js (대장 12-16 판 + 12-17 W/H). 12-17 판의 가려짐·카드 겹침 검사는 장면을 한 화면에 다 띄워 재는 크루즈 kit 에선 다른 장면끼리 잘못 걸려서 아직 안 옮김(장면별 프레임 검사 kit/frames.mjs 가 겹침을 봄). 크루즈 kit 용으로 seek 부분만 끌 수 있게 고침 — 다른 곳은 원본과 같게 둔다
// video-gate 배치 검사 — HyperFrames index.html 을 t초 상태로 만들고 글자 배치를 잰다.
window.__gate = (t, cfg, keep) => {
  const W = cfg.W || 1080, H = cfg.H || 1920; // 표지 검사(썸네일 1280x720)도 같은 함수
  // 1) clip 보이기/숨기기 (HyperFrames 런타임 흉내). 크루즈 kit 은 장면(host)마다 따로 감는다(kit/vgate.mjs 가 window.__gateNoSeek 를 켬)
  if (!window.__gateNoSeek) {
  document.querySelectorAll("[data-start]").forEach((el) => {
    if (el.hasAttribute("data-composition-id")) return;
    const s = +el.dataset.start, d = +(el.dataset.duration || 1e9);
    el.style.visibility = t >= s && t < s + d ? "" : "hidden";
  });
  const tl = Object.values(window.__timelines)[0];
  tl.seek(t, false);
  document.querySelectorAll("video").forEach((v) => { try { v.currentTime = Math.max(0, t - (+v.dataset.start || 0)); } catch (e) {} });
  }

  const fails = [];
  let maxFont = 0;
  const vis = (el) => {
    let o = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.visibility === "hidden" || cs.display === "none") return 0;
      o *= +cs.opacity;
    }
    return o;
  };
  // 글자를 직접 가진 요소들
  const items = [];
  document.querySelectorAll("body *").forEach((el) => {
    if (["SCRIPT", "STYLE", "VIDEO", "AUDIO", "IMG", "svg"].includes(el.tagName)) return;
    if (el.closest("[data-roll]")) return; // 크루즈 kit: 0→목표로 굴러가는 숫자 띠(overflow:hidden 창 밖 숫자는 안 보임). 마지막 숫자는 따로 있는 글자라 그대로 잰다 — kit/frames.mjs 와 같은 예외
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own.length) return;
    const op = vis(el);
    if (op < cfg.min_opacity) return;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    maxFont = Math.max(maxFont, fs);
    // 줄 단위 사각형 + 줄바꿈 위치
    const lines = []; // {top,bottom,left,right,text}
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let prevChar = null, prevTop = null, brSince = false, natural = 0, lastBlk = null;
    const wordBreaks = [];
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (n.nodeType === 1) { if (n.tagName === "BR") brSince = true; continue; }
      const s = n.textContent;
      let blk = n.parentElement; while (blk !== el && getComputedStyle(blk).display.startsWith("inline")) blk = blk.parentElement;
      if (lastBlk && blk !== lastBlk) brSince = true; // 블록이 바뀌는 곳은 일부러 나눈 줄
      lastBlk = blk;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
        const rc = r.getClientRects()[0];
        if (!rc || rc.width === 0) { prevChar = ch; continue; }
        const L0 = lines[lines.length - 1];
        const newLine = !L0 || (rc.top + rc.bottom) / 2 > L0.bottom;
        if (newLine) {
          if (prevTop !== null && !brSince) natural++;
          if (prevTop !== null && !brSince && prevChar && !/\s/.test(prevChar) && !/\s/.test(ch) && !/[·,.)\]~!?]/.test(prevChar))
            wordBreaks.push((prevChar + "|" + ch));
          const fsz = parseFloat(getComputedStyle(n.parentElement).fontSize), cy = (rc.top + rc.bottom) / 2;
          lines.push({ top: rc.top, bottom: rc.bottom, left: rc.left, right: rc.right, text: "", gt: cy - fsz * 0.42, gb: cy + fsz * 0.42 });
          prevTop = rc.top; brSince = false;
        }
        const L = lines[lines.length - 1];
        L.left = Math.min(L.left, rc.left); L.right = Math.max(L.right, rc.right);
        L.bottom = Math.max(L.bottom, rc.bottom); L.text += ch;
        { const f2 = parseFloat(getComputedStyle(n.parentElement).fontSize), c2 = (rc.top + rc.bottom) / 2; L.gt = Math.min(L.gt, c2 - f2 * 0.42); L.gb = Math.max(L.gb, c2 + f2 * 0.42); }
        prevChar = ch;
      }
    }
    const lns = lines.filter((l) => l.text.trim());
    if (!lns.length) return;
    const txt = el.textContent.replace(/\s+/g, " ").trim().slice(0, 40);
    let block = el;
    while (block && block !== document.body && !["absolute", "fixed"].includes(getComputedStyle(block).position)) block = block.parentElement;
    items.push({ el, lns, txt, block, fs });
    // 한국어 줄바꿈: 단어 중간에서 끊김
    if (wordBreaks.length) fails.push({ check: "한글 줄바꿈", why: `단어 중간에서 줄이 끊김(${wordBreaks.join(", ")}) → word-break:keep-all 또는 <br>로 끊을 곳 지정`, text: txt, instant: true });
    // 마지막 줄이 너무 짧음(외톨이 줄)
    if (lns.length > 1 && natural > 0) {
      const wd = lns.map((l) => l.text.trim().length);
      const last = wd[wd.length - 1], longest = Math.max(...wd);
      if (last <= cfg.orphan_chars || last / longest < cfg.orphan_ratio)
        fails.push({ check: "한글 줄바꿈", why: `마지막 줄 "${lns[lns.length - 1].text.trim()}"가 너무 짧음 → 줄 길이를 맞추거나(text-wrap:balance) 문장을 줄일 것`, text: txt, instant: true });
    }
    // 화면 밖·안전 영역
    for (const l of lns) {
      if (l.left < 0 || l.right > W || l.top < 0 || l.bottom > H) { fails.push({ check: "배치", why: "글자가 화면 밖으로 나감", text: txt }); break; }
      if (l.left < cfg.safe.x0 || l.right > cfg.safe.x1 || l.top < cfg.safe.y0 || l.bottom > cfg.safe.y1) {
        fails.push({ check: "배치", why: `글자가 안전 영역(가로 ${cfg.safe.x0}~${cfg.safe.x1}, 세로 ${cfg.safe.y0}~${cfg.safe.y1}) 밖 → 인스타 UI에 가려짐`, text: txt }); break;
      }
    }
    if (fs < cfg.min_font_px) fails.push({ check: "가독성", why: `글자 크기 ${fs}px(최소 ${cfg.min_font_px}px)`, text: txt, level: "WARN" });
  });
  // 요소끼리: 겹침 + 간격
  const box = (l) => ({ x0: l.left, x1: l.right, y0: l.gt, y1: l.gb }); // 글자 몸통(위아래 여백 뺀) 기준
  const inter = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const gap = (a, b) => Math.max(Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const A = items[i], B = items[j];
    if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
    let over = 0, g = 1e9;
    for (const la of A.lns) for (const lb of B.lns) {
      const a = box(la), b = box(lb);
      over = Math.max(over, inter(a, b) / Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0)));
      g = Math.min(g, gap(a, b));
    }
    const pair = `"${A.txt}" ↔ "${B.txt}"`;
    if (over > cfg.max_overlap) fails.push({ check: "겹침", why: "글자끼리 겹침", text: pair });
    else if (A.block !== B.block && g < cfg.min_gap_px) fails.push({ check: "간격", why: `따로 놓인 요소 사이가 ${Math.round(g)}px(최소 ${cfg.min_gap_px}px)로 너무 붙음`, text: pair });
  }
  // 카드·말풍선·티켓 같은 판(배경 있는 상자)과 글자/판끼리
  const panels = [];
  document.querySelectorAll("body *").forEach((el) => {
    const cs = getComputedStyle(el);
    const bg = cs.backgroundColor.match(/[\d.]+/g);
    const hasBg = (bg && (bg.length < 4 || +bg[3] > 0.3) && cs.backgroundColor !== "rgba(0, 0, 0, 0)") || /\b(solid)\b/.test(cs.borderStyle) && parseFloat(cs.borderWidth) >= 3;
    if (!hasBg || vis(el) < cfg.min_opacity) return;
    const r = el.getBoundingClientRect();
    if (r.width * r.height > W * H * 0.5 || r.width < 40 || r.height < 30) return;
    if (!el.textContent.trim()) return; // 글자 없는 장식(구멍·아바타)은 제외
    let pb = el.parentElement; while (pb && pb !== document.body && !["absolute", "fixed"].includes(getComputedStyle(pb).position)) pb = pb.parentElement;
    const ownAbs = ["absolute", "fixed"].includes(cs.position);
    panels.push({ el, block: ownAbs ? el : pb, b: { x0: r.left, x1: r.right, y0: r.top, y1: r.bottom }, txt: el.textContent.replace(/\s+/g, " ").trim().slice(0, 24) });
  });
  for (const P of panels) for (const it of items) {
    if (P.el.contains(it.el) || it.el.contains(P.el) || P.block === it.block) continue; // 같은 상자 안 줄맞춤은 제외
    let over = 0, g = 1e9;
    for (const l of it.lns) { const a = box(l); over = Math.max(over, inter(a, P.b) / ((a.x1 - a.x0) * (a.y1 - a.y0))); g = Math.min(g, gap(a, P.b)); }
    if (over > cfg.max_overlap) fails.push({ check: "겹침", why: "글자가 다른 카드 위에 걸침", text: `"${it.txt}" ↔ [${P.txt}]` });
    else if (g < cfg.min_gap_px) fails.push({ check: "간격", why: `글자와 카드 사이가 ${Math.round(g)}px(최소 ${cfg.min_gap_px}px)`, text: `"${it.txt}" ↔ [${P.txt}]` });
  }
  for (let i = 0; i < panels.length; i++) for (let j = i + 1; j < panels.length; j++) {
    const A = panels[i], B = panels[j];
    if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
    const o = inter(A.b, B.b), g = gap(A.b, B.b);
    if (o > 0) fails.push({ check: "겹침", why: "카드끼리 겹침", text: `[${A.txt}] ↔ [${B.txt}]` });
    else if (g < cfg.min_gap_px) fails.push({ check: "간격", why: `카드 사이가 ${Math.round(g)}px`, text: `[${A.txt}] ↔ [${B.txt}]` });
  }
  if (keep) {
    // 문제 요소에 빨간 테두리
    document.querySelectorAll(".__gate").forEach((e) => e.remove());
    const bad = new Set(fails.map((f) => f.text));
    for (const it of items) if ([...bad].some((b) => b.includes(it.txt))) for (const l of it.lns) {
      const d = document.createElement("div"); d.className = "__gate";
      Object.assign(d.style, { position: "fixed", left: l.left + "px", top: l.top + "px", width: l.right - l.left + "px", height: l.bottom - l.top + "px", outline: "4px solid red", zIndex: 99999, pointerEvents: "none" });
      document.body.appendChild(d);
    }
  }
  return { fails, maxFont };
};
