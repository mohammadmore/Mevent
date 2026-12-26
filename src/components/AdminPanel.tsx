import { apiFetch, errorMessage, showToast } from '../lib/apiClient';
import { useState, useEffect, useRef } from 'react';
import { Shield, Users, Calendar, Activity, DollarSign, History, Settings, MapPin, Film, Wind, Cpu, Database, RefreshCw, Trash2, Play, Server } from 'lucide-react';
import { AdminCatalog } from './admin/AdminCatalog';
import { AdminEvents } from './admin/AdminEvents';
import { AdminUsers } from './admin/AdminUsers';
import { AuditLog } from './admin/AuditLog';
import { SIGNUP_LABELS, SIGNUP_METHODS, type SignupMethod } from '../lib/identifiers';
import { placeTypeLabel } from '../lib/placeTypes';
import PlaceForm from './PlaceForm';
import ChainForm from './ChainForm';
import VibeForm from './VibeForm';
import FlowForm from './FlowForm';
import { advancedFields, defaultBasicFields } from '../lib/eventFields';
import { defaultBackgroundIcons } from '../lib/icons';

const pNum = (n: any) => {
  if (n === null || n === undefined) return '';
  return n.toString().replace(/\d/g, (d: string) => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);
};

const toPersianDigits = (num: number | string) => num.toString().replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

/** Both the Persian and the Latin comma separate items. */
const splitList = (text: string) => text.split(/[،,]/).map((t) => t.trim()).filter(Boolean);
// Options are edited as text: parsing them on every key press would swallow the commas.
const withText = (fields: any[]) => fields.map((f) => ({ ...f, optionsText: (f.options ?? []).join('، ') }));

