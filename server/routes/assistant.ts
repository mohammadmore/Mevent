import { Router } from 'express';
import { listEvents, presentEvents } from '../../src/db/events.ts';
import { aiCircuitBreaker, generateText } from '../lib/ai.ts';
import { cache } from '../lib/cache.ts';
import { route } from '../lib/errors.ts';
import { planTrip } from '../lib/tripPlanner.ts';
import { chatInput, tripInput } from '../lib/validation.ts';
import { requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';

// AI calls cost money, so they need an account and have their own limit.
export const assistantRouter = Router();
const aiLimiter = createRateLimiter(15);

const formatDate = (date: Date | null) =>
  date ? date.toLocaleDateString('fa-IR', { timeZone: 'Asia/Tehran' }) : 'نامشخص';

async function eventsContext(): Promise<string> {
  const cached = cache.get<string>('chat_context');
  if (cached !== null) return cached;
  const text = (await listEvents()).map((e) =>
    `- ${e.title} (کد: ${e.id}): ${(e.description ?? '').slice(0, 300)}. تگ‌ها: ${(e.tags as string[]).join('، ')}. هزینه: ${e.cost}. زمان: ${formatDate(e.startTime)}`,
  ).join('\n');
  cache.set('chat_context', text, 60_000);
  return text;
}

assistantRouter.post('/chat', requireAuth, aiLimiter, route(async (req, res) => {
  const { message } = chatInput.parse(req.body);
  const reply = await aiCircuitBreaker.execute(
    async () => {
      const prompt = `تو دستیار هوشمند رویداد یاب Mevent هستی. به زبان فارسی پاسخ بده. کاربر می‌گوید: "${message}"\nرویدادهای فعلی در سیستم:\n${await eventsContext()}\nبر اساس این رویدادها، پاسخ دقیق، صمیمی و پیشنهادی ارائه بده.`;
      return (await generateText(prompt)) || 'متأسفانه پاسخی دریافت نشد.';
    },
    async () => {
      const matches = (await listEvents({ limit: 3 })).map((e) => `• ${e.title} (زمان: ${formatDate(e.startTime)})`).join('\n');
      return matches
        ? `سلام! در حال حاضر دستیار هوشمند در دسترس نیست، اما برترین رویدادهای پیشنهادی سیستم برای شما:\n${matches}`
        : 'در حال حاضر دستیار هوشمند در دسترس نیست. لطفا کمی بعد دوباره تلاش کنید.';
    },
  );
  res.json({ reply });
}));

assistantRouter.post('/trip-planner', requireAuth, aiLimiter, route(async (req, res) => {
  const plan = await planTrip(tripInput.parse(req.body));
  res.json({ success: true, data: { ...plan, events: await presentEvents(plan.events) } });
}));
