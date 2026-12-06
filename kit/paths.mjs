// 도구 위치 — 저장소에는 이 PC 경로를 넣지 않는다(공개 저장소, 2026-12-07).
// 순서: 환경변수 → 저장소 밖에 두는 local-paths.json(.gitignore) → 없음.
// local-paths.json 예: { "COSY_PY": ".../python.exe", "COSY_DIR": "...", "HF_BIN": ".../plugin-cli.mjs", "EARSHOT": ".../earshot.exe", "PYTHON": ".../python.exe" }
// 읽은 값은 process.env 에 넣어서 voice.py 같은 하위 프로그램도 같은 값을 받게 한다.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const f = join(dirname(fileURLToPath(import.meta.url)), "..", "local-paths.json");
if (existsSync(f)) for (const [k, v] of Object.entries(JSON.parse(readFileSync(f, "utf8")))) if (!process.env[k]) process.env[k] = v;
export const path = (k) => process.env[k] || "";
