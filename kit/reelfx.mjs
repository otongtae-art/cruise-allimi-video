// 릴스 편집 효과(대표 2026-12-19 "밋밋하고 심심하다. 실제로 유튜버나 릴스 사용자들이 쓰는 효과와 효과음들을 넣어").
// 컷 하나 = 사진(또는 영상) 한 장 + 자막 한 줄인 '레퍼런스 방식' 편에 쓴다.
//  - 모든 컷: 살짝 줌·패닝(켄번스) — 사진이 멈춰 보이지 않게. 방향·속도는 컷마다 바꾼다(빠르게 시작해 느려지는 '속도 램프'도 섞음)
//  - 훅(첫 컷): 화면 흔들림 + 번쩍, 가격 숫자가 있으면 카운트업
//  - 나머지 컷의 40~60%에만 큰 효과: 휙 넘기기(whip) · 펀치 줌(punch) · 자막 팝(pop). 같은 효과 연속 두 번 금지
//  - 효과마다 효과음 자리(cue: 역할 이름) — 실제 소리는 kit/sfxbank.json 의 역할별 실제 녹음
// 쓰는 쪽 요소 이름: 컷 #<id>(overflow hidden) 안 사진 #<id>i, 자막 #t<id>, 맨 위 #fx-flash(흰 막), 전체 #stage(흔들림)
export function planFx(cuts, opt = {}) {
  const n = cuts.length, want = opt.ratio || 0.5, skip = new RegExp(opt.skipRe || "댓글|DM");
  const NUM = /\d|만 원|달러/, PLACE = new RegExp(opt.placeRe || "부산|후쿠오카|하카타|나카스|상하이|동방명주|제주|주상절리|돌하르방|오사카|도쿄|요코하마|나가사키|가고시마|타이베이|지룽|기륭|오키나와");
  const fx = cuts.map((c, i) => (i === 0 ? "hook" : null));
  const body = cuts.map((c, i) => i).filter((i) => i > 0 && !skip.test(cuts[i].text || ""));
  const target = Math.round(body.length * want);
  // 1) 숫자·지명이 처음 나오는 줄은 팝 후보, 2) 사진이 넓은 장소는 휙·펀치로 나눔. 앞 컷과 같은 효과면 다른 것으로
  const order = [...body].sort((a, b) => score(cuts[b]) - score(cuts[a]) || a - b);
  function score(c) { return (NUM.test(c.text) ? 2 : 0) + (PLACE.test(c.text) ? 2 : 0) + (c.big ? 1 : 0); }
  let used = 0, alt = 0;
  for (const i of order) {
    if (used >= target) break;
    const prev = fx[i - 1], next = fx[i + 1];
    const pick = ["pop", "whip", "punch"].map((k) => k).filter((k) => k !== prev && k !== next);
    const want1 = NUM.test(cuts[i].text) || PLACE.test(cuts[i].text) ? "pop" : (alt++ % 2 ? "punch" : "whip");
    const k = pick.includes(want1) ? want1 : (alt++ % 2 && pick.includes("punch") ? "punch" : pick.find((x) => x !== "pop")) || pick[0];
    if (!k) continue;
    // 바로 옆에 큰 효과가 이미 둘 이상 붙어 있으면 건너뜀(연달아 몰리지 않게)
    if (prev && fx[i - 2]) continue;
    fx[i] = k; used++;
  }
  return fx;
}

// 켄번스 방향 8가지(줌 인·아웃 × 좌우·상하 살짝). 컷 번호로 고르고 앞 컷과 겹치지 않게
const KB = [
  { s: [1.0, 1.08], x: [0, -18] }, { s: [1.1, 1.02], x: [0, 14] }, { s: [1.04, 1.12], y: [10, -10] }, { s: [1.12, 1.04], x: [-16, 0] },
  { s: [1.0, 1.07], y: [-8, 8] }, { s: [1.08, 1.0], x: [16, 0] }, { s: [1.02, 1.1], x: [10, -10] }, { s: [1.1, 1.03], y: [12, -4] },
];

