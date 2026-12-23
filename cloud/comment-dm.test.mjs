// 댓글 → 첫 DM 버튼 → 답장 주소까지 편 이름이 이어지는지(네트워크 없음, 가짜 보관함)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const q = fs.mkdtempSync(path.join(os.tmpdir(), "cq-"));
fs.mkdirSync(path.join(q, "ledger")); fs.mkdirSync(path.join(q, "data"));
fs.writeFileSync(path.join(q, "ledger", "posts.json"), JSON.stringify([
  { ig_media_id: "101", data_file: "data/no-page-yet.json", practice: false },
  { ig_media_id: "102", data_file: "data/gone.json", practice: false },
]));
fs.writeFileSync(path.join(q, "data", "no-page-yet.json"), JSON.stringify({ slug: "no-page-yet-ep", posts: {} }));
process.env.CRUISE_QUEUE = q;
const { slugFor, gateMessage } = await import("./comment-dm.mjs");
const { parseEvent, pageUrl } = await import("./dm-reply.mjs");
test.after(() => fs.rmSync(q, { recursive: true, force: true }));

const urlFor = (media) => {
  const { slug, kind, story } = slugFor(media);
  const { payload } = gateMessage("첫 줄", slug, kind, story).attachment.payload.elements[0].buttons[0];
  return { payload, url: pageUrl(parseEvent({ sender: { id: "9" }, postback: { payload } }, "1").slug) };
};

test("정리 페이지가 아직 없는 편도 버튼에 편 이름이 들어가고 주소에 남는다", () => {
  const { payload, url } = urlFor("101");
  assert.equal(payload, "CRUISE:no-page-yet-ep");
  assert.equal(url, "https://cruise-allimi.vercel.app/v/no-page-yet-ep?src=ig-dm&campaign=no-page-yet-ep");
});
test("장부에 없거나 정보 파일이 없으면 no-reel, 게시물 번호는 주소에 안 들어간다", () => {
  for (const m of ["102", "999"]) assert.deepEqual(urlFor(m), { payload: "CRUISE:", url: "https://cruise-allimi.vercel.app/v?src=ig-dm&campaign=no-reel" });
});
