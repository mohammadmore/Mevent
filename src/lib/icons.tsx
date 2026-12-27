import React from 'react';
import { Hammer, ShoppingBag, Ticket, Music, Palette, Monitor, Briefcase, Camera, Film, Gamepad2, GraduationCap, PartyPopper, Utensils, HeartPulse, Plane, Book, Trees, Activity, Anchor, Aperture, Award, Baby, Beaker, Bike, Bot, Brush, Building2, Calculator, Car, Cat, ChefHat, Church, Clapperboard, Code, Coffee, Coins, Cpu, Crosshair, Crown, Dumbbell, Feather, Flame, FlaskConical, Gem, Globe, Guitar, Headphones } from "lucide-react";

export const availableIcons: Record<string, React.FC<any>> = {
  Ticket: Ticket,
  Music: Music,
  Palette: Palette,
  Monitor: Monitor,
  Briefcase: Briefcase,
  Camera: Camera,
  Film: Film,
  Gamepad2: Gamepad2,
  GraduationCap: GraduationCap,
  PartyPopper: PartyPopper,
  Utensils: Utensils,
  HeartPulse: HeartPulse,
  Plane: Plane,
  Book: Book,
  Trees: Trees,
  Activity: Activity,
  Anchor: Anchor,
  Aperture: Aperture,
  Award: Award,
  Baby: Baby,
  Beaker: Beaker,
  Bike: Bike,
  Bot: Bot,
  Brush: Brush,
  Building2: Building2,
  Calculator: Calculator,
  Car: Car,
  Cat: Cat,
  ChefHat: ChefHat,
  Church: Church,
  Clapperboard: Clapperboard,
  Code: Code,
  Coffee: Coffee,
  Coins: Coins,
  Cpu: Cpu,
  Crosshair: Crosshair,
  Crown: Crown,
  Dumbbell: Dumbbell,
  Feather: Feather,
  Flame: Flame,
  FlaskConical: FlaskConical,
  Gem: Gem,
  Globe: Globe,
  Guitar: Guitar,
  Headphones: Headphones
};

