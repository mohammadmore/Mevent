import React, { useState, useEffect } from 'react';
import { api } from '../lib/apiClient';
import { useAuth } from '../lib/AuthContext';
import { useToast } from './Toast';
import { Network, Search, Check } from 'lucide-react';
import { Event } from '../types';
import { saveContent } from '../lib/saveContent';
import { eventTimeLabel } from '../lib/format';

export default function ChainForm({ onSuccess, initialData, isAdmin }: any) {
  const { dbUserId } = useAuth();
  const { addToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEventIds, setSelectedEventIds] = useState<number[]>(initialData?.eventIds || []);
  const [search, setSearch] = useState('');
  
  const [formData, setFormData] = useState(initialData || {
    name: '',
    description: '',
    tags: [],
    status: 'PUBLISHED'
  });

  // An organizer picks from their own events; an admin from everyone's, found by name.
  useEffect(() => {
    if (!dbUserId) return;
    let stale = false;
    const load = async () => {
      if (!isAdmin) return (await api<{ data: Event[] }>(`/api/organizer/events?userId=${dbUserId}`, { silent: true })).data;
      const found = (await api<{ data: Event[] }>(`/api/admin/events?q=${encodeURIComponent(search)}`, { silent: true })).data;
      return found;
    };
    const timer = setTimeout(() => load().then(list => {
      if (stale) return;
      // Chosen events stay in the list while an admin searches for others.
      setEvents(prev => [...prev.filter(e => selectedEventIds.includes(e.id) && !list.some(x => x.id === e.id)), ...list]);
    }).catch(() => {}), search ? 300 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [dbUserId, isAdmin, search]);
  useEffect(() => {
    if (isAdmin && initialData?.events) setEvents(prev => [...initialData.events.filter((e: Event) => !prev.some(x => x.id === e.id)), ...prev]);
  }, [isAdmin, initialData]);

  const toggleEvent = (id: number) => {
    if (selectedEventIds.includes(id)) {
      setSelectedEventIds(selectedEventIds.filter(eid => eid !== id));
    } else {
      setSelectedEventIds([...selectedEventIds, id]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return addToast('نام زنجیره الزامی است', 'error');

    setLoading(true);
    try {
      const payload = {
        ...formData,
        eventIds: selectedEventIds, // Backend must handle assigning these events to the chain
      };

      await saveContent('chains', payload, { id: initialData?.id, isAdmin });
      onSuccess?.();
    } catch { /* toast shown */ }
    setLoading(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1">نام زنجیره (فستیوال/دوره)</label>
        <input 
          type="text" 
          className="w-full glass-soft border border-gray-200 dark:border-white/10 rounded-xl p-3 text-gray-900 dark:text-white" 
          value={formData.name} 
          onChange={e => setFormData({...formData, name: e.target.value})} 
        />
      </div>
      <div>
        <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1">توضیحات کلی</label>
        <textarea 
          className="w-full glass-soft border border-gray-200 dark:border-white/10 rounded-xl p-3 text-gray-900 dark:text-white h-24"
          value={formData.description || ''}
          onChange={e => setFormData({...formData, description: e.target.value})}
        ></textarea>
      </div>
      
      <div>
        <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">انتخاب رویدادهای زیرمجموعه</label>
        {isAdmin && (
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجوی نام رویداد..." aria-label="جستجوی رویداد"
            className="w-full mb-2 glass-soft border border-gray-200 dark:border-white/10 rounded-xl p-3 text-gray-900 dark:text-white" />
        )}
        <div className="glass-soft border border-gray-200 dark:border-white/10 rounded-xl max-h-64 overflow-y-auto p-2 space-y-2">
          {events.length === 0 ? (
            <p className="text-gray-500 text-center py-4">رویدادی یافت نشد</p>
          ) : (
            events.map(ev => (
              <button
                type="button"
                key={ev.id}
                aria-pressed={selectedEventIds.includes(ev.id)}
                onClick={() => toggleEvent(ev.id)}
                className={`w-full text-right p-3 rounded-lg flex items-center justify-between cursor-pointer border transition-colors ${
                  selectedEventIds.includes(ev.id) 
                    ? 'border-teal-500 bg-teal-500/10' 
                    : 'border-transparent hover:bg-gray-100 dark:hover:bg-white/5'
                }`}
              >
                <div>
                  <h4 className="text-gray-900 dark:text-white text-sm font-bold">{ev.title}</h4>
                  <p className="text-xs text-gray-600 dark:text-gray-400">{eventTimeLabel(ev)}</p>
                </div>
                {selectedEventIds.includes(ev.id) && <Check className="w-4 h-4 text-teal-400" />}
              </button>
            ))
          )}
        </div>
      </div>
      
      <button 
        type="submit" 
        disabled={loading}
        className="w-full bg-teal-600 hover:bg-teal-700 text-white py-3 rounded-xl font-bold disabled:opacity-50"
      >
        {loading ? 'در حال ذخیره...' : 'ذخیره زنجیره'}
      </button>
    </form>
  );
}
