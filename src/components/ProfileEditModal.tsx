import { Overlay } from './Overlay';
import React, { useState } from 'react';
import { X } from 'lucide-react';
import { User } from '../types';
import { useCities } from '../lib/cities';
import { useEscape } from '../lib/useEscape';
import { ImageInput } from './ImageInput';

interface ProfileEditModalProps {
  profile: User;
  onClose: () => void;
  onSave: (updatedProfile: Partial<User>) => Promise<void>;
}

export function ProfileEditModal({ profile, onClose, onSave }: ProfileEditModalProps) {
  const [formData, setFormData] = useState({
    name: profile.name || '',
    city: profile.city || '',
    bio: profile.bio || '',
    coverImage: profile.coverImage || '',
    organizerType: profile.organizerType || 'INDIVIDUAL',
    website: profile.website || '',
    instagram: profile.instagram || '',
  });
  const [loading, setLoading] = useState(false);
  const cities = useCities();
  useEscape(true, onClose);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSave(formData);
      onClose();
    } catch { /* toast shown; what was typed stays */ } finally {
      setLoading(false);
    }
  };

  return (
    <Overlay className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-in fade-in" dir="rtl">
      <div className="sheet rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-4 border-b sticky top-0 sheet z-10">
          <h2 className="font-bold text-lg text-gray-900 dark:text-white">ویرایش پروفایل عمومی</h2>
          <button onClick={onClose} aria-label="بستن" className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="p-6 overflow-y-auto">
          <form id="profile-edit-form" onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">نام (برند یا شخص)</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
                className="field w-full"
              />
            </div>
            
            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">شهرت</label>
              <input
                type="text"
                list="profile-cities"
                maxLength={50}
                value={formData.city}
                onChange={e => setFormData({ ...formData, city: e.target.value })}
                className="field w-full"
              />
              <datalist id="profile-cities">{cities.map(c => <option key={c} value={c} />)}</datalist>
              <p className="text-xs text-gray-500 mt-1">رویدادهای این شهر به‌صورت پیش‌فرض در صفحه کشف نمایش داده می‌شوند.</p>
            </div>

            {profile.role === 'ORGANIZER' && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">نوع فعالیت</label>
                <select
                  value={formData.organizerType}
                  onChange={e => setFormData({ ...formData, organizerType: e.target.value as 'INDIVIDUAL' | 'CORPORATE' })}
                  className="field w-full"
                >
                  <option value="INDIVIDUAL">حقیقی (شخص)</option>
                  <option value="CORPORATE">حقوقی (موسسه / گالری / سالن)</option>
                </select>
                <p className="text-xs text-gray-500 mt-1">این فیلد عمومی نیست و جهت بهینه‌سازی امکانات پنل شما استفاده می‌شود.</p>
              </div>
            )}
            
            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">درباره خودت</label>
              <textarea
                value={formData.bio || ''}
                onChange={e => setFormData({ ...formData, bio: e.target.value })}
                rows={3}
                placeholder="توضیحاتی در مورد فعالیت‌های شما..."
                className="field w-full resize-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">تصویر کاور پروفایل</label>
              <ImageInput label="تصویر کاور پروفایل" value={formData.coverImage} onChange={(coverImage) => setFormData(prev => ({ ...prev, coverImage }))} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">وب‌سایت</label>
                <input
                  type="text"
                  inputMode="url"
                  placeholder="example.com"
                  value={formData.website}
                  onChange={e => setFormData({ ...formData, website: e.target.value })}
                  className="field w-full"
                  dir="ltr"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">اینستاگرام</label>
                <input
                  type="text"
                  value={formData.instagram}
                  onChange={e => setFormData({ ...formData, instagram: e.target.value })}
                  className="field w-full"
                  dir="ltr"
                />
              </div>
            </div>
          </form>
        </div>

        <div className="p-4 border-t border-gray-100 dark:border-white/10 sheet sticky bottom-0">
          <button 
            type="submit"
            form="profile-edit-form"
            disabled={loading}
            className="w-full bg-brand-600 dark:bg-brand-700 text-white py-3 rounded-xl font-semibold hover:bg-brand-700 dark:hover:bg-brand-800 transition-colors disabled:opacity-50"
          >
            {loading ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
          </button>
        </div>
      </div>
    </Overlay>
  );
}
