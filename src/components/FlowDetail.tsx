import React, { useState, useEffect } from 'react';
import { api } from '../lib/apiClient';
import { DetailShell } from './DetailShell';
import { EventRow } from './EventRow';
import { Event } from '../types';

interface FlowDetailProps {
  flow: any;
  onBack: () => void;
  onEventClick: (event: Event) => void;
}

export function FlowDetail({ flow, onBack, onEventClick }: FlowDetailProps) {
  const [events, setEvents] = useState<Event[]>([]);
  
  const tag: string = flow.tag || flow.tags?.[0] || '';

  useEffect(() => {
    // A flow shows the events that carry its tag.
    api(`/api/events/nearby?tag=${encodeURIComponent(tag)}`, { silent: true })
      .then(data => setEvents(data.data || []))
      .catch(console.error);
  }, [tag]);

  return (
    <DetailShell kindLabel="جریان" title={flow.title || flow.name} description={flow.description} imageUrl={flow.imageUrl || flow.coverImage} onBack={onBack}>
      <section>
        <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-3">برنامه‌های این جریان</h2>
        {events.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {events.map((ev: Event) => <EventRow key={ev.id} event={ev} onSelect={onEventClick} />)}
          </div>
        ) : <p className="text-gray-500">فعلاً برنامه‌ای توی این جریان نیست.</p>}
      </section>
    </DetailShell>
  );
}
