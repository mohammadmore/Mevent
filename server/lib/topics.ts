import { normalizePersianText } from '../../src/db/persian.ts';

/** Splits text into comparable words: «#تئاتر_و_نمایش» and «تئاتر و نمایش» give the same result. */
export const toWords = (text: string | null | undefined): string[] =>
  normalizePersianText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Words that mean the same kind of outing. */
const TOPICS = Object.entries({
  cafe: 'کافه قهوه کافی پاتوق cafe',
  food: 'غذا رستوران شکم شکمگردی خوراک فودکورت آشپزی شام ناهار صبحانه restaurant',
  music: 'موسیقی کنسرت آواز ساز ارکستر گیتار سنتور',
  stage: 'تئاتر نمایش نمایشنامه تماشاخانه استندآپ theater',
  cinema: 'سینما فیلم اکران cinema movie',
  art: 'هنر هنرمند گالری نقاشی عکاسی مجسمه خوشنویسی نمایشگاه صنایع gallery',
  history: 'تاریخ موزه فرهنگ فرهنگسرا میراث کاخ مسجد باستان سنت museum',
  nature: 'طبیعت پارک بوستان کوه جنگل باغ پیاده پیاده‌روی پیادهراه ساحل دریا کمپ گردش',
  game: 'بازی گیم سرگرمی تفریح اتاق مافیا escape game',
  shopping: 'خرید بازار بازارچه پاساژ',
  sport: 'ورزش ورزشگاه فوتبال دوچرخه دویدن یوگا والیبال',
  tech: 'تکنولوژی فناوری برنامه‌نویسی استارتاپ هوش دیجیتال',
  learning: 'کارگاه آموزش کلاس دوره همایش سمینار',
  books: 'کتاب کتابخانه کتابفروشی شعر ادبیات داستان مطالعه',
  business: 'تجاری کسب‌وکار بازرگانی اقتصاد',
  family: 'کودک خانواده بچه',
}).map(([name, words]) => ({ name, words: toWords(words) }));

// Only common endings may follow, so that «نمایش» does not match «نمایشگاه» or «ساز» «سازمان».
const ENDING = /^(ی|یی|ها|های|هایی|ات|ان|انه)?$/;
const isOneOf = (word: string, topic: string[]) => topic.some((t) => word.startsWith(t) && ENDING.test(word.slice(t.length)));

export const topicOfWord = (word: string) => TOPICS.find((t) => isOneOf(word, t.words))?.name;

export function topicsOf(...texts: (string | null | undefined)[]): Set<string> {
  const words = texts.flatMap(toWords);
  return new Set(TOPICS.filter((t) => words.some((w) => isOneOf(w, t.words))).map((t) => t.name));
}

export const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x)).length;