export const defaultBackgroundIcons = [
  {
    "icon": "Ticket",
    "tags": [
      "بلیت",
      "رزرو",
      "ورود",
      "کارت",
      "تیکت",
      "سینما",
      "تئاتر",
      "رویداد",
      "برنامه",
      "نمایش"
    ]
  },
  {
    "icon": "Music",
    "tags": [
      "موسیقی",
      "آهنگ",
      "کنسرت",
      "آواز",
      "خواننده",
      "ساز",
      "ارکستر",
      "پاپ",
      "سنتی",
      "ملودی"
    ]
  },
  {
    "icon": "Palette",
    "tags": [
      "هنر",
      "نقاشی",
      "نمایشگاه",
      "گالری",
      "طراحی",
      "بوم",
      "رنگ",
      "هنرمند",
      "خلاقیت",
      "آرت"
    ]
  },
  {
    "icon": "Monitor",
    "tags": [
      "تکنولوژی",
      "برنامه",
      "فناوری",
      "هوش",
      "کامپیوتر",
      "نرم",
      "افزار",
      "کدنویسی",
      "دیجیتال",
      "رایانه"
    ]
  },
  {
    "icon": "Briefcase",
    "tags": [
      "کسب",
      "تجارت",
      "اقتصاد",
      "صنعت",
      "کار",
      "شغل",
      "شرکت",
      "بیزینس",
      "مدیریت",
      "کارآفرینی"
    ]
  },
  {
    "icon": "Camera",
    "tags": [
      "عکس",
      "عکاسی",
      "دوربین",
      "تصویر",
      "فیلمبرداری",
      "مستند",
      "پرتره",
      "لنز",
      "استودیو",
      "مدلینگ"
    ]
  },
  {
    "icon": "Film",
    "tags": [
      "فیلم",
      "سینما",
      "اکران",
      "جشنواره",
      "کارگردان",
      "بازیگر",
      "ویدیویی",
      "سریال",
      "مستند",
      "هالیوود"
    ]
  },
  {
    "icon": "Gamepad2",
    "tags": [
      "بازی",
      "گیم",
      "سرگرمی",
      "مسابقه",
      "پلی",
      "استیشن",
      "ایکس",
      "باکس",
      "تورنمنت",
      "رقابت"
    ]
  },
  {
    "icon": "GraduationCap",
    "tags": [
      "آموزش",
      "دانشگاه",
      "کلاس",
      "درس",
      "مدرسه",
      "دوره",
      "ورکشاپ",
      "دانشجو",
      "فارغ",
      "التحصیل"
    ]
  },
  {
    "icon": "PartyPopper",
    "tags": [
      "جشن",
      "مهمانی",
      "پارتی",
      "تولد",
      "مراسم",
      "دورهمی",
      "شادی",
      "رقص",
      "کلاب",
      "فستیوال"
    ]
  },
  {
    "icon": "Utensils",
    "tags": [
      "غذا",
      "رستوران",
      "کافه",
      "آشپزی",
      "خوراک",
      "شام",
      "ناهار",
      "مزه",
      "پخت",
      "شکمگردی"
    ]
  },
  {
    "icon": "HeartPulse",
    "tags": [
      "سلامت",
      "پزشکی",
      "درمان",
      "بهداشت",
      "دکتر",
      "بیمارستان",
      "روانشناسی",
      "مشاوره",
      "قلب",
      "زندگی"
    ]
  },
  {
    "icon": "Plane",
    "tags": [
      "سفر",
      "گردشگری",
      "پرواز",
      "تور",
      "مسافرت",
      "بلیت",
      "توریست",
      "جهانگردی",
      "مهاجرت",
      "هواپیما"
    ]
  },
  {
    "icon": "Book",
    "tags": [
      "کتاب",
      "مطالعه",
      "ادبیات",
      "داستان",
      "شعر",
      "رمان",
      "نویسنده",
      "نشر",
      "نمایشگاه",
      "فرهنگی"
    ]
  },
  {
    "icon": "Trees",
    "tags": [
      "طبیعت",
      "جنگل",
      "محیط",
      "زیست",
      "کوه",
      "کمپینگ",
      "بومگردی",
      "کوهنوردی",
      "پیک",
      "نیک"
    ]
  },
  {
    "icon": "Activity",
    "tags": [
      "فعالیت",
      "ورزش",
      "تناسب",
      "اندام",
      "باشگاه",
      "تحرک",
      "مسابقه",
      "چالش",
      "سلامت",
      "تندرستی"
    ]
  },
  {
    "icon": "Anchor",
    "tags": [
      "دریا",
      "قایق",
      "ساحل",
      "کشتیرانی",
      "لنگر",
      "غواصی",
      "شنا",
      "دریایی",
      "بندر",
      "سفر"
    ]
  },
  {
    "icon": "Aperture",
    "tags": [
      "لنز",
      "دوربین",
      "عکاسی",
      "نور",
      "تمرکز",
      "شاتر",
      "استودیو",
      "پرتره",
      "تصویربرداری",
      "فتوشاپ"
    ]
  },
  {
    "icon": "Award",
    "tags": [
      "جایزه",
      "مدال",
      "مسابقه",
      "قهرمان",
      "افتخار",
      "برنده",
      "تقدیر",
      "جشنواره",
      "مقام",
      "رقابت"
    ]
  },
  {
    "icon": "Baby",
    "tags": [
      "کودک",
      "نوزاد",
      "بچه",
      "مهد",
      "اسباب",
      "بازی",
      "خانواده",
      "تربیت",
      "مادر",
      "فرزند"
    ]
  },
  {
    "icon": "Beaker",
    "tags": [
      "علم",
      "آزمایشگاه",
      "شیمی",
      "تحقیق",
      "پژوهش",
      "علمی",
      "دانشمند",
      "اختراع",
      "فرمول",
      "تست"
    ]
  },
  {
    "icon": "Bike",
    "tags": [
      "دوچرخه",
      "سواری",
      "ورزش",
      "طبیعت",
      "رکاب",
      "مسابقه",
      "کوهستان",
      "سلامت",
      "تور",
      "شهری"
    ]
  },
  {
    "icon": "Bot",
    "tags": [
      "ربات",
      "هوش",
      "مصنوعی",
      "تکنولوژی",
      "ماشین",
      "یادگیری",
      "اتوماسیون",
      "آینده",
      "برنامه",
      "نویسی"
    ]
  },
  {
    "icon": "Brush",
    "tags": [
      "نقاشی",
      "طراحی",
      "قلم",
      "مو",
      "هنر",
      "گریم",
      "آرایش",
      "رنگ",
      "بوم",
      "تصویرسازی"
    ]
  },
  {
    "icon": "Building2",
    "tags": [
      "شهر",
      "ساختمان",
      "معماری",
      "عمران",
      "املاک",
      "شرکت",
      "برج",
      "همایش",
      "هتل",
      "تجاری"
    ]
  },
  {
    "icon": "Calculator",
    "tags": [
      "حسابداری",
      "مالی",
      "اقتصاد",
      "پول",
      "بودجه",
      "ریاضی",
      "محاسبه",
      "آمار",
      "تجارت",
      "بورس"
    ]
  },
  {
    "icon": "Car",
    "tags": [
      "ماشین",
      "خودرو",
      "مسابقه",
      "رانندگی",
      "نمایشگاه",
      "اتومبیل",
      "موتور",
      "مکانیک",
      "آفرود",
      "پیست"
    ]
  },
  {
    "icon": "Cat",
    "tags": [
      "حیوانات",
      "خانگی",
      "گربه",
      "سگ",
      "دامپزشکی",
      "پت",
      "حمایت",
      "پناهگاه",
      "پرنده",
      "طبیعت"
    ]
  },
  {
    "icon": "ChefHat",
    "tags": [
      "آشپزی",
      "سرآشپز",
      "غذا",
      "رستوران",
      "کیک",
      "شیرینی",
      "پزی",
      "آموزش",
      "پخت",
      "منو"
    ]
  },
  {
    "icon": "Church",
    "tags": [
      "دین",
      "مذهب",
      "کلیسا",
      "مسجد",
      "دعا",
      "عبادت",
      "معنوی",
      "روحانی",
      "مراسم",
      "تاریخ"
    ]
  },
  {
    "icon": "Clapperboard",
    "tags": [
      "فیلمسازی",
      "کارگردانی",
      "سینما",
      "فیلم",
      "پشت",
      "صحنه",
      "تولید",
      "رسانه",
      "کلاکت",
      "استودیو"
    ]
  },
  {
    "icon": "Code",
    "tags": [
      "برنامه",
      "نویسی",
      "وب",
      "کد",
      "نرم",
      "افزار",
      "توسعه",
      "دهنده",
      "جاوا",
      "اسکریپت",
      "هک"
    ]
  },
  {
    "icon": "Coffee",
    "tags": [
      "قهوه",
      "کافه",
      "باریستا",
      "اسپرسو",
      "نوشیدنی",
      "صبحانه",
      "دورهمی",
      "ملاقات",
      "چای",
      "کافئین"
    ]
  },
  {
    "icon": "Coins",
    "tags": [
      "پول",
      "سرمایه",
      "گذاری",
      "ارز",
      "دیجیتال",
      "بیت",
      "کوین",
      "اقتصاد",
      "مالی",
      "بورس",
      "ثروت"
    ]
  },
  {
    "icon": "Cpu",
    "tags": [
      "سخت",
      "افزار",
      "پردازنده",
      "الکترونیک",
      "رایانه",
      "تکنولوژی",
      "آی",
      "تی",
      "مهندسی",
      "چیپ",
      "سیستم"
    ]
  },
  {
    "icon": "Crosshair",
    "tags": [
      "هدف",
      "تیراندازی",
      "مسابقه",
      "دقت",
      "تمرکز",
      "استراتژی",
      "بازی",
      "شکار",
      "نظامی",
      "تک",
      "تیرانداز"
    ]
  },
  {
    "icon": "Crown",
    "tags": [
      "پادشاه",
      "سلطنتی",
      "لوکس",
      "ویژه",
      "طلایی",
      "برتر",
      "مسابقه",
      "افتخار",
      "تاج",
      "پرمیوم"
    ]
  },
  {
    "icon": "Dumbbell",
    "tags": [
      "بدنسازی",
      "فیتنس",
      "ورزش",
      "باشگاه",
      "عضله",
      "وزن",
      "تمرین",
      "تناسب",
      "اندام",
      "وزنه"
    ]
  },
  {
    "icon": "Feather",
    "tags": [
      "شعر",
      "ادبیات",
      "نویسندگی",
      "قلم",
      "پر",
      "داستان",
      "فرهنگی",
      "کلاسیک",
      "هنر",
      "خلاقیت"
    ]
  },
  {
    "icon": "Flame",
    "tags": [
      "آتش",
      "داغ",
      "ترند",
      "هیجان",
      "پرفروش",
      "ویژه",
      "کمپ",
      "طبیعت",
      "انرژی",
      "گرم"
    ]
  },
  {
    "icon": "FlaskConical",
    "tags": [
      "آزمایش",
      "شیمی",
      "داروسازی",
      "تحقیق",
      "پژوهش",
      "علم",
      "دانشگاه",
      "پزشکی",
      "بیولوژی",
      "ترکیب"
    ]
  },
  {
    "icon": "Gem",
    "tags": [
      "جواهر",
      "طلا",
      "زیورآلات",
      "لوکس",
      "الماس",
      "سنگ",
      "قیمت",
      "نمایشگاه",
      "اکسسوری",
      "ارزش"
    ]
  },
  {
    "icon": "Globe",
    "tags": [
      "جهان",
      "بین",
      "المللی",
      "زبان",
      "مهاجرت",
      "تور",
      "دنیا",
      "اخبار",
      "جغرافیا",
      "ترجمه"
    ]
  },
  {
    "icon": "Guitar",
    "tags": [
      "گیتار",
      "موسیقی",
      "پاپ",
      "راک",
      "ساز",
      "نوازنده",
      "کنسرت",
      "آموزش",
      "ملودی",
      "آواز"
    ]
  },
  {
    "icon": "Headphones",
    "tags": [
      "پادکست",
      "صدا",
      "موسیقی",
      "هدفون",
      "شنیداری",
      "دی",
      "جی",
      "استودیو",
      "رادیو",
      "میکس"
    ]
  }
];

