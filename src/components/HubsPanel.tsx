import React, { useState, useEffect } from 'react';
import { Choice, SlideGroup } from './Slide';
import { Users, PlusCircle, ArrowRight, Activity, Calendar, Check, Share2, Flag, Edit, Trash2 } from 'lucide-react';
import { Cover } from './Cover';
import { useAuth } from '../lib/AuthContext';
import { useAppData } from '../lib/appData';
import { api, showToast } from '../lib/apiClient';
import { confirmDialog, promptDialog } from '../lib/dialog';
import { uploadImage } from '../lib/upload';
import { absoluteUrl, useLocation } from '../lib/router';
import { StatusBadge } from './StatusBadge';
import { pNum } from '../lib/format';
import { REPORT_REASONS } from './EventDetail';

interface Hub { id: number; name: string; description?: string; type: string; imageUrl?: string; followersCount: number; isMember?: boolean; isOwner?: boolean; isPrivate?: boolean; status?: string; joinKey?: string | null }

interface Props {
  selectedHubId: number | null;
  onOpenHub: (id: number) => void;
  onBack: () => void;
}

export const HubsPanel = ({ selectedHubId, onOpenHub, onBack }: Props) => {
  const { dbUserId } = useAuth();
  const { requireLogin, openEvent } = useAppData();
  const [hubs, setHubs] = useState<Hub[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  // The open group is asked for on its own: a private one is in nobody's list, its link carries the key.
  const [opened, setOpened] = useState<Hub | null | undefined>(undefined);
  const { query } = useLocation();
  const linkKey = query.get('key') || '';
  const [hubEvents, setHubEvents] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState('عمومی');
  const [imageUrl, setImageUrl] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const fetchHubs = () => api<{ data: Hub[] }>('/api/hubs', { silent: true }).then(d => setHubs(d.data)).catch(() => setHubs([]));
  useEffect(() => { fetchHubs(); }, [dbUserId]);

  const selectedHub = opened;
  const keyParam = linkKey ? `?key=${encodeURIComponent(linkKey)}` : '';

  useEffect(() => {
    if (!selectedHubId) return;
    let stale = false;
    setHubEvents(null);
    setOpened(hubs?.find(h => h.id === selectedHubId));
    api<{ data: Hub }>(`/api/hubs/${selectedHubId}${keyParam}`, { silent: true }).then(d => { if (!stale) setOpened(d.data); }).catch(() => { if (!stale) setOpened(null); });
    api<{ data: any[] }>(`/api/hubs/${selectedHubId}/events${keyParam}`, { silent: true }).then(d => { if (!stale) setHubEvents(d.data); }).catch(() => { if (!stale) setHubEvents([]); });
    return () => { stale = true; };
  }, [selectedHubId, keyParam, dbUserId]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      setImageUrl(await uploadImage(file));
    } catch { /* toast shown */ } finally {
      setIsUploading(false);
    }
  };

  const startEdit = (hub: Hub) => {
    setName(hub.name); setDescription(hub.description || ''); setType(hub.type); setImageUrl(hub.imageUrl || '');
    setEditingId(hub.id);
    setCreating(true);
  };
  const closeForm = () => { setCreating(false); setEditingId(null); setName(''); setDescription(''); setImageUrl(''); setType('عمومی'); };

  const deleteHub = async (hub: Hub) => {
    if (!(await confirmDialog({ title: `حذف اکیپ «${hub.name}»`, message: 'اکیپ و فهرست اعضاش برای همیشه حذف می‌شه. رویدادها سر جاشون می‌مونن.', confirmText: 'حذف', danger: true }))) return;
    try {
      const res = await api<{ message: string }>(`/api/hubs/${hub.id}`, { method: 'DELETE' });
      showToast(res.message, 'success');
      fetchHubs();
      onBack();
    } catch { /* toast shown */ }
  };

  const handleCreateHub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = await api<{ data: Hub; message?: string }>(editingId ? `/api/hubs/${editingId}` : '/api/hubs', { method: editingId ? 'PUT' : 'POST', body: { name, description, type, imageUrl } });
      showToast(res.message || (res.data.status === 'PENDING' ? 'اکیپ ساخته شد و بعد از بررسی مدیر همه می‌بیننش.' : 'اکیپ ساخته شد.'), 'success');
      closeForm();
      setOpened(res.data);
      await fetchHubs();
      onOpenHub(res.data.id);
    } catch { /* toast shown */ } finally {
      setBusy(false);
    }
  };

  const toggleMembership = async (hub: Hub) => {
    if (!requireLogin()) return;
    setBusy(true);
    try {
      const res = await api<{ isMember: boolean; followersCount: number }>(`/api/hubs/${hub.id}/join`, { method: hub.isMember ? 'DELETE' : 'POST', body: hub.isMember ? undefined : { key: linkKey || undefined } });
      setOpened(prev => (prev && prev.id === hub.id ? { ...prev, isMember: res.isMember, followersCount: res.followersCount } : prev));
      setHubs(prev => (prev || []).map(h => h.id === hub.id ? { ...h, isMember: res.isMember, followersCount: res.followersCount } : h));
      if (hub.isPrivate) fetchHubs();
      showToast(res.isMember ? `به اکیپ «${hub.name}» پیوستید.` : `از اکیپ «${hub.name}» خارج شدید.`, 'success');
    } catch { /* toast shown */ } finally {
      setBusy(false);
    }
  };

  const shareHub = (hub: Hub) => {
    const key = hub.isPrivate ? hub.joinKey || linkKey : '';
    const url = absoluteUrl(`/hubs/${hub.id}${key ? `?key=${encodeURIComponent(key)}` : ''}`);
    if (navigator.share) navigator.share({ title: hub.name, url }).catch(() => {});
    else navigator.clipboard?.writeText(url).then(() => showToast('لینک اکیپ کپی شد.', 'success'));
  };

  const reportHub = async (hub: Hub) => {
    if (!requireLogin()) return;
    const reason = await promptDialog({ title: 'گزارش تخلف اکیپ', message: 'دلیل گزارش رو انتخاب کن یا بنویس.', choices: REPORT_REASONS, confirmText: 'ارسال گزارش' });
    if (!reason) return;
    api<any>('/api/reports', { body: { targetType: 'HUB', targetId: hub.id, reason } }).then(r => showToast(r.message, 'success')).catch(() => {});
  };

  const input = 'field w-full';
  const panel = 'card rounded-2xl p-6 shadow-sm border max-w-5xl mx-auto w-full relative';

  if (creating) {
    return (
      <div className={`${panel} max-w-2xl`}>
        <button onClick={closeForm} aria-label="بازگشت" className="absolute top-6 left-6 p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/5">
          <ArrowRight className="w-5 h-5 text-gray-700 dark:text-gray-300" />
        </button>
        <div className="flex items-center gap-3 mb-8">
          <div className="w-12 h-12 bg-brand-600/20 dark:bg-brand-600/20 rounded-xl flex items-center justify-center text-brand-600 dark:text-brand-300"><PlusCircle className="w-6 h-6" /></div>
          <div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{editingId ? 'ویرایش اکیپ' : 'ایجاد اکیپ جدید'}</h2>
            <p className="text-sm text-gray-500 mt-1">اکیپ خودت رو بساز و آدم‌های هم‌فکر رو دور هم جمع کن.</p>
          </div>
        </div>
        <form onSubmit={handleCreateHub} className="space-y-6">
          <label className="block">
            <span className="block text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">نام اکیپ</span>
            <input required type="text" value={name} onChange={(e) => setName(e.target.value)} className={input} placeholder="مثلا: علاقه‌مندان به هوش مصنوعی" />
          </label>
          <label className="block">
            <span className="block text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">توضیحات</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} className={`${input} min-h-[120px]`} placeholder="اکیپت درباره چیه؟" />
          </label>
          <div>
            <span className="block text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">تصویر اکیپ (اختیاری)</span>
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 soft rounded-xl overflow-hidden flex items-center justify-center shrink-0 border border-gray-300 dark:border-white/20">
                {imageUrl ? <img src={imageUrl} alt="" className="w-full h-full object-cover" /> : <Users className="w-8 h-8 text-gray-500" />}
              </div>
              <div className="flex-1">
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={handleFileUpload} disabled={isUploading} className="w-full text-sm text-gray-500" />
                {isUploading && <p className="text-xs text-brand-600 dark:text-brand-300 mt-2 font-medium">در حال آپلود...</p>}
              </div>
            </div>
          </div>
          <div>
            <span className="block text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">نوع اکیپ</span>
            <SlideGroup><div className="grid grid-cols-2 gap-4">
              {['عمومی', 'خصوصی'].map(t => (
                <Choice key={t} onClick={() => setType(t)} aria-pressed={type === t} selected={type === t} pill="rounded-xl bg-brand-600/10 dark:bg-brand-600/15 border border-brand-600 dark:border-brand-400" className={`p-4 rounded-xl border text-sm font-medium ${type === t ? 'border-transparent text-brand-600 dark:text-brand-300' : 'border-gray-300 dark:border-white/20 text-gray-700 dark:text-gray-300'}`}>{t}</Choice>
              ))}
            </div></SlideGroup>
            <p className="text-xs text-gray-500 mt-2">{type === 'خصوصی' ? 'توی فهرست‌ها دیده نمی‌شه؛ فقط کسی که لینکش رو از تو گرفته می‌تونه ببینه و عضو بشه.' : 'بعد از بررسی مدیر همه می‌بیننش.'}</p>
          </div>
          <button type="submit" disabled={busy || isUploading} className="w-full bg-brand-600 dark:bg-brand-700 text-white font-semibold py-3 rounded-xl disabled:opacity-50">
            {busy ? 'در حال ذخیره...' : editingId ? 'ذخیره' : 'ایجاد اکیپ'}
          </button>
        </form>
      </div>
    );
  }

  if (selectedHubId) {
    if (selectedHub === undefined) return <div className={`${panel} h-60 animate-pulse`} />;
    if (!selectedHub) {
      return (
        <div className={`${panel} text-center py-16`}>
          <p className="font-bold text-gray-800 dark:text-gray-100 mb-3">این اکیپ پیدا نشد.</p>
          <button onClick={onBack} className="text-sm font-bold text-brand-600 dark:text-brand-300">بازگشت به اکیپ‌ها</button>
        </div>
      );
    }
    return (
      <div className={panel}>
        <button onClick={onBack} aria-label="بازگشت" className="absolute top-6 left-6 p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/5 z-10">
          <ArrowRight className="w-5 h-5 text-gray-700 dark:text-gray-300" />
        </button>
        <div className="flex flex-col md:flex-row items-start md:items-center gap-6 mb-10 pb-10 border-b border-gray-200 dark:border-white/10">
          <Cover src={selectedHub.imageUrl} kind="hub" className="w-24 h-24 rounded-2xl shrink-0" />
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{selectedHub.name}</h2>
              <span className="text-xs font-semibold text-brand-600 dark:text-brand-300 bg-brand-600/10 dark:bg-brand-600/10 px-2.5 py-1 rounded-full">{selectedHub.type}</span>
              {selectedHub.status && selectedHub.status !== 'PUBLISHED' && <StatusBadge status={selectedHub.status} />}
            </div>
            <p className="text-gray-600 dark:text-gray-400 leading-relaxed mb-4">{selectedHub.description || 'بدون توضیحات'}</p>
            <div className="flex items-center gap-6 text-sm font-medium text-gray-700 dark:text-gray-300">
              <span className="flex items-center gap-2"><Users className="w-4 h-4" /> {pNum(selectedHub.followersCount)} عضو</span>
              <span className="flex items-center gap-2"><Activity className="w-4 h-4" /> {pNum(hubEvents?.length ?? 0)} رویداد پیش رو</span>
            </div>
          </div>
          <div className="flex gap-2 w-full md:w-auto">
            {!selectedHub.isOwner && (
              <button
                onClick={() => toggleMembership(selectedHub)}
                disabled={busy}
                className={`flex-1 md:flex-none px-8 py-3 rounded-xl font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2 ${selectedHub.isMember ? 'soft text-gray-800 dark:text-gray-200' : 'bg-brand-600 dark:bg-brand-700 text-white'}`}
              >
                {selectedHub.isMember ? <><Check className="w-4 h-4" /> عضوی</> : 'پیوستن'}
              </button>
            )}
            <button onClick={() => shareHub(selectedHub)} aria-label="اشتراک‌گذاری" className="p-3 rounded-xl soft"><Share2 className="w-5 h-5" /></button>
            {selectedHub.isOwner && selectedHub.status !== 'HIDDEN' && <button onClick={() => startEdit(selectedHub)} aria-label="ویرایش اکیپ" title="ویرایش" className="p-3 rounded-xl soft"><Edit className="w-5 h-5" /></button>}
            {selectedHub.isOwner && <button onClick={() => deleteHub(selectedHub)} aria-label="حذف اکیپ" title="حذف" className="p-3 rounded-xl soft text-red-600 dark:text-red-400"><Trash2 className="w-5 h-5" /></button>}
            {!selectedHub.isOwner && <button onClick={() => reportHub(selectedHub)} aria-label="گزارش تخلف" className="p-3 rounded-xl soft"><Flag className="w-5 h-5" /></button>}
          </div>
        </div>

        <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4">برنامه‌های اکیپ</h3>
        {hubEvents === null ? (
          <div className="h-40 rounded-2xl soft animate-pulse" />
        ) : hubEvents.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {hubEvents.map((event: any) => (
              <button key={event.id} onClick={() => openEvent(event)} className="text-right card border rounded-2xl overflow-hidden hover:border-gray-300 dark:hover:border-white/20 group relative">
                <Cover src={event.imageUrl} tags={event.tags} bgIcon={event.bgIcon} className="w-full aspect-[16/10]" />
                <div className="p-4">
                  <h4 className="font-bold text-lg text-gray-900 dark:text-gray-100 mb-2">{event.title}</h4>
                  <p className="text-sm text-gray-500 line-clamp-2">{event.description}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="soft rounded-2xl p-10 text-center">
            <Calendar className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500 font-medium">فعلاً برنامه‌ای توی این اکیپ نیست.</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-1">اکیپ‌ها</h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">عضو یه اکیپ شو یا اکیپ خودت رو بساز.</p>
        </div>
        <button onClick={() => { if (requireLogin()) setCreating(true); }} className="bg-brand-600 dark:bg-brand-700 text-white px-5 py-2.5 rounded-xl font-semibold flex items-center gap-2">
          <PlusCircle className="w-5 h-5" /> ایجاد اکیپ
        </button>
      </div>

      {hubs === null ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{[0, 1, 2].map(i => <div key={i} className="h-56 rounded-2xl soft animate-pulse" />)}</div>
      ) : hubs.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {hubs.map(hub => (
            <div key={hub.id} className="card border p-4 rounded-2xl flex flex-col">
              <button onClick={() => onOpenHub(hub.id)} className="flex items-start gap-3 w-full text-right">
                <Cover src={hub.imageUrl} kind="hub" className="w-14 h-14 rounded-xl shrink-0" iconClassName="w-6 h-6" />
                <span className="min-w-0">
                  <span className="block font-bold text-gray-900 dark:text-gray-100">{hub.name}</span>
                  <span className="block text-sm text-gray-500 mt-0.5 line-clamp-2">{hub.description || 'بدون توضیحات'}</span>
                </span>
              </button>
              <div className="flex items-center gap-3 w-full pt-3 mt-auto min-h-[52px]">
                <span className="text-sm text-gray-500">{pNum(hub.followersCount)} عضو</span>
                {!hub.isOwner && (
                  <button onClick={() => toggleMembership(hub)} disabled={busy} className={`text-sm font-semibold px-4 min-h-[40px] rounded-xl mr-auto ${hub.isMember ? 'soft text-gray-700 dark:text-gray-300' : 'bg-brand-600 dark:bg-brand-700 text-white'}`}>
                    {hub.isMember ? 'عضوی' : 'پیوستن'}
                  </button>
                )}
                {hub.isOwner && <span className="text-xs text-gray-500">سازنده</span>}
                {hub.status && hub.status !== 'PUBLISHED' && <StatusBadge status={hub.status} />}
                {hub.isPrivate && <span className="text-xs text-gray-500">خصوصی</span>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-16 card border rounded-2xl">
          <Users className="w-12 h-12 text-gray-400 mb-6" />
          <p className="text-center text-gray-900 dark:text-gray-100 font-bold text-xl mb-3">هنوز اکیپی نیست</p>
          <p className="text-center text-gray-500 mb-8 max-w-sm leading-relaxed">اولین اکیپ رو تو بساز.</p>
          <button onClick={() => { if (requireLogin()) setCreating(true); }} className="bg-brand-600 dark:bg-brand-700 text-white px-8 py-3 rounded-xl font-semibold flex items-center gap-2"><PlusCircle className="w-5 h-5" /> ایجاد اولین اکیپ</button>
        </div>
      )}
    </div>
  );
};
