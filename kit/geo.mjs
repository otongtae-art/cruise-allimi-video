// 크루즈로그 개략 지도 — 동북아 해안선(손으로 단순화한 좌표)과 항구 좌표
// (2026-12-03 화면의 '개략도' 글자는 뺌 — 대장 검토 B-4) 정밀 지도가 아니라 항로의 순서와 방향을 보여 주는 "개략도"다. 화면에 '개략도'라고 적는다.
// 좌표는 [경도, 위도].
export const LAND = {
  mainland: [[108,21.5],[110.2,21.3],[110.5,20.3],[111.5,21.5],[113.5,22.2],[114.3,22.3],[116.5,23.0],[118.1,24.5],[119.6,25.9],[120.7,28.0],[121.9,29.9],[121.0,30.6],[121.9,30.9],[121.3,31.8],[120.9,32.6],[120.3,34.3],[119.2,35.0],[120.3,36.0],[122.5,36.9],[122.1,37.5],[120.7,37.8],[119.0,37.3],[118.0,38.3],[117.7,39.0],[119.0,39.2],[121.0,40.8],[122.2,40.5],[121.2,38.8],[122.5,39.5],[124.3,39.9],[125.2,39.5],[124.7,38.1],[125.5,37.7],[126.6,37.6],[126.8,37.0],[126.3,36.6],[126.5,35.9],[126.4,35.0],[126.1,34.4],[126.6,34.3],[127.4,34.5],[127.8,34.8],[128.6,34.9],[129.1,35.1],[129.4,35.5],[129.6,36.1],[129.4,37.1],[128.7,38.0],[128.3,38.7],[127.4,39.3],[127.6,39.9],[128.9,40.4],[129.7,41.0],[129.8,41.8],[130.7,42.3],[131.9,43.1],[133.2,42.8],[135.5,44.4],[138.3,46.6],[140.3,48.5],[140.5,50.5],[141.5,53.0],[141.5,58],[98,58],[98,21.5]],
  kyushu: [[129.7,33.2],[130.0,33.5],[130.9,33.9],[131.7,33.6],[131.9,33.0],[131.4,31.4],[130.7,31.0],[130.2,31.3],[130.3,32.3],[129.8,32.7]],
  shikoku: [[132.5,33.7],[133.6,34.3],[134.6,34.2],[134.7,33.8],[134.2,33.3],[133.2,33.3],[132.6,32.8],[132.4,33.3]],
  honshu: [[130.9,34.0],[131.4,34.4],[132.6,35.4],[134.2,35.5],[135.2,35.7],[136.0,35.7],[136.7,36.8],[137.3,37.5],[137.0,36.9],[138.5,37.4],[139.5,38.5],[140.0,39.9],[139.9,40.6],[140.3,41.2],[141.3,41.4],[141.5,40.5],[142.0,39.5],[141.5,38.3],[140.9,37.9],[141.0,36.8],[140.6,35.7],[139.9,35.0],[139.7,35.5],[139.2,35.2],[138.8,34.6],[138.2,34.6],[137.3,34.6],[136.9,34.9],[136.9,34.3],[136.3,33.4],[135.8,33.5],[135.1,34.2],[135.4,34.6],[134.2,34.7],[132.5,34.3],[131.2,33.9]],
  hokkaido: [[140.0,41.5],[140.3,42.2],[139.8,42.6],[140.4,43.3],[141.3,43.2],[141.7,44.7],[141.9,45.5],[143.0,44.6],[145.3,44.3],[145.5,43.3],[144.0,42.9],[143.3,42.0],[141.8,42.6],[140.9,42.4],[141.2,41.8],[140.4,41.4]],
  taiwan: [[121.6,25.3],[122.0,25.0],[121.6,24.0],[121.0,22.6],[120.8,21.9],[120.2,22.6],[120.1,23.6],[120.7,24.6],[121.0,25.0]],
  jeju: ellipse(126.55, 33.38, 0.42, 0.18),
  okinawa: ellipse(127.9, 26.5, 0.22, 0.38),
  hainan: ellipse(109.7, 19.2, 1.0, 0.8),
};
function ellipse(cx, cy, rx, ry, n = 14) {
  return Array.from({ length: n }, (_, i) => [cx + rx * Math.cos((i / n) * 2 * Math.PI), cy + ry * Math.sin((i / n) * 2 * Math.PI)]);
}