/** The app's own categories; anything else falls back to the longer word lists above. */
const CATEGORY_ICONS: [string[], React.FC<any>][] = [
  [['موسیقی', 'کنسرت'], Music],
  [['کارگاه', 'سفال', 'صنایع'], Hammer],
  [['ادبی', 'کتاب', 'شعر'], Book],
  [['بازارچه', 'بازار'], ShoppingBag],
  [['طبیعت', 'کوه', 'کمپ'], Trees],
  [['ورزش'], Dumbbell],
  [['نمایشگاه', 'هنری'], Palette],
  [['سرگرمی', 'جشن'], PartyPopper],
  [['آموزش'], GraduationCap],
];

/** The icon that stands for an event without a photo: the organizer's choice, else by category. */
export function eventIcon(bgIcon?: string | null, tags?: string[]): React.FC<any> {
  // 'Ticket' is what the database stores when nobody chose an icon.
  if (bgIcon && bgIcon !== 'Ticket' && availableIcons[bgIcon]) return availableIcons[bgIcon];
  const text = (tags || []).join(' ');
  const direct = CATEGORY_ICONS.find(([words]) => words.some(w => text.includes(w)));
  if (direct) return direct[1];
  let best = 'Ticket';
  let bestScore = 0;
  for (const def of defaultBackgroundIcons) {
    const score = def.tags.filter(tag => text.includes(tag)).length;
    if (score > bestScore) { bestScore = score; best = def.icon; }
  }
  return availableIcons[best] || Ticket;
}
