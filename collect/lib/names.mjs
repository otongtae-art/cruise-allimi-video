// 영문 이름 → 화면용 한국어 이름. 항구 이름은 kit/geo.mjs 의 PORTS 와 같은 글자를 쓴다(지도에 찍히게).
// 사전에 없는 이름은 영문 그대로 두고 missing 목록에 올려 사람이 보탠다.
export const PORT_KO = {
  // 2026-12-09 전 세계 후보(Princess·Carnival): 호주·뉴질랜드·남태평양
  'newcastle': '뉴캐슬', 'melbourne': '멜버른', 'adelaide': '애들레이드', 'albany': '올버니', 'margaret river (busselton)': '마거릿리버(버셀턴)', 'perth (fremantle)': '퍼스(프리맨틀)', 'broome': '브룸', 'darwin': '다윈', 'cairns': '케언스', 'brisbane': '브리즈번', 'airlie beach': '에어리비치', 'townsville': '타운즈빌', 'port douglas': '포트더글러스', 'alotau (milne bay)': '알로타우', 'kangaroo island': '캥거루섬', 'hobart': '호바트', 'port arthur': '포트아서', 'eden': '이든',
  'auckland': '오클랜드', 'bay of islands': '베이오브아일랜즈', 'tauranga': '타우랑가', 'picton': '픽턴', 'christchurch (lyttelton)': '크라이스트처치(리틀턴)', 'dunedin (port chalmers)': '더니든(포트차머스)', 'napier': '네이피어', 'wellington': '웰링턴',
  'suva': '수바', 'dravuni island': '드라부니섬', 'apia': '아피아', 'tahiti (papeete)': '타히티(파페에테)', 'moorea': '모레아', 'noumea': '누메아', 'lifou': '리푸', 'mystery island': '미스터리섬', 'lautoka': '라우토카',
  // 지중해·대서양 섬
  'trieste (for venice)': '트리에스테(베네치아)', 'zadar': '자다르', 'bar': '바르', 'kotor': '코토르', 'ibiza': '이비사', 'corsica (ajaccio)': '아작시오(코르시카)', 'ajaccio': '아작시오(코르시카)', 'santa margherita': '산타마르게리타', 'la spezia (for florence/pisa)': '라스페치아(피렌체·피사)', 'crete (chania)': '하니아(크레타)', 'souda (chania)': '하니아(크레타)', 'crete (heraklion)': '이라클리오(크레타)', 'athens (piraeus)': '피레우스(아테네)', 'santorini': '산토리니', 'corfu': '코르푸', 'sicily (messina)': '메시나(시칠리아)', 'salerno': '살레르노(아말피)', 'salerno (amalfi/pompeii)': '살레르노(아말피)',
  'mallorca (palma)': '팔마(마요르카)', 'palma de mallorca': '팔마(마요르카)', 'livorno (for florence/pisa)': '리보르노(피렌체·피사)', 'livorno (florence & pisa)': '리보르노(피렌체·피사)', 'sardinia (alghero)': '알게로(사르데냐)', 'valletta': '발레타(몰타)', 'dubrovnik': '두브로브니크', 'split': '스플리트', 'rhodes': '로도스', 'sicily (palermo)': '팔레르모(시칠리아)', 'palermo': '팔레르모(시칠리아)', 'taranto': '타란토', 'bari': '바리', 'istanbul': '이스탄불', 'gibraltar': '지브롤터', 'alicante': '알리칸테', 'tangier': '탕헤르', 'casablanca': '카사블랑카', 'toulon/provence (la seyne)': '툴롱(프로방스)', 'seville (cadiz)': '카디스(세비야)', 'cádiz (seville)': '카디스(세비야)',
  'santa cruz de tenerife': '테네리페', 'gran canaria (las palmas)': '라스팔마스(그란카나리아)', 'lanzarote (arrecife)': '아레시페(란사로테)', 'madeira (funchal)': '푼샬(마데이라)', 'funchal': '푼샬(마데이라)', 'azores islands (ponta delgada)': '폰타델가다(아조레스)', 'ponta delgada': '폰타델가다(아조레스)',
  // 서유럽·북유럽·영국
  'la coruna': '라코루냐', 'bilbao': '빌바오', 'vigo': '비고', 'le verdon (for bordeaux)': '르베르동(보르도)', 'le verdon (bordeaux)': '르베르동(보르도)', 'cherbourg': '셰르부르', 'guernsey (st. peter port)': '건지섬', 'st. peter port': '건지섬', 'amsterdam': '암스테르담', 'rotterdam': '로테르담', 'hamburg': '함부르크', 'kiel (hamburg)': '킬(함부르크)', 'warnemunde (for berlin)': '바르네뮌데(베를린)',
  'alesund': '올레순', 'trondheim': '트론헤임', 'tromso': '트롬쇠', 'alta': '알타', 'molde': '몰데', 'haugesund': '하우게순', 'skjolden/sognefjord': '셸덴(송네피오르)', 'oslo': '오슬로', 'kristiansand': '크리스티안산', 'skagen': '스카겐', 'aarhus': '오르후스', 'gothenburg': '예테보리', 'visby': '비스뷔', 'tallinn': '탈린', 'helsinki': '헬싱키', 'stockholm': '스톡홀름', 'nynäshamn (stockholm)': '뉘네스함(스톡홀름)',
  'cornwall (falmouth)': '팰머스(콘월)', 'falmouth': '팰머스(콘월)', 'cork': '코크', 'cobh (cork)': '코브(코크)', 'ringaskiddy (cork)': '링애스키디(코크)', 'dublin (dun laoghaire)': '더블린', 'dun laoghaire (dublin)': '더블린', 'belfast': '벨파스트', 'liverpool': '리버풀', 'holyhead': '홀리헤드', 'glasgow (greenock)': '글래스고(그리녹)', 'greenock (glasgow)': '글래스고(그리녹)', 'invergordon': '인버고든', 'edinburgh (south queensferry)': '에든버러', 'orkney islands (kirkwall)': '커크월(오크니)', 'shetland islands (scotland)': '셰틀랜드',
  // 아메리카
  'ft. lauderdale': '포트로더데일', 'antigua': '앤티가', 'st. lucia': '세인트루시아', 'barbados': '바베이도스', 'martinique': '마르티니크', 'dominica': '도미니카', 'grenada': '그레나다', 'belize city': '벨리즈', 'st. kitts': '세인트키츠', 'guadeloupe': '과들루프', 'st. croix': '세인트크로이', 'santa marta': '산타마르타', 'puntarenas': '푼타레나스', 'acapulco': '아카풀코', 'la paz': '라파스', 'san diego': '샌디에이고', 'portland': '포틀랜드', 'charlottetown': '샬럿타운', "st. john's": '세인트존스', 'prince rupert': '프린스루퍼트', 'icy strait point': '아이시스트레이트포인트', 'sitka': '싯카',
  'buenos aires': '부에노스아이레스', 'montevideo': '몬테비데오', 'rio de janeiro': '리우데자네이루', 'fortaleza': '포르탈레자', 'puerto madryn': '푸에르토마드린', 'falkland islands (stanley)': '스탠리(포클랜드)', 'ushuaia (tierra del fuego)': '우수아이아', 'punta arenas': '푼타아레나스', 'puerto montt': '푸에르토몬트', 'san antonio (for santiago)': '산안토니오(산티아고)',
  // 아시아
  'taipei (keelung)': '지룽(타이베이)', 'da nang/hue (chan may)': '다낭(찬메이)', 'cam ranh (nha trang)': '나트랑(깜라인)', 'halong bay/hanoi (cai lan)': '하롱베이(까이란)', 'ko samui': '코사무이', 'sihanoukville': '시아누크빌', 'tokushima': '도쿠시마',
  // 항구가 아닌 것(지나가는 바다길·행사) → 바다 위
  'willis island': '바다 위', 'cross international date line': '바다 위', 'total solar eclipse 2027': '바다 위', 'ship meetups': '바다 위', 'crossing the equator': '바다 위', 'panama canal transit': '바다 위', 'beagle channel fjords & glacier alley': '바다 위', 'cruise endicott arm fjord': '바다 위',
  // Carnival(2026-12-09): 카리브·멕시코·미국 출발 항구
  'miami': '마이애미', 'port canaveral': '포트커내버럴(올랜도)', 'port canaveral (orlando)': '포트커내버럴(올랜도)', 'galveston': '갤버스턴', 'tampa': '탬파', 'norfolk': '노퍽', 'manhattan': '뉴욕', 'new york': '뉴욕', 'mobile': '모빌', 'long beach': '롱비치(LA)', 'long beach (los angeles)': '롱비치(LA)', 'new orleans': '뉴올리언스', 'baltimore': '볼티모어', 'jacksonville': '잭슨빌', 'fort lauderdale': '포트로더데일', 'san juan': '산후안',
  'celebration key': '셀러브레이션 키', 'relaxaway': '릴랙스어웨이(하프문 케이)', 'half moon cay': '하프문 케이', 'nassau': '나소', 'cozumel': '코수멜', 'amber cove': '앰버 코브', 'isla tropicale': '이슬라 트로피칼레', 'bermuda': '버뮤다', 'st. thomas': '세인트토머스', 'grand turk': '그랜드터크', 'grand cayman': '그랜드케이맨', 'aruba': '아루바', 'ensenada': '엔세나다', 'belize': '벨리즈', 'montego bay': '몬테고베이', 'curaçao': '퀴라소', 'curacao': '퀴라소', 'bimini': '비미니', 'cabo san lucas': '카보산루카스', 'st. maarten': '신트마르턴', 'bonaire': '보네르', 'cartagena': '카르타헤나', 'limón': '리몬', 'colón': '콜론(파나마 운하)', 'colón (panama canal)': '콜론(파나마 운하)', 'catalina island': '카탈리나섬', 'key west': '키웨스트', 'progreso': '프로그레소', 'ocho rios': '오초리오스', 'costa maya': '코스타마야', 'roatan': '로아탄', 'mahogany bay': '로아탄', 'puerto vallarta': '푸에르토바야르타', 'mazatlan': '마사틀란', 'mazatlán': '마사틀란', 'princess cays': '프린세스 케이스', 'half moon cay™': '하프문 케이',
  'halifax': '핼리팩스', 'saint john': '세인트존', 'victoria': '빅토리아', 'kahului': '카훌루이(마우이)', 'hilo': '힐로', 'honolulu': '호놀룰루', 'kona': '코나', 'nawiliwili': '나윌리윌리(카우아이)',
  'dover': '도버(런던)', 'dover (london)': '도버(런던)', 'southampton': '사우샘프턴', 'le havre': '르아브르(파리)', 'le havre (paris)': '르아브르(파리)', 'zeebrugge': '제브뤼허(브뤼셀)', 'zeebrugge (brussels)': '제브뤼허(브뤼셀)', 'warnemünde': '바르네뮌데(베를린)', 'warnemünde (berlin)': '바르네뮌데(베를린)', 'copenhagen': '코펜하겐', 'lisbon': '리스본', 'la coruña': '라코루냐', 'leixões': '레이숑이스(포르투)', 'leixões (porto)': '레이숑이스(포르투)', 'málaga': '말라가', 'malaga': '말라가',
  'naples': '나폴리', 'naples (amalfi/pompeii)': '나폴리', 'mykonos': '미코노스', 'kusadasi': '쿠사다시(에페소스)', 'kusadasi (ephesus)': '쿠사다시(에페소스)', 'piraeus': '피레우스(아테네)', 'piraeus (athens)': '피레우스(아테네)', 'la goulette': '라굴레트(튀니스)', 'la goulette (tunis)': '라굴레트(튀니스)', 'malta': '몰타', 'katakolon': '카타콜론(올림피아)', 'katakolon (olympia)': '카타콜론(올림피아)',
  'busan': '부산', 'incheon': '인천', 'cheju': '제주', 'jeju': '제주', 'jeju island': '제주', 'sokcho': '속초', 'yeosu': '여수', 'pohang': '포항',
  'fukuoka': '후쿠오카', 'hakata': '후쿠오카', 'nagasaki': '나가사키', 'sasebo': '사세보', 'kagoshima': '가고시마',
  'osaka': '오사카', 'kobe': '고베', 'kobe/osaka': '고베', 'tokyo': '도쿄', 'yokohama': '요코하마', 'yokohama (tokyo)': '요코하마', 'shimizu': '시미즈',
  'naha': '나하', 'okinawa': '나하', 'ishigaki': '이시가키', 'miyakojima': '미야코지마', 'hirara': '미야코지마',
  'shanghai': '상하이', 'tianjin': '톈진', 'qingdao': '칭다오', 'keelung': '지룽', 'keelung (taipei)': '지룽', 'hong kong': '홍콩',
  'vladivostok': '블라디보스토크', 'hakodate': '하코다테', 'otaru': '오타루', 'sakaiminato': '사카이미나토', 'kanazawa': '가나자와',
  'hiroshima': '히로시마', 'beppu': '벳푸', 'kochi': '고치', 'kumamoto': '구마모토', 'yatsushiro': '구마모토',
  'anchorage (whittier)': '휘티어', 'anchorage (seward)': '수어드', 'whittier': '휘티어', 'seward': '수어드', 'ketchikan': '케치칸', 'juneau': '주노', 'skagway': '스캐그웨이', 'vancouver': '밴쿠버', 'seattle': '시애틀',
  'wakayama': '와카야마', 'miyazaki': '미야자키', 'toyama': '도야마', 'hitachinaka': '히타치나카', 'kumano': '구마노', 'tsuruga': '쓰루가', 'omaezaki': '오마에자키',
  'aburatsu': '아부라쓰', 'maizuru': '마이즈루', 'aomori': '아오모리', 'akita': '아키타', 'niigata': '니가타', 'sakata': '사카타',
  'muroran': '무로란', 'kushiro': '구시로', 'miyako': '미야코', 'hamada': '하마다', 'shimonoseki': '시모노세키', 'kitakyushu': '기타큐슈',
  'nagoya': '나고야', 'yokkaichi': '욧카이치', 'toba': '도바', 'uwajima': '우와지마', 'matsuyama': '마쓰야마', 'takamatsu': '다카마쓰',
  'hualien': '화롄', 'kaohsiung': '가오슝', 'xiamen': '샤먼', 'dalian': '다롄', 'manila': '마닐라', 'singapore': '싱가포르',
  'ho chi minh city': '호찌민', 'phu my': '호찌민(푸미)', 'da nang': '다낭', 'chan may': '다낭(짠메이)', 'ha long bay': '하롱베이', 'halong bay': '하롱베이',
  'bangkok': '방콕', 'laem chabang': '방콕(람차방)', 'phuket': '푸껫', 'penang': '페낭', 'kuala lumpur': '쿠알라룸푸르', 'port klang': '쿠알라룸푸르(포트클랑)',
  'langkawi': '랑카위', 'kota kinabalu': '코타키나발루', 'bali': '발리', 'benoa': '발리', 'petropavlovsk-kamchatsky': '페트로파블롭스크',
  'juneau': '주노', 'ketchikan': '케치칸', 'skagway': '스캐그웨이', 'seattle': '시애틀', 'vancouver': '밴쿠버', 'anchorage': '앵커리지', 'seward': '수어드', 'whittier': '휘티어',
  'sydney': '시드니', 'barcelona': '바르셀로나', 'civitavecchia': '로마(치비타베키아)', 'civitavecchia (rome)': '로마(치비타베키아)', 'marseille': '마르세유', 'savona': '사보나', 'genoa': '제노바',
  'san francisco': '샌프란시스코', 'los angeles': '로스앤젤레스', 'honolulu': '호놀룰루', 'at sea': '바다 위',
};

