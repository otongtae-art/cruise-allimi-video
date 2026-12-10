# formats/ — 포맷 창고

포맷 하나가 파일 하나입니다(`<id>.json`). 설계는 바탕화면 `크루즈로그/포맷실험_자동화.md`에 있습니다.

- 상태는 다섯 가지입니다: `후보`(Gemini가 낸 것, 검사 전) → `시험중` → `주력` / `쉬는중` / `탈락`.
- `needs`는 그 포맷을 만들 때 실제로 있어야 하는 사실 칸입니다. 지금 데이터(data/, data/price-history/)에 그 칸이 없으면 고르기에서 건너뜁니다. 지금 이 때문에 건너뛰는 포맷은 다음과 같습니다.
  - `new-ship`: 첫 출항 정보가 없습니다.
  - `per-day`: 호텔·제주 비교 금액이 없습니다. data 파일의 compare 칸에 { label, amount, currency, src } 형태로, 출처와 함께 있어야 합니다.
- 편 data 파일 맨 위의 `"format": "<id>"`가 성적과 포맷을 잇습니다. 인스타 세션의 `format_metrics.py`가 이 값을 `metrics/<날짜>.json`으로 옮깁니다.
- 명령:
  - `node kit/formats.mjs pick`: 다음 편 포맷과 주제를 고릅니다.
  - `node kit/formats.mjs status --write`: 승격·탈락을 정합니다.
  - `node kit/formats.mjs report`: `주간보고/<날짜>.md`를 씁니다.
  - `node kit/formats.mjs check <파일>`: 후보를 검사합니다.
  - `node kit/format-gen.mjs`: 새 후보 3개를 만듭니다(GEMINI_API_KEY 필요).
- 규칙(`kit/formats.mjs` RULES)은 다음과 같습니다.
  - 주력 70%, 시험중 30%로 뽑습니다.
  - 새 포맷은 3편까지 먼저 뽑습니다.
  - 3편 이상이고 포맷 평균 순위가 위쪽 절반이면 주력으로 올립니다.
  - 5편 이상이고 아래 20%면 탈락시킵니다. 탈락한 포맷은 30일 뒤 한 번 다시 시험합니다.
  - 성적은 최근 60일 것만 봅니다.
- 훅 글꼴도 같은 방식으로 고릅니다(`pick` 결과의 hook_font). 주력은 blackhan(대표 선택)이고, 시험 글꼴은 gmarket·ssurround 입니다. 성적은 편 data 의 video.font 로 이어집니다. 세 글꼴 모두 글꼴별 크기 계산(kit/v3.mjs DISPLAY 의 wf·lh)을 넣은 뒤 gate 9 프레임 검사를 통과했습니다(12-09).

## 꿀팁 포맷(2026-12-10, `"kind": "tip"`)
- `tip-cost`(숨은 비용), `tip-compare`(선사별 비교), `tip-entry`(한국 여권으로 갈 때), `tip-checklist`(탑승 전 3가지)입니다.
- 사실은 `data/tips/`(칸 설명은 `data/tips/README.md`)에서만 가져옵니다. 사실 칸이 모자라면 그 포맷은 그날 건너뜁니다.
- 장면 말: `숨은 비용 N`, `선사별 비교 N`, `입국 준비 N`, `체크 N`, 그리고 `실제 일정 예시`·`알리미 카드`. 훅: `숨은 비용 합계`, `선사 차이`, `입국 비용`, `탑승 전 3가지`. 꿀팁 장면은 `kind: "tip"` 포맷에만 씁니다(kit/formats.mjs drawable).
- 끝 장면 알리미 카드의 칸은 항목·금액·기준·출처일입니다.
- 콘텐츠_기준.md ⑥ 비중(주 1편 이하)에 맞춰 꿀팁은 앞 6일 안에 한 편이 있으면 고르지 않습니다.
