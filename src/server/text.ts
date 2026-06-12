import type { Language } from '../shared/types.js';

const cyrillicUzbekMap: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ғ: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  қ: 'q',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ў: 'o',
  ф: 'f',
  х: 'x',
  ҳ: 'h',
  ц: 's',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya'
};

export function cleanText(value: unknown): string {
  return String(value ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\s+\n/g, '\n')
    .trim();
}

export function normalizeSearchText(value: string): string {
  const lower = cleanText(value).toLowerCase();
  let transliterated = '';
  for (const char of lower) {
    transliterated += cyrillicUzbekMap[char] ?? char;
  }
  return `${lower} ${transliterated}`
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(value: string): string[] {
  const tokens = normalizeSearchText(value)
    .split(' ')
    .filter((token) => token.length >= 2);
  return Array.from(new Set(tokens));
}

export function parseInteger(value: string): number {
  const clean = cleanText(value);
  if (!clean || clean === '-' || clean === '–') return 0;
  const digits = clean.replace(/[^\d-]/g, '');
  return digits ? Number.parseInt(digits, 10) : 0;
}

export function parseUzs(value: string): number {
  return parseInteger(value);
}

export function formatUzs(value: number, language: Language): string {
  const formatted = new Intl.NumberFormat(language === 'ru' ? 'ru-RU' : 'uz-UZ').format(value);
  if (language === 'ru') return `${formatted} сум`;
  if (language === 'en') return `${formatted} UZS`;
  return `${formatted} so'm`;
}

export function inferLanguage(input: string): Language {
  const text = input.toLowerCase();
  if (/[а-яё]/i.test(text) && /(что|цена|золото|банк|купить|продать|остат|правил|порядок)/i.test(text)) {
    return 'ru';
  }
  if (/(what|price|gold|bank|buy|sell|balance|policy|rule|where|available)/i.test(text)) {
    return 'en';
  }
  return 'uz';
}

export function expandQuery(query: string): string {
  const normalized = normalizeSearchText(query);
  const expansions: string[] = [query, normalized];

  if (/(price|narx|цена|стоим|buyback|qaytar|sotib|прод|выкуп|купит)/i.test(query)) {
    expansions.push('narx sotish qaytarib sotib olish ogirligi gramm yombi quyma price sale buyback');
  }
  if (/(office|branch|where|manzil|shoxob|filial|банк|адрес|офис|купить|sotuv)/i.test(query)) {
    expansions.push('bank shoxobcha manzil telefon sotish qaytarib sotib olish filial office address phone');
  }
  if (/(balance|stock|available|qoldiq|остат|налич|сколько|how many)/i.test(query)) {
    expansions.push('qoldiq quymalar soni bank viloyat gramm mavjud balance available stock');
  }
  if (/(policy|rule|regulation|nizom|qaror|закон|правил|порядок|норм|412|3698)/i.test(query)) {
    expansions.push('nizom qaror tartib qoida qimmatbaho metallar oltin quymalar yombilar sotish qaytarib sotib olish');
  }

  return expansions.join(' ');
}

export function excerpt(text: string, maxLength = 420): string {
  const value = cleanText(text);
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1).trim()}...`;
}

export function compactRows(rows: string[][], maxRows: number): string {
  return rows
    .slice(0, maxRows)
    .map((row) => row.map(cleanText).filter(Boolean).join(' | '))
    .filter(Boolean)
    .join('\n');
}
