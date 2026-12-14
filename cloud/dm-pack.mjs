// 댓글 '정리본' → DM 으로 보낼 정리본(2026-12-14 대표: "관련된 정보까지 만들어서 DM").
// 영상·캡션과 같은 정보 파일(data)에서만 만든다: 배·출발일·항구·박수·경로·요금 조건·공식 페이지·확인일. 새 사실을 지어내지 않는다.
// 인스타 DM 글자 한도(1000자) 안으로 줄인다: 넘치면 경로 → 공식 주소 순으로 뺀다.
export const SITE = "https://cruise-allimi.vercel.app";
export const DM_MAX = 1000;
const usd = (n) => `US$${Number(n).toLocaleString("en-US")}`;
const ymd = (s) => { const [y, m, d] = String(s).split("-").map(Number); return `${y}.${m}.${d}`; };
const short = (u) => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return ""; } };

function fareParts(f) {
  if (!f || f.amount == null) return null;
  const money = f.currency === "USD" ? usd(f.amount) : `${Number(f.amount).toLocaleString("en-US")} ${f.currency}`;
  const cond = [f.occupancy, f.cabin, `세금${f.tax_included ? " 포함" : " 별도"}`, `팁${f.tip_included ? " 포함" : " 별도"}`].filter(Boolean).join(", ");
  const krw = f.krw_approx?.amount ? `약 ${Math.round(f.krw_approx.amount / 10000)}만 원(${ymd(f.krw_approx.rate_date)} 환율)` : "";
  return { price: `${f.per || "1인"} ${money}${f.price_kind === "from" ? "부터" : ""}`, cond: [cond, krw].filter(Boolean).join(" · ") };
}
function fareLine(f) {
  if (!f || f.amount == null) return "";
  const money = f.currency === "USD" ? usd(f.amount) : `${Number(f.amount).toLocaleString("en-US")} ${f.currency}`;
  const cond = [f.occupancy, f.cabin, `세금${f.tax_included ? " 포함" : " 별도"}`, `팁${f.tip_included ? " 포함" : " 별도"}`].filter(Boolean).join(", ");
  const krw = f.krw_approx?.amount ? ` · 약 ${Math.round(f.krw_approx.amount / 10000)}만 원(${ymd(f.krw_approx.rate_date)} 환율)` : "";
  return `${f.per || "1인"} ${money}${f.price_kind === "from" ? "부터" : ""}(${cond})${krw}`;
}

// 2026-12-14 휴머나이즈(인스타 세션, 대장 지시): 짧게. 첫 줄은 그 편의 사실(배·날짜·항구·가격), 이모지·인사말 없음,
// 끝은 그 편 정리본 페이지(cloud/summary-links.json 또는 data.summary_url). 페이지가 없을 때만 공식 주소를 넣고 정리본 목록(/v)으로 보낸다.
export const DM_LINE = "요청하신 정리본이에요.";
export function buildDmPack(data, { site = SITE, url = null } = {}) {
  const problems = [];
  const sailings = data.sailings?.length ? data.sailings : (data.ship ? [{ ship: data.ship, depart_date: data.depart_date, nights: data.nights, embark_port: data.embark_port, route: data.route, src: data.fares?.[0]?.source }] : []);
  const src = Object.fromEntries((data.sources || []).map((s) => [s.id, s]));
  const items = sailings.map((s, i) => {
    const f = (data.fares || []).find((x) => x.source === s.src && (!x.valid_for || x.valid_for === s.depart_date)) || (sailings.length === 1 ? data.fares?.[0] : null);
    if (!s.ship || !s.depart_date || !s.nights || !s.embark_port) problems.push(`${i + 1}번 일정 칸 비어 있음`);
    if (!f) problems.push(`${i + 1}번 요금 없음`);
    return { head: `${s.ship} ${ymd(s.depart_date)} ${s.embark_port} 출발 ${s.nights}박`, route: s.route?.length ? `경로: ${s.route.join(" → ")}` : "", fare: fareParts(f), url: short(src[s.src]?.url || src[f?.source]?.url || "") };
  });
  if (!items.length) problems.push("일정 없음");
  const page = url || data.summary_url || null;
  const link = page ? (page.startsWith("http") ? page : site + page) : `${site}/v`;
  const checked = data.checked_at ? ymd(data.checked_at) : "";
  const who = [...new Set(sailings.map((s) => s.line || data.line).filter(Boolean))].join("·") || "선사";
  const one = items.length === 1;
  const make = (route, official) => {
    const out = [];
    const p = (it) => it.fare?.price || "", c = (it) => it.fare?.cond || "";
    if (one) out.push(`${items[0].head}, ${p(items[0])}`, DM_LINE, "", `조건: ${c(items[0])}`, ...(route && items[0].route ? [items[0].route] : []), ...(official && items[0].url ? [`공식: ${items[0].url}`] : []));
    else out.push(`${data.title ? `${data.title}: ` : ""}${items[0].head}, ${p(items[0])} 외 ${items.length - 1}개`, DM_LINE, "", ...items.flatMap((it, i) => [`${i + 1}) ${it.head}, ${p(it)}`, `   ${c(it)}`, ...(official && it.url ? [`   공식: ${it.url}`] : [])]));
    out.push(`${checked} ${who} 공식 사이트 기준이에요.`, "", `정리본: ${link}`);
    return out.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
  };
  let text = make(true, !page);
  if (text.length > DM_MAX) text = make(false, !page);
  if (text.length > DM_MAX) text = make(false, false);
  if (text.length > DM_MAX) problems.push(`정리본 ${text.length}자(최대 ${DM_MAX})`);
  return { text, problems };
}
