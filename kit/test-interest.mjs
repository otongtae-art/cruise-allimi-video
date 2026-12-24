// node kit/test-interest.mjs — 관심 이름·스레드 주소 이름표 시험
import assert from "node:assert/strict";
import { interestOf, interestProblem, threadsProblem, threadsUrl, FIRST, INTERESTS } from "./interest.mjs";
const t = (n, f) => { f(); console.log("  통과 " + n); };
t("이야기 편은 자동으로 정하지 않음", () => assert.equal(interestOf({ brief: { story: true }, embark_port: "부산" }), null));
t("부산·인천에서 타면 부산·인천 출발", () => assert.equal(interestOf({ embark_port: "인천", auto: { region: "일본" } }), "부산·인천 출발"));
t("지역으로 고름", () => { for (const [r, x] of [["일본", "일본"], ["지중해", "유럽"], ["카리브", "알래스카·미주"], ["동남아", "동남아"]]) assert.equal(interestOf({ embark_port: "x", auto: { region: r } }), x); });
t("지역이 없으면 요금, 그것도 아니면 처음 타는 분", () => { assert.equal(interestOf({ fares: [{ currency: "USD", amount: 500, krw_approx: { amount: 740000 } }] }), "100만원 아래"); assert.equal(interestOf({ fares: [{ currency: "USD", amount: 500 }] }), FIRST); });
t("비었거나 목록에 없으면 걸림", () => { assert.ok(interestProblem({})); assert.ok(interestProblem({ interest: "남극" })); for (const x of INTERESTS) assert.equal(interestProblem({ interest: x }), null); });
t("스레드 주소에 이름표가 없거나 다른 편이면 걸림", () => {
  const p = (threads_text) => threadsProblem({ slug: "a", posts: { threads_text } });
  assert.equal(p("주소 없는 글"), null); assert.equal(threadsProblem({}), null);
  assert.ok(p("https://cruise-allimi.vercel.app/v/a")); assert.ok(p(threadsUrl("b"))); assert.equal(p(`정리는 ${threadsUrl("a")}`), null);
});
