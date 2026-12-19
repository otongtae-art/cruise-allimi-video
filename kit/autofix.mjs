// 자동 고치기(대표 2026-12-19 "자동검사에서 거르면 고쳐서 올려야지", 대장 지시): kit/gate.mjs 가 보류한 편의 실패 항목을 읽어
// 정보 파일의 영상 설정(video.*)만 바꾼 고침판을 만든다. 검사 기준은 건드리지 않는다. 사실(배·날짜·가격·출처)도 건드리지 않는다.
//   fix(data, gate, manifest, attempt) → { data: 고친 정보, did: [한 일…] } | null(고칠 수 있는 게 없음)
// 고치는 것
//   - 말=장면 불일치 / 같은 컷 두 번 / 30일 안에 쓴 컷 / 분위기 컷 초과 → 그 소재를 video.avoid_assets 에 넣어 다른 클립·사진으로
//   - 길이 초과 → video.max_scenes 를 줄인다(훅·안내·요금·날짜 줄은 남김, kit/templates.mjs capScenes)
//   - 빈 장면을 바다 클립 다시 쓰기로 채워 같은 컷 두 번이 된 경우 → 장면 수를 줄인다
//   - 프레임 검사(줄바꿈·글자 크기·간격·겹침·명암)·표지 검사·그 밖의 화면 문제 → 레이아웃(a→b→c)과 제목 글꼴을 바꿔 다시 짠다
//   - 말 속도 → video.speed(목소리 다듬기 빠르기)를 목표 6.2자/초 쪽으로
//   - 목소리가 대본과 다름 → 그 줄만 다시 합성(make.mjs 가 통과한 줄만 재사용)
const LAYOUTS = ["a", "b", "c"], FONTS = ["blackhan", "dohyeon", "gmarket"];
const beatAt = (manifest, t) => (manifest?.beats || []).find((b) => t >= b.start - 0.05 && t < b.start + b.dur + 0.05);
const assetsOfBeat = (b) => [...(b?.clips || []), ...(b?.photo ? [b.photo] : []), ...(b?.reuse || []).map((r) => String(r).split("@")[0])];

export function fix(data, gate, manifest, attempt = 0) {
  const d = JSON.parse(JSON.stringify(data)), v = (d.video ||= {}), did = [];
  const fails = gate?.fails || [], m = gate?.measured || {}, lim = gate?.limits || {};
  const avoid = new Set(v.avoid_assets || []);
  const nBeats = (manifest?.beats || []).length || (v.scenes || []).length;
  let shrink = 0, relayout = false;
  for (const f of fails) {
    let x;
    if ((x = f.match(/말=장면 불일치: ([\d.]+)s/))) {
      const b = beatAt(manifest, +x[1]);
      const a = assetsOfBeat(b);
      if (a.length) { a.forEach((n) => avoid.add(n)); did.push(`말=장면: ${x[1]}초 장면 소재 ${a.join(",")} 빼고 다른 것으로`); }
      else relayout = true;
    } else if ((x = f.match(/최근 \d+일 안에 쓴 컷: ([^\s—]+)/)) || (x = f.match(/같은 컷 두 번: ([^\s(]+)/))) {
      if (/같은 컷 두 번/.test(f) && (manifest?.beats || []).some((b) => b.reuse?.length)) { shrink = Math.max(shrink, 1); did.push(`같은 컷 두 번(바다 클립 다시 쓰기) → 장면 하나 줄임`); }
      else { avoid.add(x[1]); did.push(`소재 반복: ${x[1]} 빼기`); }
    } else if ((x = f.match(/분위기 컷\(물살·난간·하늘\) \d+개 > \d+: (.+)$/))) {
      x[1].split(/,\s*/).slice(1).forEach((n) => avoid.add(n.trim()));
      did.push(`분위기 컷 초과 → ${x[1].split(/,\s*/).slice(1).join(",")} 빼기`);
    } else if ((x = f.match(/^(?:\w+ 판 )?길이 ([\d.]+)초\((\d+)~(\d+)초\)/))) {
      const [dur, lo, hi] = [+x[1], +x[2], +x[3]];
      if (dur > hi) { shrink = Math.max(shrink, Math.ceil((dur - hi) / 3)); }
      else if (dur < lo && !did.some((s) => /짧음/.test(s))) did.push(`길이 ${dur}초로 짧음 — 장면을 늘리지는 않음(사실 추가 금지)`);
    } else if (/^말 속도/.test(f) && m.rate) {
      const target = 6.2, sp = +((v.speed || 1) * target / m.rate).toFixed(3);
      // 다듬기 빠르기(atempo 0.85~1.25)로 모자라면(이미 끝값) 합성 빠르기(video.vo_speed)를 바꿔 목소리를 새로 만든다
      const at = +(manifest?.timing?.vo_atempo || v.speed || 1), capped = (m.rate < target && at >= 1.25) || (m.rate > target && at <= 0.85);
      if (capped) { const vs = +Math.min(1.4, Math.max(0.8, (v.vo_speed || 1) * target / m.rate)).toFixed(3); if (vs !== (v.vo_speed || 1)) { v.vo_speed = vs; did.push(`말 속도 ${m.rate}자/초 — 다듬기 빠르기가 끝값이라 합성 빠르기 ${vs}로 새로 합성`); } }
      else if (Math.abs(sp - (v.speed || 1)) > 0.01) { v.speed = Math.min(1.25, Math.max(0.85, sp)); did.push(`말 속도 ${m.rate}자/초 → 빠르기 ${v.speed}`); }
    } else if ((x = f.match(/^목소리가 대본과 다름\((\w+)/))) {
      // 통과 못 한 줄은 make.mjs 가 다음 번에 새로 합성한다(통과한 줄만 재사용) — 화면은 그대로
      if (!did.some((t) => /^목소리 다시 합성/.test(t))) did.push("목소리 다시 합성(대본과 다르게 들린 줄)");
    } else relayout = true; // 프레임·표지·배치·그 밖의 화면 문제
  }
  if (shrink) { v.max_scenes = Math.max(5, (v.max_scenes ?? nBeats) - shrink); did.push(`길이·빈 장면 → 장면 ${v.max_scenes}개 이하로`); }
  if (avoid.size !== (v.avoid_assets || []).length) v.avoid_assets = [...avoid];
  if (relayout) {
    const li = LAYOUTS.indexOf(v.layout || "a"), fi = FONTS.indexOf(v.font || "blackhan");
    v.layout = LAYOUTS[(li + 1 + attempt) % LAYOUTS.length];
    v.font = FONTS[(Math.max(0, fi) + 1) % FONTS.length];
    did.push(`화면 문제(${fails.filter((f) => !/말=장면|길이|말 속도|컷|목소리가 대본/.test(f)).map((f) => f.slice(0, 40)).join(" / ")}) → 레이아웃 ${v.layout}·글꼴 ${v.font}로 다시 짬`);
  }
  if (!did.length || did.every((s) => /짧음/.test(s))) return null;
  (v.autofix ||= []).push({ attempt: attempt + 1, did });
  return { data: d, did };
}
