// video-gate 배치 검사 — HyperFrames index.html 을 t초 상태로 만들고 글자 배치를 잰다.
window.__gate = (t, cfg, keep) => {
  const W = cfg.W || 1080, H = cfg.H || 1920;
  // 1) clip 보이기/숨기기 (HyperFrames 런타임 흉내)
  document.querySelectorAll("[data-start]").forEach((el) => {
    if (el.hasAttribute("data-composition-id")) return;
    const s = +el.dataset.start, d = +(el.dataset.duration || 1e9);
    el.style.visibility = t >= s && t < s + d ? "" : "hidden";
  });
  const tl = Object.values(window.__timelines || {})[0];
  if (tl) tl.seek(t, false);
  document.querySelectorAll("video").forEach((v) => { try { v.currentTime = Math.max(0, t - (+v.dataset.start || 0)); } catch (e) {} });

  const fails = [];
  let maxFont = 0;
  const texts = [];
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
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own.length) return;
    const op = vis(el);
    if (op < cfg.min_opacity) return;
    // 2026-12-19(대표 허락): overflow 로 잘려 화면에 안 보이는 글자(숫자 굴러 올라가기의 위아래 숫자 같은 것)는 화면 글자가 아니다 — 잘린 부모 상자 밖이면 뺀다
    { const r0 = el.getBoundingClientRect(); let clipped = false;
      for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        const p = e.getBoundingClientRect();
        const ix = Math.min(r0.right, p.right) - Math.max(r0.left, p.left), iy = Math.min(r0.bottom, p.bottom) - Math.max(r0.top, p.top);
        if (ix <= 0 || iy <= 0 || ix * iy < 0.5 * Math.max(1, r0.width * r0.height)) { clipped = true; break; }
      }
      if (clipped) return; }
    const fs = parseFloat(getComputedStyle(el).fontSize);
    maxFont = Math.max(maxFont, fs);
    texts.push(own.map((n) => n.textContent).join(" ").trim());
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
          const fsz = Math.min(parseFloat(getComputedStyle(n.parentElement).fontSize), (rc.bottom - rc.top) / 1.15), cy = (rc.top + rc.bottom) / 2;
          lines.push({ top: rc.top, bottom: rc.bottom, left: rc.left, right: rc.right, text: "", gt: cy - fsz * 0.42, gb: cy + fsz * 0.42 });
          prevTop = rc.top; brSince = false;
        }
        const L = lines[lines.length - 1];
        L.left = Math.min(L.left, rc.left); L.right = Math.max(L.right, rc.right);
        L.bottom = Math.max(L.bottom, rc.bottom); L.text += ch;
        { const f2 = Math.min(parseFloat(getComputedStyle(n.parentElement).fontSize), (rc.bottom - rc.top) / 1.15), c2 = (rc.top + rc.bottom) / 2; L.gt = Math.min(L.gt, c2 - f2 * 0.42); L.gb = Math.max(L.gb, c2 + f2 * 0.42); }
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
    // 다른 것(영상·사진·카드)에 가려져 안 보이는 글자
    {
      let hidden = 0, tot = 0;
      for (const l of lns) {
        const cx = (l.left + l.right) / 2, cy = (l.top + l.bottom) / 2;
        if (cx < 0 || cx > W || cy < 0 || cy > H) continue;
        tot++;
        const top = document.elementsFromPoint(cx, cy).find((e) => e.nodeType === 1 && !e.classList.contains("__gate") && vis(e) >= cfg.min_opacity && (e.textContent.trim() || getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)" || ["VIDEO", "IMG"].includes(e.tagName)));
        if (top && !(el.contains(top) || top.contains(el) || top.closest(".__gate"))) {
          // 같은 카드 안의 형제 요소는 괜찮다
          if (!(block && block !== document.body && block.contains(top))) hidden++;
        }
      }
      if (tot && hidden === tot) fails.push({ check: "가려짐", why: "글자가 다른 요소(영상·사진·카드) 밑에 깔려 안 보임 → z-index 확인", text: txt });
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
  // 그림끼리·그림과 글자 (대표 2026-12-16: "요소요소 겹치는 디자인" — 글자만 보던 검사가 그림 겹침을 놓침)
  // 그림 = svg·img·canvas 를 품은 절대 위치 요소(글자 없는 것). 일부러 겹친 것은 data-layout-allow-overlap 를 그 요소(또는 조상)에.
  {
    const allow = (el) => !!el.closest("[data-layout-allow-overlap]");
    const clip = (b) => ({ x0: Math.max(0, b.x0), x1: Math.min(W, b.x1), y0: Math.max(0, b.y0), y1: Math.min(H, b.y1) });
    const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
    const name = (el) => {
      const cls = [...el.classList].find((c) => !["abs", "boil", "t", "clip"].includes(c) && document.getElementsByClassName(c).length > 1);
      return cls ? `.${cls}` : el.id ? `#${el.id}` : el.tagName.toLowerCase();
    };
    const graphics = [];
    document.querySelectorAll("body *").forEach((el) => {
      if (el.classList.contains("__gate") || ["SCRIPT", "STYLE", "AUDIO", "svg", "SVG"].includes(el.tagName) || el.closest("svg")) return;
      const cs = getComputedStyle(el);
      if (!["absolute", "fixed"].includes(cs.position)) return;
      if (!el.querySelector("svg, img, canvas") && !["IMG", "CANVAS", "VIDEO"].includes(el.tagName)) return;
      if (el.textContent.trim()) return; // 글자 품은 상자는 위 카드 검사가 본다
      if (vis(el) < cfg.min_opacity) return;
      // 실제 그림 크기: 안의 svg/img 들의 화면 사각형 합
      const parts = [...el.querySelectorAll("svg, img, canvas")].filter((s) => !s.parentElement.closest("svg"));
      let b = null;
      for (const s of parts.length ? parts : [el]) {
        const r = s.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        b = b ? { x0: Math.min(b.x0, r.left), x1: Math.max(b.x1, r.right), y0: Math.min(b.y0, r.top), y1: Math.max(b.y1, r.bottom) } : { x0: r.left, x1: r.right, y0: r.top, y1: r.bottom };
      }
      if (!b) return;
      b = clip(b);
      if (area(b) < 900 || area(b) > W * H * 0.7) return; // 너무 작은 점·화면 전체 배경은 제외
      graphics.push({ el, b, name: name(el) });
    });
    const gmax = cfg.max_graphic_overlap ?? 0.08;
    for (let i = 0; i < graphics.length; i++) for (let j = i + 1; j < graphics.length; j++) {
      const A = graphics[i], B = graphics[j];
      if (A.el.contains(B.el) || B.el.contains(A.el) || (allow(A.el) && allow(B.el)) || allow(A.el) && A.el.contains(B.el)) continue;
      if (allow(A.el) || allow(B.el)) continue;
      const o = inter(A.b, B.b) / Math.min(area(A.b), area(B.b));
      if (o > gmax) fails.push({ check: "겹침", why: `그림끼리 ${Math.round(o * 100)}% 겹침 → 자리를 나누거나, 일부러면 data-layout-allow-overlap`, text: `${A.name} ↔ ${B.name}` });
    }
    // 한 물건(부적 위 도장, 카드 위 그림)은 같은 상자 안 — 가장 가까운 위치 조상이 화면 절반보다 작은 상자면 한 덩어리로 본다
    const owner = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (!["absolute", "fixed", "relative"].includes(getComputedStyle(p).position)) continue;
        const r = p.getBoundingClientRect();
        return r.width * r.height < W * H * 0.5 ? p : null;
      }
      return null;
    };
    for (const G of graphics) for (const it of items) {
      if (G.el.contains(it.el) || it.el.contains(G.el) || allow(G.el) || allow(it.el)) continue;
      const o = owner(G.el);
      if (o && o.contains(it.el)) continue;
      let over = 0;
      for (const l of it.lns) { const a = box(l); over = Math.max(over, inter(a, G.b) / Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0))); }
      if (over > cfg.max_overlap) fails.push({ check: "겹침", why: `글자가 그림(${G.name})에 ${Math.round(over * 100)}% 걸침`, text: `"${it.txt}" ↔ ${G.name}` });
    }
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
  return { fails, maxFont, texts };
};