export const SHIP_KO = {
  // Carnival 선단(2026-12-09)
  'carnival conquest': '카니발 컨퀘스트', 'carnival sunrise': '카니발 선라이즈', 'carnival glory': '카니발 글로리', 'carnival paradise': '카니발 파라다이스', 'carnival radiance': '카니발 래디언스', 'carnival panorama': '카니발 파노라마', 'carnival freedom': '카니발 프리덤', 'carnival elation': '카니발 엘레이션', 'carnival firenze': '카니발 피렌체', 'carnival valor': '카니발 밸러', 'mardi gras': '마디 그라', 'carnival dream': '카니발 드림', 'carnival magic': '카니발 매직', 'carnival vista': '카니발 비스타', 'carnival breeze': '카니발 브리즈', 'carnival horizon': '카니발 호라이즌', 'carnival sunshine': '카니발 선샤인', 'carnival venezia': '카니발 베네치아', 'carnival miracle': '카니발 미러클', 'carnival liberty': '카니발 리버티', 'carnival celebration': '카니발 셀러브레이션', 'carnival spirit': '카니발 스피릿', 'carnival luminosa': '카니발 루미노사', 'carnival jubilee': '카니발 주빌리', 'carnival legend': '카니발 레전드', 'carnival festivale': '카니발 페스티발레', 'carnival pride': '카니발 프라이드', 'carnival encounter': '카니발 인카운터', 'carnival adventure': '카니발 어드벤처', 'carnival splendor': '카니발 스플렌더',
  'msc bellissima': 'MSC 벨리시마', 'msc splendida': 'MSC 스플렌디다', 'msc lirica': 'MSC 리리카',
  'spectrum of the seas': '스펙트럼 오브 더 시즈', 'ovation of the seas': '오베이션 오브 더 시즈', 'quantum of the seas': '퀀텀 오브 더 시즈',
  'anthem of the seas': '앤섬 오브 더 시즈', 'voyager of the seas': '보이저 오브 더 시즈', 'navigator of the seas': '네비게이터 오브 더 시즈',
  'legend of the seas': '레전드 오브 더 시즈', 'serenade of the seas': '세레나데 오브 더 시즈', 'radiance of the seas': '래디언스 오브 더 시즈',
  'discovery princess': '디스커버리 프린세스', 'royal princess': '로열 프린세스', 'regal princess': '리갈 프린세스', 'grand princess': '그랜드 프린세스', 'ruby princess': '루비 프린세스', 'emerald princess': '에메랄드 프린세스', 'enchanted princess': '인챈티드 프린세스', 'sky princess': '스카이 프린세스', 'island princess': '아일랜드 프린세스', 'star princess': '스타 프린세스', 'sun princess': '선 프린세스', 'caribbean princess': '캐리비안 프린세스',
  'diamond princess': '다이아몬드 프린세스', 'sapphire princess': '사파이어 프린세스', 'majestic princess': '마제스틱 프린세스', 'coral princess': '코럴 프린세스', 'crown princess': '크라운 프린세스',
  'costa serena': '코스타 세레나', 'costa deliziosa': '코스타 델리치오사', 'costa fortuna': '코스타 포르투나',
  'celebrity millennium': '셀러브리티 밀레니엄', 'celebrity solstice': '셀러브리티 솔스티스', 'celebrity edge': '셀러브리티 엣지',
  'norwegian spirit': '노르웨이지안 스피릿', 'norwegian jewel': '노르웨이지안 주얼', 'norwegian sun': '노르웨이지안 선',
  'silver muse': '실버 뮤즈', 'silver whisper': '실버 위스퍼', 'silver shadow': '실버 섀도', 'silver spirit': '실버 스피릿', 'silver nova': '실버 노바', 'silver dawn': '실버 던',
  'star navigator': '스타 내비게이터', 'resorts world one': '리조트 월드 원', 'genting dream': '겐팅 드림',
  'westerdam': '웨스터담', 'noordam': '누르담', 'zaandam': '잔담', 'queen elizabeth': '퀸 엘리자베스', 'queen mary 2': '퀸 메리 2',
  'seven seas explorer': '세븐 시즈 익스플로러', 'seven seas voyager': '세븐 시즈 보이저', 'seabourn encore': '시본 앙코르', 'seabourn ovation': '시본 오베이션',
  'azamara pursuit': '아자마라 퍼슈트', 'azamara quest': '아자마라 퀘스트', 'viking orion': '바이킹 오리온', 'viking venus': '바이킹 비너스', 'viking yi dun': '바이킹 이둔',
  'le lyrial': '르 리리알', 'le soleal': '르 솔레알', 'insignia': '인시그니아', 'nautica': '노티카', 'regatta': '레가타', 'riviera': '리비에라',
  'mein schiff 5': '마인 쉬프 5', 'aidastella': '아이다스텔라', 'disney adventure': '디즈니 어드벤처', 'ms amera': '아메라', 'amera': '아메라',
  'panstar miracle': '팬스타 미라클', 'mitsui ocean fuji': '미쓰이 오션 후지', 'asuka ii': '아스카 II', 'asuka iii': '아스카 III', 'nippon maru': '닛폰마루',
  'oceania nautica': '오셔니아 노티카', 'oceania riviera': '오셔니아 리비에라', 'silver moon': '실버 문', 'star seeker': '스타 시커', 'mein schiff 6': '마인 쉬프 6',
  'norwegian jade': '노르웨이지안 제이드', 'europa 2': '오이로파 2', 'explora iii': '익스플로라 III',
  // 12-19 대장 "같은 배가 영문/한글로 따로": 일정 목록에 영문으로만 나오던 배
  'freedom of the seas': '프리덤 오브 더 시즈', 'oasis of the seas': '오아시스 오브 더 시즈', 'utopia of the seas': '유토피아 오브 더 시즈', 'harmony of the seas': '하모니 오브 더 시즈',
  'wonder of the seas': '원더 오브 더 시즈', 'grandeur of the seas': '그랜저 오브 더 시즈', 'icon of the seas': '아이콘 오브 더 시즈', 'enchantment of the seas': '인챈트먼트 오브 더 시즈',
  'odyssey of the seas': '오디세이 오브 더 시즈', 'independence of the seas': '인디펜던스 오브 더 시즈', 'vision of the seas': '비전 오브 더 시즈', 'explorer of the seas': '익스플로러 오브 더 시즈',
  'rhapsody of the seas': '랩소디 오브 더 시즈', 'adventure of the seas': '어드벤처 오브 더 시즈', 'allure of the seas': '얼루어 오브 더 시즈', 'brilliance of the seas': '브릴리언스 오브 더 시즈',
  'mariner of the seas': '마리너 오브 더 시즈', 'liberty of the seas': '리버티 오브 더 시즈', 'jewel of the seas': '주얼 오브 더 시즈', 'star of the seas': '스타 오브 더 시즈',
  'symphony of the seas': '심포니 오브 더 시즈', 'hero of the seas': '히어로 오브 더 시즈',
  'celebrity beyond': '셀러브리티 비욘드', 'celebrity infinity': '셀러브리티 인피니티', 'celebrity reflection': '셀러브리티 리플렉션', 'celebrity ascent': '셀러브리티 어센트',
  'celebrity xcel': '셀러브리티 엑셀', 'celebrity eclipse': '셀러브리티 이클립스', 'celebrity constellation': '셀러브리티 컨스텔레이션', 'celebrity silhouette': '셀러브리티 실루엣',
  'celebrity equinox': '셀러브리티 이퀴녹스', 'celebrity summit': '셀러브리티 서밋', 'celebrity apex': '셀러브리티 에이펙스', 'celebrity flora': '셀러브리티 플로라',
  'celebrity compass': '셀러브리티 컴퍼스', 'celebrity seeker': '셀러브리티 시커', 'celebrity wanderer': '셀러브리티 원더러', 'celebrity roamer': '셀러브리티 로머',
  'celebrity boundless': '셀러브리티 바운들리스', 'celebrity xcite': '셀러브리티 엑사이트',
  'star voyager': '스타 보이저', 'adora flora city': '아도라 플로라 시티', 'adora magic city': '아도라 매직 시티', 'mediterranea': '아도라 메디테라니아',
  'mitsui ocean sakura': '미쓰이 오션 사쿠라', 'paul gauguin': '폴 고갱', 'century legend': '센추리 레전드', 'le jacques cartier': '르 자크 카르티에',
  'silver cloud': '실버 클라우드', 'volendam': '볼렌담', 'msc orchestra': 'MSC 오케스트라', 'msc grandiosa': 'MSC 그란디오사', 'msc euribia': 'MSC 에우리비아',
  'crystal symphony': '크리스털 심포니', 'crystal serenity': '크리스털 세레니티', 'explora i': '익스플로라 I', 'explora ii': '익스플로라 II',
};

