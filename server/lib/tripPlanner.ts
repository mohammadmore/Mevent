import { and, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../src/db/index.ts';
import { events, places } from '../../src/db/schema.ts';
import { aiCircuitBreaker, generateText } from './ai.ts';
import { containsNormalized, normalizePersianText } from '../../src/db/persian.ts';
import type { tripInput } from './validation.ts';

type TripInput = z.infer<typeof tripInput>;
type EventRow = typeof events.$inferSelect;
type PlaceRow = typeof places.$inferSelect;

const relatedId = z.number().int().nullish().catch(null).transform((v) => v ?? null);
const activity = z.object({
  title: z.string(),
  description: z.string().catch(''),
  relatedEventId: relatedId,
  relatedPlaceId: relatedId,
});
const tripPlan = z.object({
  title: z.string(),
  summary: z.string().catch(''),
  tips: z.array(z.string()).catch([]),
  days: z.array(z.object({
    dayNumber: z.number().int(),
    dateLabel: z.string().catch(''),
    morning: activity,
    afternoon: activity,
    evening: activity,
  })).min(1),
  recommendedEventIds: z.array(z.number()).catch([]),
  recommendedPlaceIds: z.array(z.number()).catch([]),
});
type TripPlan = z.infer<typeof tripPlan>;

const summarizeEvent = (e: EventRow) => ({
  id: e.id, title: e.title, description: e.description, address: e.address, tags: e.tags, cost: e.cost, startTime: e.startTime,
});
const summarizePlace = (p: PlaceRow) => ({
  id: p.id, name: p.name, description: p.description, type: p.type, address: p.address, workingHours: p.workingHours, amenities: p.amenities,
});

function buildPrompt({ city: targetCity, startDate, endDate, preferences, tripStyle }: TripInput, eventsPool: EventRow[], placesPool: PlaceRow[]) {
  return `شما یک مشاور و برنامه‌ریز سفر هوشمند در ایران هستید.
کاربر قصد دارد به شهر "${targetCity}" سفر کند.
تاریخ سفر: از ${startDate || 'امروز'} تا ${endDate || '۳ روز دیگر'}.
علایق کاربر: ${preferences.join(', ')}.
سبک سفر: ${tripStyle}.

قانون بسیار مهم و حیاتی مرزبندی شهری:
تمام برنامه‌ها، پیشنهادها، رویدادها و پاتوق‌های ارائه شده باید ۱۰۰٪ و به طور مطلق مربوط به خود شهر "${targetCity}" باشند.
به هیچ عنوان و تحت هیچ شرایطی نباید رویداد، پاتوق یا مکانی مربوط به شهر دیگری (مانند تهران یا سایر شهرها) در این برنامه آورده شود.

رویدادهای ثبت‌شده در سیستم برای شهر ${targetCity}:
${eventsPool.length > 0 ? JSON.stringify(eventsPool.slice(0, 15).map(summarizeEvent)) : 'هیچ رویدادی در دیتابیس برای این شهر ثبت نشده است. بنابراین relatedEventId را null بگذارید و رویدادها/فعالیت‌های عمومی گردشگری همان شهر ' + targetCity + ' را به صورت متنی پیشنهاد دهید.'}

پاتوق‌های ثبت‌شده در سیستم برای شهر ${targetCity}:
${placesPool.length > 0 ? JSON.stringify(placesPool.slice(0, 15).map(summarizePlace)) : 'هیچ پاتوقی در دیتابیس برای این شهر ثبت نشده است. بنابراین relatedPlaceId را null بگذارید و پاتوق‌ها/جاذبه‌های معروف همان شهر ' + targetCity + ' را به صورت متنی پیشنهاد دهید.'}

بر اساس این داده‌ها و علایق کاربر، یک پکیج سفر چندروزه (۲ تا ۳ روز) عالی برای شهر ${targetCity} تنظیم کن.
هر روز شامل ۳ بخش "صبح"، "عصر" و "شب" است.
فقط در صورتی که ID رویداد یا پاتوقی در لیست فوق وجود دارد، relatedEventId یا relatedPlaceId را مقداردهی کن؛ در غیر این صورت حتماً null بگذار.

فرمت پاسخ حتماً JSON کامل به شکل زیر باشد:
{
  "title": "عنوان جذاب پکیج سفر در ${targetCity}",
  "city": "${targetCity}",
  "summary": "خلاصه ۲ خطی جذاب از پکیج سفر ${targetCity}",
  "tips": ["نکته ۱ برای سفر به ${targetCity}", "نکته ۲", "نکته ۳"],
  "days": [
    {
      "dayNumber": 1,
      "dateLabel": "روز اول - گشت در ${targetCity}",
      "morning": {
        "title": "عنوان فعالیت صبح",
        "description": "توضیحات کوتاه",
        "relatedEventId": null,
        "relatedPlaceId": null
      },
      "afternoon": {
        "title": "عنوان فعالیت عصر",
        "description": "توضیحات کوتاه",
        "relatedEventId": null,
        "relatedPlaceId": null
      },
      "evening": {
        "title": "عنوان فعالیت شب",
        "description": "توضیحات کوتاه",
        "relatedEventId": null,
        "relatedPlaceId": null
      }
    }
  ],
  "recommendedEventIds": [],
  "recommendedPlaceIds": []
}`;
}

/** Used when the AI is unavailable or answers with something unusable. */
function fallbackPlan({ city: targetCity, tripStyle }: TripInput, eventsPool: EventRow[], placesPool: PlaceRow[]): TripPlan {
  return {
    title: `پکیج سفر ${tripStyle} به ${targetCity}`,
    summary: `برنامه ویژه سفر به ${targetCity} شامل بهترین پاتوق‌ها، کافه‌ها و جاذبه‌های پیشنهادی متناسب با علایق شما.`,
    tips: [
      `حتماً ساعات کاری پاتوق‌ها و جاذبه‌های ${targetCity} را پیش از حرکت بررسی کنید.`,
      `برای جابه‌جایی راحت‌تر در ${targetCity} از نقشه و حمل‌ونقل شهری بهره ببرید.`,
      `در صورت نیاز به بلیط، رزرو آنلاین را زودتر انجام دهید.`
    ],
    days: [
      {
        dayNumber: 1,
        dateLabel: `روز اول - گشت و آشنایی با ${targetCity}`,
        morning: {
          title: placesPool[0] ? `صرف صبحانه و آشنایی در ${placesPool[0].name}` : `گشت صبحگاهی و جاذبه‌های اصلی ${targetCity}`,
          description: placesPool[0]?.description || `آغاز روز با گشت و گذار در خیابان‌ها و جاذبه‌های دیدنی ${targetCity}.`,
          relatedPlaceId: placesPool[0]?.id || null,
          relatedEventId: null
        },
        afternoon: {
          title: eventsPool[0] ? `شرکت در رویداد ${eventsPool[0].title}` : `گشت نیمروزی و عکاسی در ${targetCity}`,
          description: eventsPool[0]?.description || `بازدید از مراکز فرهنگی و تاریخی در ${targetCity}.`,
          relatedPlaceId: null,
          relatedEventId: eventsPool[0]?.id || null
        },
        evening: {
          title: placesPool[1] ? `شب‌نشینی و استراحت در ${placesPool[1].name}` : `شام و استراحت در پاتوق‌های محبوب ${targetCity}`,
          description: placesPool[1]?.description || `خاتمه جذاب روز اول با فضای دوست‌داشتنی ${targetCity}.`,
          relatedPlaceId: placesPool[1]?.id || null,
          relatedEventId: null
        }
      },
      {
        dayNumber: 2,
        dateLabel: `روز دوم - هنر، فرهنگ و خاطره‌سازی در ${targetCity}`,
        morning: {
          title: placesPool[2] ? `بازدید از ${placesPool[2].name}` : `شروع پرانرژی روز دوم در ${targetCity}`,
          description: placesPool[2]?.description || `گشت و گذار در فضایی آرامش‌بخش و خاطره‌انگیز.`,
          relatedPlaceId: placesPool[2]?.id || null,
          relatedEventId: null
        },
        afternoon: {
          title: eventsPool[1] ? `حضور در رویداد ${eventsPool[1].title}` : `برنامه ویژه عصرگاهی در ${targetCity}`,
          description: eventsPool[1]?.description || `تجربه تئاتر، نمایشگاه یا بازارچه‌های محلی ${targetCity}.`,
          relatedPlaceId: null,
          relatedEventId: eventsPool[1]?.id || null
        },
        evening: {
          title: placesPool[3] ? `پاتوق‌گردی شبانه در ${placesPool[3].name}` : `پیاده‌روی شبانه و دورهمی در ${targetCity}`,
          description: placesPool[3]?.description || `پایان خاطره‌انگیز سفر به ${targetCity}.`,
          relatedPlaceId: placesPool[3]?.id || null,
          relatedEventId: null
        }
      }
    ],
    recommendedEventIds: eventsPool.slice(0, 4).map(e => e.id),
    recommendedPlaceIds: placesPool.slice(0, 4).map(p => p.id)
  };
}

/** Only rows that belong to the target city are ever used; there is no fallback to other cities. */
async function cityPools(city: string) {
  const needle = normalizePersianText(city);
  const mentions = (...columns: Parameters<typeof containsNormalized>[0][]) => or(...columns.map((c) => containsNormalized(c, needle)));
  return Promise.all([
    db.select().from(events).where(and(
      eq(events.status, 'PUBLISHED'),
      or(sql`${events.startTime} IS NULL`, sql`coalesce(${events.endTime}, ${events.startTime}) >= now()`),
      mentions(events.city, events.address),
    )).orderBy(sql`${events.startTime} ASC NULLS LAST`).limit(50),
    db.select().from(places).where(and(
      eq(places.status, 'PUBLISHED'),
      mentions(places.city, places.address),
    )).orderBy(places.id).limit(50),
  ]);
}

export async function planTrip(input: TripInput) {
  const [eventsPool, placesPool] = await cityPools(input.city);
  const plan = await aiCircuitBreaker.execute(
    async () => tripPlan.parse(JSON.parse(
      await generateText(buildPrompt(input, eventsPool, placesPool), { responseMimeType: 'application/json' }),
    )),
    async () => fallbackPlan(input, eventsPool, placesPool),
  );

  // The model may invent ids or repeat ones from another city.
  const eventIds = new Set(eventsPool.map((e) => e.id));
  const placeIds = new Set(placesPool.map((p) => p.id));
  for (const day of plan.days) {
    for (const slot of [day.morning, day.afternoon, day.evening]) {
      if (slot.relatedEventId !== null && !eventIds.has(slot.relatedEventId)) slot.relatedEventId = null;
      if (slot.relatedPlaceId !== null && !placeIds.has(slot.relatedPlaceId)) slot.relatedPlaceId = null;
    }
  }
  const recommendedEvents = eventsPool.filter((e) => plan.recommendedEventIds.includes(e.id));
  const recommendedPlaces = placesPool.filter((p) => plan.recommendedPlaceIds.includes(p.id));
  return {
    ...plan,
    city: input.city,
    events: recommendedEvents.length ? recommendedEvents : eventsPool.slice(0, 4),
    places: recommendedPlaces.length ? recommendedPlaces : placesPool.slice(0, 4),
  };
}
