// HTML → 글자 도우미 (외부 패키지 없이)
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', copy: '©' };

export function decode(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);
}

export function text(html) {
  return decode(String(html)
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\r\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

export const oneLine = (s) => text(s).replace(/\s+/g, ' ').trim();

/** class 이름으로 블록 잘라 내기(중첩 div 를 세어 닫는 태그까지) */
export function blocks(html, className, tag = 'div') {
  const out = [];
  const open = new RegExp(`<${tag}[^>]*class=['"]?[^'">]*\\b${className}\\b[^>]*>`, 'gi');
  let m;
  while ((m = open.exec(html))) {
    let depth = 1; let i = m.index + m[0].length;
    const re = new RegExp(`<${tag}\\b|</${tag}>`, 'gi'); re.lastIndex = i;
    let t;
    while (depth > 0 && (t = re.exec(html))) { depth += t[0].startsWith('</') ? -1 : 1; i = re.lastIndex; }
    out.push(html.slice(m.index, i));
    open.lastIndex = i;
  }
  return out;
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export const pad = (n) => String(n).padStart(2, '0');
/** "26 Jan 2027" / "Tue 26 Jan 2027" → "2027-01-26" */
export function enDate(s) {
  const m = String(s).match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${pad(MON[m[2].toLowerCase()])}-${pad(m[1])}`;
}
/** 돈 글자 "$1,468" → {amount:1468,currency:'USD'} */
export function money(s) {
  const m = String(s).match(/([$€£₩])\s?([\d,]+(?:\.\d+)?)/);
  if (!m) return null;
  return { amount: Number(m[2].replace(/,/g, '')), currency: { $: 'USD', '€': 'EUR', '£': 'GBP', '₩': 'KRW' }[m[1]] };
}
export const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜
