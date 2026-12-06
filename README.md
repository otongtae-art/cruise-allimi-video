# 크루즈알리미 영상

크루즈 공식 자료(선사 발표·항만 공지)를 정리해 릴스·쇼츠 영상과 정리 카드를 만드는 코드입니다.

- `data/` 편마다 정보 파일(값마다 공식 출처·확인일)
- `kit/` 정보 파일 하나 → 영상(HyperFrames) + 카드 + 표지. `node kit/make.mjs data/<파일>.json <에피소드>`
- `cloud/` GitHub Actions 자동 제작(점검 `due.mjs`, 새는 것 검사 `leakcheck.mjs`, 목소리 견본 잠금 `seal-voice.mjs`), 설계는 `cloud/클라우드_이전_설계.md`
- 자료화면은 Pexels 영상(색 보정본, 저장소 밖 릴리스), 효과음은 earshot 으로 코드 합성(`kit/sfx/SOURCES.md`), 배경 음악은 코드 합성

이 저장소에는 비밀값·목소리 원본·사람 정보를 넣지 않습니다. 목소리 견본은 암호로 잠근 파일만 릴리스에 둡니다.
도구 위치는 환경변수나 저장소 밖 `local-paths.json` 으로 줍니다(`kit/paths.mjs`).
