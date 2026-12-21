// B형 "지도 뱃길" — 실제 해안선(Natural Earth 50m, world-atlas 2.0.2 TopoJSON, sources/geo/ — 저장소에 안 올림, 클라우드는 받아서 씀)
// 메르카토르 투영. 들르는 나라만 색, 항구 점(출발 노랑·기항 주황·도착 청록), 빨간 뱃길 10px 가 구간마다 자라고 카메라가 선 끝을 따라감.
// mapSvg(M) → { w, h, layer(id), tweens(mapCuts, M, lines), arrivals(...) }
//   M = { ports: [{ ko, lon, lat }], margin: [경도, 위도] }  — 순서 = 자료의 기항 순서
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GEO = process.env.CRUISE_GEO_DIR || join(ROOT, "sources/geo");
const K = 4096 / (2 * Math.PI); // 기본 배율: 세계 너비 4096px
const COL = { start: "#FFD23F", call: "#FF7A3D", end: "#1FC9B8" };

function decode(topo, objName) {
  const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
  const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * sx + tx, (y += dy) * sy + ty]); });
  const ring = (idx) => idx.flatMap((i, k) => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; return k ? a.slice(1) : a; });
  const polys = (g) => g.type === "Polygon" ? [g.arcs.map(ring)] : g.type === "MultiPolygon" ? g.arcs.map((p) => p.map(ring)) : [];
  const o = topo.objects[objName];
  return (o.type === "GeometryCollection" ? o.geometries : [o]).map((g) => ({ id: g.id, name: g.properties?.name, polys: polys(g) }));
}
const merc = ([lon, lat]) => [K * (lon * Math.PI / 180), -K * Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * Math.PI / 360))];
function inRing(pt, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; }
const inPoly = (pt, poly) => inRing(pt, poly[0]) && !poly.slice(1).some((h) => inRing(pt, h));

