# 영상 최종 검사(video-gate) 전체판 — 클라우드용 고정 사본

이 PC 의 `~/.claude/skills/video-gate/` 에 있는 gate.py·rules.json·layout.js·scenematch.py·thumb.py 를 그대로 복사한 것(2026-12-21).
q4 형식 자동 편(12-27 부터)은 클라우드 러너에서도 PC 와 같은 검사를 돌린다(대장 12-21: 새 검사 8개·기획 겹침·소재 장부).
`kit/videogate/` 위쪽의 layout.js·rules.json 은 예전 형식(kit/gate.mjs)용으로 고친 판이라 따로 둔다.

- 기준은 PC 판과 같아야 한다. PC 판을 고치면 여기도 같이 복사하고 SOURCE.sha256 을 다시 만든다.
- 클라우드에서 `CRUISE_DIR`(저장소 위치)·`CRUISE_ASSET_LEDGER`(소재 장부)·`CRUISE_PLAN_LEDGER`(기획 장부)를 넣어 부른다.
- 눈 검사 서명(sign.py)은 사람이 보는 단계라 여기 없다.
- 저장소 사본은 CRUISE_DIR 이 없으면 이 저장소(kit/videogate/full 의 세 단계 위)를 쓴다 — PC 경로를 빼려고 이 한 줄만 원본과 다름
