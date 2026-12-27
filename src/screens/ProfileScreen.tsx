import React, { useState } from 'react';
import { Activity, Shield, LogOut, Trash2, Settings, Clock, XCircle, Edit3, MonitorSmartphone, MessageSquare, LifeBuoy, Users, Ticket, ChevronLeft, type LucideIcon } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import GamificationPanel from '../components/GamificationPanel';
import { ProfileEditModal } from '../components/ProfileEditModal';
import { useAppData } from '../lib/appData';
import { useAuth } from '../lib/AuthContext';
import { api, showToast } from '../lib/apiClient';
import { confirmDialog, promptDialog } from '../lib/dialog';
import { navigate } from '../lib/router';
import { pNum } from '../lib/format';
import { maskMobile } from '../lib/phone';
import { AccountSettings } from '../components/AccountSettings';
import { SiteFooter } from '../components/SiteFooter';

function NavRow({ icon: Icon, label, note, plain, onClick }: { icon: LucideIcon; label: string; note?: string; plain?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full min-h-[56px] px-4 flex items-center gap-3 text-right hover:bg-gray-50 dark:hover:bg-white/5">
      <Icon className="w-5 h-5 text-gray-500" />
      <span className="flex-1 font-semibold text-gray-900 dark:text-gray-100">{label}</span>
      {note && <span className="text-sm text-gray-500">{note}</span>}
      {!plain && <ChevronLeft className="w-4 h-4 text-gray-400" />}
    </button>
  );
}

