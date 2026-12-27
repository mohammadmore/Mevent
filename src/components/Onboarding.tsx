import { useState, useEffect } from 'react';
import { api } from '../lib/apiClient';
import { Check } from 'lucide-react';

const PREDEFINED_TAGS = [
  '#فرهنگی', '#تکنولوژی', '#هنری', '#ورزشی', '#موسیقی',
  '#کارگاه', '#طبیعت‌گردی', '#تجاری', '#بازی', '#کتاب'
];

const SKIP_KEY = 'mevent_interests_skipped';
/** Remembered on this device; interests can be chosen any time from the profile. */
const skipOnboarding = (userId: number) => { try { localStorage.setItem(SKIP_KEY, String(userId)); } catch { /* asked again next time */ } };

export default function Onboarding({ userId, onComplete }: { userId: number, onComplete: () => void }) {
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [existingPreferences, setExistingPreferences] = useState<string[]>([]);

  useEffect(() => {
    api(`/api/users/${userId}/profile`, { silent: true })
      .then(data => {
        if (data.data?.preferences && data.data.preferences.length > 0) {
          const pref = typeof data.data.preferences === 'string' ? JSON.parse(data.data.preferences) : data.data.preferences;
          setExistingPreferences(pref);
          setSelectedTags(pref);
        }
      })
      .catch(() => {});
  }, [userId]);

  const toggleTag = (tag: string) => {
    if (selectedTags.includes(tag)) {
      setSelectedTags(selectedTags.filter(t => t !== tag));
    } else {
      setSelectedTags([...selectedTags, tag]);
    }
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      await api(`/api/users/${userId}/preferences`, { method: 'PUT', body: { preferences: selectedTags } });
      onComplete();
    } catch {
      // error toast already shown; stay on this screen so the choice is not lost
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full card border rounded-2xl overflow-hidden text-right" dir="rtl">
      <div className="flex-1 overflow-y-auto px-6 py-8">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-2 text-center">به چی علاقه داری؟</h1>
        <p className="text-gray-600 dark:text-gray-400 mb-8 leading-relaxed text-center text-sm">
          چند تا انتخاب کن تا برنامه‌های مناسب خودت رو اول ببینی.
        </p>

        <div className="flex flex-wrap gap-3 justify-center">
          {PREDEFINED_TAGS.map(tag => {
            const isSelected = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                onClick={() => toggleTag(tag)}
                className={`px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 border ${
 isSelected 
 ? 'bg-brand-600 dark:bg-brand-700 text-white border-brand-600 dark:border-brand-400 shadow-md' 
 : 'card text-gray-700 dark:text-gray-200 border-gray-300 dark:border-white/20 hover:border-brand-600/50 dark:hover:border-brand-600/50 hover:bg-brand-600/10 dark:hover:bg-brand-600/10'
 }`}
              >
                <div className="flex items-center gap-1.5">
                  {tag}
                  {isSelected && <Check className="w-3.5 h-3.5" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>
      
      <div className="p-6 border-t card">
        <button
          onClick={handleSave}
          disabled={loading || selectedTags.length === 0}
          className="w-full bg-brand-600 dark:bg-brand-700 text-white py-3 rounded-xl font-semibold flex items-center justify-center gap-2 hover:bg-brand-700 dark:hover:bg-brand-800 transition-colors disabled:opacity-50"
        >
          {loading ? 'در حال ذخیره...' : 'ذخیره و شروع'}
        </button>
        <button onClick={() => { skipOnboarding(userId); onComplete(); }} className="w-full mt-2 min-h-[44px] text-sm font-medium text-gray-600 dark:text-gray-400">فعلاً رد شو</button>
      </div>
    </div>
  );
}
