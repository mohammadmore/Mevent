import React, { useRef } from 'react';
import { Compass, Users, Tent, User, PlusCircle } from 'lucide-react';

// Every tab always shows its name: icons alone are guesswork (people = friends or communities?).
function tabsFor(profile: any) {
  const tabs = [
    { id: 'discover', Icon: Compass, label: 'کشف' },
    { id: 'friends', Icon: Users, label: 'دوستان' },
    { id: 'hubs', Icon: Tent, label: 'اکیپ‌ها' },
    { id: 'profile', Icon: User, label: 'پروفایل' },
  ];
  // Organizers get "create" in the middle.
  if (profile?.role === 'ORGANIZER' || profile?.role === 'ADMIN') tabs.splice(2, 0, { id: 'create', Icon: PlusCircle, label: 'ایجاد' });
  return tabs;
}

export default function DockMenu({ activeTab, setActiveTab, profile, setShowQuickSearch }: any) {
  const containerRef = useRef<HTMLDivElement>(null);
  const navItems = tabsFor(profile);

  const handlePointerEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && e.buttons !== 1) return;
    if (!containerRef.current) return;
    // Sliding a finger along the bar switches tabs.
    for (const button of Array.from(containerRef.current.querySelectorAll<HTMLElement>('button[data-id]'))) {
      const rect = button.getBoundingClientRect();
      if (e.clientX >= rect.left && e.clientX <= rect.right) {
        const tabId = button.getAttribute('data-id');
        if (tabId && tabId !== activeTab) {
          setShowQuickSearch(false);
          setActiveTab(tabId);
        }
        break;
      }
    }
  };

  return (
    <nav aria-label="منوی اصلی" className="md:hidden absolute inset-x-0 bottom-0 sheet border-t pb-[env(safe-area-inset-bottom)] z-40">
      <div ref={containerRef} onPointerDown={handlePointerEvent} onPointerMove={handlePointerEvent} className="flex max-w-lg mx-auto touch-none select-none">
        {navItems.map(({ id, Icon, label }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              data-id={id}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => { setShowQuickSearch(false); setActiveTab(id); }}
              className={`flex-1 h-16 flex flex-col items-center justify-center gap-1 -outline-offset-2 ${isActive ? 'text-brand-700 dark:text-brand-300' : 'text-gray-500'}`}
            >
              <Icon aria-hidden className="w-6 h-6" strokeWidth={isActive ? 2.25 : 1.75} />
              <span className="text-xs font-medium leading-none">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** The same tabs as plain links in the header of wide screens. */
export function TopNav({ activeTab, setActiveTab, profile }: { activeTab: string; setActiveTab: (tab: string) => void; profile: any }) {
  return (
    <nav aria-label="منوی اصلی" className="hidden md:flex items-center gap-1">
      {tabsFor(profile).map(({ id, label }) => (
        <button key={id} aria-current={activeTab === id ? 'page' : undefined} onClick={() => setActiveTab(id)}
          className={`px-3.5 min-h-[40px] rounded-xl text-sm font-medium ${activeTab === id ? 'bg-brand-600/10 text-brand-700 dark:bg-brand-600/15 dark:text-brand-300' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5'}`}>
          {label}
        </button>
      ))}
    </nav>
  );
}
