import { apiFetch, errorMessage, fetchList, showToast, uploadImage } from '../lib/apiClient';
import React, { useState, useEffect } from 'react';
import { Edit, Trash2, Users, PlusCircle, ArrowRight, Activity, Calendar } from 'lucide-react';
import { getEventBackgroundIcon } from '../lib/icons';
import { useDismiss } from '../lib/useDismiss';
import type { Event } from '../types';

export const HubsPanel = ({ userId, isAdmin, onNavigateToEvent }: { userId: number; isAdmin: boolean; onNavigateToEvent: (event: Event) => void }) => {
  const [hubs, setHubs] = useState<any[]>([]);
  const [view, setView] = useState<'list' | 'create' | 'detail'>('list');
  const [selectedHub, setSelectedHub] = useState<any>(null);
  
  // Create Hub state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  /** The community being edited; null while making a new one. */
  const [editing, setEditing] = useState<any>(null);
  const [hubEvents, setHubEvents] = useState<Event[]>([]);
  const [imageUrl, setImageUrl] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      setImageUrl(await uploadImage(file));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'بارگذاری تصویر ناموفق بود', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  useEffect(() => {
    fetchHubs();
  }, []);

  useDismiss(() => setView(view === 'create' && editing ? 'detail' : 'list'), view !== 'list');

  const hubId = selectedHub?.id;
  useEffect(() => {
    setHubEvents([]);
    if (!hubId) return;
    let stale = false;
    fetchList<Event>(`/api/hubs/${hubId}/events`).then((list) => !stale && setHubEvents(list)).catch(console.error);
    return () => {
      stale = true;
    };
  }, [hubId]);

  const openForm = (hub: any) => {
    setEditing(hub);
    setName(hub?.name ?? '');
    setDescription(hub?.description ?? '');
    setImageUrl(hub?.imageUrl ?? '');
    setView('create');
  };

  const deleteHub = async (hub: any) => {
    if (!confirm(`جامعه «${hub.name}» حذف شود؟ رویدادهای آن باقی می‌مانند.`)) return;
    try {
      const res = await apiFetch(`/api/hubs/${hub.id}`, { method: 'DELETE' });
      if (!res.ok) return showToast(await errorMessage(res, 'جامعه حذف نشد.'), 'error');
      setSelectedHub(null);
      setView('list');
      await fetchHubs();
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    }
  };

  const fetchHubs = async () => {
    try {
      setHubs(await fetchList('/api/hubs'));
    } catch (e) {
      console.error(e);
    }
  };

  const toggleFollow = async (hub: any) => {
    setIsSubmitting(true);
    try {
      const res = await apiFetch(`/api/hubs/${hub.id}/follow`, { method: 'POST' });
      if (!res.ok) return showToast(await errorMessage(res, 'خطا در دنبال کردن جامعه'), 'error');
      const updated = { ...hub, ...(await res.json()).data };
      setSelectedHub(updated);
      setHubs((list) => list.map((h) => (h.id === hub.id ? updated : h)));
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateHub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    
    setIsSubmitting(true);
    try {
      const res = await apiFetch(editing ? `/api/hubs/${editing.id}` : '/api/hubs', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, imageUrl: imageUrl || null })
      });
      if (res.ok) {
        const { data } = await res.json();
        await fetchHubs();
        if (editing) setSelectedHub({ ...editing, ...data });
        setView(editing ? 'detail' : 'list');
      } else {
        showToast(await errorMessage(res, 'خطا در ذخیره جامعه'), 'error');
      }
    } catch (error) {
      console.error(error);
      showToast('خطا در ارتباط با سرور', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (view === 'create') {
    return (
      <div className="h-full bg-white/90 dark:bg-surface rounded-2xl p-6 shadow-sm border border-gray-200 dark:border-white/10 max-w-2xl mx-auto w-full overflow-y-auto pb-24 md:pb-6 relative animate-in fade-in slide-in-from-bottom-4">
        <button aria-label="بازگشت" 
          onClick={() => setView(editing ? 'detail' : 'list')}
          className="absolute top-6 left-6 p-2 rounded-full hover:bg-white/5 transition-colors"
        >
          <ArrowRight className="w-5 h-5 text-gray-700 dark:text-gray-300" />
        </button>
        <div className="flex items-center gap-3 mb-8">
          <div className="w-12 h-12 bg-teal-600/20 dark:bg-accent/20 rounded-xl flex items-center justify-center text-teal-600 dark:text-accent">
            <PlusCircle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-olive dark:text-gray-100">{editing ? 'ویرایش جامعه' : 'ایجاد جامعه جدید'}</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">جامعه خود را بسازید و افراد هم‌فکر را دور هم جمع کنید.</p>
          </div>
        </div>
        
        <form onSubmit={handleCreateHub} className="space-y-6">
          <div>
            <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">نام جامعه</label>
            <input 
              required
              type="text" 
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-gray-100 dark:bg-surface-2 border border-gray-300 dark:border-white/20 rounded-xl px-4 py-3 text-sm outline-none focus:border-teal-600 dark:focus:border-accent focus:ring-2 focus:ring-teal-600 dark:focus:ring-accent/30 transition-all"
              placeholder="مثلا: علاقه‌مندان به عکاسی"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">توضیحات</label>
            <textarea 
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-gray-100 dark:bg-surface-2 border border-gray-300 dark:border-white/20 rounded-xl px-4 py-3 text-sm outline-none focus:border-teal-600 dark:focus:border-accent focus:ring-2 focus:ring-teal-600 dark:focus:ring-accent/30 transition-all min-h-[120px]"
              placeholder="درباره جامعه خود توضیح دهید..."
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">تصویر پروفایل جامعه (اختیاری)</label>
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 bg-white/5 rounded-xl overflow-hidden flex items-center justify-center shrink-0 border border-gray-300 dark:border-white/20">
                {imageUrl ? (
                  <img src={imageUrl} alt="Profile" className="w-full h-full object-cover" />
                ) : (
                  <Users className="w-8 h-8 text-gray-700 dark:text-gray-300" />
                )}
              </div>
              <div className="flex-1">
                <input 
                  type="file" 
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="w-full text-sm text-gray-400 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-semibold file:bg-teal-600/10 dark:bg-accent/10 file:text-teal-600 dark:text-accent hover:file:bg-teal-600/20 dark:bg-accent/20 transition-colors"
                  disabled={isUploading}
                />
                {isUploading && <p className="text-xs text-teal-600 dark:text-accent mt-2 font-medium">در حال آپلود...</p>}
              </div>
            </div>
          </div>
          <div className="pt-4">
            <button 
              type="submit" 
              disabled={isSubmitting}
              className="w-full bg-teal-600 dark:bg-accent text-white dark:text-black font-bold py-3.5 rounded-xl hover:bg-teal-700 dark:hover:bg-accent-hover transition-colors shadow-lg shadow-teal-600/20 dark:shadow-accent/20 disabled:opacity-50"
            >
              {isSubmitting ? 'در حال ذخیره...' : editing ? 'ثبت تغییرات' : 'ایجاد جامعه'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (view === 'detail' && selectedHub) {
    const canManage = selectedHub.ownerId === userId || isAdmin;
    return (
      <div className="h-full bg-white/90 dark:bg-surface rounded-2xl p-6 shadow-sm border border-gray-200 dark:border-white/10 max-w-5xl mx-auto w-full overflow-y-auto pb-24 md:pb-6 relative animate-in fade-in slide-in-from-bottom-4">
        <button aria-label="بازگشت" 
          onClick={() => setView('list')}
          className="absolute top-6 left-6 p-2 rounded-full hover:bg-white/5 transition-colors z-10"
        >
          <ArrowRight className="w-5 h-5 text-gray-700 dark:text-gray-300" />
        </button>
        
        <div className="flex flex-col md:flex-row items-start md:items-center gap-6 mb-10 pb-10 border-b border-gray-200 dark:border-white/10">
          <div className="w-24 h-24 bg-teal-600/10 dark:bg-accent/10 rounded-2xl overflow-hidden flex items-center justify-center text-teal-600 dark:text-accent shrink-0 border border-teal-600/20 dark:border-accent/20 shadow-inner">
            {selectedHub.imageUrl ? (
               <img src={selectedHub.imageUrl} alt={selectedHub.name} className="w-full h-full object-cover" />
            ) : (
               <Users className="w-12 h-12" />
            )}
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h2 className="text-3xl font-bold text-olive dark:text-gray-100">{selectedHub.name}</h2>
            </div>
            <p className="text-gray-500 dark:text-gray-400 leading-relaxed mb-4">{selectedHub.description || 'بدون توضیحات'}</p>
            <div className="flex items-center gap-6 text-sm font-medium text-gray-700 dark:text-gray-300">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-gray-600 dark:text-gray-400" />
                <span>{selectedHub.followersCount} دنبال‌کننده</span>
              </div>
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-gray-600 dark:text-gray-400" />
                <span>{hubEvents.length} رویداد</span>
              </div>
            </div>
          </div>
          <button
            onClick={() => toggleFollow(selectedHub)}
            disabled={isSubmitting}
            aria-pressed={selectedHub.isFollowing}
            className="w-full md:w-auto bg-teal-600 dark:bg-accent text-white dark:text-black px-8 py-3 rounded-xl font-bold hover:bg-teal-700 dark:hover:bg-accent-hover transition-colors shadow-lg disabled:opacity-50"
          >
            {selectedHub.isFollowing ? 'لغو دنبال کردن' : 'دنبال کردن'}
          </button>
          {canManage && (
            <div className="flex gap-2">
              <button aria-label="ویرایش جامعه" onClick={() => openForm(selectedHub)} className="p-3 rounded-xl border border-gray-300 dark:border-white/20"><Edit className="w-5 h-5" /></button>
              <button aria-label="حذف جامعه" onClick={() => deleteHub(selectedHub)} className="p-3 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400"><Trash2 className="w-5 h-5" /></button>
            </div>
          )}
        </div>

        <div>
          <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-6 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-teal-600 dark:text-accent" />
            رویدادهای جامعه
          </h3>
          {hubEvents.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {hubEvents.map((event: any) => (
                <div 
                  key={event.id} 
                  onClick={() => onNavigateToEvent(event)}
                  className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 rounded-2xl overflow-hidden hover:shadow-xl transition-all duration-300 group cursor-pointer relative"
                >
                  {getEventBackgroundIcon(event.bgIcon, event.tags || [], false)}
                  {event.imageUrl ? (
                    <div className="w-full h-40 bg-white/5 overflow-hidden relative z-0">
                      <img src={event.imageUrl} alt={event.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                    </div>
                  ) : (
                    <div className="w-full h-40 bg-teal-600/10 dark:bg-accent/10 flex items-center justify-center">
                      <Calendar className="w-12 h-12 text-teal-600/60 dark:text-accent/60" />
                    </div>
                  )}
                  <div className="p-4">
                    <h4 className="font-bold text-lg text-gray-900 dark:text-gray-100 mb-2 group-hover:text-teal-600 dark:group-hover:text-accent transition-colors">{event.title}</h4>
                    <p className="text-sm text-gray-500 dark:text-gray-400 line-clamp-2">{event.description}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-gray-100 dark:bg-surface-2 rounded-2xl p-10 flex flex-col items-center justify-center text-center border border-gray-200 dark:border-white/10 border-dashed">
              <Calendar className="w-12 h-12 text-gray-600 dark:text-gray-300 mb-4" />
              <p className="text-gray-500 dark:text-gray-400 font-medium">هیچ رویدادی در این جامعه ثبت نشده است.</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full bg-white/90 dark:bg-surface rounded-2xl p-6 shadow-sm border border-gray-200 dark:border-white/10 max-w-5xl mx-auto w-full overflow-y-auto pb-24 md:pb-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8 pb-6 border-b border-gray-200 dark:border-white/10">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-1">جوامع و هاب‌ها</h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">جوامع مورد علاقه خود را پیدا کنید یا بسازید.</p>
        </div>
        <button 
          onClick={() => openForm(null)} 
          className="bg-teal-600 dark:bg-accent text-white dark:text-black px-5 py-2.5 rounded-xl font-bold hover:bg-teal-700 dark:hover:bg-accent-hover shadow-md shadow-teal-600/20 dark:shadow-accent/20 transition-colors flex items-center gap-2"
        >
          <PlusCircle className="w-5 h-5" />
          ایجاد جامعه
        </button>
      </div>
      
      {hubs.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {hubs.map(hub => (
            <div 
              key={hub.id} 
              onClick={() => { setSelectedHub(hub); setView('detail'); }}
              className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 p-6 rounded-2xl shadow-sm hover:shadow-xl hover:border-teal-600/20 dark:hover:border-accent/20 transition-all cursor-pointer flex flex-col items-center text-center group"
            >
              <div className="w-20 h-20 bg-teal-600/10 dark:bg-accent/10 rounded-full overflow-hidden flex items-center justify-center text-teal-600 dark:text-accent mb-4 group-hover:scale-110 group-hover:border-4 group-hover:border-teal-600/20 dark:group-hover:border-accent/20 transition-all duration-300 shadow-inner">
                {hub.imageUrl ? (
                   <img src={hub.imageUrl} alt={hub.name} className="w-full h-full object-cover" />
                ) : (
                   <Users className="w-10 h-10" />
                )}
              </div>
              <h3 className="font-bold text-gray-900 dark:text-gray-100 text-lg mb-2">{hub.name}</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4 line-clamp-2">{hub.description || 'بدون توضیحات'}</p>
              <div className="flex items-center justify-center gap-3 w-full border-t border-white/5 pt-4 mt-auto">
                <span className="text-xs font-semibold text-teal-600 dark:text-accent bg-teal-600/10 dark:bg-accent/10 px-2.5 py-1 rounded-full border border-teal-600/20 dark:border-accent/20">
                  {hub.followersCount} دنبال‌کننده
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 bg-gray-100 dark:bg-surface-2 rounded-2xl border border-gray-200 dark:border-white/10 border-dashed">
          <div className="w-24 h-24 bg-white/90 dark:bg-surface rounded-full flex items-center justify-center mb-6 shadow-sm border border-gray-200 dark:border-white/10">
            <Users className="w-12 h-12 text-gray-700 dark:text-gray-300" />
          </div>
          <p className="text-center text-gray-900 dark:text-gray-100 font-bold text-xl mb-3">هنوز جامعه‌ای وجود ندارد</p>
          <p className="text-center text-gray-500 dark:text-gray-400 mb-8 max-w-sm leading-relaxed">اولین نفری باشید که جامعه خود را می‌سازد و افراد هم‌فکر را دور هم جمع می‌کند.</p>
          <button 
            onClick={() => openForm(null)}
            className="bg-teal-600 dark:bg-accent text-white dark:text-black px-8 py-3 rounded-xl font-bold hover:bg-teal-700 dark:hover:bg-accent-hover shadow-lg transition-colors flex items-center gap-2"
          >
            <PlusCircle className="w-5 h-5" />
            ایجاد اولین جامعه
          </button>
        </div>
      )}
    </div>
  );
};