// 항구 좌표(지리적 사실). 데이터 파일의 port 이름이 여기 있으면 지도에 점을 찍는다.
export const PORTS = {
  "부산": [129.04, 35.10], "인천": [126.60, 37.45], "제주": [126.53, 33.52], "서귀포(강정)": [126.48, 33.23], "강정": [126.48, 33.23],
  "속초": [128.60, 38.20], "여수": [127.75, 34.74], "포항": [129.38, 36.05],
  "후쿠오카": [130.40, 33.61], "하카타": [130.40, 33.61], "나가사키": [129.87, 32.74], "사세보": [129.72, 33.16], "가고시마": [130.56, 31.59],
  "오사카": [135.43, 34.65], "고베": [135.19, 34.68], "도쿄": [139.78, 35.62], "요코하마": [139.65, 35.45], "시미즈": [138.50, 35.02],
  "오키나와": [127.67, 26.22], "나하": [127.67, 26.22], "이시가키": [124.16, 24.34], "미야코지마": [125.28, 24.80],
  "상하이": [121.60, 31.36], "톈진": [117.75, 39.00], "칭다오": [120.32, 36.07], "기륭": [121.74, 25.13], "지룽": [121.74, 25.13], "타이베이(지룽)": [121.74, 25.13], "홍콩": [114.17, 22.30],
  "블라디보스토크": [131.89, 43.11], "하코다테": [140.72, 41.77], "니가타": [139.06, 37.95], "오타루": [141.00, 43.20], "사카이미나토": [133.23, 35.54], "가나자와": [136.60, 36.61],
  "히로시마": [132.45, 34.35], "벳푸": [131.50, 33.28], "고치": [133.56, 33.52], "구마모토": [130.57, 32.50],
};