export default function AdminPanel() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'users' | 'events' | 'settings' | 'metrics' | 'places' | 'chains' | 'vibes' | 'flows' | 'audit'>('users');
  const [places, setPlaces] = useState<any[]>([]);
  const [chains, setChains] = useState<any[]>([]);
  const [vibes, setVibes] = useState<any[]>([]);
  const [flows, setFlows] = useState<any[]>([]);
  const [catInput, setCatInput] = useState('');
  const [signupMethods, setSignupMethods] = useState<SignupMethod[]>([]);
  const [requireApproval, setRequireApproval] = useState(true);
  // Saving before the real settings have loaded would overwrite them with defaults.
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [bgIconsConfig, setBgIconsConfig] = useState<any[]>(defaultBackgroundIcons);
  const [advancedFieldsConfig, setAdvancedFieldsConfig] = useState<any[]>([]);
  const [basicFieldsConfig, setBasicFieldsConfig] = useState<any[]>(defaultBasicFields);

  // Metrics state
  const [metricsData, setMetricsData] = useState<any>(null);
  const [asyncJob, setAsyncJob] = useState<any>(null);
  const [crawlUrl, setCrawlUrl] = useState('https://calendar.iranfair.com/fa');
  const pollTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(() => () => clearInterval(pollTimer.current), []);
  const [actionLoading, setActionLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'success' | 'error'>('idle');

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (activeTab === 'metrics') {
      fetchMetrics();
      const interval = setInterval(fetchMetrics, 3000);
      return () => clearInterval(interval);
    }
  }, [activeTab]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [statsRes, settingsRes, placesRes, chainsRes, vibesRes, flowsRes] = await Promise.all([
        apiFetch('/api/admin/stats'),
        apiFetch('/api/admin/settings'),
        apiFetch('/api/admin/places'),
        apiFetch('/api/admin/chains'),
        apiFetch('/api/admin/vibes'),
        apiFetch('/api/admin/flows')
      ]);

      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setStats(statsData.data);
      }
      if (placesRes.ok) {
        const placesData = await placesRes.json();
        setPlaces(placesData);
      }
      if (chainsRes.ok) {
        const chainsData = await chainsRes.json();
        setChains(chainsData);
      }
      if (vibesRes.ok) {
        const vibesData = await vibesRes.json();
        setVibes(vibesData);
      }
      if (flowsRes.ok) {
        const flowsData = await flowsRes.json();
        setFlows(flowsData);
      }
      if (settingsRes.ok) {
        const settingsData = await settingsRes.json();
        setSignupMethods(settingsData.data.signup_methods);
        setRequireApproval(settingsData.data.require_approval);
        setSettingsLoaded(true);
        if (settingsData.data && settingsData.data.event_categories) {
          setCatInput(Array.isArray(settingsData.data.event_categories) ? settingsData.data.event_categories.join('، ') : '');
        }
        if (settingsData.data && settingsData.data.event_bg_icons) {
          setBgIconsConfig(settingsData.data.event_bg_icons);
        }
        if (settingsData.data && settingsData.data.event_basic_fields) {
          setBasicFieldsConfig(settingsData.data.event_basic_fields);
        }
        if (settingsData.data && settingsData.data.event_advanced_fields) {
          setAdvancedFieldsConfig(withText(settingsData.data.event_advanced_fields));
        } else {
          setAdvancedFieldsConfig(withText(advancedFields));
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMetrics = async () => {
    try {
      const mRes = await apiFetch('/api/health/metrics');
      if (mRes.ok) {
        const m = await mRes.json();
        setMetricsData(m);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const clearCache = async () => {
    setActionLoading(true);
    try {
      const res = await apiFetch('/api/admin/cache', { method: 'DELETE' });
      if (res.ok) {
        showToast('کش سیستم با موفقیت پاکسازی شد.', 'success');
        fetchMetrics();
      }
    } catch (e) {
      showToast('خطا در پاکسازی کش', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const triggerAsyncCrawler = async () => {
    setActionLoading(true);
    try {
      const res = await apiFetch('/api/jobs/crawler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: crawlUrl })
      });
      if (res.ok) {
        const data = await res.json();
        setAsyncJob({ id: data.jobId, progress: 10, status: 'RUNNING' });
        pollJobStatus(data.jobId);
      } else {
        showToast(await errorMessage(res, 'خطا در شروع فرآیند پس‌زمینه'), 'error');
      }
    } catch (e) {
      showToast('خطا در شروع فرآیند پس‌زمینه', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const pollJobStatus = (jobId: string) => {
    clearInterval(pollTimer.current);
    pollTimer.current = setInterval(async () => {
      try {
        const res = await apiFetch(`/api/jobs/${jobId}`);
        if (res.ok) {
          const data = await res.json();
          const job = data.data;
          setAsyncJob(job);
          if (job.status === 'COMPLETED' || job.status === 'FAILED') {
            clearInterval(pollTimer.current);
            showToast(job.status === 'COMPLETED' ? job.result.message : job.error, job.status === 'COMPLETED' ? 'success' : 'error');
            fetchData();
          }
        } else {
          // The server restarted and forgot the job.
          clearInterval(pollTimer.current);
          setAsyncJob(null);
        }
      } catch (e) {
        clearInterval(pollTimer.current);
      }
    }, 1500);
  };

  const updateSettings = async () => {
    if (!signupMethods.length) return showToast('دست‌کم یک روش ثبت‌نام باید فعال باشد.', 'error');
    setActionLoading(true);
    setSaveStatus('idle');
    const values = {
      signup_methods: signupMethods,
      require_approval: requireApproval,
      event_categories: splitList(catInput),
      event_bg_icons: bgIconsConfig,
      event_basic_fields: basicFieldsConfig,
      event_advanced_fields: advancedFieldsConfig.map(({ optionsText, ...field }) => ({ ...field, options: splitList(optionsText) })),
    };
    try {
      for (const [key, value] of Object.entries(values)) {
        const res = await apiFetch('/api/admin/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, value }),
        });
        if (!res.ok) throw new Error(await errorMessage(res, 'خطا در ذخیره تنظیمات'));
      }
      setSaveStatus('success');
      setTimeout(() => setSaveStatus('idle'), 3000);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات', 'error');
      setSaveStatus('error');
    } finally {
      setActionLoading(false);
    }
  };

  const catalog = [
    { id: 'places', items: places, label: 'پاتوق', Form: PlaceForm, detail: { label: 'نوع', of: (p: any) => placeTypeLabel(p.type) } },
    { id: 'chains', items: chains, label: 'فستیوال', Form: ChainForm, detail: undefined },
    { id: 'vibes', items: vibes, label: 'حال و هوا', Form: VibeForm, detail: { label: 'محدوده', of: (v: any) => v.areaName } },
    { id: 'flows', items: flows, label: 'جریان', Form: FlowForm, detail: undefined },
  ] as const;
  const shownCatalog = catalog.find((c) => c.id === activeTab);
  const pending = (items: any[]) => {
    const n = items.filter((i) => i.status === 'DRAFT').length;
    return n > 0 && <span title="در انتظار تایید" className="bg-amber-500 text-black text-xs px-1.5 rounded-full">{toPersianDigits(n)}</span>;
  };

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center p-12 text-olive dark:text-accent">
        <Activity className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="flex items-center justify-between bg-gradient-to-r from-teal-800 to-slate-900 dark:from-surface-2 dark:to-surface p-6 rounded-2xl text-white shadow-md border border-white/10" dir="rtl">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-teal-500/20 dark:bg-accent/20 rounded-xl text-teal-300 dark:text-accent">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold">پنل مدیریت سیستم</h2>
            <p className="text-xs text-teal-100 dark:text-gray-300">مدیریت کاربران، رویدادها، مانیتورینگ عملکرد و پایداری زیرساخت</p>
          </div>
        </div>
        <button
          onClick={fetchData}
          className="p-2.5 bg-white/10 hover:bg-white/20 rounded-xl transition-all text-sm font-medium flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" />
          به‌روزرسانی
        </button>
      </div>

      {/* Overview Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4" dir="rtl">
        <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 p-4 rounded-xl shadow-sm flex items-center gap-4">
          <div className="p-3 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-lg">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-gray-500 font-medium">کل کاربران</div>
            <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{pNum(stats?.totalUsers || 0)}</div>
          </div>
        </div>

        <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 p-4 rounded-xl shadow-sm flex items-center gap-4">
          <div className="p-3 bg-teal-500/10 text-teal-600 dark:text-accent rounded-lg">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-gray-500 font-medium">کل رویدادها</div>
            <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{pNum(stats?.totalEvents || 0)}</div>
          </div>
        </div>

        <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 p-4 rounded-xl shadow-sm flex items-center gap-4">
          <div className="p-3 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-lg">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-gray-500 font-medium">بلیت‌های فروخته شده</div>
            <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{pNum(stats?.totalTickets || 0)}</div>
          </div>
        </div>

        <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 p-4 rounded-xl shadow-sm flex items-center gap-4">
          <div className="p-3 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-lg">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-gray-500 font-medium">درآمد کل (تومان)</div>
            <div className="text-lg font-bold text-gray-900 dark:text-gray-100">{(stats?.totalRevenue || 0).toLocaleString('fa-IR')}</div>
            {stats?.foreignRevenue?.map((r: any) => (
              <div key={r.currency} className="text-xs text-gray-600 dark:text-gray-400">+ {r.revenue.toLocaleString('fa-IR')} {r.currency}</div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabs Header */}
      <div className="flex border-b border-gray-300 dark:border-white/10 gap-2 overflow-x-auto" dir="rtl">
        <button
          onClick={() => setActiveTab('users')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'users'
              ? 'border-teal-600 text-teal-600 dark:border-accent dark:text-accent'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
          }`}
        >
          <Users className="w-4 h-4" />
          مدیریت کاربران ({toPersianDigits(stats?.totalUsers || 0)})
        </button>

        <button
          onClick={() => setActiveTab('events')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'events'
              ? 'border-teal-600 text-teal-600 dark:border-accent dark:text-accent'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
          }`}
        >
          <Calendar className="w-4 h-4" />
          مدیریت رویدادها ({toPersianDigits(stats?.totalEvents || 0)})
        </button>

        <button
          onClick={() => setActiveTab('metrics')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'metrics'
              ? 'border-teal-600 text-teal-600 dark:border-accent dark:text-accent'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
          }`}
        >
          <Server className="w-4 h-4" />
          سیستم و مانیتورینگ
        </button>

        <button
          onClick={() => setActiveTab('places')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'places'
              ? 'border-teal-600 text-teal-600 dark:border-accent dark:text-accent'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
          }`}
        >
          <MapPin className="w-4 h-4" />
          پاتوق‌ها ({toPersianDigits(places.length)}) {pending(places)}
        </button>
        <button
          onClick={() => setActiveTab('chains')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'chains'
              ? 'border-teal-600 text-teal-600 dark:border-accent dark:text-accent'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
          }`}
        >
          <Film className="w-4 h-4" />
          فستیوال‌ها ({toPersianDigits(chains.length)}) {pending(chains)}
        </button>
        <button
          onClick={() => setActiveTab('vibes')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'vibes'
              ? 'border-teal-600 text-teal-600 dark:border-accent dark:text-accent'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
          }`}
        >
          <Wind className="w-4 h-4" />
          حال و هوا ({toPersianDigits(vibes.length)}) {pending(vibes)}
        </button>
        <button
          onClick={() => setActiveTab('flows')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'flows'
              ? 'border-teal-600 text-teal-600 dark:border-accent dark:text-accent'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
          }`}
        >
          <Activity className="w-4 h-4" />
          جریان‌ها ({toPersianDigits(flows.length)}) {pending(flows)}
        </button>
        <button
          onClick={() => setActiveTab('settings')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'settings'
              ? 'border-teal-600 text-teal-600 dark:border-accent dark:text-accent'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
          }`}
        >
          <Settings className="w-4 h-4" />
          تنظیمات
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'audit'
              ? 'border-teal-600 text-teal-600 dark:border-accent dark:text-accent'
              : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-300'
          }`}
        >
          <History className="w-4 h-4" />
          گزارش کارها
        </button>
      </div>

      {/* Tab Contents */}
      <div>
        {activeTab === 'metrics' ? (
          <div className="space-y-6" dir="rtl">
            {/* Live Metrics Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 p-5 rounded-2xl shadow-sm space-y-3">
                <div className="flex items-center justify-between text-sm text-gray-500 font-bold">
                  <span className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-indigo-500" />
                    حافظه و پردازش سرور
                  </span>
                  <span className="text-xs bg-indigo-500/10 text-indigo-500 px-2 py-0.5 rounded-full">
                    Uptime: {pNum(metricsData?.uptimeSeconds || 0)}s
                  </span>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500 dark:text-gray-400">حافظه RSS:</span>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-200">{pNum(metricsData?.memoryUsage?.rssMb || 0)} MB</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500 dark:text-gray-400">حافظه استفاده شده Heap:</span>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-200">{pNum(metricsData?.memoryUsage?.heapUsedMb || 0)} MB</span>
                  </div>
                </div>
              </div>

              <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 p-5 rounded-2xl shadow-sm space-y-3">
                <div className="flex items-center justify-between text-sm text-gray-500 font-bold">
                  <span className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-500" />
                    عملکرد کش در حافظه (Cache)
                  </span>
                  <span className="text-xs bg-emerald-500/10 text-emerald-500 px-2 py-0.5 rounded-full">
                    Hit Rate: {pNum(metricsData?.cache?.hitRateRatio || '0.00')}
                  </span>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500 dark:text-gray-400">کلیدهای فعال:</span>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-200">{pNum(metricsData?.cache?.activeKeys || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500 dark:text-gray-400">درخواست‌های موفق کش (Hits):</span>
                    <span className="font-mono font-bold text-emerald-500">{pNum(metricsData?.cache?.hits || 0)}</span>
                  </div>
                </div>
              </div>

              <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 p-5 rounded-2xl shadow-sm space-y-3">
                <div className="flex items-center justify-between text-sm text-gray-500 font-bold">
                  <span className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-amber-500" />
                    درخواست‌ها
                  </span>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500 dark:text-gray-400">کل درخواست‌ها:</span>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-200">{pNum(metricsData?.metrics?.totalRequests || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500 dark:text-gray-400">ناموفق:</span>
                    <span className="font-mono font-bold text-rose-500">{pNum(metricsData?.metrics?.failedRequests || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500 dark:text-gray-400">میانگین پاسخ (میلی‌ثانیه):</span>
                    <span className="font-mono font-bold text-amber-500">{pNum(metricsData?.metrics?.averageLatencyMs || 0)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Cache Control & Background Job Trigger */}
            <div className="bg-white/90 dark:bg-surface border border-gray-200 dark:border-white/10 rounded-2xl p-6 shadow-sm space-y-4">
              <h3 className="font-bold text-base text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Server className="w-5 h-5 text-teal-600 dark:text-accent" />
                عملیات کنترل زیرساخت و کارهای پس‌زمینه
              </h3>
              <p className="text-xs text-gray-500">پاکسازی مستقیم کش یا اجرای کارهای سنگین (مانند خزشگر) به صورت کاملا غیرهمزمان در پس‌زمینه.</p>

              <div className="flex flex-wrap gap-3">
                <button
                  onClick={clearCache}
                  disabled={actionLoading}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  پاکسازی فوری تمامی کش‌ها
                </button>

                <input
                  type="url"
                  dir="ltr"
                  aria-label="نشانی صفحه برای خزش"
                  value={crawlUrl}
                  onChange={(e) => setCrawlUrl(e.target.value)}
                  className="flex-1 min-w-60 px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl text-xs bg-white dark:bg-surface text-gray-900 dark:text-gray-100"
                />
                <button
                  onClick={triggerAsyncCrawler}
                  disabled={actionLoading || (asyncJob && asyncJob.status === 'RUNNING')}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  شروع خزشگر پس‌زمینه (Async Crawler Job)
                </button>
              </div>

              {/* Progress if job running */}
              {asyncJob && (
                <div className="mt-4 p-4 bg-slate-100 dark:bg-white/5 rounded-xl space-y-2 text-xs">
                  <div className="flex justify-between font-bold">
                    <span>کد کار پس‌زمینه: {pNum(asyncJob.id)}</span>
                    <span className="text-teal-600 dark:text-accent">{asyncJob.status === "RUNNING" ? "در حال اجرا" : asyncJob.status === "COMPLETED" ? "پایان یافته" : asyncJob.status === "ERROR" ? "خطا" : asyncJob.status} ({pNum(asyncJob.progress)}٪)</span>
                  </div>
                  <div className="w-full bg-gray-200 dark:bg-white/10 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-teal-600 dark:bg-accent h-full transition-all duration-300"
                      style={{ width: `${asyncJob.progress}%` }}
                    />
                  </div>
                  {asyncJob.result && (
                    <div className="text-emerald-500 font-bold mt-1">
                      {asyncJob.result.message}
                    </div>
                  )}
                  {asyncJob.error && (
                    <div className="text-rose-500 font-bold mt-1">
                      خطا: {asyncJob.error}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'users' ? (
          <AdminUsers />
        ) : activeTab === 'settings' ? (
          <div className="bg-white/90 dark:bg-surface border border-gray-300 dark:border-white/20 rounded-xl p-6 shadow-sm space-y-6 text-right" dir="rtl">
            <div>
              <h3 className="font-bold text-olive dark:text-gray-100 mb-2 flex items-center gap-2">
                <Settings className="w-5 h-5 text-teal-600 dark:text-accent" />
                تنظیمات کلی
              </h3>

              {!settingsLoaded && !loading && (
                <p role="alert" className="p-3 rounded-xl text-sm bg-red-500/10 text-red-700 dark:text-red-300">تنظیمات دریافت نشد. «به‌روزرسانی» را بزنید؛ تا آن زمان ذخیره ممکن نیست.</p>
              )}

              <fieldset className="pt-4">
                <legend className="font-bold text-olive dark:text-gray-100">روش‌های ثبت‌نام</legend>
                <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 mb-3">
                  کاربر تازه فقط با روش‌های انتخاب‌شده ثبت‌نام می‌کند؛ یک، دو یا هر سه را انتخاب کنید. حساب‌های موجود همچنان وارد می‌شوند. ثبت‌نام با گوگل جزو «ایمیل» است.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {SIGNUP_METHODS.map((m) => {
                    const checked = signupMethods.includes(m);
                    // The last one cannot be turned off.
                    const last = checked && signupMethods.length === 1;
                    return (
                      <label key={m} className="flex items-center gap-2 p-3 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-sm font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-4 h-4"
                          checked={checked}
                          disabled={last || !settingsLoaded}
                          onChange={() => setSignupMethods(SIGNUP_METHODS.filter((x) => (x === m ? !checked : signupMethods.includes(x))))}
                        />
                        {SIGNUP_LABELS[m]}
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <label className="mt-6 flex items-start gap-3 p-3 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 cursor-pointer">
                <input type="checkbox" className="w-4 h-4 mt-1" checked={requireApproval} disabled={!settingsLoaded} onChange={(e) => setRequireApproval(e.target.checked)} />
                <span>
                  <span className="block text-sm font-bold text-olive dark:text-gray-100">تایید محتوا پیش از انتشار</span>
                  <span className="block text-xs text-gray-600 dark:text-gray-400 mt-1">پاتوق، حال و هوا و جریانی که برگزارکنندگان ثبت می‌کنند تا تایید مدیر نمایش داده نمی‌شود.</span>
                </span>
              </label>


              
              
              <div className="pt-6 border-t border-gray-200 dark:border-white/10 mt-6">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="font-bold text-olive dark:text-gray-100 mb-1">فیلدهای عمومی رویداد</h3>
                    <p className="text-xs text-gray-500">فیلدهای پایه فرم ثبت رویداد را تغییر نام داده یا غیرفعال کنید.</p>
                  </div>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {basicFieldsConfig.map((field, index) => (
                    <div key={index} className={`p-3 border border-gray-200 dark:border-white/10 rounded-xl bg-gray-50 dark:bg-white/5 flex flex-col gap-3 ${field.name === 'category' ? 'md:col-span-2' : ''}`}>
                      <div className="flex items-center gap-3 w-full">
                        <div className="flex-1">
                          <label className="block text-xs font-bold text-gray-500 mb-1">{field.name}</label>
                          <input 
                            type="text" 
                            value={field.label}
                            onChange={e => {
                              const newConfig = basicFieldsConfig.map((f) => ({ ...f }));
                              newConfig[index].label = e.target.value;
                              setBasicFieldsConfig(newConfig);
                            }}
                            className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-sm bg-white dark:bg-surface text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-teal-600"
                          />
                        </div>
                        <div className="pt-5">
                          <label className="flex items-center gap-2 cursor-pointer text-sm">
                            <input
                              type="checkbox"
                              checked={field.enabled}
                              onChange={e => {
                                const newConfig = basicFieldsConfig.map((f) => ({ ...f }));
                                newConfig[index].enabled = e.target.checked;
                                setBasicFieldsConfig(newConfig);
                              }}
                              className="w-4 h-4 text-teal-600 focus:ring-teal-500 rounded"
                            />
                            فعال
                          </label>
                        </div>
                      </div>
                      
                      {field.name === 'category' && (
                        <div className="mt-2 pt-3 border-t border-gray-200 dark:border-white/10">
                          <label className="block text-xs font-bold text-gray-500 mb-2">گزینه‌های دسته‌بندی (با کاما جدا کنید)</label>
                          <input
                            type="text"
                            value={catInput}
                            onChange={(e) => setCatInput(e.target.value)}
                            className="w-full px-4 py-2 border border-gray-300 dark:border-white/20 rounded-xl focus:ring-2 focus:ring-teal-600 dark:focus:ring-accent focus:border-teal-600 dark:focus:border-accent outline-none bg-transparent text-sm"
                            placeholder="مثلا: ورزشی، فرهنگی، آموزشی"
                          />
                        </div>
                      )}

                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-6 border-t border-gray-200 dark:border-white/10 mt-6">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="font-bold text-olive dark:text-gray-100 mb-1">فیلدهای تخصصی رویداد (ثبت‌نام تکمیلی)</h3>
                    <p className="text-xs text-gray-500">تمامی آیتم‌های فرم را از اینجا مدیریت کنید. می‌توانید نام فیلد، عنوان و گزینه‌ها را تغییر دهید.</p>
                  </div>
                </div>
                
                <div className="space-y-3 max-h-96 overflow-y-auto pr-2 custom-scrollbar">
                  {advancedFieldsConfig.map((field, index) => (
                    <div key={index} className="p-4 border border-gray-200 dark:border-white/10 rounded-xl bg-gray-50 dark:bg-white/5">
                      <div className="flex justify-between items-start mb-3">
                        <div className="grid grid-cols-2 gap-3 flex-1">
                          <div>
                            <label className="block text-xs font-bold text-gray-500 mb-1">نام سیستمی (انگلیسی، بدون فاصله)</label>
                            <input 
                              type="text" 
                              value={field.name}
                              onChange={e => {
                                const newConfig = advancedFieldsConfig.map((f) => ({ ...f }));
                                newConfig[index].name = e.target.value.replace(/\s+/g, '');
                                setAdvancedFieldsConfig(newConfig);
                              }}
                              className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-sm bg-white dark:bg-surface text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-teal-600"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-gray-500 mb-1">عنوان نمایشی (فارسی)</label>
                            <input 
                              type="text" 
                              value={field.label}
                              onChange={e => {
                                const newConfig = advancedFieldsConfig.map((f) => ({ ...f }));
                                newConfig[index].label = e.target.value;
                                setAdvancedFieldsConfig(newConfig);
                              }}
                              className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-sm bg-white dark:bg-surface text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-teal-600"
                            />
                          </div>
                        </div>
                        <button aria-label="حذف" 
                          onClick={() => {
                            const newConfig = advancedFieldsConfig.filter((_, i) => i !== index);
                            setAdvancedFieldsConfig(newConfig);
                          }}
                          className="p-2 ml-2 mt-5 text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors shrink-0"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                      
                      <div>
                        <label className="block text-xs font-bold text-gray-500 mb-1">گزینه‌های پیش‌فرض (با کاما جدا کنید)</label>
                        <input 
                          type="text" 
                          value={field.optionsText}
                          onChange={e => {
                            const newConfig = advancedFieldsConfig.map((f) => ({ ...f }));
                            newConfig[index].optionsText = e.target.value;
                            setAdvancedFieldsConfig(newConfig);
                          }}
                          className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-sm bg-white dark:bg-surface text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-teal-600"
                          placeholder="مثلا: رسمی، نیمه رسمی، آزاد"
                        />
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">در صورت خالی بودن، فقط چک‌باکس و توضیحات نمایش داده می‌شود. گزینه «سایر» به صورت خودکار به انتهای لیست اضافه می‌شود.</p>
                      </div>
                    </div>
                  ))}
                </div>
                
                <button
                  onClick={() => {
                    setAdvancedFieldsConfig([
                      ...advancedFieldsConfig, 
                      { name: 'newField' + Date.now(), label: 'فیلد جدید', optionsText: 'گزینه ۱، گزینه ۲' }
                    ]);
                  }}
                  className="mt-4 flex items-center justify-center w-full py-3 border-2 border-dashed border-teal-300 dark:border-teal-700/50 text-teal-600 dark:text-teal-400 rounded-xl hover:bg-teal-50 dark:hover:bg-teal-900/20 transition-colors font-bold text-sm"
                >
                  + افزودن فیلد جدید به فرم
                </button>
              </div>

              <div className="flex justify-end pt-4 border-t border-gray-200 dark:border-white/10">
                <div className="flex items-center gap-3">
                  {saveStatus === 'success' && <span className="text-sm text-green-600 font-bold">✓ تنظیمات با موفقیت ذخیره شد</span>}
                  {saveStatus === 'error' && <span className="text-sm text-red-600 font-bold">خطا در ذخیره تنظیمات</span>}
                  <button
                    onClick={updateSettings}
                    disabled={actionLoading || !settingsLoaded}
                    className="bg-teal-600 hover:bg-teal-700 disabled:bg-teal-400 dark:bg-accent dark:hover:bg-[#bce000] dark:disabled:bg-accent/50 text-white dark:text-black font-bold py-2 px-8 rounded-xl transition-all flex items-center gap-2"
                  >
                    {actionLoading ? 'در حال ذخیره...' : 'ذخیره تمام تنظیمات'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === 'events' ? (
          <AdminEvents />
        ) : activeTab === 'audit' ? (
          <AuditLog />
        ) : shownCatalog ? (
          <AdminCatalog key={shownCatalog.id} kind={shownCatalog.id} label={shownCatalog.label} items={shownCatalog.items} detail={shownCatalog.detail} Form={shownCatalog.Form} onChanged={fetchData} />
        ) : null}
      </div>
    </div>
  );
}
