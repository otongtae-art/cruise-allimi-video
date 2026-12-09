# 글꼴과 라이선스

글꼴 파일은 크기 때문에 저장소에 넣지 않습니다. `/kit/fonts/`는 gitignore에 있습니다. 클라우드는 실행할 때 공식 배포처에서 받습니다(.github/workflows/cruise-video.yml). 영상에는 쓰인 글자만 잘라 넣습니다(kit.mjs, fontTools.subset).

| 파일(kit/fonts/) | 글꼴 | 받은 곳 | 라이선스 | 쓰는 곳 |
|---|---|---|---|---|
| NotoSansKR-VF.ttf | Noto Sans KR | google/fonts (ofl/notosanskr) | SIL OFL 1.1 | 본문·자막(기본) |
| PretendardVariable.ttf | Pretendard 1.3.9 | GitHub orioncactus/pretendard 릴리스 | SIL OFL 1.1 (licenses/Pretendard-LICENSE.txt) | 본문 비교안 (`video.body_font: "pretendard"`) |
| BlackHanSans-Regular.ttf | Black Han Sans | google/fonts (ofl/blackhansans) | SIL OFL 1.1 | **v3 제목·훅 숫자(대표 선택 2026-12-09)** |
| GmarketSansTTFBold.ttf | G마켓 산스 Bold | corp.gmarket.com/fonts | SIL OFL 1.1, 글꼴 파일 안의 라이선스 원문(licenses/GmarketSans-LICENSE.txt) | 비교안 (`video.font: "gmarket"`) |
| Cafe24Ssurround-v2.0.ttf | 카페24 써라운드 v2.0 | fonts.cafe24.com (img.cafe24.com 배포 파일) | SIL OFL 1.1. 사용범위 안내에서 영상·유튜브·임베딩 모두 '가능'(licenses/Cafe24Ssurround-License.pdf) | 비교안 (`video.font: "ssurround"`) |
| DoHyeon-Regular.ttf, Jua-Regular.ttf | 도현·주아 | google/fonts | SIL OFL 1.1 | 첫 비교안(쓰지 않음) |

- 공통 조건은 글꼴 파일 자체를 팔지 않는 것입니다. 영상에 넣는 것과 상업적으로 쓰는 것은 모두 허용됩니다.
- 카페24 써라운드는 쓴 화면을 카페24가 홍보에 쓸 수 있습니다. 원하지 않으면 카페24에 요청하면 됩니다.
- 여기어때 잘난체는 넣지 않았습니다(2026-12-09). 공식 배포 페이지(goodchoice.kr/font)가 자동 접근을 막아서 공식 파일과 원문 라이선스를 확인하지 못했습니다. 제3자 미러에서 받은 파일은 쓰지 않습니다.
