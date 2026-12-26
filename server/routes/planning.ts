import { Router } from 'express';
import { currentEvents, knownCities, publishedPlaces } from '../../src/db/catalog.ts';
import { presentEvents } from '../../src/db/events.ts';
import { route } from '../lib/errors.ts';
import { composeReply, findMatches, parseQuery } from '../lib/finder.ts';
import { planTrip } from '../lib/tripPlanner.ts';
import { finderInput, tripInput } from '../lib/validation.ts';
import { currentUser, requireAuth } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';

/** The event finder and the trip planner. Both work only with our own data. */
export const planningRouter = Router();
const limiter = createRateLimiter(40);

planningRouter.post('/finder', requireAuth, limiter, route(async (req, res) => {
  const { message } = finderInput.parse(req.body);
  const query = parseQuery(message, await knownCities());
  const [eventsPool, placesPool] = await Promise.all([currentEvents(query.city), publishedPlaces(query.city)]);
  const preferences = currentUser(req).preferences;
  const found = findMatches(query, eventsPool, placesPool, Array.isArray(preferences) ? (preferences as string[]) : []);
  res.json({ data: { reply: composeReply(query, found), events: await presentEvents(found.events), places: found.places } });
}));

planningRouter.post('/trip-planner', requireAuth, limiter, route(async (req, res) => {
  const plan = await planTrip(tripInput.parse(req.body));
  res.json({ success: true, data: { ...plan, events: await presentEvents(plan.events) } });
}));