// GSAP 코드(문자열)와 효과음 자리 목록을 돌려준다. cuts[i] = { id, start, dur, text }
export function fxCode(cuts, fx, opt = {}) {
  let tw = "";
  const cues = [];
  cuts.forEach((c, i) => {
    const { id, start: st, dur: d } = c, k = KB[(i * 3) % KB.length], ramp = i % 4 === 2; // 네 컷에 하나는 빠르게 시작해 느려짐(속도 램프 느낌)
    const from = { scale: k.s[0], x: k.x?.[0] || 0, y: k.y?.[0] || 0 }, to = { scale: k.s[1], x: k.x?.[1] || 0, y: k.y?.[1] || 0 };
    tw += `tl.fromTo("#${id}i",${J(from)},{...${J(to)},duration:${d},ease:"${ramp ? "expo.out" : "none"}"},${st});\n`;
    const f = fx[i];
    if (f === "hook") {
      // 흔들림 0.35초(점점 약해짐) + 0.06초 뒤 번쩍(흰 막 0.55→0) — 자막은 처음부터 보임(첫 1초 훅 검사)
      const sh = [[-14, 8], [12, -10], [-9, 6], [7, -5], [-4, 3], [0, 0]];
      sh.forEach(([x, y], j) => { tw += `tl.to("#stage",{x:${x},y:${y},duration:0.055,ease:"none"},${(st + j * 0.055).toFixed(3)});\n`; });
      tw += `tl.fromTo("#fx-flash",{opacity:0.55},{opacity:0,duration:0.32,ease:"power2.out"},${(st + 0.06).toFixed(3)});\n`;
      tw += `tl.fromTo("#t${id}",{scale:1.25},{scale:1,duration:0.3,ease:"back.out(2.5)"},${st});\n`;
      cues.push({ at: st, role: "hit" });
      const m = (c.text || "").match(/(\d+)(만 원|만원|달러)/);
      if (m && opt.countUp !== false) {
        // 숫자 카운트업: #t<id>n 안 숫자를 0.5초 동안 올린다(시간에만 의존 — 몇 번째 프레임을 그려도 같은 값)
        const v = +m[1], from0 = Math.max(1, Math.round(v * 0.6));
        tw += `{const o={v:${from0}};tl.to(o,{v:${v},duration:0.4,ease:"power2.out",onUpdate:()=>{document.querySelector("#t${id}n").textContent=Math.round(o.v)}},${st});}\n`;
        cues.push({ at: st + 0.38, role: "pop" }); // 숫자가 멈추는 순간 팝(실사례: 숫자·자막 등장에 팝이 가장 많음 — 효과음_분석_2026-12-19.md)
      }
    } else if (f === "whip") {
      // 휙: 새 컷이 오른쪽에서 빠르게 미끄러져 들어오고 살짝 넘쳤다 멈춤. 자막은 같이 따라옴
      tw += `tl.fromTo("#${id}",{x:900},{x:0,duration:0.22,ease:"power3.out"},${st});\n`;
      tw += `tl.fromTo("#t${id}",{x:220,opacity:0},{x:0,opacity:1,duration:0.24,ease:"power3.out"},${st});\n`;
      cues.push({ at: st - 0.06, role: "whoosh" });
    } else if (f === "punch") {
      // 펀치 줌: 컷 들어와 0.12초 뒤 한 번 '탁' 확대했다가 켄번스로 돌아감
      tw += `tl.fromTo("#${id}",{scale:1},{scale:1.14,duration:0.07,ease:"power2.out"},${(st + 0.12).toFixed(3)});\n`;
      tw += `tl.to("#${id}",{scale:1,duration:0.35,ease:"power2.inOut"},${(st + 0.19).toFixed(3)});\n`;
      tw += `tl.fromTo("#t${id}",{opacity:0,y:10},{opacity:1,y:0,duration:0.12,ease:"power2.out"},${st});\n`;
      cues.push({ at: st + 0.1, role: "shutter" });
    } else if (f === "pop") {
      // 자막 팝: 작게 시작해 크게 튀었다 제자리(스케일 바운스)
      tw += `tl.fromTo("#t${id}",{scale:0.55,opacity:0},{scale:1,opacity:1,duration:0.34,ease:"back.out(3)"},${st});\n`;
      cues.push({ at: st + 0.02, role: "pop" });
    } else {
      tw += `tl.fromTo("#t${id}",{opacity:0,y:10},{opacity:1,y:0,duration:0.12,ease:"power2.out"},${st});\n`;
    }
  });
  return { tw, cues };
}
const J = (o) => JSON.stringify(o).replace(/"(\w+)":/g, "$1:");

// 검사용: 효과 비율·연속 금지
export function fxCheck(fx) {
  const body = fx.slice(1).filter((x, i) => true);
  const big = body.filter(Boolean).length, ratio = big / Math.max(1, body.length);
  const fails = [];
  if (ratio < 0.4 || ratio > 0.6) fails.push(`큰 효과 비율 ${(ratio * 100).toFixed(0)}% (40~60%)`);
  fx.forEach((x, i) => { if (i > 1 && x && x === fx[i - 1]) fails.push(`같은 효과 연속: ${i}·${i + 1}번째 컷 ${x}`); });
  return { ratio: +ratio.toFixed(2), fails };
}
