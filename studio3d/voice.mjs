// 3D 편 목소리: kit/q3voice.mjs 를 불러 쓰기만 한다(run-q4-i2 와 같은 설정, 기계 배속 없음). node studio3d/voice.mjs <편 폴더> <출력 폴더>
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { makeVoice, probe } from "../kit/q3voice.mjs";
import { toSpeech } from "../kit/konum.mjs";
const EP = resolve(process.argv[3] || process.argv[2]), lines = JSON.parse(readFileSync(join(resolve(process.argv[2]), "lines.json"), "utf8"));
const G = (process.argv[4] || "").split(",").filter((x) => /^(l\d|tag)/.test(x)), all = [...lines, { id: "tag", say: "크루즈알리미!" }], use = G.length ? all.filter((l) => G.includes(l.id)) : all; // 나눠 만들기
for (const l of use) console.log(l.id, toSpeech(l.tts || l.say));
if (process.argv.includes("--dry")) process.exit();
makeVoice({ EP, lines: use.slice(0, -1), tag: use.at(-1), glossary: ["부산", "상하이", "제주", "삼일절", "팔로우"], speed: 1, synthSpeed: 1, promptTempo: 1, ref: "prompt.wav", tape: 1.15, takes: 6,
  instruct: "You are a helpful assistant. Speak in native Korean with a cheerful, energetic, upbeat tone like a friendly travel guide." });
let c = 0, d = 0; for (const l of use) { const v = probe(join(EP, "assets/vo", l.id + ".wav")), n = l.say.replace(/\s/g, "").length; c += n; d += v; console.log(l.id, v, (n / v).toFixed(2)); }
console.log("말만", d.toFixed(2), "글자", c, (c / d).toFixed(2));
