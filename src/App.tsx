import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Bell, MapPin, MessageCircle, Moon, Plane, Search, Sun, X } from 'lucide-react';
import type { Chain, Event, Flow, Place, User, Vibe } from './types';
import { ChainDetail } from './components/ChainDetail';
import DockMenu from './components/DockMenu';
import { EventDetail } from './components/EventDetail';
import { EventFinder } from './components/EventFinder';
import { FlowDetail } from './components/FlowDetail';
import { HubsPanel } from './components/HubsPanel';
import Onboarding from './components/Onboarding';
import { OrganizerPublicProfile } from './components/OrganizerPublicProfile';
import { PaymentModal } from './components/PaymentModal';
import { PlaceDetail } from './components/PlaceDetail';
import { VibeDetail } from './components/VibeDetail';
import { apiFetch, fetchList, showToast } from './lib/apiClient';
import { useAuth } from './lib/AuthContext';
import { externalUrl } from './lib/format';
import { useDismiss } from './lib/useDismiss';
import { useMyEvents } from './lib/useMyEvents';
import { useNotifications } from './lib/useNotifications';
import { DiscoverScreen } from './screens/DiscoverScreen';
import { LoginScreen } from './screens/LoginScreen';
import { NotificationsScreen, upcomingReminders } from './screens/NotificationsScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { SavedScreen } from './screens/SavedScreen';

// Large screens that most visits never open.
const AdminPanel = lazy(() => import('./components/AdminPanel'));
const CreatePanel = lazy(() => import('./components/CreatePanel'));
const MapComponent = lazy(() => import('./components/MapComponent'));
const OrganizerPanel = lazy(() => import('./components/OrganizerPanel'));
const TripPlannerModal = lazy(() => import('./components/TripPlannerModal'));

function Spinner() {
  return (
    <div role="status" aria-label="در حال بارگذاری" className="flex items-center justify-center h-full py-10">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600 dark:border-accent" />
    </div>
  );
}

function Retry({ onRetry, onLogout }: { onRetry: () => void; onLogout: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-6">
      <p className="text-gray-700 dark:text-gray-300">ارتباط با سرور برقرار نشد.</p>
      <button onClick={onRetry} className="px-6 py-2.5 bg-teal-600 dark:bg-accent text-white dark:text-black rounded-xl font-bold">تلاش دوباره</button>
      <button onClick={onLogout} className="text-sm text-gray-600 dark:text-gray-400 hover:underline">خروج از حساب</button>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-white dark:bg-[#0f0f11] flex justify-center font-sans text-right text-gray-900 dark:text-gray-100 transition-colors duration-500" dir="rtl">
      <div className="w-full max-w-7xl mx-auto bg-white dark:bg-[#141417] h-dvh shadow-2xl overflow-hidden flex flex-col relative border-x border-gray-100 dark:border-white/5">
        {children}
      </div>
    </div>
  );
}

const panel = (width: string) =>
  `bg-white/90 dark:bg-surface rounded-2xl p-6 shadow-sm border border-gray-200 dark:border-white/10 ${width} mx-auto w-full`;

function useTheme() {
  const [isDark, setIsDark] = useState(() => localStorage.getItem('mevent_theme') !== 'light');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem('mevent_theme', isDark ? 'dark' : 'light');
  }, [isDark]);
  return [isDark, () => setIsDark((v) => !v)] as const;
}

export default function App() {
  const { signedIn, dbUserId, loading: authLoading, syncFailed, retrySync, logout } = useAuth();
  const [isDark, toggleTheme] = useTheme();
  const [profile, setProfile] = useState<User | null>(null);
  const [profileFailed, setProfileFailed] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!dbUserId) return setProfile(null);
    setProfileFailed(false);
    try {
      const res = await apiFetch(`/api/users/${dbUserId}/profile`);
      if (!res.ok) throw new Error(`Profile failed with status ${res.status}`);
      setProfile((await res.json()).data);
    } catch (err) {
      console.error(err);
      setProfileFailed(true);
    }
  }, [dbUserId]);
  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  if (authLoading) return <Shell><Spinner /></Shell>;
  if (!signedIn) return <Shell><LoginScreen /></Shell>;
  if (syncFailed) return <Shell><Retry onRetry={retrySync} onLogout={logout} /></Shell>;
  // While switching accounts, the old profile must not be shown for the new user.
  if (!dbUserId || !profile || Number(profile.id) !== dbUserId) {
    return <Shell>{profileFailed ? <Retry onRetry={loadProfile} onLogout={logout} /> : <Spinner />}</Shell>;
  }
  return (
    <Shell>
      <Main key={dbUserId} userId={dbUserId} profile={profile} setProfile={setProfile} reloadProfile={loadProfile} isDark={isDark} toggleTheme={toggleTheme} />
    </Shell>
  );
}

