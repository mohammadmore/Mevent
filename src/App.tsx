import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { flushSync } from 'react-dom';
import Brand from './components/Brand';
import { withBase } from './lib/basePath';
import { Compass, LocateFixed, Sun, Moon, Search, Plane, Bell, WifiOff } from 'lucide-react';
import DockMenu, { TopNav } from './components/DockMenu';
import { AnimatePresence, motion } from 'motion/react';
import { CheckoutModal } from './components/CheckoutModal';
import { LoginScreen } from './screens/LoginScreen';
import { useAuth, rememberInviteCode } from './lib/AuthContext';
import { AppDataProvider, useAppData, RETURN_TO_KEY } from './lib/appData';
import { navigate, useLocation, matchPath, goBack } from './lib/router';
import { api, showToast } from './lib/apiClient';
import { pNum } from './lib/format';
import { DiscoverScreen } from './screens/DiscoverScreen';
import { LegalScreen, LEGAL_PATHS } from './screens/LegalScreen';
import { FreeScreen } from './screens/FreeScreen';
import { EventRoute, PlaceRoute, VibeRoute, ChainRoute, FlowRoute, OrganizerRoute, rememberEntity } from './screens/EntityRoutes';

// Heavy, rarely used screens load on demand so the first visit stays fast on mobile.
const HubsPanel = lazy(() => import('./components/HubsPanel').then(m => ({ default: m.HubsPanel })));
const TicketsScreen = lazy(() => import('./screens/TicketsScreen').then(m => ({ default: m.TicketsScreen })));
const ProfileScreen = lazy(() => import('./screens/ProfileScreen').then(m => ({ default: m.ProfileScreen })));
const NotificationsScreen = lazy(() => import('./screens/NotificationsScreen').then(m => ({ default: m.NotificationsScreen })));
const SupportScreen = lazy(() => import('./screens/SupportScreen').then(m => ({ default: m.SupportScreen })));
const BoredScreen = lazy(() => import('./screens/BoredScreen').then(m => ({ default: m.BoredScreen })));
const FriendsScreen = lazy(() => import('./screens/FriendsScreen').then(m => ({ default: m.FriendsScreen })));
const TogetherScreen = lazy(() => import('./screens/FriendsScreen').then(m => ({ default: m.TogetherScreen })));
const AdminPanel = lazy(() => import('./components/AdminPanel'));
const OrganizerPanel = lazy(() => import('./components/OrganizerPanel'));
const CreatePanel = lazy(() => import('./components/CreatePanel'));
const MapComponent = lazy(() => import('./components/MapComponent'));
const TripPlannerModal = lazy(() => import('./components/TripPlannerModal'));
const QuickSearch = lazy(() => import('./components/QuickSearch'));
const Onboarding = lazy(() => import('./components/Onboarding'));

const OVERLAY_ROUTES: Array<[string, (p: Record<string, string>) => React.ReactNode]> = [
  ['/events/:id', p => <EventRoute id={p.id} />],
  ['/places/:id', p => <PlaceRoute id={p.id} />],
  ['/vibes/:id', p => <VibeRoute id={p.id} />],
  ['/chains/:id', p => <ChainRoute id={p.id} />],
  ['/flows/:id', p => <FlowRoute id={p.id} />],
  ['/organizers/:id', p => <OrganizerRoute id={p.id} />],
];

// Screens anyone can open (e.g. from a shared link); the rest ask for sign-in first.
const PUBLIC_PATHS = ['/', '/map', '/login', '/hubs', '/trip-planner', '/bored', '/free', ...LEGAL_PATHS];
// Screens that need an account. Anything else that is unknown gets "page not found", not a login wall.
const PRIVATE_PATHS = ['/tickets', '/saved', '/profile', '/notifications', '/support', '/friends', '/organizer', '/admin', '/create', '/onboarding'];
const isPrivatePath = (path: string) =>
  PRIVATE_PATHS.includes(path) || !!matchPath('/support/:id', path) || !!matchPath('/together/:id', path);
const isPublicPath = (path: string) =>
  PUBLIC_PATHS.includes(path) || OVERLAY_ROUTES.some(([p]) => matchPath(p, path)) ||
  !!matchPath('/trips/:id', path) || !!matchPath('/invite/:code', path) || !!matchPath('/hubs/:id', path);

