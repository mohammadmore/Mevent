export interface FieldConfig {
  name: string;
  label: string;
  options: string[];
}
export interface BasicFieldConfig {
  name: string;
  label: string;
  enabled: boolean;
}

export const defaultBasicFields: BasicFieldConfig[] = [
  { name: 'poster', label: 'پوستر رویداد', enabled: true },
  { name: 'category', label: 'دسته‌بندی', enabled: true },
  { name: 'address', label: 'محل برگزاری / لینک', enabled: true },
  { name: 'cost', label: 'هزینه ثبت‌نام', enabled: true },
  { name: 'capacity', label: 'ظرفیت رویداد', enabled: true },
];

/** Optional details an organizer can add. An admin can replace this list in the settings. */
export const advancedFields: FieldConfig[] = [
  { name: 'dressCode', label: 'کد پوشش (Dress Code)', options: ["رسمی", "نیمه رسمی", "کژوال", "آزاد", "تم خاص"] },
  { name: 'parking', label: 'وضعیت پارکینگ', options: ["پارکینگ اختصاصی رایگان", "پارکینگ اختصاصی پولی", "پارکینگ عمومی نزدیک", "پارکینگ خیابانی", "بدون پارکینگ"] },
  { name: 'accessibility', label: 'امکانات برای توان‌یابان', options: ["ورودی رمپ دار", "آسانسور", "سرویس بهداشتی ویژه", "فضای مناسب ویلچر", "بدون امکانات ویژه"] },
  { name: 'ageRestriction', label: 'محدودیت سنی', options: ["بدون محدودیت", "بالای ۱۸ سال", "بالای ۱۵ سال", "مخصوص کودکان", "مخصوص خانواده"] },
  { name: 'foodAndDrink', label: 'پذیرایی و غذا', options: ["پذیرایی کامل", "میان وعده و نوشیدنی", "فقط نوشیدنی", "امکان خرید غذا در محل", "بدون پذیرایی"] },
  { name: 'weatherPolicy', label: 'شرایط آب و هوایی', options: ["برگزاری در فضای بسته", "برگزاری در فضای باز", "در صورت بارندگی لغو/تعویق", "دارای سقف متحرک", "برگزاری تحت هر شرایطی"] },
  { name: 'cancellationPolicy', label: 'قوانین لغو بلیت', options: ["غیرقابل لغو", "لغو تا ۴۸ ساعت قبل", "لغو تا ۲۴ ساعت قبل", "لغو با کسر جریمه", "لغو منعطف"] },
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

/** The details used instead for film screenings. */
export const cinemaFields: FieldConfig[] = [
  { name: 'director', label: 'کارگردان', options: ["دارد", "ندارد"] },
  { name: 'producer', label: 'تهیه‌کننده', options: ["دارد", "ندارد"] },
  { name: 'writer', label: 'نویسنده / فیلمنامه‌نویس', options: ["دارد", "ندارد"] },
  { name: 'mainCast', label: 'بازیگران اصلی', options: ["دارد", "ندارد"] },
  { name: 'supportingCast', label: 'بازیگران فرعی', options: ["دارد", "ندارد"] },
  { name: 'cinematographer', label: 'مدیر فیلمبرداری', options: ["دارد", "ندارد"] },
  { name: 'editor', label: 'تدوین‌گر', options: ["دارد", "ندارد"] },
  { name: 'composer', label: 'آهنگساز', options: ["دارد", "ندارد"] },
  { name: 'soundDesigner', label: 'طراح صدا / صداگذار', options: ["دارد", "ندارد"] },
  { name: 'productionDesign', label: 'طراح صحنه و لباس', options: ["دارد", "ندارد"] },
  { name: 'makeupArtist', label: 'طراح چهره‌پردازی', options: ["دارد", "ندارد"] },
  { name: 'vfx', label: 'جلوه‌های ویژه (VFX)', options: ["دارد", "ندارد"] },
  { name: 'genre', label: 'ژانر فیلم', options: ["درام", "کمدی", "اکشن", "عاشقانه", "ترسناک", "علمی-تخیلی", "مستند", "انیمیشن", "سایر"] },
  { name: 'ageRating', label: 'رده سنی', options: ["مناسب برای همه", "بالای ۱۲ سال", "بالای ۱۵ سال", "بالای ۱۸ سال"] },
  { name: 'productionYear', label: 'سال ساخت', options: ["۱۴۰۳", "۱۴۰۲", "۱۴۰۱", "۱۴۰۰", "قبل از ۱۴۰۰"] },
  { name: 'duration', label: 'مدت زمان فیلم', options: ["کمتر از ۹۰ دقیقه", "۹۰ تا ۱۲۰ دقیقه", "بیشتر از ۱۲۰ دقیقه"] },
  { name: 'originalLanguage', label: 'زبان اصلی', options: ["فارسی", "انگلیسی", "فرانسوی", "سایر"] },
  { name: 'subtitles', label: 'وضعیت زیرنویس/دوبله', options: ["زیرنویس فارسی", "دوبله فارسی", "زبان اصلی بدون زیرنویس"] },
  { name: 'nationalAwards', label: 'جوایز داخلی', options: ["سیمرغ بلورین", "جشن خانه سینما", "سایر جوایز داخلی", "بدون جایزه"] },
  { name: 'internationalAwards', label: 'جوایز بین‌المللی', options: ["جشنواره کن", "جشنواره ونیز", "جشنواره برلین", "اسکار", "سایر جوایز"] },
  { name: 'festivals', label: 'حضور در جشنواره‌ها', options: ["فجر", "کن", "ونیز", "برلین", "سایر"] },
];

/** Persian name of each detail, for the event page. */
export const fieldLabels: Record<string, string> = Object.fromEntries(
  [...advancedFields, ...cinemaFields].map((f) => [f.name, f.label]),
);
