import { useState } from 'react';
import { Activity, Heart, LogOut, Settings, Shield, Star, Trash2, User as UserIcon, type LucideIcon } from 'lucide-react';
import type { User } from '../types';
import GamificationPanel from '../components/GamificationPanel';
import { AccountSettings } from '../components/AccountSettings';
import { ProfileEditModal } from '../components/ProfileEditModal';
import { apiFetch, errorMessage, showToast } from '../lib/apiClient';
import { useAuth } from '../lib/AuthContext';

interface ProfileScreenProps {
  profile: User;
  onProfileChange: (profile: User) => void;
  onNavigate: (tab: string) => void;
  onHistoryCleared: () => void;
}

const ROLE_LABELS = { ADMIN: 'مدیر سیستم', ORGANIZER: 'برگزارکننده', USER: 'کاربر عادی' };

function Tile({ icon: Icon, label, color, onClick }: { icon: LucideIcon; label: string; color: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="bg-gray-100 dark:bg-surface-2 border border-gray-200 dark:border-white/10 p-4 rounded-2xl flex flex-col items-center justify-center gap-3 hover:bg-teal-50 dark:hover:bg-white/5 transition-colors group">
      <span className={`w-12 h-12 rounded-full flex items-center justify-center group-hover:scale-110 transition-transform ${color}`}>
        <Icon className="w-6 h-6" />
      </span>
      <span className="font-bold text-gray-800 dark:text-gray-200 text-sm">{label}</span>
    </button>
  );
}

function SettingRow({ icon: Icon, title, hint, onClick }: { icon: LucideIcon; title: string; hint: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 p-4 rounded-xl border border-gray-200 dark:border-white/10 hover:border-teal-600/50 dark:hover:border-accent/50 hover:bg-teal-600/10 dark:hover:bg-accent/10 transition-all text-right">
      <span className="w-10 h-10 rounded-full bg-teal-50 dark:bg-white/5 flex items-center justify-center text-gray-600 dark:text-gray-400">
        <Icon className="w-5 h-5" />
      </span>
      <span>
        <span className="block font-bold text-gray-900 dark:text-gray-100">{title}</span>
        <span className="block text-xs text-gray-600 dark:text-gray-400">{hint}</span>
      </span>
    </button>
  );
}

