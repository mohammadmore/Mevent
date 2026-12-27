import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Cover } from './Cover';
import ScrollRow from './ScrollRow';
import { placeTypeLabel, hoursLabel, eventTimeLabel, pNum } from '../lib/format';
import { api, showToast } from '../lib/apiClient';
import { ArrowRight, MapPin, Map, Clock, X, Share2, Flag } from 'lucide-react';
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
    <div className="fixed inset-0 page-bg z-[100] overflow-y-auto animate-in slide-in-from-bottom-full duration-300" dir="rtl">
      {p.imageUrl ? (
        <div className="relative h-56 sm:h-80 flex-shrink-0 card overflow-hidden">
          <img 
            onClick={() => { setActiveModalImage(p.imageUrl || null); setIsImageModalOpen(true); }}
            loading="lazy" 
            src={p.imageUrl} 
            alt={p.name} 
            className="w-full h-full object-cover cursor-pointer" 
          />
          <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-center bg-gradient-to-b from-black/60 via-black/20 to-transparent z-10">
            <button onClick={onBack} aria-label="بازگشت" className="w-10 h-10 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white hover:bg-black/60 transition-colors border border-white/10">
              <ArrowRight className="w-5 h-5" />
            </button>
            {actions(true)}
          </div>
        </div>
      ) : (
        <div className="p-4 flex items-center gap-4 sheet border-b sticky top-0 z-10">
          <button onClick={onBack} aria-label="بازگشت" className="p-2 -mr-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors">
            <ArrowRight className="w-6 h-6" />
          </button>
          <span className="font-bold text-gray-800 dark:text-gray-100 truncate flex-1">{p.name}</span>
          {actions(false)}
        </div>
      )}

      <div className={`px-4 py-6 max-w-3xl mx-auto space-y-8`}>
        <div>
          <p className="text-sm text-gray-500 mb-1">{[placeTypeLabel(p.type), p.city].filter(Boolean).join(' · ')}</p>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{p.name}</h1>
          <p className="text-gray-600 dark:text-gray-300 leading-relaxed">{p.description}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div 
            onClick={() => setIsMapModalOpen(true)}
            className="flex items-center justify-between p-4 card rounded-2xl border cursor-pointer hover:border-gray-300 dark:hover:border-white/20 group"
          >
            <div className="flex items-center gap-3">
              <MapPin className="text-brand-600 dark:text-brand-300 w-6 h-6 shrink-0 group-hover:scale-110 transition-transform" />
              <div>
                <p className="text-xs text-gray-500 mb-1">آدرس پاتوق</p>
                <p className="text-sm font-bold text-gray-800 dark:text-gray-200">{p.address || 'ثبت نشده'}</p>
              </div>
            </div>
            <button 
              type="button"
              className="inline-flex items-center gap-1.5 bg-brand-50 dark:bg-brand-600/10 text-brand-700 dark:text-brand-300 px-3 min-h-[40px] rounded-xl text-xs font-bold shrink-0 hover:bg-brand-100 dark:hover:bg-brand-600/20 transition-colors"
            >
              <Map className="w-3.5 h-3.5" />
              روی نقشه
            </button>
          </div>

          <div className="flex items-center gap-3 p-4 card rounded-2xl border">
            <Clock className="text-brand-600 dark:text-brand-300 w-6 h-6 shrink-0" />
            <div>
              <p className="text-xs text-gray-500 mb-1">ساعات کاری</p>
              <p className="text-sm font-bold text-gray-800 dark:text-gray-200">{hoursLabel(p.workingHours) || 'ثبت نشده'}</p>
            </div>
          </div>
        </div>

        {/* Gallery Section */}
        {p.galleryUrls && p.galleryUrls.length > 0 && (
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">گالری تصاویر</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {p.galleryUrls.map((url: string, i: number) => (
                <button type="button" key={i} aria-label={`بزرگ‌نمایی تصویر ${pNum(i + 1)}`} onClick={() => { setActiveModalImage(url); setIsImageModalOpen(true); }} className="rounded-xl overflow-hidden aspect-[4/3] bg-brand-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 relative group cursor-pointer">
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
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">رویدادهای پیش رو در این مکان</h2>
            <ScrollRow className="flex overflow-x-auto gap-4 pb-4 snap-x">
              {p.events.map((ev: Event) => (
                <button type="button" key={ev.id} onClick={() => onEventClick(ev)} className="text-right min-w-[200px] sm:min-w-[240px] card border rounded-2xl overflow-hidden snap-start cursor-pointer group hover:border-gray-300 dark:hover:border-white/20">
                  <Cover src={ev.imageUrl} tags={ev.tags} bgIcon={ev.bgIcon} className="w-full aspect-[16/10]" />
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
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">رویدادهای نزدیک</h2>
            <ScrollRow className="flex overflow-x-auto gap-4 pb-4 snap-x">
              {nearbyEvents.map((ev: Event) => (
                <button type="button" key={ev.id} onClick={() => onEventClick(ev)} className="text-right min-w-[200px] sm:min-w-[240px] card border rounded-2xl overflow-hidden snap-start cursor-pointer group hover:border-gray-300 dark:hover:border-white/20">
                  <Cover src={ev.imageUrl} tags={ev.tags} bgIcon={ev.bgIcon} className="w-full aspect-[16/10]" />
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
            <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">پاتوق‌های نزدیک</h2>
            <ScrollRow className="flex overflow-x-auto gap-4 pb-4 snap-x">
              {nearbyPlaces.map((np: any) => (
                <button
                  type="button"
                  key={np.id} 
                  onClick={() => onPlaceClick?.(np)}
                  className="text-right min-w-[200px] card border rounded-2xl overflow-hidden snap-start cursor-pointer group hover:border-brand-500 dark:hover:border-brand-400 transition-colors"
                >
                  <Cover src={np.imageUrl} kind="place" className="w-full aspect-[16/10]" iconClassName="w-8 h-8" />
                  <div className="p-3">
                    <h4 className="font-bold text-gray-800 dark:text-gray-100 text-sm truncate group-hover:text-brand-600 dark:group-hover:text-brand-300 transition-colors">{np.name}</h4>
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
          <div onClick={(e) => e.stopPropagation()} className="sheet rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl border flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-white/10">
              <div className="flex items-center gap-2">
                <MapPin className="w-5 h-5 text-brand-600 dark:text-brand-300" />
                <h3 className="font-bold text-gray-900 dark:text-gray-100">{p.name} - نقشه و مسیریابی</h3>
              </div>
              <button 
                onClick={() => setIsMapModalOpen(false)}
                aria-label="بستن نقشه"
                className="p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 dark:text-gray-400 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            {p.lat && p.lng ? (
              <div className="flex-1 w-full soft min-h-[320px] relative z-0">
                <Suspense fallback={<div className="min-h-[320px]" />}>
                  <MiniMap lat={Number(p.lat)} lng={Number(p.lng)} className="min-h-[320px]" fallback={<p className="p-6 text-sm text-gray-600 dark:text-gray-300">{p.address || 'نقشه الان باز نمی‌شه.'}</p>} />
                </Suspense>
              </div>
            ) : (
              <p className="p-6 text-sm text-gray-600 dark:text-gray-300">{p.address || p.name}</p>
            )}

            <div className="p-4 soft border-t border-gray-100 dark:border-white/10">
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
              className="max-w-full max-h-full object-contain rounded-xl"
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
                className={`h-full w-auto aspect-square object-cover rounded-xl cursor-pointer border-2 transition-all ${
                  (activeModalImage || p.imageUrl) === url ? 'border-brand-500 scale-105 opacity-100' : 'border-transparent opacity-50 hover:opacity-100'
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


