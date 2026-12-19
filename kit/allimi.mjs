// 채널 컨셉 B "알리미 언니"(대표 확정 2026-12-19, 크루즈로그/채널컨셉_기획_2026-12-19.md 후보 B, 대장 지시 ①~④)
//  ① 첫 1초: 위에서 내려오는 알림 카드(남색·흰 글씨·종) + 실제 알림음(kit/sfxbank.json notif) + "띵! 크루즈 알림 왔어요."
//  ② 매 편 같은 여자 목소리(make.mjs 의 목소리 견본 폴더). 말버릇은 한 편에 한 번만: 근거 있는 가격 내림은 "~라고요?", 요금 줄 앞 "알리미가 보니까요,"
//  ③ 알림 종류 딱지 색: 가격=빨강, 출발=초록, 처음=노랑. 요일 고정 없이 그날 데이터로 고른다. '내렸다'는 가격 기록 근거(hook_evidence)가 있을 때만
//  ④ 끝 꼬리표는 kit/endtag.mjs
// data.video.concept === "off" 인 편(예전 편 다시 만들기)은 손대지 않는다. data.video.alert_kind(price|depart|first)로 손으로 고를 수도 있다
export const ALERT_SAY = "알림 왔어요!"; // 12-19 대장 결정 1: 첫 문장은 1초 안(5글자 ≈ 0.9초). "띵"은 실제 알림음이 내고, 크루즈알리미 이름은 카드에 보인다
export const KINDS = {
  price: { label: "가격 알림", bg: "#C62828", fg: "#fff" },
  depart: { label: "출발 알림", bg: "#1B7A43", fg: "#fff" },
  first: { label: "처음 타요 알림", bg: "#FFD400", fg: "#0B1F3A" },
};
export const kindStyle = (label) => Object.values(KINDS).find((k) => k.label === label) || null;
const KR_PORT = /부산|인천|속초|제주|포항|여수|동해/;

// 가격이 내렸다는 근거: write.mjs 가 가격 기록 두 날짜 이상을 비교해 넣은 hook_evidence(kind '가격 기록' 또는 price_drop…)
export const dropEvidence = (data) => (data.video?.hook_evidence || []).some((e) => /가격 기록|가격 내림|price_drop/.test(e.kind || ""));

export function alertKind(data, tpl) {
  const hand = data.video?.alert_kind;
  if (KINDS[hand]) return hand;
  if (dropEvidence(data)) return "price";
  if (["question", "steps"].includes(tpl) || ["guide", "prep"].includes(data.kind)) return "first";
  if (data.korea_departure || KR_PORT.test(data.embark_port || "")) return "depart";
  if (tpl === "schedule") return "depart"; // 해외 출발 일정도 '출발 알림'(가격이 바뀐 근거가 없으면 가격 알림을 쓰지 않는다)
  return "first"; // 배 소개·비교 = 처음 타는 사람이 궁금한 것
}

// plan() 이 만든 장면 목록에 컨셉 장치를 얹는다. 돌려주는 것: 딱지 글자(없으면 "")
export function applyConcept(data, tpl, beats) {
  if (data.video?.concept === "off" || !beats.length) return null;
  const k = KINDS[alertKind(data, tpl)];
  const hook = beats[0];
  if (!Array.isArray(hook.broll)) { // 첫 장면이 영상·사진 훅일 때만(그래픽으로 시작하는 편은 첫 장면 앞에 알림 카드를 얹지 않는다)
    hook.alert = { ...(hook.alert || {}), kind: k.label, line: hook.alert?.line || data.ship || data.title || "" };
    let say = String(hook.say || "").trim();
    if (dropEvidence(data)) say = say.replace(/내렸어요\./, "내렸다고요?"); // 놀랄 때 말버릇은 근거 있는 가격 내림에만
    if (!say.startsWith(ALERT_SAY)) say = `${ALERT_SAY} ${say}`.trim();
    hook.say = say;
    if (hook.sayTts) hook.sayTts = hook.sayTts.startsWith(ALERT_SAY) ? hook.sayTts : `${ALERT_SAY} ${hook.sayTts}`;
  }
  // 정리할 때 말버릇: 요금을 말하는 첫 줄 앞에 한 번만. 12-19 대장 결정 1: 말버릇은 한 편에 한 번 — 이미 "~라고요?"를 썼으면 넣지 않는다
  if (/라고요\?/.test(beats.map((b) => b.say || "").join(" "))) return k.label;
  const fare = beats.slice(1).find((b) => /요금|달러|만 원|원부터/.test(b.say || ""));
  if (fare && !/알리미가 보니까요/.test(beats.map((b) => b.say || "").join(" "))) {
    fare.say = `알리미가 보니까요, ${fare.say}`;
    if (fare.sayTts) fare.sayTts = `알리미가 보니까요, ${fare.sayTts}`;
  }
  return k.label;
}
