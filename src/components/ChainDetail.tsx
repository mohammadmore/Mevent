import React, { useState, useEffect } from 'react';
import { api } from '../lib/apiClient';
import { DetailShell } from './DetailShell';
import { EventRow } from './EventRow';
import { Event } from '../types';

interface ChainDetailProps {
  chain: any;
  onBack: () => void;
  onEventClick: (event: Event) => void;
}

export function ChainDetail({ chain, onBack, onEventClick }: ChainDetailProps) {
  const [chainData, setChainData] = useState<any>(null);
  
  useEffect(() => {
    api(`/api/chains/${chain.id}`, { silent: true })
      .then(data => setChainData(data.data ? data.data : data))
      .catch(console.error);
  }, [chain.id]);

  const c = {
    ...chain,
    ...(chainData || {})
  };
  c.coverImage = chainData?.coverImage || chain?.coverImage;
  c.events = chainData?.events || chain?.events || [];

  return (
    <DetailShell kindLabel="فستیوال" title={c.title || c.name} description={c.description} imageUrl={c.imageUrl || c.coverImage} onBack={onBack}>
      {c.events.length > 0 && (
        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-3">برنامه‌های این فستیوال</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {c.events.map((ev: Event) => <EventRow key={ev.id} event={ev} onSelect={onEventClick} />)}
          </div>
        </section>
      )}
    </DetailShell>
  );
}
