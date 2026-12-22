# 낱말 시각 + 숫자 받아쓰기 확인(도움말 글 없이). python words.py <out.json> <wav...>
import sys, json, whisper
m = whisper.load_model("large-v3", device="cpu"); R = {}
for w in sys.argv[2:]:
    r = m.transcribe(w, language="ko", fp16=False, temperature=0, condition_on_previous_text=False, word_timestamps=True)
    R[w.split("/")[-1].rsplit(".", 1)[0]] = {"text": r["text"].strip(), "words": [[x["word"].strip(), round(float(x["start"]), 2), round(float(x["end"]), 2)] for s in r["segments"] for x in s["words"]]}
json.dump(R, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False, indent=0)
for k, v in R.items(): print(k, v["text"], v["words"])