export function mapSvg(M) {
  const P = M.ports.map((p, i) => ({ ...p, kind: p.via ? "via" : i === 0 ? "start" : i === M.ports.length - 1 ? "end" : "call" }));
  const [mx, my] = M.margin || [14, 9];
  // 세로 화면이라 위아래가 비지 않게 지도는 위도로 넉넉히(카메라가 멀리 볼 때도 해안선이 잘려 보이지 않게)
  const lons = P.map((p) => p.lon), lats = P.map((p) => p.lat);
  const bb = { w: Math.min(...lons) - mx, e: Math.max(...lons) + mx, s: Math.max(-70, Math.min(...lats) - my), n: Math.min(80, Math.max(...lats) + my) };
  const [x0, y0] = merc([bb.w, bb.n]), [x1, y1] = merc([bb.e, bb.s]);
  const w = Math.ceil(x1 - x0), h = Math.ceil(y1 - y0);
  const pr = (ll) => { const [x, y] = merc(ll); return [x - x0, y - y0]; };
  const inBox = (ring) => ring.some(([lo, la]) => lo >= bb.w - 5 && lo <= bb.e + 5 && la >= bb.s - 5 && la <= bb.n + 5);
  const pathOf = (polys) => polys.map((poly) => poly.filter(inBox).map((r) => { let d = "", last = null; for (const ll of r) { const [x, y] = pr(ll); if (last && Math.hypot(x - last[0], y - last[1]) < 1.2) continue; d += (d ? "L" : "M") + x.toFixed(1) + "," + y.toFixed(1); last = [x, y]; } return d + "Z"; }).join("")).join("");
  const land = decode(JSON.parse(readFileSync(join(GEO, "land-50m.json"), "utf8")), "land");
  const ctry = existsSync(join(GEO, "countries-50m.json")) ? decode(JSON.parse(readFileSync(join(GEO, "countries-50m.json"), "utf8")), "countries") : [];
  // 항구가 든 나라(첫 번째로 맞는 항구의 종류 색). 해안 항구가 50m 해안선 밖이면 가장 가까운 나라 경계를 찾지 않고 그냥 둔다
  const hit = new Map();
  for (const p of P) {
    if (p.via) continue;
    let c = ctry.find((c) => c.polys.some((poly) => inPoly([p.lon, p.lat], poly)));
    if (!c) { let best = 0.6; for (const q of ctry) for (const poly of q.polys) for (const [lo, la] of poly[0]) { const d = Math.hypot(lo - p.lon, la - p.lat); if (d < best) { best = d; c = q; } } }
    if (c && !hit.has(c.id)) hit.set(c.id, { c, kind: p.kind });
  }
  let base = `<rect width="${w}" height="${h}" fill="#0F1B2D"/><path d="${pathOf(land.flatMap((g) => g.polys))}" fill="#3A4459" stroke="#56607a" stroke-width="1.2"/>`;
  for (const { c, kind } of hit.values()) base += `<path d="${pathOf(c.polys)}" fill="${COL[kind]}" fill-opacity="0.38" stroke="${COL[kind]}" stroke-opacity="0.7" stroke-width="1.5"/>`;
  const pts = P.map((p) => pr([p.lon, p.lat]));
  // 구간 선: 두 항구 사이를 바다 쪽으로 살짝 휜 2차 곡선(직선이 육지를 크게 가로지르지 않게 bend 로 방향 조절)
  const segD = pts.slice(1).map((b, k) => { const a = pts[k], bend = (M.bend || [])[k] ?? 0.12, mxp = (a[0] + b[0]) / 2, myp = (a[1] + b[1]) / 2, nx = -(b[1] - a[1]), ny = b[0] - a[0]; return `M${a[0].toFixed(1)},${a[1].toFixed(1)} Q${(mxp + nx * bend).toFixed(1)},${(myp + ny * bend).toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}`; });
  // 지도 바탕(해안선·뱃길)은 사진처럼 글자 밑에 까는 배경 → 겹침 검사에서 뺀다(data-layout-allow-overlap). 이름표(#<id>o)는 그대로 검사 받음
  const layer = (id) => `<div id="${id}w" data-layout-allow-overlap style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;transform-origin:0 0"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="position:absolute;left:0;top:0">${base}`
    + segD.map((d, k) => `<path id="${id}s${k}" d="${d}" fill="none" stroke="#FF2D2D" stroke-width="10" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>`).join("")
    + pts.map(([x, y], k) => P[k].via ? "" : `<circle id="${id}d${k}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="${COL[P[k].kind]}" stroke="#fff" stroke-width="4"/>`).join("")
    + `</svg></div><div id="${id}o" style="position:absolute;inset:0">` + pts.map(([x, y], k) => P[k].via ? "" : `<div id="${id}p${k}" class="pill" data-x="${x.toFixed(1)}" data-y="${y.toFixed(1)}" data-yp="${P[k].lab === "down" ? 40 : -150}">${P[k].ko}</div>`).join("") + `</div>`;
  // 카메라: 점 (x,y)를 화면 (540, cy)에, 배율 s
  const CY = M.cy || 820;
  const cam = (x, y, s) => ({ x: +(540 - x * s).toFixed(1), y: +(CY - y * s).toFixed(1), scale: +s.toFixed(3) });
  const fitS = (a, b) => Math.max(0.35, Math.min(2.2, Math.min(760 / Math.max(80, Math.abs(b[0] - a[0])), 760 / Math.max(80, Math.abs(b[1] - a[1])))));
  const allS = Math.min(720 / (Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])) + 160), 720 / (Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1])) + 160));
  const allC = [(Math.max(...pts.map((p) => p[0])) + Math.min(...pts.map((p) => p[0]))) / 2, (Math.max(...pts.map((p) => p[1])) + Math.min(...pts.map((p) => p[1]))) / 2];
  // 컷마다: c.segs = [시작 구간, 끝 구간(포함)] 을 컷 시간 안에 그림(구간마다 같은 몫), c.overview = 전체 길 다시(멀리서). 이미 지난 구간은 그려진 채로 시작
  // 이름표가 화면 안전 영역(가로 60~1020, 세로 130~1550) 밖으로 나가면 숨김(반쯤 잘린 이름표 금지)
  // 구간마다 길이가 달라 배율이 바뀜 → 앞 구간 끝 배율에서 이어서(끊김 없이). 이름표는 배율을 따라 커지지 않게 겹 밖(#<id>o)에서 매 프레임 자리만 옮김
  // 이름표는 출발지 + 방금 닿은 곳만 보임(가까운 항구끼리 겹치지 않게). 전체 보기는 출발·도착만
  // 한 컷에 구간이 여럿이면 길이에 따라 시간을 나눔(짧은 구간이 긴 구간과 같은 시간을 먹지 않게): 무게 = √길이
  const segT = (c) => { const [s0, s1] = c.segs; const w = []; for (let k = s0; k <= s1; k++) w.push(Math.sqrt(Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1])) + 4); const W = w.reduce((a, b) => a + b, 0); let t = c.start; return w.map((x) => { const st = t, d = c.dur * x / W; t += d; return { st: +st.toFixed(3), d: +d.toFixed(3) }; }); };
  const real = P.map((p, k) => (p.via ? -1 : k)).filter((k) => k >= 0);
  const upd = (id) => `onUpdate:function(){q3pills("${id}")}`;
  function tweens(mapCuts) {
    let tw = "";
    for (const c of mapCuts) {
      const id = c.id, [s0, s1] = c.segs || [0, -1];
      tw += `tl.set("#${id}o .pill",{xPercent:-50,yPercent:(i,el)=>+el.dataset.yp,opacity:0},${c.start});\n`;
      for (let k = 0; k < segD.length; k++) if (k < s0 || c.overview) tw += `tl.set("#${id}s${k}",{strokeDashoffset:0},${c.start});\n`;
      const startPill = (k) => tw += `tl.set("#${id}p${k}",{opacity:1},${c.start});\n`;
      if (c.overview) {
        startPill(0); startPill(real.at(-1));
        const a = cam(allC[0], allC[1] - 150 / allS, allS * 1.2), b = cam(allC[0], allC[1] - 170 / allS, allS);
        tw += `tl.fromTo("#${id}w",{x:${a.x},y:${a.y},scale:${a.scale}},{x:${b.x},y:${b.y},scale:${b.scale},duration:${c.dur},ease:"power1.inOut",${upd(id)}},${c.start});\n`;
        continue;
      }
      startPill(0);
      const lastReal = real.filter((k) => k <= s0).at(-1); if (lastReal > 0) startPill(lastReal);
      if (s1 < s0) { const p = pts[s0], v = cam(p[0], p[1], 1.6), v2 = cam(p[0], p[1], 1.35); tw += `tl.fromTo("#${id}w",{x:${v.x},y:${v.y},scale:${v.scale}},{x:${v2.x},y:${v2.y},scale:${v2.scale},duration:${c.dur},ease:"none",${upd(id)}},${c.start});\n`; continue; }
      const T = segT(c);
      let prevS = fitS(pts[s0], pts[s0 + 1]), shown = lastReal;
      for (let k = s0; k <= s1; k++) {
        const a = pts[k], b = pts[k + 1], st = T[k - s0].st, each = T[k - s0].d, sc = fitS(a, b);
        const ca = cam(a[0], a[1], prevS), cb = cam(b[0], b[1], sc); prevS = sc;
        tw += `tl.fromTo("#${id}w",{x:${ca.x},y:${ca.y},scale:${ca.scale}},{x:${cb.x},y:${cb.y},scale:${cb.scale},duration:${each.toFixed(3)},ease:"sine.inOut",${upd(id)}},${st});\n`;
        tw += `tl.fromTo("#${id}s${k}",{strokeDashoffset:1},{strokeDashoffset:0,duration:${(each * 0.92).toFixed(3)},ease:"sine.inOut"},${st});\n`;
        if (!P[k + 1].via) {
          const at = (st + each * 0.85).toFixed(3);
          tw += `tl.fromTo("#${id}p${k + 1}",{opacity:0,scale:0.3},{opacity:1,scale:1,duration:0.4,ease:"back.out(2.4)"},${at});\n`;
          if (shown > 0) tw += `tl.to("#${id}p${shown}",{opacity:0,duration:0.2},${at});\n`;
          shown = k + 1;
        }
      }
    }
    return tw;
  }
  const pillsJs = `function q3pills(id){const w=document.getElementById(id+"w");if(!w)return;const s=gsap.getProperty(w,"scale"),x=gsap.getProperty(w,"x"),y=gsap.getProperty(w,"y");document.querySelectorAll("#"+id+"o .pill").forEach(p=>{const L=+p.dataset.x*s+x,T=+p.dataset.y*s+y,w=p.offsetWidth,h=p.offsetHeight,y0=T+h*(+p.dataset.yp)/100;p.style.left=L+"px";p.style.top=T+"px";p.style.visibility=(L-w/2>=60&&L+w/2<=1020&&y0>=130&&y0+h<=1550)?"":"hidden";});}\n`;
  const arrivals = (mapCuts) => mapCuts.flatMap((c) => { if (c.overview || !c.segs || c.segs[1] < c.segs[0]) return []; return segT(c).map((x, j) => ({ x, j })).filter(({ j }) => !P[c.segs[0] + j + 1].via).map(({ x }) => +(x.st + x.d * 0.85).toFixed(3)); });
  return { w, h, layer, tweens, arrivals, pillsJs, countries: [...hit.values()].map((x) => x.c.name) };
}