export const LINE_KO = {
  'msc': 'MSC', 'royal caribbean': '로얄캐리비안', 'princess': '프린세스', 'costa': '코스타', 'celebrity': '셀러브리티', 'norwegian': '노르웨이지안',
  'silversea': '실버시', 'holland america': '홀랜드 아메리카', 'cunard': '큐나드', 'regent': '리젠트 세븐 시즈', 'seabourn': '시본', 'azamara': '아자마라',
  'viking': '바이킹', 'ponant': '포낭', 'oceania': '오셔니아', 'resorts world': '리조트 월드', 'star cruises': '스타크루즈', 'crystal': '크리스털', 'explora': '익스플로라', 'disney': '디즈니',
};

export const missing = { port: new Set(), ship: new Set() };

// 이름이 같아 헷갈리는 항구(나라가 다름)와 쉼표가 괄호 안에 든 이름은 통째로 먼저 본다(2026-12-10)
const PORT_FULL = {
  'sydney, ns': '시드니(캐나다 노바스코샤)',
  'falmouth, jamaica': '팰머스(자메이카)',
  'portland, england': '포틀랜드(영국)',
  'salerno, italy (for amalfi coast, capri & pompeii)': '살레르노(아말피)',
};
export function portKo(en) {
  const full = String(en).replace(/[™®]/g, '').trim().toLowerCase();
  if (PORT_FULL[full]) return PORT_FULL[full];
  const base = String(en).replace(/[™®]/g, '').replace(/,\s*[^,]*$/, '').trim(); // "Busan, South Korea" → "Busan"
  const k = base.toLowerCase();
  if (PORT_KO[k]) return PORT_KO[k];
  const k2 = k.replace(/\s*\(.*\)$/, '');
  if (PORT_KO[k2]) return PORT_KO[k2];
  missing.port.add(base); return base;
}
export function shipKo(en) {
  const k = String(en).trim().toLowerCase();
  if (SHIP_KO[k]) return SHIP_KO[k];
  missing.ship.add(String(en).trim()); return String(en).trim();
}
/** 배 이름·링크로 선사 추정(규칙). 모르면 null */
export function lineOf(shipEn, officialUrl = '') {
  const s = String(shipEn).toLowerCase(); const u = String(officialUrl).toLowerCase();
  if (s.startsWith('msc ') || u.includes('msccruises')) return 'MSC';
  if (s.endsWith(' of the seas') || u.includes('royalcaribbean')) return '로얄캐리비안';
  if (s.endsWith(' princess') || u.includes('princess.com')) return '프린세스';
  if (s.startsWith('costa ') || u.includes('costa')) return '코스타';
  if (s.startsWith('celebrity ') || u.includes('celebritycruises')) return '셀러브리티';
  if (s.startsWith('norwegian ') || u.includes('ncl.com')) return '노르웨이지안';
  if (s.startsWith('silver ') || u.includes('silversea')) return '실버시';
  if (s.startsWith('seabourn ')) return '시본';
  if (s.startsWith('seven seas ')) return '리젠트 세븐 시즈';
  if (s.startsWith('azamara ')) return '아자마라';
  if (s.startsWith('viking ')) return '바이킹';
  if (s.startsWith('queen ')) return '큐나드';
  if (s.startsWith('star ') || s.startsWith('resorts world') || s.startsWith('genting')) return '리조트 월드';
  if (/dam$/.test(s) || u.includes('hollandamerica')) return '홀랜드 아메리카';
  if (u.includes('oceaniacruises')) return '오셔니아';
  if (u.includes('ponant')) return '포낭';
  return null;
}
export const KOREA_PORTS = new Set(['부산', '인천', '제주', '속초', '여수', '포항']);
