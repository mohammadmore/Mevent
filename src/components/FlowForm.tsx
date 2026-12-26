import React, { useState } from 'react';
import { apiFetch, errorMessage, showToast } from '../lib/apiClient';
import { Sparkles } from 'lucide-react';

export default function FlowForm({ onSuccess, initialData }: any) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    title: initialData?.title || '',
    description: initialData?.description || '',
    tag: initialData?.tags?.[0] || '',
    coverImage: initialData?.coverImage || ''
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title || !formData.tag) return showToast('عنوان و تگ الزامی است', 'error');
    setLoading(true);
    try {
      const res = await apiFetch(initialData ? `/api/flows/${initialData.id}` : '/api/flows', {
        method: initialData ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: formData.title,
          description: formData.description,
          coverImage: formData.coverImage,
          // The form edits the first tag; keep any others.
          tags: [formData.tag.trim(), ...(initialData?.tags || []).slice(1)],
        }),
      });
      if (res.ok) {
        showToast('جریان با موفقیت ثبت شد', 'success');
        if (onSuccess) onSuccess();
      } else {
        showToast(await errorMessage(res, 'خطا در ثبت'), 'error');
      }
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <h2 className="text-2xl font-bold text-olive dark:text-gray-100 mb-6 flex items-center gap-2">
        <Sparkles className="w-6 h-6 text-teal-600 dark:text-accent" />
        {initialData ? 'ویرایش جریان' : 'ایجاد جریان جدید'}
      </h2>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm text-gray-500 dark:text-gray-400 mb-1">عنوان جریان (مثلا: برای گیمرها)</label>
          <input required type="text" value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl bg-white/50 dark:bg-black/50 text-gray-800 dark:text-gray-100" />
        </div>
        <div>
          <label className="block text-sm text-gray-500 dark:text-gray-400 mb-1">تگ مرتبط (برای فیلتر خودکار رویدادها، مثلا: گیم)</label>
          <input required type="text" value={formData.tag} onChange={e => setFormData({ ...formData, tag: e.target.value })} className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl bg-white/50 dark:bg-black/50 text-gray-800 dark:text-gray-100" />
        </div>
        <div>
          <label className="block text-sm text-gray-500 dark:text-gray-400 mb-1">توضیحات</label>
          <textarea required rows={3} value={formData.description || ''} onChange={e => setFormData({ ...formData, description: e.target.value })} className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl bg-white/50 dark:bg-black/50 text-gray-800 dark:text-gray-100"></textarea>
        </div>
        <div>
          <label className="block text-sm text-gray-500 dark:text-gray-400 mb-1">آدرس تصویر کاور</label>
          <input type="url" value={formData.coverImage} onChange={e => setFormData({ ...formData, coverImage: e.target.value })} className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl bg-white/50 dark:bg-black/50 text-gray-800 dark:text-gray-100 text-left" dir="ltr" />
        </div>
        <button type="submit" disabled={loading} className="w-full py-3 bg-teal-600 text-white dark:bg-accent dark:text-gray-900 rounded-xl font-bold hover:bg-teal-700 dark:hover:bg-accent-hover transition-colors disabled:opacity-50">
          {loading ? 'در حال ثبت...' : 'ثبت جریان'}
        </button>
      </form>
    </div>
  );
}