export function ProfileScreen() {
  const { profile, setProfile, refreshProfile, rsvpEvents } = useAppData();
  const { logout } = useAuth();
  const [editing, setEditing] = useState(false);
  if (!profile) return <div className="h-40 rounded-2xl soft animate-pulse" />;

  const requestOrganizer = async () => {
    const note = await promptDialog({
      title: 'درخواست حساب برگزارکننده',
      message: 'از خودت، نوع برنامه‌هایی که برگزار می‌کنی و راه‌های ارتباطی (سایت/اینستاگرام) بنویس. تیم می‌ونت درخواستت رو بررسی می‌کنه.',
      multiline: true,
      minLength: 10,
      confirmText: 'ارسال درخواست',
      defaultValue: profile.organizerRequestNote || '',
    });
    if (!note) return;
    try {
      const res = await api<any>('/api/users/me/organizer-request', { body: { note } });
      showToast(res.message, 'success');
      refreshProfile();
    } catch { /* toast shown */ }
  };

  const clearHistory = async () => {
    const ok = await confirmDialog({
      title: 'پاک‌سازی تاریخچه بازدیدها',
      message: 'تاریخچه برنامه‌هایی که دیدی و پیشنهادها از روش ساخته می‌شه پاک می‌شه. ذخیره‌ها، ثبت‌نام‌ها و بلیت‌ها می‌مونن.',
      confirmText: 'پاک کن',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await api<any>('/api/users/me/history', { method: 'DELETE' });
      showToast(res.message, 'success');
    } catch { /* toast shown */ }
  };

  const setSmsReminders = async (on: boolean) => {
    setProfile(p => (p ? { ...p, smsReminders: on } as any : p));
    try {
      await api('/api/users/me/sms-preferences', { method: 'PUT', body: { reminders: on } });
    } catch {
      setProfile(p => (p ? { ...p, smsReminders: !on } as any : p));
    }
  };

  const signOutOthers = async () => {
    const ok = await confirmDialog({ title: 'خروج از دستگاه‌های دیگر', message: 'همه دستگاه‌هایی که با حسابت وارد شدن (به‌جز همین یکی) خارج می‌شن.', confirmText: 'خروج از بقیه' });
    if (!ok) return;
    try {
      const res = await api<any>('/api/auth/logout-all', { body: {} });
      showToast(res.message, 'success');
    } catch { /* toast shown */ }
  };

  const signOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const isOrganizer = profile.role === 'ORGANIZER' || profile.role === 'ADMIN';

  return (
    <div className="max-w-2xl mx-auto w-full space-y-6">
      <div className="flex flex-col items-center gap-4 pt-2">
        <Avatar name={profile.name} className="w-24 h-24 !text-3xl" />
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{profile.name}</h2>
          {profile.role !== 'USER' && <span className="inline-block mt-1 text-xs font-medium px-2.5 py-1 rounded-full bg-brand-600/10 text-brand-700 dark:bg-brand-600/10 dark:text-brand-300">{profile.role === 'ADMIN' ? 'مدیر می‌ونت' : 'برگزارکننده'}</span>}
          <p className="text-gray-600 dark:text-gray-400">
            {[profile.phone ? <bdi key="p" dir="ltr">{maskMobile(profile.phone)}</bdi> : null, profile.email ? <bdi key="e" dir="ltr">{profile.email}</bdi> : null, profile.city]
              .filter(Boolean).flatMap((part, i) => (i ? [' • ', part] : [part]))}
          </p>
          <button onClick={() => setEditing(true)} className="mt-1 px-3 py-2 text-sm text-brand-600 dark:text-brand-300 hover:underline inline-flex items-center gap-1"><Edit3 className="w-4 h-4" /> ویرایش پروفایل</button>
        </div>
      </div>

      <nav aria-label="بخش‌های حساب" className="card border rounded-2xl divide-y divide-[var(--line)] overflow-hidden">
        <NavRow icon={Ticket} label="بلیت‌ها و ذخیره‌ها" note={rsvpEvents.length ? `${pNum(rsvpEvents.length)} برنامه در پیش` : undefined} onClick={() => navigate('/tickets')} />
        <NavRow icon={Users} label="دوستان و همراه‌ها" onClick={() => navigate('/friends')} />
        {isOrganizer && <NavRow icon={Activity} label="پنل برگزارکننده" onClick={() => navigate('/organizer')} />}
        {profile.role === 'ADMIN' && <NavRow icon={Shield} label="مدیریت سیستم" onClick={() => navigate('/admin')} />}
        <NavRow icon={LogOut} label="خروج از حساب" plain onClick={signOut} />
      </nav>

      <GamificationPanel />

      {profile.role === 'USER' && (
        <div className="card border rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-1">خودت برنامه برگزار می‌کنی؟</h3>
            {profile.organizerStatus === 'PENDING' ? (
              <p className="text-sm text-gray-700 dark:text-gray-300 flex items-center gap-1"><Clock className="w-4 h-4" /> داریم درخواستت رو بررسی می‌کنیم. نتیجه رو با اعلان خبر می‌دیم.</p>
            ) : profile.organizerStatus === 'REJECTED' ? (
              <p className="text-sm text-red-600 flex items-center gap-1"><XCircle className="w-4 h-4" /> درخواست قبلیت تأیید نشد. می‌تونی با توضیح کامل‌تر دوباره بفرستی.</p>
            ) : (
              <p className="text-sm text-gray-600 dark:text-gray-400">با حساب برگزارکننده می‌تونی برنامه‌هات رو ثبت کنی و بلیت بفروشی. درخواستت رو تیم می‌ونت بررسی می‌کنه.</p>
            )}
          </div>
          {profile.organizerStatus !== 'PENDING' && (
            <button onClick={requestOrganizer} className="whitespace-nowrap px-6 py-2.5 bg-brand-600 dark:bg-brand-700 text-white rounded-xl font-semibold w-full md:w-auto">
              {profile.organizerStatus === 'REJECTED' ? 'درخواست دوباره' : 'ثبت درخواست'}
            </button>
          )}
        </div>
      )}

      <div className="card border rounded-2xl p-6">
        <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">حریم خصوصی و داده‌هات</h3>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6 leading-relaxed">برای پیشنهادهای بهتر از علایقت و برنامه‌هایی که دیدی استفاده می‌کنیم. هر وقت بخوای می‌تونی عوضشون کنی یا پاکشون کنی.</p>
        <div className="space-y-3">
          {profile.phone && (
            <label className="w-full flex items-center gap-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 cursor-pointer">
              <MessageSquare className="w-5 h-5 text-gray-500" />
              <span className="flex-1"><span className="block font-bold text-gray-900 dark:text-gray-100">پیامک یادآوری رویدادها</span><span className="text-xs text-gray-500">یه روز قبل از برنامه‌هایی که ثبت‌نام کردی. پیامک بلیت همیشه میاد.</span></span>
              <input type="checkbox" className="w-6 h-6 shrink-0 accent-brand-600 dark:accent-brand-400" checked={(profile as any).smsReminders !== false} onChange={(e) => setSmsReminders(e.target.checked)} aria-label="پیامک یادآوری رویدادها" />
            </label>
          )}
          <button onClick={signOutOthers} className="w-full flex items-center gap-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 hover:border-brand-600/50 text-right">
            <MonitorSmartphone className="w-5 h-5 text-gray-500" />
            <span><span className="block font-bold text-gray-900 dark:text-gray-100">خروج از دستگاه‌های دیگر</span><span className="text-xs text-gray-500">اگه روی یه دستگاه دیگه وارد شدی و دستت بهش نمی‌رسه</span></span>
          </button>
          <button onClick={() => navigate('/support')} className="w-full flex items-center gap-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 hover:border-brand-600/50 text-right">
            <LifeBuoy className="w-5 h-5 text-gray-500" />
            <span><span className="block font-bold text-gray-900 dark:text-gray-100">پشتیبانی</span><span className="text-xs text-gray-500">مشکل در خرید، بلیت یا حساب؟ بهمون بگو</span></span>
          </button>
          <button onClick={clearHistory} className="w-full flex items-center gap-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 hover:border-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 text-right">
            <Trash2 className="w-5 h-5 text-gray-500" />
            <span><span className="block font-bold text-gray-900 dark:text-gray-100">پاک‌سازی تاریخچه بازدیدها</span><span className="text-xs text-gray-500">برنامه‌هایی که دیدی</span></span>
          </button>
          <button onClick={() => navigate('/onboarding')} className="w-full flex items-center gap-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 hover:border-brand-600/50 text-right">
            <Settings className="w-5 h-5 text-gray-500" />
            <span><span className="block font-bold text-gray-900 dark:text-gray-100">ویرایش علایق من</span><span className="text-xs text-gray-500">تغییر تگ‌های مورد علاقه</span></span>
          </button>
        </div>
      </div>

      <AccountSettings />

      <SiteFooter />

      {editing && (
        <ProfileEditModal
          profile={profile as any}
          onClose={() => setEditing(false)}
          onSave={async (updatedData) => {
            const data = await api<any>(`/api/users/${profile.id}/profile`, { method: 'PUT', body: updatedData });
            setProfile(data.data);
            showToast('پروفایل با موفقیت بروزرسانی شد', 'success');
          }}
        />
      )}
    </div>
  );
}
