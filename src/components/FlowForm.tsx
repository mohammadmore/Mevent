import React, { useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { useToast } from './Toast';

import { ImageInput } from './ImageInput';
import { saveContent } from '../lib/saveContent';

export default function FlowForm({ onSuccess, initialData, isAdmin }: any) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState(initialData || {
    title: '',
    name: '',
    description: '',
    tag: '',
    coverImage: ''
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title || !formData.tag) return addToast('عنوان و تگ الزامی است', 'error');
    setLoading(true);
    try {
      await saveContent('flows', {
        title: formData.title || formData.name,
        description: formData.description,
        tag: formData.tag,
        coverImage: formData.coverImage || formData.imageUrl,
        status: formData.status,
      }, { id: initialData?.id, isAdmin });
      onSuccess?.();
    } catch { /* toast shown */
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">عنوان جریان (مثلا: برای گیمرها)</label>
          <input required type="text" value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value, name: e.target.value })} className="field w-full" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">تگ مرتبط (برای فیلتر خودکار رویدادها، مثلا: گیم)</label>
          <input required type="text" value={formData.tag} onChange={e => setFormData({ ...formData, tag: e.target.value })} className="field w-full" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">توضیحات</label>
          <textarea required rows={3} value={formData.description || ''} onChange={e => setFormData({ ...formData, description: e.target.value })} className="field w-full"></textarea>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">آدرس تصویر کاور</label>
          <ImageInput label="آدرس تصویر کاور" value={formData.coverImage || ''} onChange={(coverImage) => setFormData((prev: any) => ({ ...prev, coverImage }))} />
        </div>
        <button type="submit" disabled={loading} className="w-full py-3 bg-brand-600 dark:bg-brand-700 text-white rounded-xl font-semibold hover:bg-brand-700 dark:hover:bg-brand-800 transition-colors disabled:opacity-50">
          {loading ? 'در حال ثبت...' : 'ثبت جریان'}
        </button>
      </form>
    </div>
  );
}
