// 숫자·영문 약어를 읽는 대로 한글로 푼다 (목소리 합성용). 화면 글자는 바꾸지 않는다.
// 예) "171,598톤" → "십칠만 천오백구십팔 톤", "2027년 6월 20일" → "이천이십칠 년 유 월 이십 일", "3박" → "삼 박", "4가지" → "네 가지"
const D = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
const U = ["", "십", "백", "천"];
const BIG = ["", "만", "억", "조"];

export function sino(n) {
  n = Math.floor(Math.abs(Number(n)));
  if (n === 0) return "영";
  let out = "", g = 0;
  while (n > 0) {
    const part = n % 10000;
    if (part) {
      let s = "";
      String(part).padStart(4, "0").split("").forEach((c, i) => {
        const d = +c, u = 3 - i;
        if (!d) return;
        s += (d === 1 && u > 0 ? "" : D[d]) + U[u];
      });
      if (g === 1 && part === 1) s = ""; // 일만 → 만
      out = s + BIG[g] + (out ? " " + out : "");
    }
    n = Math.floor(n / 10000); g++;
  }
  return out;
}
const N1 = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
const N10 = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"];
export function native(n) {
  if (n < 1 || n > 99) return sino(n);
  if (n === 20) return "스무";
  return N10[Math.floor(n / 10)] + N1[n % 10];
}
const decimals = (frac) => frac.split("").map((c) => (c === "0" ? "영" : D[+c])).join("");

// 고유어로 세는 단위(1~99일 때만)
const NATIVE_UNITS = ["가지", "개", "곳", "척", "번째", "시간", "달", "장", "명", "분", "살", "군데", "배", "번", "줄", "칸", "편", "종류", "시"];
const NATIVE_MAX = { 명: 10, 분: 10, 배: 10, 번: 10, 시: 12 }; // 이 단위는 10 이하만 고유어("네 명"), 그 위는 한자어("사천오백 명")
// 단위 읽기
const UNIT_READ = [
  ["km/h", "킬로미터"], ["km", "킬로미터"], ["cm", "센티미터"], ["㎡", "제곱미터"], ["m²", "제곱미터"], ["m2", "제곱미터"], ["m", "미터"],
  ["kg", "킬로그램"], ["ft", "피트"], ["GT", "톤"], ["%", "퍼센트"], ["US$", "달러"], ["$", "달러"], ["€", "유로"],
];
// 영문 약어·이름 읽기 (필요하면 계속 보탠다)
export const WORD_READ = {
  MSC: "엠에스씨", "Wi-Fi": "와이파이", WiFi: "와이파이", LED: "엘이디", DM: "디엠", USD: "달러", KRW: "원", HX: "에이치엑스", "D-day": "디데이", OK: "오케이", VIP: "브이아이피", FAQ: "에프에이큐",
};

export function toSpeech(text) {
  let t = " " + String(text) + " ";
  // 0) 영문 약어
  for (const [k, v] of Object.entries(WORD_READ)) t = t.split(k).join(v);
  // 1) 통화 기호가 앞에 오는 금액: $369 → 삼백육십구 달러
  t = t.replace(/(US\$|\$|€)\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?/g, (_, sym, a, f) => `${sino(a.replace(/,/g, ""))}${f ? " 점 " + decimals(f.slice(1)) : ""} ${sym === "€" ? "유로" : "달러"}`);
  // 2) 날짜: 6월·10월은 유월·시월
  // 12-16: "2027년 1월"을 붙여 읽으면 '년'의 ㄴ이 '일'에 넘어가 [녀닐월]로 뭉개지고, 받아 적기가 두 번 다 '5월'로 들음(모음 측정: 1인의 '일' F2≈2000Hz, 이 '일' F2≈1500Hz)
  //   → 해 다음에 달이 오면 쉼표로 한 박 끊어 읽는다(받아 적기 대조는 normalizeKo 가 쉼표를 지워 그대로)
  t = t.replace(/(\d{4})\s?년\s?(?=\d{1,2}\s?월)/g, (_, y) => `${sino(y)} 년, `);
  t = t.replace(/(\d{4})\s?년/g, (_, y) => `${sino(y)} 년`);
  t = t.replace(/(\d{1,2})\s?월/g, (_, m) => `${+m === 6 ? "유" : +m === 10 ? "시" : sino(m)} 월`);
  t = t.replace(/(\d{1,2})\s?일(?![가-힣])/g, (_, d) => `${sino(d)} 일`);
  // 3) 시각 07:00 → 일곱 시, 16:30 → 열여섯 시 삼십 분(24시 표기는 한자어로 읽는다)
  t = t.replace(/(\d{1,2}):(\d{2})/g, (_, h, m) => `${+h <= 12 ? native(+h) : sino(h)} 시${+m ? " " + sino(m) + " 분" : ""}`);
  // 4) 범위 4~5박 → 사 박에서 오 박 (단위를 앞 숫자에도 붙인다)
  t = t.replace(/((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s?[~\-–]\s?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s?([가-힣㎡%a-zA-Z²]+)/g, (_, a, b, u) => `${a}${u}에서 ${b}${u}`);
  // 5) 숫자 + 단위
  t = t.replace(/(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?([a-zA-Z%㎡²/$€]+|[가-힣]+)?/g, (all, a, f, unit) => {
    const n = +a.replace(/,/g, "");
    let u = unit || "", rest = "";
    for (const [k, v] of UNIT_READ) if (u === k || (u.startsWith(k) && /^[a-zA-Z%㎡²/$€]+$/.test(k) && !/^[a-zA-Z]/.test(u.slice(k.length)))) { rest = u.slice(k.length); u = v; break; }
    const nat = u.startsWith("달러") ? null : NATIVE_UNITS.find((k) => u.startsWith(k));
    const useNative = nat && !f && n >= 1 && n <= (NATIVE_MAX[nat] || 99);
    const num = useNative ? native(n) : sino(n) + (f ? " 점 " + decimals(f.slice(1)) : "");
    return `${num}${u ? " " + u : ""}${rest}`;
  });
  return t.replace(/\s+/g, " ").trim();
}

// 받아 적은 글과 대본을 견줄 때 쓰는 정규화: 숫자를 풀고, 한글만 남긴다
export const normalizeKo = (s) => toSpeech(s).replace(/[^가-힣]/g, "");

if (process.argv[1] && process.argv[1].endsWith("konum.mjs") && process.argv[2]) console.log(toSpeech(process.argv.slice(2).join(" ")));
