// 대본 말투 검사(AI 티) — korean-humanizer 스킬의 패턴 목록(S1/S2/S3)을 로컬 규칙으로 옮긴 것. 클로드 없이 돈다.
// 2026-12-02 대표 지시 "AI 티를 없앨 것". make.mjs 사전 검사에서 부르고, 걸리면 그 편을 보류(제작 중단)한다.
// 판정: S1 하나라도 → 보류 / S2 같은 무리가 한 편에 3번 이상 → 보류 / S3 는 기록만.
// 사용: node kit/lint-ko.mjs data/<편>.json   (단독 점검)

const R = [
  // ── S1: 하나만 있어도 고친다
  ["S1", "예고하기", /(알아보겠습니다|살펴보겠습니다|말씀드리겠습니다|소개해 드리겠습니다|정리해 보겠습니다)/],
  ["S1", "챗봇 말투", /(도움이 되셨|궁금한 점이 있으시면|좋은 질문)/],
  ["S1", "이중 피동", /(보여지|되어지|쓰여지|만들어지|여겨지어)/],
  ["S1", "부정 대구", /(이|가) 아니라 [^.?!]{1,20}(입니다|이다|예요|에요)/],
  ["S1", "AI 관용구", /(결론적으로|종합하면|요약하자면|시사하는 바|주목할 만|눈여겨볼 만)/],
  ["S1", "클로드식 은유", /(떠받치|조용히 [가-힣]+고 있|자리 잡았|재검증|교차 확인)/],
  ["S1", "뻔한 마무리", /(즐거운 여행 되세요|행복한 여행|잊지 못할 추억|특별한 경험을 선사|완벽한 여행)/],
  ["S1", "줄표", /[—–]/],
  ["S1", "이모지", /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u],
  ["S1", "DM 약속형(인스타 금지어)", /(DM으로 보내|보내드려요|보내 드려요|보내드릴게요|보내 드릴게요)/],
  ["S1", "탄 것처럼 말하기", /(타 봤|타봤|가 봤|가봤|직접 타|탑승해 보|묵어 보|먹어 보니|타 보니|가 보니)/],
  // 콘텐츠 기준 4장(2026-12-07 대표 지적, 콘텐츠_기준.md): 정보 없이 '못 찾았다·떠넘기기·아무 말 안 하기'
  // 예외인 조건 꼬리표("항구세 별도", "2인 1실 기준")는 이 목록에 걸리지 않는다
  ["S1", "못 찾았다는 말(기준 4장)", /(뺐어요|뺐습니다|넣지 않았|확인이 안 돼|확인되지 않|안 적혀 있|안 나와 있|지도에서 (뺐|생략))/],
  ["S1", "떠넘기는 말(기준 4장)", /(예약할 때 (꼭 )?확인|예약 전에? (다시 |꼭 |한 번 더 )?확인|한 번 더 확인|직접 확인|이것만 확인|이것도 확인|확인하세요|확인해 보세요|확인해요)/],
  ["S1", "아무 말도 안 하는 말(기준 4장)", /(마다 달라|마다 다릅니다|마다 다를|다를 수 있|바뀔 수 있|상황에 따라|참고하세요)/],
  // 2026-12-14 대표 "휴머나이즈 진행"(대장 전달): 진행 멘트·뻔한 마무리 추가
  ["S1", "진행 멘트", /(알아볼게요|알아봐요|살펴볼게요|살펴봐요|정리해 볼게요|정리해 봤어요|함께 볼까요|같이 볼까요|시작해 볼게요|소개할게요|준비했어요)/],
  ["S1", "뻔한 마무리(말)", /(도움이 되(길|셨으면|었으면)|참고하세요|참고해 주세요|놓치지 마세요|기억해 두세요|잊지 마세요)/],
  // ── S2: 한 편에 세 번 이상이면 고친다
  ["S2", "권유 남발", /(해 ?보세요|보세요|하세요|챙기세요)[.!]?$/],
  ["S2", "대칭 나열", /([가-힣]+도,? [^.?!]{0,12}){2}[가-힣]+도 /],
  ["S2", "AI 단골 어휘", /(다양한|핵심적|혁신적|효과적|체계적|적극적|시너지|역량|인사이트|극대화|도모|발휘|최적의|차별화된)/],
  ["S2", "번역투 조사", /(에 있어서|에 대해서?|를 통해|을 통해|로 인해|에 의해|를 가지고 있|을 가지고 있)/],
  ["S2", "할 수 있습니다", /(할 수 있습니다|할 수 있었습니다|라고 할 수 있|볼 수 있습니다|것입니다)/],
  ["S2", "접속어 줄세우기", /(^|[.?!]\s*)(또한|나아가|아울러|이를 통해|뿐만 아니라|결과적으로|이처럼|이러한)/],
  ["S2", "기계적 순서", /(첫째|둘째|셋째|넷째|다섯째)[,.]?/],
  ["S2", "수식어 겹치기", /(매우|굉장히|정말로|아주 많이)/],
  ["S2", "완곡", /(것으로 보입니다|로 보입니다|듯합니다|수 있을 것)/],
  ["S2", "가짜 솔직함", /(솔직히 말씀|사실상)/],
  // ── S3: 기록만
  ["S3", "한자어", /(활용하여|제고|수반|용이|상이한|해당 )/],
];

