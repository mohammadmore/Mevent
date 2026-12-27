import React, { useState, useEffect } from 'react';
import { api } from '../lib/apiClient';
import { DetailShell } from './DetailShell';

interface VibeDetailProps {
  vibe: any;
  onBack: () => void;
}

export function VibeDetail({ vibe, onBack }: VibeDetailProps) {
  const [vibeData, setVibeData] = useState<any>(null);
  
  useEffect(() => {
    api(`/api/vibes/${vibe.id}`, { silent: true })
      .then(data => setVibeData(data.data ? data.data : data))
      .catch(console.error);
  }, [vibe.id]);

  const v = {
    ...vibe,
    ...(vibeData || {})
  };
  v.imageUrl = vibeData?.imageUrl || vibe?.imageUrl || (vibeData?.imageUrls && vibeData.imageUrls[0]) || (vibe?.imageUrls && vibe.imageUrls[0]);
  v.imageUrls = vibeData?.imageUrls || vibe?.imageUrls || [];
  v.places = vibeData?.places || vibe?.places || [];

  return (
    <DetailShell kindLabel="حال و هوا" title={v.title || v.name} description={v.description} imageUrl={v.imageUrl || v.coverImage} onBack={onBack}>
      {((v.bestTimeToExperience || v.bestTime) || v.areaName) && (
        <dl className="card border rounded-2xl divide-y divide-[var(--line)] px-4">
          {(v.bestTimeToExperience || v.bestTime) && <div className="py-3 flex justify-between gap-4"><dt className="text-gray-500">بهترین وقتش</dt><dd className="font-semibold text-gray-900 dark:text-gray-100">{v.bestTimeToExperience || v.bestTime}</dd></div>}
          {v.areaName && <div className="py-3 flex justify-between gap-4"><dt className="text-gray-500">محله</dt><dd className="font-semibold text-gray-900 dark:text-gray-100">{v.areaName}</dd></div>}
        </dl>
      )}
    </DetailShell>
  );
}