function tabForPath(path: string) {
  if (path.startsWith('/hubs')) return 'hubs';
  if (path === '/create') return 'create';
  if (path === '/friends' || path.startsWith('/together/')) return 'friends';
  if (['/profile', '/tickets', '/saved', '/organizer', '/admin', '/notifications', '/support'].includes(path) || path.startsWith('/support/')) return 'profile';
  return 'discover';
}

const TAB_PATHS: Record<string, string> = { discover: '/', hubs: '/hubs', create: '/create', friends: '/friends', profile: '/profile' };

function Spinner() {
  return (
    <div className="flex items-center justify-center h-full min-h-[200px]">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600 dark:border-brand-400" />
    </div>
  );
}

/** Set by the interests screen's "skip" button. */
function interestsSkipped(userId: number) {
  try { return localStorage.getItem('mevent_interests_skipped') === String(userId); } catch { return false; }
}

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

function Shell() {
  const { user, dbUserId, loading, config } = useAuth();
  const { profile, profileLoaded, unreadCount, requireLogin } = useAppData();
  const { pathname } = useLocation();
  const online = useOnline();
  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem('mevent_theme');
      return saved ? saved === 'dark' : window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
    } catch { return true; }
  });
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const lastTabPath = useRef('/');
  const onboardingChecked = useRef(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    // The browser's bar follows the theme chosen here, not the device's.
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', isDarkMode ? '#18181C' : '#FFFFFF'));
    try { localStorage.setItem('mevent_theme', isDarkMode ? 'dark' : 'light'); } catch {}
  }, [isDarkMode]);

  // Switching the theme cross-fades the whole page instead of jumping (View Transitions); where
  // that is not available, colours still fade through the global colour transition.
  const toggleTheme = () => {
    const next = !isDarkMode;
    const apply = () => {
      document.documentElement.classList.toggle('dark', next);
      flushSync(() => setIsDarkMode(next));
    };
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const vt = (document as any).startViewTransition?.bind(document);
    if (!vt || reduce) { apply(); return; }
    const root = document.documentElement;
    root.classList.add('theme-switching'); // the snapshot fade does the work; no per-element fades
    vt(apply).finished.finally(() => root.classList.remove('theme-switching'));
  };

  // Custom events still dispatched by detail components ("similar events", "nearby places").
  useEffect(() => {
    const toEvent = (e: any) => { if (e.detail?.id) navigate(`/events/${e.detail.id}`); };
    const toPlace = (e: any) => { if (e.detail?.id) { rememberEntity('place', e.detail); navigate(`/places/${e.detail.id}`); } };
    window.addEventListener('navToEvent', toEvent);
    window.addEventListener('navToPlace', toPlace);
    return () => { window.removeEventListener('navToEvent', toEvent); window.removeEventListener('navToPlace', toPlace); };
  }, []);

  // /invite/CODE: remember the code for sign-up, then continue into the app.
  const invite = matchPath('/invite/:code', pathname);
  useEffect(() => {
    if (!invite || loading) return;
    rememberInviteCode(invite.code);
    if (!dbUserId) showToast(config?.signupMethods.includes('phone')
      ? 'به می‌ونت خوش اومدی! با تأیید شماره موبایل ۵۰ امتیاز هدیه می‌گیری.' : 'به می‌ونت خوش اومدی! برای شروع حساب بساز.', 'success');
    // Already a member: a friend's link makes you friends.
    else api<{ message: string }>('/api/friends/by-code', { body: { code: invite.code }, silent: true })
      .then(r => showToast(r.message, 'success')).catch(() => {});
    navigate(dbUserId ? '/friends' : '/login', { replace: true });
  }, [invite?.code, loading]);

  // Sign-in wall for private screens; after sign-in, return to where the visitor was.
  useEffect(() => {
    if (loading || invite) return;
    if (!user && !isPublicPath(pathname) && isPrivatePath(pathname)) {
      try { sessionStorage.setItem(RETURN_TO_KEY, pathname + window.location.search); } catch {}
      navigate('/login', { replace: true });
    } else if (user && dbUserId && pathname === '/login') {
      let target = '/';
      try { target = sessionStorage.getItem(RETURN_TO_KEY) || '/'; sessionStorage.removeItem(RETURN_TO_KEY); } catch {}
      navigate(target, { replace: true });
    }
  }, [loading, user, dbUserId, pathname]);

  // First visit after sign-up: pick interests.
  useEffect(() => {
    if (!profile || !profileLoaded || onboardingChecked.current) return;
    onboardingChecked.current = true;
    let prefs = profile.preferences;
    if (typeof prefs === 'string') { try { prefs = JSON.parse(prefs); } catch { prefs = []; } }
    if ((!Array.isArray(prefs) || prefs.length === 0) && pathname === '/' && !interestsSkipped(profile.id)) navigate('/onboarding', { replace: true });
  }, [profile, profileLoaded]);

  const requestLocation = () => {
    if (userLocation) { setUserLocation(null); return; }
    if (!('geolocation' in navigator)) { showToast('مرورگرت موقعیت مکانی رو پشتیبانی نمی‌کنه.', 'warning'); return; }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setIsLocating(false); },
      (error) => {
        setIsLocating(false);
        showToast(error.code === error.PERMISSION_DENIED
          ? 'اجازه موقعیت مکانی داده نشد. برای پیشنهادهای نزدیک، از تنظیمات مرورگر اجازه بده.'
          : 'جات پیدا نشد. دوباره امتحان کن.', 'warning');
      },
      { timeout: 10000, maximumAge: 300000 }
    );
  };

  if (loading || (user && !dbUserId)) return <Spinner />;

  const overlay = OVERLAY_ROUTES.map(([pattern, render]) => {
    const params = matchPath(pattern, pathname);
    return params ? render(params) : null;
  }).find(Boolean);
  const tripMatch = matchPath('/trips/:id', pathname);
  const tripOpen = pathname === '/trip-planner' || !!tripMatch;
  // Keep the previous screen mounted under overlays so Back returns to the same scroll position.
  if (!overlay && !tripOpen) lastTabPath.current = pathname;
  const screenPath = overlay || tripOpen ? lastTabPath.current : pathname;
  const hubMatch = matchPath('/hubs/:id', screenPath);
  const isAdmin = profile?.role === 'ADMIN';
  const isOrganizer = profile?.role === 'ORGANIZER' || isAdmin;
  const bare = screenPath === '/login' || screenPath === '/onboarding';
  const noAccess = <p className="text-center text-gray-500 py-10">با این حساب به این بخش دسترسی نداری.</p>;
  const card = 'card rounded-2xl p-4 sm:p-6 border mx-auto w-full';

  const screen = (() => {
    switch (true) {
      case screenPath === '/login': return <LoginScreen />;
      case screenPath === '/onboarding':
        return dbUserId ? <div className="max-w-2xl mx-auto w-full"><Onboarding userId={dbUserId} onComplete={() => navigate('/', { replace: true })} /></div> : null;
      case screenPath === '/map':
        return (
          <div className="h-full min-h-[400px]">
            <MapComponent
              events={[]}
              userLocation={userLocation}
              onEventSelect={(e) => navigate(`/events/${e.id}`)}
              onPlaceSelect={(p) => { rememberEntity('place', p); navigate(`/places/${p.id}`); }}
              onVibeSelect={(v) => { rememberEntity('vibe', v); navigate(`/vibes/${v.id}`); }}
            />
          </div>
        );
      case screenPath === '/hubs' || !!hubMatch:
        return <HubsPanel selectedHubId={hubMatch ? Number(hubMatch.id) : null} onOpenHub={(id: number) => navigate(`/hubs/${id}`)} onBack={() => goBack('/hubs')} />;
      case screenPath === '/tickets' || screenPath === '/saved': return <TicketsScreen />;
      case screenPath === '/profile': return <ProfileScreen />;
      case screenPath === '/notifications': return <NotificationsScreen />;
      case LEGAL_PATHS.includes(screenPath): return <LegalScreen path={screenPath} />;
      case screenPath === '/support': return <SupportScreen />;
      case screenPath === '/bored': return <BoredScreen userLocation={userLocation} />;
      case screenPath === '/free': return <FreeScreen userLocation={userLocation} />;
      case screenPath === '/friends': return <FriendsScreen />;
      case !!matchPath('/together/:id', screenPath): return <TogetherScreen id={Number(matchPath('/together/:id', screenPath)!.id)} />;
      case !!matchPath('/support/:id', screenPath): return <SupportScreen ticketId={Number(matchPath('/support/:id', screenPath)!.id)} />;
      case screenPath === '/create':
        return isOrganizer
          ? <div className={`${card} max-w-2xl`}><CreatePanel onSuccess={() => navigate('/organizer')} /></div>
          : <p className="text-center text-gray-500 py-10">برای ساختن رویداد حساب برگزارکننده لازمه. از صفحه پروفایل درخواست بده.</p>;
      case screenPath === '/organizer':
        return isOrganizer ? <OrganizerPanel userId={dbUserId} /> : profile ? noAccess : <Spinner />;
      case screenPath === '/admin':
        return isAdmin ? <AdminPanel /> : profile ? noAccess : <Spinner />;
      case screenPath === '/':
        return (
          <DiscoverScreen
            userLocation={userLocation}
            onPlanTrip={() => navigate('/trip-planner')}
            onOpenPlace={(p) => { rememberEntity('place', p); navigate(`/places/${p.id}`); }}
            onOpenFlow={(f) => { rememberEntity('flow', f); navigate(`/flows/${f.id}`); }}
            onOpenVibe={(v) => { rememberEntity('vibe', v); navigate(`/vibes/${v.id}`); }}
            onOpenChain={(c) => { rememberEntity('chain', c); navigate(`/chains/${c.id}`); }}
          />
        );
      default:
        return (
          <div className="text-center py-16 px-4 max-w-sm mx-auto">
            <Compass aria-hidden strokeWidth={1.5} className="w-14 h-14 mx-auto mb-4 text-gray-400" />
            <h1 className="text-xl font-bold mb-2 text-gray-900 dark:text-gray-100">این صفحه رو پیدا نکردیم</h1>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">شاید لینک اشتباه باشه یا صفحه برداشته شده. ولی می‌تونیم یه برنامه‌ی خوب پیدا کنیم:</p>
            <div className="flex flex-col gap-2">
              <button onClick={() => navigate('/bored')} className="py-3 rounded-xl bg-brand-600 dark:bg-brand-700 text-white font-semibold">حوصله‌م سر رفته، یه چیزی پیشنهاد بده</button>
              <button onClick={() => navigate('/')} className="py-3 rounded-2xl soft text-gray-800 dark:text-gray-200 font-bold text-sm">صفحه اصلی</button>
            </div>
          </div>
        );
    }
  })();

  const goTab = (tab: string) => navigate(TAB_PATHS[tab] || '/');
  const headerButton = 'w-10 h-10 rounded-full flex items-center justify-center text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 shrink-0';
  const isMap = screenPath === '/map';

  return (
    <div className="h-dvh page-bg flex flex-col overflow-hidden relative font-sans text-right text-gray-900 dark:text-gray-100" dir="rtl">
      {!online && (
        <div className="bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200 text-sm px-4 py-2 flex items-center gap-2 justify-center" role="status">
          <WifiOff className="w-4 h-4" /> آفلاینی؛ آخرین اطلاعات ذخیره‌شده رو می‌بینی.
        </div>
      )}
      {/* The bars float over the scrolling content, so it shows through their glass. */}
      <div className="relative flex-1 min-h-0">
      {!bare && (
        <header className="sheet border-b absolute inset-x-0 top-0 z-30 pt-[env(safe-area-inset-top)]">
          <div className="max-w-6xl mx-auto w-full h-14 md:h-16 px-4 md:px-6 flex items-center gap-1 md:gap-2">
            <button onClick={() => navigate('/')} aria-label="می‌ونت، صفحه اصلی" className="md:ml-4 rounded-xl flex items-center"><Brand /></button>
            <TopNav activeTab={tabForPath(screenPath)} setActiveTab={goTab} profile={profile} />
            <span className="flex-1" />
            <button
              onClick={requestLocation}
              disabled={isLocating}
              aria-pressed={!!userLocation}
              aria-label={userLocation ? 'اطراف من، برای لغو بزن' : 'نزدیک من'}
              className={`min-w-10 min-h-[40px] sm:px-3 rounded-full text-sm font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0 ${userLocation ? 'bg-brand-600/10 text-brand-700 dark:bg-brand-600/15 dark:text-brand-300' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10'}`}
            >
              <LocateFixed className={`w-5 h-5 ${isLocating ? 'animate-pulse' : ''}`} />
              <span className="hidden sm:inline">{isLocating ? 'دارم پیدات می‌کنم...' : userLocation ? 'اطراف من · لغو' : 'نزدیک من'}</span>
            </button>
            <button onClick={() => navigate('/trip-planner')} className="hidden lg:inline-flex items-center gap-1.5 text-sm font-medium px-3 min-h-[40px] rounded-full text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 shrink-0">
              <Plane className="w-5 h-5" /> برنامه سفر
            </button>
            <button onClick={() => setShowSearch(true)} aria-label="جستجو" className={headerButton}><Search className="w-5 h-5" /></button>
            <button onClick={toggleTheme} aria-label={isDarkMode ? 'حالت روشن' : 'حالت تیره'} className={headerButton}>
              {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            {dbUserId ? (
              <button onClick={() => navigate('/notifications')} aria-label={`اعلان‌ها${unreadCount ? ` (${unreadCount} خوانده‌نشده)` : ''}`} aria-current={screenPath === '/notifications' ? 'page' : undefined} className={`${headerButton} relative ${screenPath === '/notifications' ? 'bg-brand-600/10 !text-brand-700 dark:bg-brand-600/15 dark:!text-brand-300' : ''}`}>
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && <span className="absolute top-0 right-0 min-w-[18px] h-[18px] px-1 bg-red-600 text-white rounded-full text-xs leading-none font-medium flex items-center justify-center">{pNum(Math.min(unreadCount, 99))}</span>}
              </button>
            ) : (
              <button onClick={() => navigate('/login')} className="text-sm font-semibold px-4 min-h-[40px] rounded-xl bg-brand-600 dark:bg-brand-700 text-white shrink-0 mr-1">ورود</button>
            )}
          </div>
        </header>
      )}

      <main className={`h-full overflow-y-auto ${bare ? '' : 'pt-[calc(3.5rem+env(safe-area-inset-top))] md:pt-[calc(4rem+env(safe-area-inset-top))] scroll-pt-20 pb-[calc(4rem+1px+env(safe-area-inset-bottom))] md:pb-0 scroll-pb-20'}`}>
        {/* A new screen fades in; moving within one section (e.g. /hubs -> /hubs/3) keeps it mounted. */}
        <div key={screenPath.split('/')[1] || 'home'} className={`screen-fade ${isMap ? 'h-full' : 'max-w-6xl mx-auto px-4 md:px-6 py-5 md:py-8'}`}>
          <ErrorBoundary resetKey={screenPath}><Suspense fallback={<Spinner />}>{screen}</Suspense></ErrorBoundary>
        </div>
      </main>

      {!bare && <DockMenu activeTab={tabForPath(screenPath)} setActiveTab={goTab} profile={profile} setShowQuickSearch={setShowSearch} />}
      </div>

      <AnimatePresence>
        {showSearch && (
          <motion.div key="search" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="absolute inset-0 z-50 page-bg flex flex-col">
            <Suspense fallback={<Spinner />}><QuickSearch onClose={() => setShowSearch(false)} /></Suspense>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Detail pages fade out when closed (they slide/fade in by themselves). */}
      <AnimatePresence>
        {overlay && (
          <motion.div key={pathname} initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
            <ErrorBoundary full>{overlay}</ErrorBoundary>
          </motion.div>
        )}
      </AnimatePresence>
      <CheckoutModal />
      {tripOpen && (
        <Suspense fallback={null}>
          <TripPlannerModal
            isOpen
            sharedTripId={tripMatch?.id}
            onClose={() => goBack('/')}
            userProfile={profile}
            onSelectEvent={(e: any) => navigate(`/events/${e.id}`)}
            onSelectPlace={(p: any) => { rememberEntity('place', p); navigate(`/places/${p.id}`); }}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppDataProvider>
      <Shell />
    </AppDataProvider>
  );
}
