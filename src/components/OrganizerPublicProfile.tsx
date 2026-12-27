import { pNum } from '../lib/format';
import { pressable } from '../lib/pressable';
import { eventTimeLabel } from '../lib/format';
import { cleanUrl } from '../lib/links';
import React, { useState, useEffect } from 'react';
import { Choice, SlideGroup } from './Slide';
import { Event, User } from '../types';
import { ArrowRight, MapPin, Calendar, ExternalLink, Activity, Star } from 'lucide-react';
import { Cover } from './Cover';
import { Avatar } from './Avatar';

interface OrganizerPublicProfileProps {
  organizerId: number;
  onBack: () => void;
  onEventClick: (event: Event) => void;
}

export function OrganizerPublicProfile({ organizerId, onBack, onEventClick }: OrganizerPublicProfileProps) {
  const [organizer, setOrganizer] = useState<User | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'ongoing' | 'past'>('ongoing');

  useEffect(() => {
    async function fetchData() {
      setLoading(true);
      try {
        const [profileRes, eventsRes] = await Promise.all([
          fetch(`/api/users/${organizerId}/profile`),
          fetch(`/api/organizer/events?userId=${organizerId}`)
        ]);

        if (profileRes.ok) {
          const profileData = await profileRes.json();
          setOrganizer(profileData.data);
        }

        if (eventsRes.ok) {
          const eventsData = await eventsRes.json();
          const allEvents = eventsData.data || [];
          setEvents(allEvents.filter((e: Event) => e.status === 'PUBLISHED'));
        }
      } catch (err) {
        console.error("Error fetching organizer details", err);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [organizerId]);

  const ongoingEvents = events.filter(e => {
    if (!e.startTime) return true;
    return new Date(e.startTime) >= new Date();
  });

  const pastEvents = events.filter(e => {
    if (!e.startTime) return false;
    return new Date(e.startTime) < new Date();
  });

  const displayEvents = activeTab === 'ongoing' ? ongoingEvents : pastEvents;

  if (loading) {
    return (
      <div className="fixed inset-0 page-bg z-[120] flex items-center justify-center animate-in fade-in">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-600 dark:border-brand-400"></div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 page-bg z-[120] overflow-y-auto flex flex-col animate-in slide-in-from-right duration-300" dir="rtl">
      {/* Header (App Bar) */}
      <div className="flex items-center gap-4 p-4 fixed top-0 w-full sheet z-50 border-b ">
        <button 
          onClick={onBack}
          className="w-10 h-10 rounded-full flex items-center justify-center text-gray-800 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
        >
          <ArrowRight className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">پروفایل برگزارکننده</h1>
      </div>

      <div className="pt-16 pb-6 w-full">
        {/* Cover Image */}
        <div className="w-full h-32 md:h-48 bg-brand-100 dark:bg-surface-2 relative">
          {organizer?.coverImage && <img src={organizer.coverImage} alt="" className="w-full h-full object-cover" onError={e => { e.currentTarget.hidden = true; }} />}
        </div>

        <div className="px-5 md:px-10 max-w-4xl mx-auto w-full -mt-12 relative z-10">
          {/* Organizer Info */}
          <div className="flex flex-col md:flex-row items-center md:items-start gap-6 mb-8 text-center md:text-right">
            <Avatar name={organizer?.name} className="w-24 h-24 !text-3xl border-4 border-white dark:border-surface" />
            <div className="flex-1 md:mt-14">
              <div className="flex flex-col md:flex-row md:items-center gap-2 mb-2">
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                  {organizer?.name || 'برگزارکننده می‌ونت'}
                </h2>
                {organizer?.organizerType === 'CORPORATE' && (
                  <span className="inline-block px-2 py-0.5 text-xs bg-brand-100 dark:bg-brand-900/30 text-brand-700 dark:text-brand-300 rounded-xl">
                    موسسه حقوقی
                  </span>
                )}
              </div>
              <div className="flex items-center justify-center md:justify-start gap-4 text-sm text-gray-600 dark:text-gray-400 mb-4">
                <span className="flex items-center gap-1"><Star className="w-4 h-4 text-amber-500 fill-amber-500" /> {pNum(organizer?.points || 0)} امتیاز</span>
                <span className="flex items-center gap-1"><Activity className="w-4 h-4" /> {pNum(events.length)} رویداد</span>
              </div>
              
              {organizer?.bio && (
                <p className="text-sm text-gray-700 dark:text-gray-300 mb-4 whitespace-pre-wrap max-w-2xl leading-relaxed">
                  {organizer.bio}
                </p>
              )}

              {cleanUrl(organizer?.website) && (
                <a href={cleanUrl(organizer.website)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-brand-600 dark:text-brand-300 hover:underline">
                  <ExternalLink className="w-4 h-4" /> وب‌سایت
                </a>
              )}
            </div>
          </div>

          {/* Tabs */}
        <SlideGroup><div className="flex gap-4 border-b border-gray-200 dark:border-white/10 mb-6">
          <Choice
            selected={activeTab === 'ongoing'}
            pill="top-auto h-0.5 rounded-t-full bg-brand-600 dark:bg-brand-400"
            onClick={() => setActiveTab('ongoing')}
            className={`pb-3 text-sm font-bold ${activeTab === 'ongoing' ? 'text-brand-600 dark:text-brand-300' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'}`}
          >
            رویدادهای جاری ({pNum(ongoingEvents.length)})
          </Choice>
          <Choice
            selected={activeTab === 'past'}
            pill="top-auto h-0.5 rounded-t-full bg-brand-600 dark:bg-brand-400"
            onClick={() => setActiveTab('past')}
            className={`pb-3 text-sm font-bold ${activeTab === 'past' ? 'text-brand-600 dark:text-brand-300' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'}`}
          >
            رویدادهای تمام‌شده ({pNum(pastEvents.length)})
          </Choice>
        </div></SlideGroup>

        {/* Event List */}
        <div key={activeTab} className="columns-1 sm:columns-2 gap-4 space-y-4 screen-fade">
          {displayEvents.length === 0 ? (
            <div className="col-span-full py-10 flex flex-col items-center justify-center text-center">
              <Calendar className="w-12 h-12 text-gray-300 dark:text-gray-700 mb-3" />
              <p className="text-gray-500 dark:text-gray-400">رویدادی یافت نشد.</p>
            </div>
          ) : (
            displayEvents.map((event) => (
              <div 
                key={event.id}
                {...pressable(() => onEventClick(event))}
                className="group break-inside-avoid rounded-2xl border border-gray-200 dark:border-white/10 card hover:border-gray-300 dark:hover:border-white/20 cursor-pointer overflow-hidden relative"
              >
                <Cover src={event.imageUrl} tags={event.tags} bgIcon={event.bgIcon} className="w-full aspect-[16/10]" />
                <div className="p-4 relative z-10">
                  <h3 className="font-bold text-base mb-2 text-gray-900 dark:text-gray-100">{event.title}</h3>
                  <div className="flex flex-col gap-1.5 text-sm text-gray-600 dark:text-gray-400">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{eventTimeLabel(event)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span dir="auto" className="truncate text-right">{event.location?.address || (event as any).address || "مکان نامشخص"}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
