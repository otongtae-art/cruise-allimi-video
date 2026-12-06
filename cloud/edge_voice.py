"""edge-tts 비교본(대표 목소리 아님) — CosyVoice 를 러너에서 못 쓸 때의 대안 후보(2026-12-05)
사용: python edge_voice.py <vo-script.json> <출력 폴더> [목소리 이름]
장면 id 마다 <출력>/<id>.mp3 와 걸린 시간을 찍는다. 인터넷 필요(Microsoft 무료 음성).
"""
import asyncio
import json
import os
import sys
import time

import edge_tts


async def main():
    script, out = sys.argv[1], sys.argv[2]
    voice = sys.argv[3] if len(sys.argv) > 3 else "ko-KR-InJoonNeural"
    os.makedirs(out, exist_ok=True)
    with open(script, encoding="utf-8") as f:
        lines = json.load(f)
    t0 = time.time()
    for sid, text in lines.items():
        t1 = time.time()
        await edge_tts.Communicate(text, voice, rate="+10%").save(os.path.join(out, f"{sid}.mp3"))
        print(sid, "gen_s", round(time.time() - t1, 1), flush=True)
    print("total_s", round(time.time() - t0, 1))


asyncio.run(main())