export function ProfileScreen({ profile, onProfileChange, onNavigate, onHistoryCleared }: ProfileScreenProps) {
  const { logout, signIn } = useAuth();
  const [editing, setEditing] = useState(false);
  const [upgrading, setUpgrading] = useState(false);

  const becomeOrganizer = async () => {
    setUpgrading(true);
    try {
      const res = await apiFetch('/api/users/me/organizer', { method: 'POST' });
      if (!res.ok) return showToast(await errorMessage(res, 'ارتقای حساب ناموفق بود'), 'error');
      const { data, message } = await res.json();
      onProfileChange(data);
      showToast(message, 'success');
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    } finally {
      setUpgrading(false);
    }
  };

  const clearHistory = async () => {
    if (!confirm('تاریخچه بازدیدها، اشتراک‌ها و رویدادهای نشان‌شده پاک شود؟ ثبت‌نام‌ها و بلیت‌ها باقی می‌مانند.')) return;
    try {
      const res = await apiFetch('/api/users/me/interactions', { method: 'DELETE' });
      if (!res.ok) return showToast(await errorMessage(res, 'پاک‌سازی ناموفق بود'), 'error');
      showToast((await res.json()).message, 'success');
      onHistoryCleared();
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    }
  };

  /** Returns whether it worked, so the form stays open when it did not. */
  const saveProfile = async (changes: Partial<User>) => {
    try {
      const res = await apiFetch(`/api/users/${profile.id}/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      });
      if (!res.ok) {
        showToast(await errorMessage(res, 'خطا در بروزرسانی پروفایل'), 'error');
        return false;
      }
      onProfileChange((await res.json()).data);
      showToast('پروفایل با موفقیت بروزرسانی شد', 'success');
      return true;
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
      return false;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center gap-4 py-6 border-b border-gray-200 dark:border-white/10">
        <div className="w-24 h-24 bg-teal-600/20 dark:bg-accent/20 rounded-full flex items-center justify-center text-teal-600 dark:text-accent text-3xl font-bold">
          {profile.name?.charAt(0) || 'U'}
        </div>
        <div className="text-center">
          <h2 className="text-2xl font-bold text-olive dark:text-gray-100">{profile.name}</h2>
          <p className="text-gray-600 dark:text-gray-400 leading-relaxed"><bdi dir="ltr">{profile.email || profile.phone || signIn?.identifier || 'کاربر سیستم'}</bdi></p>
          <button onClick={() => setEditing(true)} className="mt-2 text-sm text-teal-600 dark:text-accent hover:underline">ویرایش پروفایل</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 md:gap-6 max-w-xl">
        <div className="bg-orange-50 dark:bg-orange-500/10 p-4 rounded-2xl flex flex-col items-center justify-center border border-orange-100 dark:border-orange-500/20">
          <Star className="w-8 h-8 text-orange-500 mb-2" />
          <span className="text-2xl font-bold text-orange-600">{profile.points}</span>
          <span className="text-sm text-orange-700 dark:text-orange-300">امتیاز شما</span>
        </div>
        <div className="bg-blue-50 dark:bg-blue-500/10 p-4 rounded-2xl flex flex-col items-center justify-center border border-blue-100 dark:border-blue-500/20">
          <UserIcon className="w-8 h-8 text-blue-500 mb-2" />
          <span className="text-sm font-bold text-blue-600">{ROLE_LABELS[profile.role]}</span>
          <span className="text-sm text-blue-700 dark:text-blue-300">سطح کاربری</span>
        </div>
      </div>

      <GamificationPanel userPoints={profile.points || 0} />

      <div className="grid grid-cols-2 gap-4">
        <Tile icon={Heart} label="بلیت‌ها و ذخیره‌ها" color="bg-red-500/10 text-red-500" onClick={() => onNavigate('saved')} />
        {profile.role !== 'USER' && (
          <Tile icon={Activity} label="پنل برگزارکننده" color="bg-emerald-500/10 text-emerald-500" onClick={() => onNavigate('organizer')} />
        )}
        {profile.role === 'ADMIN' && (
          <Tile icon={Shield} label="مدیریت سیستم" color="bg-teal-600/10 dark:bg-accent/10 text-teal-600 dark:text-accent" onClick={() => onNavigate('admin')} />
        )}
        <Tile icon={LogOut} label="خروج از حساب" color="bg-gray-500/10 text-gray-600 dark:text-gray-400" onClick={logout} />
      </div>

      {profile.role === 'USER' && (
        <div className="bg-teal-600/10 dark:bg-accent/10 border border-teal-600/20 dark:border-accent/20 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-olive dark:text-white mb-1 flex items-center gap-2">
              <Activity className="w-5 h-5 text-teal-600 dark:text-accent" />
              پنل برگزارکننده
            </h3>
            <p className="text-sm text-teal-600 dark:text-accent">با ارتقا به حساب برگزارکننده، می‌توانید رویدادهای خود را ثبت کنید و بلیت بفروشید.</p>
          </div>
          <button onClick={becomeOrganizer} disabled={upgrading} className="whitespace-nowrap px-6 py-2.5 bg-teal-600 dark:bg-accent text-white dark:text-black hover:bg-teal-700 dark:hover:bg-accent-hover rounded-xl font-bold transition-colors shadow-sm w-full md:w-auto disabled:opacity-50">
            ارتقای حساب
          </button>
        </div>
      )}

      <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 rounded-2xl p-6 shadow-sm">
        <h3 className="text-lg font-bold text-olive dark:text-gray-100 mb-4 flex items-center gap-2">
          <Shield className="w-5 h-5 text-teal-600 dark:text-accent" />
          حریم خصوصی و داده‌های شما
        </h3>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6 leading-relaxed">
          پیشنهادها بر اساس علایقی که انتخاب کرده‌اید مرتب می‌شوند. بازدیدها، نشان‌کردن‌ها و ثبت‌نام‌های شما هم ذخیره می‌شود و می‌توانید تاریخچه آن را پاک کنید.
        </p>
        <div className="space-y-3">
          <SettingRow icon={Trash2} title="پاک‌سازی داده‌های تعاملی" hint="تاریخچه بازدیدها، اشتراک‌ها و نشان‌شده‌ها" onClick={clearHistory} />
          <SettingRow icon={Settings} title="ویرایش علایق من" hint="تغییر تگ‌های مورد علاقه" onClick={() => onNavigate('onboarding')} />
        </div>
      </div>

      <AccountSettings />

      {editing && <ProfileEditModal profile={profile} onClose={() => setEditing(false)} onSave={saveProfile} />}
    </div>
  );
}
