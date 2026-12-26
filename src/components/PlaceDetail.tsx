import React, { useState, useEffect, lazy, Suspense } from 'react';
import ScrollRow from './ScrollRow';
import { placeTypeLabel, hoursLabel, eventTimeLabel, pNum } from '../lib/format';
import { api, showToast } from '../lib/apiClient';
import { ArrowRight, MapPin, Map, Clock, Calendar, CheckCircle, X, Navigation, Compass, Camera, Share2, Flag } from 'lucide-react';
import { promptDialog } from '../lib/dialog';
import { absoluteUrl } from '../lib/router';
import { useEscape } from '../lib/useEscape';
import { useAppData } from '../lib/appData';
import { REPORT_REASONS } from './EventDetail';
import { Event } from '../types';
import { NavigationLinks } from './NavigationLinks';
const MiniMap = lazy(() => import('./MiniMap'));

interface PlaceDetailProps {
  place: any;
  onBack: () => void;
  onEventClick: (event: Event) => void;
  onPlaceClick?: (place: any) => void;
}

export function PlaceDetail({ place, onBack, onEventClick, onPlaceClick }: PlaceDetailProps) {
  const { requireLogin } = useAppData();
  const share = () => {
    const url = absoluteUrl(`/places/${place.id}`);
    if (navigator.share) navigator.share({ title: place.name, url }).catch(() => {});
    else navigator.clipboard?.writeText(url).then(() => showToast('لینک پاتوق کپی شد', 'success'));
  };
  const report = async () => {
    if (!requireLogin()) return;
    const reason = await promptDialog({ title: 'گزارش مشکل', message: 'چه مشکلی در اطلاعات این پاتوق وجود دارد؟', choices: [...REPORT_REASONS, 'تعطیل شده یا جابه‌جا شده'], confirmText: 'ارسال گزارش' });
    if (!reason) return;
    api<any>('/api/reports', { body: { targetType: 'PLACE', targetId: place.id, reason } }).then(r => showToast(r.message, 'success')).catch(() => {});
  };
  const actions = (light: boolean) => (
    <div className="flex items-center gap-2">
      <button onClick={report} aria-label="گزارش مشکل" className={light ? 'w-10 h-10 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/10' : 'p-2 text-gray-500'}><Flag className="w-5 h-5" /></button>
      <button onClick={share} aria-label="اشتراک‌گذاری" className={light ? 'w-10 h-10 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/10' : 'p-2 text-gray-500'}><Share2 className="w-5 h-5" /></button>
    </div>
  );
  const [placeData, setPlaceData] = useState<any>(null);
  const [nearbyPlaces, setNearbyPlaces] = useState<any[]>([]);
  const [nearbyEvents, setNearbyEvents] = useState<any[]>([]);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [activeModalImage, setActiveModalImage] = useState<string | null>(null);
  
  useEffect(() => {
    api(`/api/places/${place.id}`, { silent: true })
      .then(data => setPlaceData(data.data ? data.data : data))
      .catch(console.error);

    api(`/api/places/${place.id}/nearby-places`, { silent: true })
      .then(data => setNearbyPlaces(data || []))
      .catch(console.error);
      
    api(`/api/places/${place.id}/nearby-events`, { silent: true })
      .then(data => setNearbyEvents(data || []))
      .catch(console.error);

  }, [place.id]);

  useEscape(isMapModalOpen, () => setIsMapModalOpen(false));
  useEscape(isImageModalOpen, () => setIsImageModalOpen(false));

  const p = {
    ...place,
    ...(placeData || {})
  };
  p.imageUrl = placeData?.imageUrl || place?.imageUrl;
  p.events = placeData?.events || place?.events || [];

  return (
    <div className="fixed inset-0 liquid-bg z-[100] overflow-y-auto animate-in slide-in-from-bottom-full duration-300" dir="rtl">
      {p.imageUrl ? (
        <div className="relative h-72 sm:h-96 flex-shrink-0 glass overflow-hidden">
          <img 
            onClick={() => { setActiveModalImage(p.imageUrl || null); setIsImageModalOpen(true); }}
            loading="lazy" 
            src={p.imageUrl} 
            alt={p.name} 
            className="w-full h-full object-cover cursor-pointer" 
            style={{ 
              maskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.8) 45%, rgba(0,0,0,0) 100%)', 
              WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.8) 45%, rgba(0,0,0,0) 100%)' 
            }} 
          />
          <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-center bg-gradient-to-b from-black/60 via-black/20 to-transparent z-10">
            <button onClick={onBack} aria-label="بازگشت" className="w-10 h-10 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white hover:bg-black/60 transition-colors border border-white/10">
              <ArrowRight className="w-5 h-5" />
            </button>
            {actions(true)}
          </div>
          {/* Bottom fade gradient */}
          <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-[#18181b] dark:via-[#18181b]/80 dark:to-transparent pointer-events-none z-10" />
        </div>
      ) : (
        <div className="p-4 flex items-center gap-4 glass-soft border-b border-gray-200 dark:border-white/10 sticky top-0 z-10 backdrop-blur-md">
          <button onClick={onBack} aria-label="بازگشت" className="p-2 -mr-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors">
            <ArrowRight className="w-6 h-6" />
          </button>
          <span className="font-bold text-gray-800 dark:text-gray-100 truncate flex-1">{p.name}</span>
          {actions(false)}
        </div>
      )}

      <div className={`p-6 max-w-3xl mx-auto space-y-8 relative z-20 ${p.imageUrl ? '-mt-20 pt-2' : ''}`}>
        <div>
          <span className="inline-block bg-teal-100 text-teal-800 dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD] px-3 py-1 rounded-full text-xs font-bold mb-4">{placeTypeLabel(p.type)}</span>
                    {p.city && (
            <div className="flex items-center gap-1 mb-2 text-teal-600 dark:text-[#C4B5FD] font-bold text-sm bg-teal-50 dark:bg-[#8B5CF6]/10 w-fit px-3 py-1 rounded-full border border-teal-200 dark:border-[#8B5CF6]/20">
              <MapPin className="w-4 h-4" />
              {p.city}
            </div>
          )}
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">{p.name}</h1>
          <p className="text-gray-600 dark:text-gray-300 leading-relaxed">{p.description}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div 
            onClick={() => setIsMapModalOpen(true)}
            className="flex items-center justify-between p-4 glass-soft rounded-2xl border border-gray-100 dark:border-white/5 cursor-pointer hover:border-teal-500/50 dark:hover:border-[#8B5CF6]/50 transition-colors group"
          >
            <div className="flex items-center gap-3">
              <MapPin className="text-teal-600 dark:text-[#C4B5FD] w-6 h-6 shrink-0 group-hover:scale-110 transition-transform" />
              <div>
                <p className="text-xs text-gray-500 mb-1">آدرس پاتوق</p>
                <p className="text-sm font-bold text-gray-800 dark:text-gray-200">{p.address || 'ثبت نشده'}</p>
              </div>
            </div>
            <button 
              type="button"
              className="inline-flex items-center gap-1.5 bg-teal-50 dark:bg-[#8B5CF6]/10 text-teal-700 dark:text-[#C4B5FD] px-3 min-h-[40px] rounded-xl text-xs font-bold shrink-0 hover:bg-teal-100 dark:hover:bg-[#8B5CF6]/20 transition-colors"
            >
              <Map className="w-3.5 h-3.5" />
              روی نقشه
            </button>
          </div>

          <div className="flex items-center gap-3 p-4 glass-soft rounded-2xl border border-gray-100 dark:border-white/5">
            <Clock className="text-teal-600 dark:text-[#C4B5FD] w-6 h-6 shrink-0" />
            <div>
              <p className="text-xs text-gray-500 mb-1">ساعات کاری</p>
              <p className="text-sm font-bold text-gray-800 dark:text-gray-200">{hoursLabel(p.workingHours) || 'ثبت نشده'}</p>
            </div>
          </div>
        </div>

        {/* Gallery Section */}
        {p.galleryUrls && p.galleryUrls.length > 0 && (
          <div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <Camera className="text-teal-600 dark:text-[#C4B5FD]" /> گالری تصاویر
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {p.galleryUrls.map((url: string, i: number) => (
                <button type="button" key={i} aria-label={`بزرگ‌نمایی تصویر ${pNum(i + 1)}`} onClick={() => { setActiveModalImage(url); setIsImageModalOpen(true); }} className="rounded-xl overflow-hidden aspect-[4/3] bg-teal-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 relative group cursor-pointer">
                  <img 
                    src={url} 
                    alt={`تصویر گالری ${pNum(i + 1)}`}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors duration-300"></div>
                </button>
              ))}
            </div>
          </div>
        )}

        {p.events && p.events.length > 0 && (
          <div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <Calendar className="text-teal-600 dark:text-[#C4B5FD]" /> رویدادهای پیش رو در این مکان
            </h3>
            <ScrollRow className="flex overflow-x-auto gap-4 pb-4 snap-x">
              {p.events.map((ev: Event) => (
                <button type="button" key={ev.id} onClick={() => onEventClick(ev)} className="text-right min-w-[200px] sm:min-w-[240px] glass border rounded-2xl overflow-hidden snap-start cursor-pointer group hover:border-teal-500 transition-colors">
                  {ev.imageUrl ? (
                    <img loading="lazy" src={ev.imageUrl} alt={ev.title} className="w-full h-32 object-cover group-hover:scale-105 transition-transform duration-500" />
                  ) : (
                    <div className="w-full h-16 bg-gradient-to-l from-pink-100 via-violet-100 to-sky-100 dark:from-[#8B5CF6]/10 dark:via-white/5 dark:to-teal-500/10 flex items-center justify-center">
                      <Calendar aria-hidden className="text-violet-500/70 dark:text-[#C4B5FD]/60 w-6 h-6" />
                    </div>
                  )}
                  <div className="p-4">
                    <h4 className="font-bold text-gray-800 dark:text-gray-100 line-clamp-1">{ev.title}</h4>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 line-clamp-1">{eventTimeLabel(ev as any)}</p>
                  </div>
                </button>
              ))}
            </ScrollRow>
          </div>
        )}

        {nearbyEvents && nearbyEvents.length > 0 && (
          <div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <Calendar className="text-teal-600 dark:text-[#C4B5FD]" /> رویدادهای نزدیک
            </h3>
            <ScrollRow className="flex overflow-x-auto gap-4 pb-4 snap-x">
              {nearbyEvents.map((ev: Event) => (
                <button type="button" key={ev.id} onClick={() => onEventClick(ev)} className="text-right min-w-[200px] sm:min-w-[240px] glass border rounded-2xl overflow-hidden snap-start cursor-pointer group hover:border-teal-500 transition-colors">
                  {ev.imageUrl ? (
                    <img loading="lazy" src={ev.imageUrl} alt={ev.title} className="w-full h-32 object-cover group-hover:scale-105 transition-transform duration-500" />
                  ) : (
                    <div className="w-full h-16 bg-gradient-to-l from-pink-100 via-violet-100 to-sky-100 dark:from-[#8B5CF6]/10 dark:via-white/5 dark:to-teal-500/10 flex items-center justify-center">
                      <Calendar aria-hidden className="text-violet-500/70 dark:text-[#C4B5FD]/60 w-6 h-6" />
                    </div>
                  )}
                  <div className="p-4">
                    <h4 className="font-bold text-gray-800 dark:text-gray-100 line-clamp-1">{ev.title}</h4>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 line-clamp-1">{eventTimeLabel(ev as any)}</p>
                  </div>
                </button>
              ))}
            </ScrollRow>
          </div>
        )}

        {nearbyPlaces && nearbyPlaces.length > 0 && (
          <div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <MapPin className="text-teal-600 dark:text-[#C4B5FD]" /> پاتوق‌های نزدیک
            </h3>
            <ScrollRow className="flex overflow-x-auto gap-4 pb-4 snap-x">
              {nearbyPlaces.map((np: any) => (
                <button
                  type="button"
                  key={np.id} 
                  onClick={() => onPlaceClick?.(np)}
                  className="text-right min-w-[200px] glass border rounded-2xl overflow-hidden snap-start cursor-pointer group hover:border-teal-500 dark:hover:border-[#A78BFA] transition-colors"
                >
                  {np.imageUrl ? (
                    <img loading="lazy" src={np.imageUrl} alt={np.name} className="w-full h-24 object-cover group-hover:scale-105 transition-transform duration-500" />
                  ) : (
                    <div className="w-full h-16 bg-gradient-to-l from-pink-100 via-violet-100 to-sky-100 dark:from-[#8B5CF6]/10 dark:via-white/5 dark:to-teal-500/10 flex items-center justify-center">
                      <MapPin aria-hidden className="text-violet-500/70 dark:text-[#C4B5FD]/60 w-6 h-6" />
                    </div>
                  )}
                  <div className="p-3">
                    <h4 className="font-bold text-gray-800 dark:text-gray-100 text-sm truncate group-hover:text-teal-600 dark:group-hover:text-[#C4B5FD] transition-colors">{np.name}</h4>
                    <p className="text-xs text-gray-500 mt-1 truncate">{placeTypeLabel(np.type)}</p>
                  </div>
                </button>
              ))}
            </ScrollRow>
          </div>
        )}
      </div>

      {/* Map Modal for Place */}
      {isMapModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={() => setIsMapModalOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="glass-strong rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl border flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-white/10">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-teal-600 dark:text-[#C4B5FD]" />
                <h3 className="font-bold text-gray-900 dark:text-gray-100">{p.name} - نقشه و مسیریابی</h3>
              </div>
              <button 
                onClick={() => setIsMapModalOpen(false)}
                aria-label="بستن نقشه"
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 dark:text-gray-400 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            {p.lat && p.lng ? (
              <div className="flex-1 w-full glass-soft min-h-[320px] relative z-0">
                <Suspense fallback={<div className="min-h-[320px]" />}>
                  <MiniMap lat={Number(p.lat)} lng={Number(p.lng)} className="min-h-[320px]" fallback={<p className="p-6 text-sm text-gray-600 dark:text-gray-300">{p.address || 'نقشه در حال حاضر بارگذاری نمی‌شود.'}</p>} />
                </Suspense>
              </div>
            ) : (
              <p className="p-6 text-sm text-gray-600 dark:text-gray-300">{p.address || p.name}</p>
            )}

            <div className="p-4 glass-soft border-t border-gray-100 dark:border-white/10">
              <NavigationLinks lat={p.lat ? Number(p.lat) : null} lng={p.lng ? Number(p.lng) : null} query={p.address || p.name} />
            </div>
          </div>
        </div>
      )}

      {/* Image Modal */}
      {isImageModalOpen && (activeModalImage || p.imageUrl) && (
        <div className="fixed inset-0 z-[110] flex flex-col items-center justify-center p-4 bg-black/90 backdrop-blur-sm" onClick={() => setIsImageModalOpen(false)}>
          <button 
            onClick={() => setIsImageModalOpen(false)}
            aria-label="بستن تصویر"
            className="absolute top-4 left-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors z-10"
          >
            <X className="w-6 h-6" />
          </button>
          <div className="flex flex-col items-center flex-1 justify-center max-h-[calc(100vh-120px)] w-full">
            <img 
              src={activeModalImage || p.imageUrl} 
              alt={p.name}
              className="max-w-full max-h-full object-contain rounded-lg"
              onClick={(e) => e.stopPropagation()}
            />
            <p className="text-white mt-4 text-lg font-bold text-center shrink-0" onClick={(e) => e.stopPropagation()}>
              {p.name}
            </p>
          </div>

          {/* Thumbnails */}
          <div className="h-20 w-full mt-4 flex justify-center gap-2 overflow-x-auto shrink-0 pb-2" onClick={(e) => e.stopPropagation()}>
            {[p.imageUrl, ...(p.galleryUrls || [])].filter(Boolean).map((url, idx) => (
              <button type="button" key={idx} aria-label={`تصویر ${pNum(idx + 1)}`} onClick={() => setActiveModalImage(url)} className="h-full shrink-0">
              <img 
                src={url}
                alt=""
                className={`h-full w-auto aspect-square object-cover rounded-md cursor-pointer border-2 transition-all ${
                  (activeModalImage || p.imageUrl) === url ? 'border-teal-500 scale-105 opacity-100' : 'border-transparent opacity-50 hover:opacity-100'
                }`}
              />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