// 처음 크루즈를 알아보는 사람이 모를 말. 쉬운 말: 항차→번, 총톤수→배 크기, 기항지→들르는 항구, 하선/승선→내림/탐, 선상 봉사료→팁, 극동→한·중·일, 객실→방(2026-12-03), 개략도→뺌
const JARGON = /(항차|총톤수|기항지|기항|하선|승선|극동|선상 봉사료|입항|출항|선적|객실|개략도|익스피리언스)/;
// 화면 글자의 딱딱한 말끝(2026-12-03 대장 검토 B-4: 상자 문장도 해요체로)
const STIFF = /(니다|십시오|하세요)[.!]?$/;
const sentences = (t) => String(t || "").split(/(?<=[.?!])\s+/).map((s) => s.trim()).filter(Boolean);

// texts: [{where, text, kind: "say"|"screen"}]
export function lintKo(texts) {
  const hits = [];
  for (const { where, text, kind } of texts) {
    if (!text) continue;
    for (const [lv, name, re] of R) {
      const m = String(text).match(re);
      if (m) hits.push({ level: lv, rule: name, where, hit: m[0].trim(), text });
    }
    // 업계 용어(2026-12-03 대표: 일반인에게 소개하는 느낌으로) — 읽는 문장·화면 글자 모두 S1(보류). 올릴 글은 기록만
    const jm = String(text).match(JARGON);
    if (jm && kind !== "post") hits.push({ level: "S1", rule: "업계 용어", where, hit: jm[0], text });
    if (kind === "screen") for (const s of sentences(text)) { const sm = s.match(STIFF); if (sm) hits.push({ level: "S1", rule: "화면 딱딱한 말끝", where, hit: sm[1], text: s }); }
    if (kind !== "say") continue;
    for (const s of sentences(text)) {
      // 한 문장에 숫자 셋 이상 나열(분양통·크달은 한 문장에 숫자 하나)
      // 날짜(6월 20일)와 '1인 1박'은 숫자 하나로 센다
      const nums = s.replace(/(\d+)월 (\d+)일/g, "$1/$2").replace(/1인 1박 /g, "").match(/\d[\d,./]*/g) || [];
      if (nums.length >= 3) hits.push({ level: "S2", rule: "숫자 나열", where, hit: nums.join(" / "), text: s });
      // 쉼표 과다
      const commas = (s.match(/,(?!\d)/g) || []).length; // 1,234 의 쉼표는 세지 않는다
      if (commas >= 3) hits.push({ level: "S2", rule: "쉼표 과다", where, hit: "쉼표 " + commas + "개", text: s });
      // 친구한테 말하듯 짧게(12-14): 한 문장 50자 넘으면 S2(지금 대본 가장 긴 문장 42자)
      if (s.length > 50) hits.push({ level: "S2", rule: "긴 문장", where, hit: s.length + "자", text: s });
    }
  }
  // 말끝이 한 가지로만 끝나는지(대본 전체) — '~입니다'만 계속이면 기계적으로 들린다
  const ends = texts.filter((t) => t.kind === "say").flatMap((t) => sentences(t.text)).map((s) => (s.match(/(입니다|습니다|어요|아요|예요|에요|는데요|거든요|래요|까요|세요|네요|죠|다)[.?!]?$/) || [])[1]).filter(Boolean); // 목록에 없는 말끝(줘요·와요·끝! 등)은 세지 않는다 — 12-22 전엔 ["기타"][1] = undefined 하나로 묶여 "말끝 한 가지"로 잘못 걸림
  if (ends.length >= 6) {
    const top = Object.entries(ends.reduce((a, e) => ((a[e] = (a[e] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1])[0];
    if (top[1] / ends.length >= 0.7) hits.push({ level: "S2", rule: "말끝 한 가지", where: "대본 전체", hit: `'${top[0]}' ${top[1]}/${ends.length}문장`, text: "" });
  }
  const s2 = {};
  for (const h of hits) if (h.level === "S2") s2[h.rule] = (s2[h.rule] || 0) + 1;
  const holdReasons = [
    ...hits.filter((h) => h.level === "S1").map((h) => `S1 ${h.rule}: '${h.hit}' (${h.where})`),
    ...Object.entries(s2).filter(([r, n]) => n >= 3 || r === "말끝 한 가지").map(([r, n]) => `S2 ${r} ${n}번`),
  ];
  return { hold: holdReasons.length > 0, holdReasons, hits };
}

// 정보 파일 한 편에서 검사할 글을 모은다: 읽을 문장(say), 화면 글자(제목·머리글·훅·고정 제목·카드 표지), 올릴 글
export function textsOf(data) {
  const out = [];
  (data.video?.scenes || []).forEach((s, i) => {
    out.push({ where: `scenes[${i}].say`, text: s.say, kind: "say" });
    for (const k of ["kicker", "title", "strip", "key", "big_sub"]) if (s[k]) out.push({ where: `scenes[${i}].${k}`, text: String(s[k]).replace(/\[|\]/g, ""), kind: "screen" });
  });
  for (const h of data.video?.headline || []) out.push({ where: "video.headline", text: h.replace(/\[|\]/g, ""), kind: "screen" });
  const c = data.card || {};
  for (const k of ["cover_kicker", "cover_title", "cover_sub"]) if (c[k]) out.push({ where: `card.${k}`, text: c[k], kind: "screen" });
  // 12-16 레퍼런스 릴스 공통 규칙(대표 지시): 인스타 캡션 요약 카드의 줄머리 이모지 넷(📅 🚢 ✔️ 💰)만 허용. 줄 맨 앞이 아니거나 다른 이모지면 그대로 걸린다
  const head = (k, t) => (k === "instagram_caption" ? String(t).replace(/^(📅|🚢|✔️|💰) /gmu, "") : t);
  for (const k of ["youtube_title", "youtube_description", "instagram_caption", "instagram_first_line", "threads_text"]) if (data.posts?.[k]) out.push({ where: `posts.${k}`, text: head(k, data.posts[k]), kind: "post" });
  return out;
}

if (process.argv[1] && process.argv[1].endsWith("lint-ko.mjs")) {
  const { readFileSync } = await import("node:fs");
  for (const f of process.argv.slice(2)) {
    const r = lintKo(textsOf(JSON.parse(readFileSync(f, "utf8"))));
    console.log(`\n## ${f} → ${r.hold ? "보류" : "통과"}`);
    for (const h of r.hits) console.log(`  ${h.level} ${h.rule}: '${h.hit}' ← ${h.where}${h.text ? " | " + String(h.text).slice(0, 70) : ""}`);
    if (r.hold) { console.log("  보류 이유: " + r.holdReasons.join(" / ")); process.exitCode = 1; }
  }
}