interface MainProps {
  userId: number;
  profile: User;
  setProfile: (profile: User) => void;
  reloadProfile: () => Promise<void>;
  isDark: boolean;
  toggleTheme: () => void;
}

function Main({ userId, profile, setProfile, reloadProfile, isDark, toggleTheme }: MainProps) {
  const [activeTab, setActiveTab] = useState(profile.preferences?.length ? 'discover' : 'onboarding');
  const [events, setEvents] = useState<Event[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsFailed, setEventsFailed] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFinder, setShowFinder] = useState(false);
  const [showTripPlanner, setShowTripPlanner] = useState(false);
  const [paymentEvent, setPaymentEvent] = useState<Event | null>(null);

  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [selectedVibe, setSelectedVibe] = useState<Vibe | null>(null);
  const [selectedChain, setSelectedChain] = useState<Chain | null>(null);
  const [selectedFlow, setSelectedFlow] = useState<Flow | null>(null);
  const [selectedOrganizerId, setSelectedOrganizerId] = useState<number | null>(null);

  const mine = useMyEvents(userId);
  const { recordView } = mine;
  const reminders = upcomingReminders(mine.going);
  const notices = useNotifications();
  const hasNews = notices.unread > 0 || reminders.length > 0;

  const loadEvents = useCallback(async () => {
    setEventsLoading(true);
    setEventsFailed(false);
    try {
      setEvents(await fetchList<Event>(userLocation
        ? `/api/events/nearby?lat=${userLocation.lat}&lng=${userLocation.lng}&radius=20`
        : '/api/events/recommendations'));
    } catch (err) {
      console.error(err);
      setEventsFailed(true);
    } finally {
      setEventsLoading(false);
    }
  }, [userLocation]);
  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const openEvent = (event: Event) => {
    recordView(event.id);
    setSelectedEvent(event);
  };

  const openEventById = async (id: number) => {
    try {
      const res = await apiFetch(`/api/events/${id}`);
      if (!res.ok) return showToast('این رویداد پیدا نشد یا دیگر در دسترس نیست.', 'error');
      openEvent((await res.json()).data);
    } catch {
      showToast('خطا در ارتباط با سرور', 'error');
    }
  };

  // A shared link looks like /?event=12.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('event');
    // An invitation (?ref=) has been read by now too.
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    if (id && /^\d+$/.test(id)) void openEventById(Number(id));
    // Only the address the page was opened with matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goTo = (tab: string) => {
    setShowFinder(false);
    setSelectedEvent(null);
    setActiveTab(tab);
    if (tab === 'saved') mine.refresh();
    if (tab === 'profile') void reloadProfile();
    if (tab === 'notifications') void notices.refresh();
  };

  // "Back" and Escape close whatever was opened last. From another tab, "Back" returns to the first one.
  useDismiss(() => goTo('discover'), activeTab !== 'discover' && activeTab !== 'onboarding', { escape: false });
  useDismiss(() => setShowFinder(false), showFinder);
  useDismiss(() => setSelectedPlace(null), !!selectedPlace);
  useDismiss(() => setSelectedVibe(null), !!selectedVibe);
  useDismiss(() => setSelectedChain(null), !!selectedChain);
  useDismiss(() => setSelectedFlow(null), !!selectedFlow);
  useDismiss(() => setSelectedEvent(null), !!selectedEvent);
  useDismiss(() => setSelectedOrganizerId(null), !!selectedOrganizerId);
  useDismiss(() => setPaymentEvent(null), !!paymentEvent);
  useDismiss(() => setShowTripPlanner(false), showTripPlanner);

  const buy = (event: Event) => {
    if (event.ticketUrl) window.open(externalUrl(event.ticketUrl), '_blank', 'noopener,noreferrer');
    else setPaymentEvent(event);
  };

  const locate = () => {
    if (!('geolocation' in navigator)) return showToast('مرورگر شما از موقعیت مکانی پشتیبانی نمی‌کند.', 'error');
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setUserLocation({ lat: coords.latitude, lng: coords.longitude });
        setIsLocating(false);
      },
      (error) => {
        showToast(
          error.code === error.PERMISSION_DENIED
            ? 'دسترسی به موقعیت مکانی داده نشد. برای دریافت پیشنهادهای نزدیک، دسترسی مکان را در مرورگر مجاز کنید.'
            : 'موقعیت شما پیدا نشد. دوباره تلاش کنید.',
          'error',
        );
        setIsLocating(false);
      },
      { timeout: 15_000 },
    );
  };

  if (activeTab === 'onboarding') {
    return (
      <div className="h-full max-w-2xl mx-auto w-full">
        <Onboarding userId={userId} onSkip={() => setActiveTab('discover')} onComplete={async () => {
          await reloadProfile();
          setActiveTab('discover');
          void loadEvents();
        }} />
      </div>
    );
  }

  const iconButton = 'w-10 h-10 rounded-full flex items-center justify-center transition-colors';
  const idle = 'bg-gray-100 dark:bg-surface-2 text-gray-700 dark:text-gray-300 hover:bg-teal-50 dark:hover:bg-white/5';
  const active = 'bg-teal-600/20 dark:bg-accent/20 text-teal-600 dark:text-accent';

  return (
    <>
      <DockMenu activeTab={activeTab} onSelect={goTo} canCreate={profile.role !== 'USER'} />

      <header className="pt-6 pb-4 px-6 bg-white/90 dark:bg-surface border-b border-gray-200 dark:border-white/10 z-10 shrink-0">
        <div className="flex justify-between items-center gap-2 w-full">
          <div>
            <h1 className="text-2xl font-bold text-olive dark:text-gray-100">Mevent</h1>
            <button onClick={locate} disabled={isLocating} className="text-sm text-gray-600 dark:text-gray-400 font-medium mt-1 flex items-center gap-1 hover:text-teal-600 dark:hover:text-accent transition-colors disabled:opacity-50">
              <MapPin className="w-3 h-3" />
              {isLocating ? 'در حال یافتن...' : userLocation ? 'نزدیک شما' : 'یافتن موقعیت من'}
            </button>
          </div>
          <div className="flex gap-2 items-center">
            <button aria-label="برنامه سفر" onClick={() => setShowTripPlanner(true)} className="flex items-center gap-1.5 text-xs font-bold bg-gradient-to-r from-teal-600 to-teal-700 dark:from-accent dark:to-lime-400 text-white dark:text-black px-3 h-10 rounded-full shadow-sm hover:opacity-90 transition-all shrink-0">
              <Plane className="w-4 h-4" />
              <span className="hidden sm:inline">برنامه سفر</span>
            </button>
            <button aria-label={isDark ? 'حالت روشن' : 'حالت تاریک'} onClick={toggleTheme} className={`${iconButton} ${idle}`}>
              {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <button
              aria-label="جستجو"
              aria-expanded={isSearching}
              onClick={() => {
                // Closing the box ends the search; a hidden query would keep filtering the list.
                if (isSearching) setSearchQuery('');
                else if (activeTab !== 'discover') goTo('discover');
                setIsSearching(!isSearching);
              }}
              className={`${iconButton} ${isSearching ? active : idle}`}
            >
              <Search className="w-5 h-5" />
            </button>
            <button aria-label={notices.unread ? `اعلانات، ${notices.unread} مورد تازه` : 'اعلانات'} onClick={() => goTo('notifications')} className={`${iconButton} relative ${activeTab === 'notifications' ? active : idle}`}>
              {hasNews && <span className="absolute top-2.5 right-2.5 w-2 h-2 bg-red-500 rounded-full border border-white" />}
              <Bell className="w-5 h-5" />
            </button>
          </div>
        </div>
        {isSearching && (
          <div className="mt-4 relative">
            <Search className="absolute right-3 top-3 w-5 h-5 text-gray-600 dark:text-gray-400" />
            <input
              type="text"
              aria-label="جستجو"
              placeholder="جستجوی پاتوق، رویداد، دسته‌بندی و..."
              className="w-full bg-gray-100 dark:bg-surface-2 border border-gray-200 dark:border-white/10 rounded-xl pr-10 pl-10 py-2.5 text-sm outline-none focus:border-teal-600 dark:focus:border-accent focus:ring-2 focus:ring-teal-600/30 dark:focus:ring-accent/30 transition-all"
              value={searchQuery}
              onChange={(e) => {
                if (activeTab !== 'discover') goTo('discover');
                setSearchQuery(e.target.value);
              }}
              autoFocus
            />
            {searchQuery && (
              <button aria-label="پاک کردن جستجو" onClick={() => setSearchQuery('')} className="absolute left-3 top-3 text-gray-600 dark:text-gray-400">
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}
      </header>

      <main className={`flex-1 overflow-y-auto px-6 pt-6 ${activeTab === 'map' ? 'pb-6' : 'pb-32'}`}>
        <Suspense fallback={<Spinner />}>
          {activeTab === 'discover' && (
            <DiscoverScreen
              events={events}
              loading={eventsLoading}
              failed={eventsFailed}
              searchQuery={searchQuery}
              saved={mine.saved}
              going={mine.going}
              userLocation={userLocation}
              onRefresh={loadEvents}
              onOpenEvent={openEvent}
              onOpenPlace={setSelectedPlace}
              onOpenFlow={setSelectedFlow}
              onOpenVibe={setSelectedVibe}
              onOpenChain={setSelectedChain}
              onOpenMap={() => goTo('map')}
              onPlanTrip={() => setShowTripPlanner(true)}
              onToggle={mine.toggle}
              onBuy={buy}
            />
          )}
          {activeTab === 'saved' && (
            <SavedScreen tickets={mine.tickets} going={mine.going} saved={mine.saved} onOpen={openEvent} onCancelTicket={mine.cancelTicket} onDiscover={() => goTo('discover')} />
          )}
          {activeTab === 'profile' && (
            <ProfileScreen profile={profile} onProfileChange={setProfile} onNavigate={goTo} onHistoryCleared={mine.refresh} />
          )}
          {activeTab === 'hubs' && <HubsPanel userId={userId} isAdmin={profile.role === 'ADMIN'} onNavigateToEvent={openEvent} />}
          {activeTab === 'notifications' && <NotificationsScreen reminders={reminders} notices={notices.items} onRead={notices.markRead} onOpen={openEvent} onOpenId={openEventById} />}
          {activeTab === 'admin' && profile.role === 'ADMIN' && <div className={panel('max-w-5xl')}><AdminPanel /></div>}
          {activeTab === 'organizer' && profile.role !== 'USER' && <div className={panel('max-w-5xl')}><OrganizerPanel userId={userId} /></div>}
          {activeTab === 'create' && profile.role !== 'USER' && (
            <div className={panel('max-w-2xl')}>
              <CreatePanel onSuccess={() => { goTo('discover'); void loadEvents(); }} />
            </div>
          )}
          {activeTab === 'map' && (
            <div className="h-full min-h-[400px]">
              <MapComponent events={events} userLocation={userLocation} onEventSelect={openEvent} onPlaceSelect={setSelectedPlace} onVibeSelect={setSelectedVibe} />
            </div>
          )}
        </Suspense>
      </main>

      {!showFinder && (
        <button aria-label="راهنمای رویدادها" onClick={() => setShowFinder(true)} className="absolute bottom-28 left-4 bg-teal-600 dark:bg-accent text-white dark:text-black p-3 rounded-full shadow-lg hover:scale-105 transition-transform z-30">
          <MessageCircle className="w-6 h-6" />
        </button>
      )}
      {showFinder && (
        <div className="absolute inset-0 z-[60] bg-white dark:bg-surface flex flex-col">
          <EventFinder onClose={() => setShowFinder(false)} onOpenEvent={openEvent} onOpenPlace={setSelectedPlace} />
        </div>
      )}

      {selectedPlace && (
        <PlaceDetail place={selectedPlace} onBack={() => setSelectedPlace(null)} onEventClick={openEvent} onPlaceClick={setSelectedPlace} />
      )}
      {selectedVibe && <VibeDetail vibe={selectedVibe} onBack={() => setSelectedVibe(null)} />}
      {selectedChain && <ChainDetail chain={selectedChain} onBack={() => setSelectedChain(null)} onEventClick={openEvent} />}
      {selectedFlow && <FlowDetail flow={selectedFlow} onBack={() => setSelectedFlow(null)} onEventClick={openEvent} />}
      {selectedEvent && (
        <EventDetail
          event={selectedEvent}
          onBack={() => setSelectedEvent(null)}
          onBuyTicket={buy}
          onRsvp={(event) => mine.toggle(event, 'RSVP')}
          isSaved={mine.saved.some((e) => e.id === selectedEvent.id)}
          isRsvp={mine.going.some((e) => e.id === selectedEvent.id)}
          onToggleSave={() => mine.toggle(selectedEvent, 'SAVE')}
          onOrganizerClick={setSelectedOrganizerId}
          onEventClick={openEvent}
          onPlaceClick={(place) => { setSelectedEvent(null); setSelectedPlace(place); }}
        />
      )}
      {selectedOrganizerId && (
        <OrganizerPublicProfile
          organizerId={selectedOrganizerId}
          onBack={() => setSelectedOrganizerId(null)}
          onEventClick={(event) => { setSelectedOrganizerId(null); openEvent(event); }}
        />
      )}
      {paymentEvent && (
        <PaymentModal event={paymentEvent} onClose={() => setPaymentEvent(null)} onPurchased={() => { setPaymentEvent(null); mine.refresh(); }} />
      )}
      {showTripPlanner && (
        <Suspense fallback={null}>
          <TripPlannerModal
            isOpen
            onClose={() => setShowTripPlanner(false)}
            userProfile={profile}
            onSelectEvent={(event) => { setShowTripPlanner(false); openEvent(event); }}
            onSelectPlace={(place) => { setShowTripPlanner(false); setSelectedPlace(place); }}
            onSavePackage={() => showToast('پکیج سفر با موفقیت ذخیره شد', 'success')}
          />
        </Suspense>
      )}
    </>
  );
}
