// kit/clipcredits.mjs 시험(12-23): 목록에 없는 영상 출처는 경고, 표시가 필요 없는 것·칸 없음은 조용히
const CC = await import("./clipcredits.mjs");
const list = { clips: [{ url: "https://www.youtube.com/watch?v=A", author: "a", used_in: ["x"] }] };
const t = (n, c) => console.log(c ? "통과" : "실패", n);
t("목록에 있음 → 경고 0", CC.missingFor({ slug: "x", video: { credits: [{ url: "https://www.youtube.com/watch?v=A", license: "CC BY 3.0" }] } }, list).length === 0);
t("목록에 없음 → 경고", CC.missingFor({ slug: "x", video: { credits: [{ url: "https://www.youtube.com/watch?v=B", license: "CC BY 3.0" }] } }, list).length === 1);
t("used_in 에 편 없음 → 경고", CC.missingFor({ slug: "y", video: { credits: [{ url: "https://www.youtube.com/watch?v=A", license: "CC BY 3.0" }] } }, list).length === 1);
t("Pexels·CC0 → 경고 0", CC.missingFor({ slug: "y", video: { credits: [{ url: "u", license: "Pexels License" }, { url: "v", license: "CC0" }] } }, list).length === 0);
t("credits 칸 없음 → 경고 0", CC.missingFor({ slug: "y" }, list).length === 0);
