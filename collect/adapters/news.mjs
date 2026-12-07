// 뉴스 RSS — 제목·링크·날짜만 가져온다(본문은 저작권 때문에 옮기지 않음). 새 배·새 항로·한국 기항 소식 찾기용.
// 구글 뉴스 RSS 는 robots.txt 가 /rss 를 막아서 쓰지 않는다(2026-12-07 확인).
import { get } from '../lib/http.mjs';
import { decode } from '../lib/html.mjs';

export const FEEDS = [
  { id: 'traveltimes', name: '여행신문 전체기사', url: 'https://www.traveltimes.co.kr/rss/allArticle.xml', lang: 'ko' },
  { id: 'cruiseindustrynews', name: 'Cruise Industry News', url: 'https://cruiseindustrynews.com/feed/', lang: 'en' },
  { id: 'seatrade', name: 'Seatrade Cruise News', url: 'https://www.seatrade-cruise.com/rss.xml', lang: 'en' },
  { id: 'cruisehive', name: 'Cruise Hive', url: 'https://www.cruisehive.com/feed', lang: 'en' },
];
// 한국 사람과 관련 있는 소식만 남긴다
const KO_KEEP = /크루즈/;
const EN_KEEP = /\b(korea|korean|busan|incheon|jeju|cheju|sokcho|japan|tokyo|yokohama|osaka|kobe|fukuoka|okinawa|taiwan|keelung|shanghai|hong kong|singapore|asia|homeport|maiden|new ship|debut|inaugural|deploy|2027 season|2028 season)\b/i;
const TOPIC = [
  ['새 배', /maiden|debut|new ship|float out|delivery|신조|새 배|취항|처녀항해/i],
  ['새 항로·배치', /deploy|homeport|itinerar|season|new route|모항|항로|배치|일정 발표|전세선/i],
  ['한국 기항', /korea|busan|incheon|jeju|cheju|sokcho|부산|인천|제주|속초/i],
  ['특가·요금', /deal|sale|price|fare|특가|할인|요금/i],
];

function items(xml) {
  const out = [];
  for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/g)) {
    const it = m[0];
    const pick = (tag) => decode(((it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1] || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').trim());
    out.push({ title: pick('title'), link: pick('link'), date: pick('pubDate') || pick('dc:date') });
  }
  return out;
}

export async function run({ rawDir }) {
  const news = []; const errors = [];
  for (const f of FEEDS) {
    try {
      const r = await get(f.url, { rawDir, accept: 'application/rss+xml,application/xml,text/xml,*/*' });
      for (const it of items(r.text)) {
        if (!it.title || !/^https:\/\//.test(it.link)) continue;
        if (!(f.lang === 'ko' ? KO_KEEP : EN_KEEP).test(it.title)) continue;
        const d = it.date ? new Date(it.date) : null;
        news.push({
          id: 'news-' + Buffer.from(it.link).toString('base64url').slice(-24),
          feed: f.id, feed_name: f.name, title: it.title, url: it.link,
          published: d && !isNaN(d) ? d.toISOString().slice(0, 10) : null,
          topics: TOPIC.filter(([, re]) => re.test(it.title)).map(([k]) => k),
          fetched_at: r.fetched_at,
        });
      }
    } catch (e) { errors.push(`${f.id}: ${e.message}`); }
  }
  return { news, errors };
}