// stops: [{name, lon?, lat?}] → SVG 조각. w×h 상자에 맞춘다.
export function routeSvg(stops, w, h, { id = "map", colors }) {
  const pts = stops.map((s) => {
    const p = s.lon != null ? [s.lon, s.lat] : PORTS[s.name];
    if (!p) throw new Error(`항구 좌표를 모릅니다: ${s.name} (kit/geo.mjs 의 PORTS 에 추가하거나 lon/lat 을 넣으세요)`);
    return { name: s.name, lon: p[0], lat: p[1] };
  });
  let lo0 = Math.min(...pts.map((p) => p.lon)), lo1 = Math.max(...pts.map((p) => p.lon));
  let la0 = Math.min(...pts.map((p) => p.lat)), la1 = Math.max(...pts.map((p) => p.lat));
  const midLat = (la0 + la1) / 2, k = Math.cos((midLat * Math.PI) / 180);
  // 여백을 넣고 상자 비율에 맞춰 넓힌다
  const padLo = Math.max(1.6, (lo1 - lo0) * 0.28), padLa = Math.max(1.3, (la1 - la0) * 0.28);
  lo0 -= padLo; lo1 += padLo; la0 -= padLa; la1 += padLa;
  let gw = (lo1 - lo0) * k, gh = la1 - la0;
  if (gw / gh < w / h) { const need = (gh * w) / h / k; const d = (need - (lo1 - lo0)) / 2; lo0 -= d; lo1 += d; }
  else { const need = (gw * h) / w; const d = (need - (la1 - la0)) / 2; la0 -= d; la1 += d; }
  const X = (lon) => +(((lon - lo0) / (lo1 - lo0)) * w).toFixed(1);
  const Y = (lat) => +(((la1 - lat) / (la1 - la0)) * h).toFixed(1);
  const land = Object.values(LAND).map((poly) => `<path d="M${poly.map(([a, b]) => `${X(a)},${Y(b)}`).join("L")}Z"/>`).join("");
  // 항로: 정류지 사이를 살짝 휜 곡선으로
  const P = pts.map((p) => [X(p.lon), Y(p.lat)]);
  let d = `M${P[0][0]},${P[0][1]}`, len = 0;
  for (let i = 1; i < P.length; i++) {
    const [x0, y0] = P[i - 1], [x1, y1] = P[i];
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
    const bend = (i % 2 ? 1 : -1) * Math.min(46, L * 0.16);
    const cx = (x0 + x1) / 2 - (dy / L) * bend, cy = (y0 + y1) / 2 + (dx / L) * bend;
    d += `Q${cx.toFixed(1)},${cy.toFixed(1)} ${x1},${y1}`;
    len += L * 1.06;
  }
  // 같은 항구(왕복)는 한 번만 점을 찍고 번호를 합친다
  const uniq = [];
  pts.forEach((p, i) => {
    const u = uniq.find((q) => q.name === p.name);
    if (u) u.idx.push(i + 1); else uniq.push({ ...p, idx: [i + 1], x: X(p.lon), y: Y(p.lat) });
  });
  const fs = Math.max(28, Math.round(w * 0.047));
  // 이름표 자리 정하기: 점 둘레 8곳 → 더 멀리 8곳(지시선) → 그래도 없으면 이름 생략(omitted 로 돌려줌)
  // 겹침 판단 상자: 다른 이름표, 모든 점, 오른쪽 아래 '개략도' 글자, 지도 테두리
  const tw = (t) => [...t].reduce((a, ch) => a + (/[가-힣]/.test(ch) ? 1.0 : 0.6), 0) * fs;
  const r0 = fs * 0.34;
  const boxes = uniq.map((u) => ({ x0: u.x - r0 - 2, y0: u.y - r0 - 2, x1: u.x + r0 + 2, y1: u.y + r0 + 2, dot: u }));
  boxes.push({ x0: w - fs * 3.6, y0: h - fs * 1.5, x1: w, y1: h });
  const hit = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const dirs = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]];
  const omitted = [];
  // 붐비는 점부터 자리를 잡는다
  const crowd = (a) => uniq.filter((q) => Math.hypot(q.x - a.x, q.y - a.y) < fs * 3).length;
  const order = [...uniq].sort((a, b) => crowd(b) - crowd(a));
  const place = new Map();
  for (const u of order) {
    const lw = tw(u.name), lh = fs * 1.05;
    let got = null;
    for (const dist of [0.7, 2.0]) {
      for (const [sx, sy] of dirs) {
        const gx = u.x + sx * (r0 + fs * dist), gy = u.y + sy * (r0 + fs * dist * 0.8);
        const x0 = sx > 0 ? gx : sx < 0 ? gx - lw : gx - lw / 2, y0 = sy > 0 ? gy : sy < 0 ? gy - lh : gy - lh / 2;
        const box = { x0, y0, x1: x0 + lw, y1: y0 + lh };
        if (box.x0 < 4 || box.y0 < 4 || box.x1 > w - 4 || box.y1 > h - 4) continue;
        if (boxes.some((b) => b.dot !== u && hit(box, b))) continue;
        got = { box, leader: dist > 1 };
        break;
      }
      if (got) break;
    }
    if (got) { boxes.push(got.box); place.set(u, got); } else omitted.push(u.name);
  }
  const dots = uniq.map((u, n) => {
    const pl = place.get(u);
    let label = "";
    if (pl) {
      const { box } = pl, tx = box.x0, ty = box.y0 + fs * 0.86;
      const cx = Math.min(Math.max(u.x, box.x0), box.x1), cy = Math.min(Math.max(u.y, box.y0), box.y1);
      const lead = pl.leader ? `<line x1="${u.x}" y1="${u.y}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="#fff" stroke-opacity=".75" stroke-width="2.5"/>` : "";
      label = `${lead}<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-size="${fs}" font-weight="800" fill="#fff" stroke="#062431" stroke-width="${(fs * 0.22).toFixed(1)}" paint-order="stroke">${u.name}</text>`;
    }
    return `<g class="${id}-st r" data-n="${n}">${label}<circle cx="${u.x}" cy="${u.y}" r="${r0.toFixed(1)}" fill="${colors.coral}" stroke="#fff" stroke-width="${(fs * 0.13).toFixed(1)}"/></g>`;
  }).join("");
  const svg = `<svg class="g-map" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" rx="${Math.round(w * 0.03)}" fill="#0a2f3f"/><clipPath id="${id}-clip"><rect width="${w}" height="${h}" rx="${Math.round(w * 0.03)}"/></clipPath><g data-layout-ignore clip-path="url(#${id}-clip)" fill="#1d5c74" stroke="#3f88a3" stroke-width="1.5" stroke-linejoin="round">${land}</g><path id="${id}-line" d="${d}" fill="none" stroke="${colors.yellow}" stroke-width="${(fs * 0.17).toFixed(1)}" stroke-linecap="round" stroke-dasharray="${Math.ceil(len)}" stroke-dashoffset="0"/>${dots}</svg>`;
  return { svg, len: Math.ceil(len), omitted };
}
