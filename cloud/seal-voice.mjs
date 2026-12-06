// 대표 목소리 견본 잠그기 — 릴리스(공개 저장소)에 올릴 voice-prompt.enc 를 만든다.
// 형식: openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 과 같다(러너는 openssl 로 푼다).
// 안에는 prompt.wav·prompt.txt 를 묶은 tar. 암호는 VOICE_KEY 환경변수 또는 입력 창(화면에 안 보임).
// 만든 뒤 바로 다시 풀어 원본과 같은지 확인한다. 임시 tar 는 지운다. 암호·원본 내용은 찍지 않는다.
// 사용: node cloud/seal-voice.mjs [견본 폴더=sources/voice] [출력=out/voice-prompt.enc]
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, mkdtempSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";

const ITER = 200000;
const src = resolve(process.argv[2] || "sources/voice");
const out = resolve(process.argv[3] || "out/voice-prompt.enc");
const NAMES = ["prompt.wav", "prompt.txt"];
for (const n of NAMES) if (!existsSync(join(src, n))) { console.error(`견본 없음: ${n}`); process.exit(1); }

function derive(pass, salt) { const k = pbkdf2Sync(pass, salt, ITER, 48, "sha256"); return [k.subarray(0, 32), k.subarray(32)]; }
export function seal(buf, pass) {
  const salt = randomBytes(8), [key, iv] = derive(pass, salt);
  const c = createCipheriv("aes-256-cbc", key, iv);
  return Buffer.concat([Buffer.from("Salted__"), salt, c.update(buf), c.final()]);
}
export function open(buf, pass) {
  if (buf.subarray(0, 8).toString() !== "Salted__") throw new Error("형식이 다름");
  const [key, iv] = derive(pass, buf.subarray(8, 16));
  const d = createDecipheriv("aes-256-cbc", key, iv);
  return Buffer.concat([d.update(buf.subarray(16)), d.final()]);
}

async function askHidden(q) {
  if (process.env.VOICE_KEY) return process.env.VOICE_KEY;
  process.stdout.write(q);
  process.stdin.setRawMode?.(true);
  return new Promise((res) => {
    let s = "";
    process.stdin.on("data", (b) => {
      for (const ch of b.toString("utf8")) {
        if (ch === "\r" || ch === "\n") { process.stdin.setRawMode?.(false); process.stdin.pause(); process.stdout.write("\n"); return res(s); }
        if (ch === "\u0003") process.exit(130);
        if (ch === "\u007f" || ch === "\b") s = s.slice(0, -1); else s += ch;
      }
    });
  });
}

const pass = await askHidden("잠금 암호(VOICE_KEY 와 같은 값, 화면에 안 보임): ");
if (!pass || pass.length < 20) { console.error("암호가 너무 짧아요(20자 이상)"); process.exit(1); }
// tar 는 직접 만든다(윈도우의 tar 종류마다 "C:" 경로 처리가 달라서). ustar, 파일 두 개.
function ustar(files) {
  const parts = [];
  for (const [name, data] of files) {
    const h = Buffer.alloc(512);
    const put = (s, off, len) => h.write(s, off, len, "ascii");
    put(name, 0, 100); put("0000644\0", 100, 8); put("0000000\0", 108, 8); put("0000000\0", 116, 8);
    put(data.length.toString(8).padStart(11, "0") + "\0", 124, 12);
    put(Math.floor(Date.now() / 1000).toString(8).padStart(11, "0") + "\0", 136, 12);
    put("        ", 148, 8); put("0", 156, 1); put("ustar\0", 257, 6); put("00", 263, 2);
    let sum = 0; for (const b of h) sum += b;
    put(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8);
    parts.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}
const tmp = mkdtempSync(join(tmpdir(), "seal-"));
try {
  const plain = ustar(NAMES.map((n) => [n, readFileSync(join(src, n))]));
  const enc = seal(plain, pass);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, enc);
  const back = open(readFileSync(out), pass);
  const h = (b) => createHash("sha256").update(b).digest("hex");
  if (h(back) !== h(plain)) { rmSync(out); throw new Error("다시 풀어 본 내용이 원본과 다름 — 파일을 지웠어요"); }
  console.log(`잠금 완료: ${out} (${enc.length} 바이트), 다시 풀어 원본과 같음 확인`);
} finally { rmSync(tmp, { recursive: true, force: true }); }
