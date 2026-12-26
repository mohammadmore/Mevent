// The optional parts of the event form. Admins rename, switch off or extend them in the settings.

export interface BasicField { name: 'poster' | 'category' | 'address' | 'cost' | 'capacity'; label: string; enabled: boolean }
export interface AdvancedField { name: string; label: string; options: string[] }

export const DEFAULT_BASIC_FIELDS: BasicField[] = [
  { name: 'poster', label: 'پوستر رویداد', enabled: true },
  { name: 'category', label: 'دسته‌بندی', enabled: true },
  { name: 'address', label: 'محل برگزاری / لینک', enabled: true },
  { name: 'cost', label: 'هزینه ثبت‌نام', enabled: true },
  { name: 'capacity', label: 'ظرفیت رویداد', enabled: true },
];

/** The rules for cancelling a ticket are the site's own (see /refund-policy); an organizer cannot promise others. */
export const isRetiredField = (name: string) => name === 'cancellationPolicy';

/** The saved settings, completed with fields they do not mention. */
export const basicFields = (saved: unknown): BasicField[] =>
  DEFAULT_BASIC_FIELDS.map(f => ({ ...f, ...(Array.isArray(saved) ? saved.find((s: any) => s?.name === f.name) : null) }));
export const advancedFields = (saved: unknown): AdvancedField[] =>
  (Array.isArray(saved) ? saved as AdvancedField[] : DEFAULT_ADVANCED_FIELDS).filter(f => !isRetiredField(f.name));

export const CINEMA_TAG = 'سینما';
export const isCinemaEvent = (tags: unknown) => Array.isArray(tags) && tags.some(t => String(t).replace(/^#/, '').trim() === CINEMA_TAG);

export const DEFAULT_ADVANCED_FIELDS: AdvancedField[] = [
  { name: 'dressCode', label: 'کد پوشش (Dress Code)', options: ["رسمی", "نیمه رسمی", "کژوال", "آزاد", "تم خاص"] },
  { name: 'parking', label: 'وضعیت پارکینگ', options: ["پارکینگ اختصاصی رایگان", "پارکینگ اختصاصی پولی", "پارکینگ عمومی نزدیک", "پارکینگ خیابانی", "بدون پارکینگ"] },
  { name: 'accessibility', label: 'امکانات برای توان‌یابان', options: ["ورودی رمپ دار", "آسانسور", "سرویس بهداشتی ویژه", "فضای مناسب ویلچر", "بدون امکانات ویژه"] },
  { name: 'ageRestriction', label: 'محدودیت سنی', options: ["بدون محدودیت", "بالای ۱۸ سال", "بالای ۱۵ سال", "مخصوص کودکان", "مخصوص خانواده"] },
  { name: 'foodAndDrink', label: 'پذیرایی و غذا', options: ["پذیرایی کامل", "میان وعده و نوشیدنی", "فقط نوشیدنی", "امکان خرید غذا در محل", "بدون پذیرایی"] },
  { name: 'weatherPolicy', label: 'شرایط آب و هوایی', options: ["برگزاری در فضای بسته", "برگزاری در فضای باز", "در صورت بارندگی لغو/تعویق", "دارای سقف متحرک", "برگزاری تحت هر شرایطی"] },
  { name: 'itemsToBring', label: 'لوازم مورد نیاز', options: ["کارت شناسایی معتبر", "بلیت چاپ شده", "لپ‌تاپ/دفترچه یادداشت", "لباس گرم/مناسب", "نیازی به چیزی نیست"] },
  { name: 'prohibitedItems', label: 'لوازم ممنوعه', options: ["همراه داشتن حیوانات خانگی", "دوربین عکاسی حرفه‌ای", "خوراکی و نوشیدنی از بیرون", "استعمال دخانیات", "سلاح سرد و گرم"] },
  { name: 'scheduleDetails', label: 'جزئیات زمان‌بندی', options: ["شروع دقیق و بدون تاخیر", "دارای زمان تنفس", "پایان متغیر", "برنامه‌های جانبی پس از رویداد", "ورود در حین برنامه مجاز"] },
  { name: 'speakersOrPerformers', label: 'سخنرانان / اجراکنندگان', options: ["یک سخنران/اجراکننده اصلی", "پنل گفتگوی چند نفره", "اجرای گروهی", "مهمانان ویژه", "بدون سخنران مشخص"] },
  { name: 'networkingOpportunities', label: 'فرصت‌های شبکه‌سازی', options: ["زمان اختصاصی شبکه‌سازی", "گروه مجازی قبل از رویداد", "کافه/فضای استراحت مشترک", "بازی‌ها و فعالیت‌های گروهی", "بدون برنامه شبکه‌سازی"] },
  { name: 'photographyPolicy', label: 'قوانین عکاسی', options: ["عکاسی آزاد است", "فقط با موبایل مجاز است", "عکاسی کاملا ممنوع است", "عکاس اختصاصی حضور دارد", "نیاز به مجوز قبلی"] },
  { name: 'merchandise', label: 'فروش محصولات/مرچندایز', options: ["فروشگاه رسمی در محل", "فروش آنلاین با تحویل در محل", "غرفه‌های محصولات مرتبط", "هدایای رایگان (Swag)", "بدون فروش محصولات"] },
  { name: 'wifiAvailability', label: 'وضعیت اینترنت (Wi-Fi)', options: ["اینترنت رایگان نامحدود", "اینترنت رایگان محدود", "اینترنت پولی", "مخصوص غرفه‌داران", "بدون دسترسی به اینترنت"] },
  { name: 'restrooms', label: 'سرویس‌های بهداشتی', options: ["سرویس ایرانی و فرنگی", "فقط سرویس ایرانی", "فقط سرویس فرنگی", "سرویس ویژه توان‌یابان", "خارج از سالن اصلی"] },
  { name: 'securityInfo', label: 'اطلاعات امنیتی', options: ["بازرسی در ورودی", "نیروهای حراست مستقر", "دوربین‌های مداربسته", "محیط کاملا امن و خانوادگی", "نیاز به ارائه کارت شناسایی"] },
  { name: 'firstAid', label: 'کمک‌های اولیه', options: ["تیم پزشکی مستقر", "جعبه کمک‌های اولیه", "نزدیک به درمانگاه/بیمارستان", "آمبولانس مستقر", "بدون امکانات خاص"] },
  { name: 'publicTransport', label: 'دسترسی با نقلیه عمومی', options: ["نزدیک ایستگاه مترو", "نزدیک ایستگاه اتوبوس/BRT", "دسترسی آسان با تاکسی", "خارج از محدوده طرح ترافیک", "دسترسی دشوار با نقلیه عمومی"] },
  { name: 'accommodationOptions', label: 'امکانات اقامتی', options: ["هتل در نزدیکی محل", "خوابگاه/اقامتگاه هماهنگ شده", "امکان چادر زدن", "تخفیف ویژه برای هتل‌های همکار", "بدون امکانات اقامتی"] }
];
