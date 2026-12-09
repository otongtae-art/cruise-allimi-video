// 영문 이름 → 화면용 한국어 이름. 항구 이름은 kit/geo.mjs 의 PORTS 와 같은 글자를 쓴다(지도에 찍히게).
// 사전에 없는 이름은 영문 그대로 두고 missing 목록에 올려 사람이 보탠다.
export const PORT_KO = {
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
  'juneau': '주노', 'ketchikan': '케치칸', 'skagway': '스캐그웨이', 'seattle': '시애틀', 'vancouver': '밴쿠버', 'anchorage': '앵커리지', 'seward': '수어드', 'whittier': '위티어',
  'sydney': '시드니', 'barcelona': '바르셀로나', 'civitavecchia': '로마(치비타베키아)', 'civitavecchia (rome)': '로마(치비타베키아)', 'marseille': '마르세유', 'savona': '사보나', 'genoa': '제노바',
  'san francisco': '샌프란시스코', 'los angeles': '로스앤젤레스', 'honolulu': '호놀룰루', 'at sea': '바다 위',
};

export const SHIP_KO = {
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
  'crystal symphony': '크리스털 심포니', 'crystal serenity': '크리스털 세레니티', 'explora i': '익스플로라 I', 'explora ii': '익스플로라 II',
};

export const LINE_KO = {
  'msc': 'MSC', 'royal caribbean': '로얄캐리비안', 'princess': '프린세스', 'costa': '코스타', 'celebrity': '셀러브리티', 'norwegian': '노르웨이지안',
  'silversea': '실버시', 'holland america': '홀랜드 아메리카', 'cunard': '큐나드', 'regent': '리젠트 세븐 시즈', 'seabourn': '시본', 'azamara': '아자마라',
  'viking': '바이킹', 'ponant': '포낭', 'oceania': '오셔니아', 'resorts world': '리조트 월드', 'star cruises': '스타크루즈', 'crystal': '크리스털', 'explora': '익스플로라', 'disney': '디즈니',
};

export const missing = { port: new Set(), ship: new Set() };

export function portKo(en) {
  const base = String(en).replace(/,\s*[^,]*$/, '').trim(); // "Busan, South Korea" → "Busan"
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
