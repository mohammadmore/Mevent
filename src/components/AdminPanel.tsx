import { placeTypeLabel } from '../lib/format';
import { Choice, SlideGroup } from './Slide';
import ScrollRow from './ScrollRow';
import React, { useState, useEffect } from 'react';
import { Activity, Settings, Cpu, Database, RefreshCw, Trash2, Play, Zap, Server } from 'lucide-react';
import ModerationCenter from './ModerationCenter';
import { SiteInfoForm } from './admin/SiteInfoForm';
import { SignupMethodsForm } from './admin/SignupMethodsForm';
import { AdminUsers } from './admin/AdminUsers';
import { AuditLog } from './admin/AuditLog';
import { SmsOutboxCard } from './admin/SmsOutboxCard';
import { ErrorsCard, BackupsCard, SupportAdmin } from './admin/OpsCards';
import { showToast } from '../lib/apiClient';
import { useCities } from '../lib/cities';
import PlaceForm from './PlaceForm';
import ChainForm from './ChainForm';
import VibeForm from './VibeForm';
import FlowForm from './FlowForm';
import { Stats } from './Stats';
import { AdminEvents } from './admin/AdminEvents';
import { AdminContent } from './admin/AdminContent';
import { BgIconsDialog } from './admin/BgIconsDialog';
import { ListInput } from './ListInput';
import { advancedFields, basicFields, DEFAULT_ADVANCED_FIELDS, DEFAULT_BASIC_FIELDS } from '../lib/eventFields';
import { defaultBackgroundIcons } from '../lib/icons';

const pNum = (n: any) => {
  if (n === null || n === undefined) return '';
  return n.toString().replace(/\d/g, (d: string) => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);
};

const toPersianDigits = (num: number | string) => num.toString().replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);

export default function AdminPanel() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'moderation' | 'users' | 'events' | 'settings' | 'metrics' | 'places' | 'chains' | 'vibes' | 'flows' | 'support' | 'audit'>('moderation');
  const [crawlerUrl, setCrawlerUrl] = useState('https://calendar.iranfair.com/fa');
  const [crawlerCity, setCrawlerCity] = useState('');
  const cities = useCities();
  const [places, setPlaces] = useState<any[]>([]);
  const [chains, setChains] = useState<any[]>([]);
  const [vibes, setVibes] = useState<any[]>([]);
  const [flows, setFlows] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>({});
  const [categories, setCategories] = useState<string[]>([]);
  const [bgIconsConfig, setBgIconsConfig] = useState<any[]>(defaultBackgroundIcons);
  const [advancedFieldsConfig, setAdvancedFieldsConfig] = useState<any[]>(DEFAULT_ADVANCED_FIELDS);
  const [basicFieldsConfig, setBasicFieldsConfig] = useState<any[]>(DEFAULT_BASIC_FIELDS);
  const [isBgIconsModalOpen, setIsBgIconsModalOpen] = useState(false);

  // Metrics state
  const [metricsData, setMetricsData] = useState<any>(null);
  const [cacheInfo, setCacheInfo] = useState<any>(null);
  const [asyncJob, setAsyncJob] = useState<any>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'success' | 'error'>('idle');

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (activeTab === 'metrics') {
      fetchMetrics();
      const interval = setInterval(fetchMetrics, 10_000);
      return () => clearInterval(interval);
    }
  }, [activeTab]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [statsRes, settingsRes, placesRes, chainsRes, vibesRes, flowsRes] = await Promise.all([
        fetch('/api/admin/stats'),
        fetch('/api/admin/settings'),
        fetch('/api/admin/places'),
        fetch('/api/admin/chains'),
        fetch('/api/admin/vibes'),
        fetch('/api/admin/flows')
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
        setSettings(settingsData.data);
        const saved = settingsData.data || {};
        setCategories(Array.isArray(saved.event_categories) ? saved.event_categories : []);
        if (Array.isArray(saved.event_bg_icons)) setBgIconsConfig(saved.event_bg_icons);
        setBasicFieldsConfig(basicFields(saved.event_basic_fields));
        setAdvancedFieldsConfig(advancedFields(saved.event_advanced_fields));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const refreshDependencies = async () => {
    try {
      const res = await fetch('/api/admin/dependencies?refresh=1');
      if (res.ok) {
        const d = await res.json();
        setMetricsData((m: any) => ({ ...(m || {}), dependencies: d.data }));
      }
    } catch { /* ignore */ }
  };

  const fetchMetrics = async () => {
    try {
      const [mRes, cRes] = await Promise.all([
        fetch('/api/health/metrics'),
        fetch('/api/admin/cache')
      ]);
      if (mRes.ok) {
        const m = await mRes.json();
        setMetricsData(m);
      }
      if (cRes.ok) {
        const c = await cRes.json();
        setCacheInfo(c.data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const clearCache = async () => {
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/cache', { method: 'DELETE' });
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
      const res = await fetch('/api/jobs/crawler', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: crawlerUrl, city: crawlerCity.trim() || undefined })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAsyncJob({ id: data.jobId, progress: 10, status: 'RUNNING' });
        pollJobStatus(data.jobId);
      } else {
        showToast(data.error || 'خطا در شروع فرآیند پس‌زمینه', 'error');
      }
    } catch (e) {
      showToast('خطا در شروع فرآیند پس‌زمینه', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const pollJobStatus = async (jobId: string) => {
    const pollInterval = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`);
        if (res.ok) {
          const data = await res.json();
          const job = data.data;
          setAsyncJob(job);
          if (job.status === 'COMPLETED' || job.status === 'FAILED') {
            clearInterval(pollInterval);
            showToast(job.status === 'COMPLETED' ? (job.result?.message || 'خزش انجام شد.') : `خزش ناموفق بود: ${job.error || ''}`, job.status === 'COMPLETED' ? 'success' : 'error');
            fetchData();
          }
        }
      } catch (e) {
        clearInterval(pollInterval);
      }
    }, 1500);
  };

  const updateSettings = async () => {
    try {
      setActionLoading(true);
      setSaveStatus('idle');
      
      const resCat = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'event_categories', value: categories })
      });
      
      const resIcons = await fetch('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'event_bg_icons', value: bgIconsConfig }) });
      const resBasicFields = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'event_basic_fields', value: basicFieldsConfig })
      });
      
      const resAdvancedFields = await fetch('/api/admin/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'event_advanced_fields', value: advancedFieldsConfig }) });

      if (resCat.ok && resIcons.ok && resAdvancedFields.ok && resBasicFields.ok) {
        setSaveStatus('success');
        setTimeout(() => setSaveStatus('idle'), 3000);
      } else {
        setSaveStatus('error');
      }
    } catch (err) {
      console.error(err);
      setSaveStatus('error');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center p-12 text-gray-900 dark:text-brand-300">
        <Activity className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex items-start justify-between gap-4" dir="rtl">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100">مدیریت سیستم</h1>
          <p className="text-sm text-gray-500 mt-0.5">کاربران، رویدادها، کارهای در انتظار و وضعیت سرویس‌ها</p>
        </div>
        <button onClick={fetchData} className="shrink-0 min-h-[40px] px-3.5 card border rounded-xl text-sm font-medium text-gray-700 dark:text-gray-300 inline-flex items-center gap-2">
          <RefreshCw className="w-4 h-4" /> به‌روزرسانی
        </button>
      </div>

      <Stats items={[
        { label: 'کاربران', value: pNum(stats?.totalUsers || 0) },
        { label: 'رویدادها', value: pNum(stats?.totalEvents || 0) },
        { label: 'بلیت‌های فروخته‌شده', value: pNum(stats?.totalTickets || 0) },
        { label: 'درآمد کل (تومان)', value: pNum((stats?.totalRevenue || 0).toLocaleString('fa-IR')) },
      ]} />

      <SlideGroup><ScrollRow className="flex border-b border-gray-200 dark:border-white/10 gap-1 overflow-x-auto scrollbar-hide">
        {([
          ['moderation', 'کارهای در انتظار', stats?.pendingOrganizerRequests],
          ['users', 'کاربران', stats?.totalUsers],
          ['events', 'رویدادها', stats?.totalEvents],
          ['support', 'پشتیبانی'],
          ['places', 'پاتوق‌ها', places.length],
          ['chains', 'فستیوال‌ها', chains.length],
          ['vibes', 'حال و هوا', vibes.length],
          ['flows', 'جریان‌ها', flows.length],
          ['metrics', 'وضعیت سیستم'],
          ['settings', 'تنظیمات'],
          ['audit', 'گزارش کار مدیران'],
        ] as [typeof activeTab, string, number?][]).map(([key, label, count]) => (
          <Choice key={key} selected={activeTab === key} onClick={() => setActiveTab(key)} pill="top-auto h-0.5 bg-brand-600 dark:bg-brand-400"
            className={`px-3 min-h-[44px] text-sm font-medium whitespace-nowrap shrink-0 ${activeTab === key ? 'text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'}`}>
            {label}{count ? <span className="mr-1.5 text-xs text-gray-500">{pNum(count)}</span> : null}
          </Choice>
        ))}
      </ScrollRow></SlideGroup>

      {/* Tab Contents: a new tab fades in */}
      <div key={activeTab} className="screen-fade">
        {activeTab === 'moderation' ? (
          <ModerationCenter />
        ) : activeTab === 'support' ? (
          <SupportAdmin />
        ) : activeTab === 'metrics' ? (
          <div className="space-y-6" dir="rtl">
            {/* Live Metrics Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="card border p-5 rounded-2xl  space-y-3">
                <div className="flex items-center justify-between text-sm text-gray-500 font-bold">
                  <span className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-gray-400" />
                    حافظه و پردازش سرور
                  </span>
                  <span className="text-xs soft text-gray-600 dark:text-gray-300 px-2 py-0.5 rounded-full">
                    روشن: {pNum(Math.floor((metricsData?.uptimeSeconds || 0) / 3600))} ساعت
                  </span>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">حافظه RSS:</span>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-200">{pNum(metricsData?.memoryUsage?.rssMb || 0)} MB</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">حافظه Heap:</span>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-200">{pNum(metricsData?.memoryUsage?.heapUsedMb || 0)} MB</span>
                  </div>
                </div>
              </div>

              <div className="card border p-5 rounded-2xl  space-y-3">
                <div className="flex items-center justify-between text-sm text-gray-500 font-bold">
                  <span className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-gray-400" />
                    کش
                  </span>
                  <span className="text-xs soft text-gray-600 dark:text-gray-300 px-2 py-0.5 rounded-full">
                    نرخ موفقیت: {pNum(metricsData?.cache?.hitRateRatio || '0.00')}
                  </span>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">کلیدهای فعال:</span>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-200">{pNum(metricsData?.cache?.activeKeys || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">درخواست‌های موفق:</span>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-200">{pNum(metricsData?.cache?.hits || 0)}</span>
                  </div>
                </div>
              </div>

              <div className="card border p-5 rounded-2xl  space-y-3">
                <div className="flex items-center justify-between text-sm text-gray-500 font-bold">
                  <span className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-gray-400" />
                    سرویس‌های بیرونی
                  </span>
                  <button onClick={refreshDependencies} aria-label="بررسی دوباره" className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-white/10">
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
                {!(metricsData?.dependencies?.length) ? (
                  <p className="text-xs text-gray-400">سرویس بیرونی‌ای پیکربندی نشده است.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {metricsData.dependencies.map((d: any) => (
                      <li key={d.name} className="flex items-center justify-between gap-2" title={d.error || ''}>
                        <span className="text-gray-600 dark:text-gray-300 truncate">{d.label}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-bold shrink-0 ${
                          d.state === 'up' ? 'bg-emerald-500/10 text-emerald-600' : d.state === 'down' ? 'bg-red-500/10 text-red-600' : 'bg-gray-500/10 text-gray-500'
                        }`}>
                          {d.state === 'up' ? `در دسترس${d.latencyMs != null ? ` · ${pNum(d.latencyMs)}ms` : ''}` : d.state === 'down' ? 'قطع' : 'نامشخص'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <SmsOutboxCard />
              <ErrorsCard />
              <BackupsCard />
            </div>

            {/* Cache Control & Background Job Trigger */}
            <div className="card border rounded-2xl p-6  space-y-4">
              <h3 className="font-bold text-base text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <Server className="w-5 h-5 text-gray-400" />
                کش و کارهای پس‌زمینه
              </h3>
              <p className="text-xs text-gray-500">پاک کردن کش، یا جمع‌آوری رویدادها از یک صفحه در پس‌زمینه.</p>

              <div className="flex flex-wrap gap-3">
                <button
                  onClick={clearCache}
                  disabled={actionLoading}
                  className="px-4 min-h-[44px] soft text-red-700 dark:text-red-300 rounded-xl text-sm font-medium flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  پاک کردن کش
                </button>

                <input
                  type="url"
                  dir="ltr"
                  value={crawlerUrl}
                  onChange={(e) => setCrawlerUrl(e.target.value)}
                  aria-label="آدرس صفحه برای خزش"
                  className="field min-w-[220px]"
                />
                <input
                  type="text"
                  list="crawler-cities"
                  value={crawlerCity}
                  onChange={(e) => setCrawlerCity(e.target.value)}
                  aria-label="شهر رویدادهای این صفحه"
                  placeholder="شهر (اختیاری)"
                  title="برای رویدادهایی که شهرشان در صفحه نوشته نشده است"
                  className="field w-32"
                />
                <datalist id="crawler-cities">{cities.map(c => <option key={c} value={c} />)}</datalist>
                <button
                  onClick={triggerAsyncCrawler}
                  disabled={actionLoading || (asyncJob && asyncJob.status === 'RUNNING')}
                  className="px-4 min-h-[44px] bg-brand-600 dark:bg-brand-700 text-white rounded-xl text-sm font-medium flex items-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  شروع جمع‌آوری رویدادها
                </button>
              </div>

              {/* Progress if job running */}
              {asyncJob && (
                <div className="mt-4 p-4 bg-slate-100 dark:bg-white/5 rounded-xl space-y-2 text-xs">
                  <div className="flex justify-between font-bold">
                    <span>کد کار پس‌زمینه: {pNum(asyncJob.id)}</span>
                    <span className="text-brand-600 dark:text-brand-300">{asyncJob.status === "RUNNING" ? "در حال اجرا" : asyncJob.status === "COMPLETED" ? "پایان یافته" : asyncJob.status === "FAILED" ? "خطا" : asyncJob.status} ({pNum(asyncJob.progress)}٪)</span>
                  </div>
                  <div className="w-full bg-gray-200 dark:bg-white/10 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-brand-600 dark:bg-brand-700 h-full transition-all duration-300"
                      style={{ width: `${asyncJob.progress}%` }}
                    />
                  </div>
                  {asyncJob.result && (
                    <div className="text-emerald-500 font-bold mt-1">
                      {asyncJob.result.message}
                    </div>
                  )}
                  {asyncJob.error && (
                    <div className="text-red-500 font-bold mt-1">
                      خطا: {asyncJob.error}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'users' ? (
          <AdminUsers />
        ) : activeTab === 'audit' ? (
          <AuditLog />
        ) : activeTab === 'settings' ? (
          <div className="card border rounded-2xl p-4 sm:p-6 space-y-6 text-right" dir="rtl">
            <div>
              <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-2 flex items-center gap-2">
                <Settings className="w-5 h-5 text-gray-400" />
                تنظیمات کلی
              </h3>

              <SiteInfoForm />
              <SignupMethodsForm />


              
              
              <div className="pt-6 border-t border-gray-200 dark:border-white/10 mt-6">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-1">فیلدهای عمومی رویداد</h3>
                    <p className="text-xs text-gray-500">فیلدهای پایه فرم ثبت رویداد را تغییر نام داده یا غیرفعال کنید.</p>
                  </div>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {basicFieldsConfig.map((field, index) => (
                    <div key={index} className={`p-3 border border-gray-200 dark:border-white/10 rounded-xl soft flex flex-col gap-3 ${field.name === 'category' ? 'md:col-span-2' : ''}`}>
                      <div className="flex items-center gap-3 w-full">
                        <div className="flex-1">
                          <label className="block text-xs font-medium text-gray-500 mb-1">{field.name}</label>
                          <input 
                            type="text" 
                            value={field.label}
                            onChange={e => {
                              const newConfig = basicFieldsConfig.map(x => ({ ...x }));
                              newConfig[index].label = e.target.value;
                              setBasicFieldsConfig(newConfig);
                            }}
                            className="field w-full"
                          />
                        </div>
                        <div className="pt-5">
                          <label className="flex items-center gap-2 cursor-pointer text-sm">
                            <input
                              type="checkbox"
                              checked={field.enabled}
                              onChange={e => {
                                const newConfig = basicFieldsConfig.map(x => ({ ...x }));
                                newConfig[index].enabled = e.target.checked;
                                setBasicFieldsConfig(newConfig);
                              }}
                              className="w-4 h-4 text-brand-600 focus:ring-brand-500 rounded"
                            />
                            فعال
                          </label>
                        </div>
                      </div>
                      
                      {field.name === 'category' && (
                        <div className="mt-2 pt-3 border-t border-gray-200 dark:border-white/10">
                          <label className="block text-xs font-medium text-gray-500 mb-2">گزینه‌های دسته‌بندی (با کاما جدا کنید)</label>
                          <ListInput
                            value={categories}
                            onChange={setCategories}
                            className="field w-full"
                            placeholder="مثلا: ورزشی، فرهنگی، آموزشی"
                          />
                        </div>
                      )}

                      {field.name === 'poster' && (
                        <div className="mt-2 pt-3 border-t border-gray-200 dark:border-white/10 flex justify-end">
                          <button
                            onClick={() => setIsBgIconsModalOpen(true)}
                            className="text-xs flex items-center gap-1.5 font-medium px-3 py-1.5 bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-gray-300 hover:bg-brand-100 dark:hover:bg-brand-900/30 hover:text-brand-700 dark:hover:text-brand-400 rounded-xl transition-colors"
                          >
                            <Settings className="w-3.5 h-3.5" />
                            مدیریت نمادهای برنامه
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-6 border-t border-gray-200 dark:border-white/10 mt-6">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="font-bold text-gray-900 dark:text-gray-100 mb-1">فیلدهای تخصصی رویداد (ثبت‌نام تکمیلی)</h3>
                    <p className="text-xs text-gray-500">تمامی آیتم‌های فرم را از اینجا مدیریت کنید. می‌توانید نام فیلد، عنوان و گزینه‌ها را تغییر دهید.</p>
                  </div>
                </div>
                
                <div className="space-y-3 max-h-96 overflow-y-auto pr-2 custom-scrollbar">
                  {advancedFieldsConfig.map((field, index) => (
                    <div key={index} className="p-4 border border-gray-200 dark:border-white/10 rounded-xl soft">
                      <div className="flex justify-between items-start mb-3">
                        <div className="grid grid-cols-2 gap-3 flex-1">
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">نام سیستمی (انگلیسی، بدون فاصله)</label>
                            <input 
                              type="text" 
                              value={field.name}
                              onChange={e => {
                                const newConfig = advancedFieldsConfig.map(x => ({ ...x }));
                                newConfig[index].name = e.target.value.replace(/\s+/g, '');
                                setAdvancedFieldsConfig(newConfig);
                              }}
                              className="field w-full"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-gray-500 mb-1">عنوان نمایشی (فارسی)</label>
                            <input 
                              type="text" 
                              value={field.label}
                              onChange={e => {
                                const newConfig = advancedFieldsConfig.map(x => ({ ...x }));
                                newConfig[index].label = e.target.value;
                                setAdvancedFieldsConfig(newConfig);
                              }}
                              className="field w-full"
                            />
                          </div>
                        </div>
                        <button 
                          onClick={() => {
                            const newConfig = advancedFieldsConfig.filter((_, i) => i !== index);
                            setAdvancedFieldsConfig(newConfig);
                          }}
                          className="p-2 ml-2 mt-5 text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-xl transition-colors shrink-0"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                      
                      <div>
                        <label className="block text-xs font-medium text-gray-500 mb-1">گزینه‌های پیش‌فرض (با کاما جدا کنید)</label>
                        <ListInput
                          value={field.options || []}
                          onChange={options => setAdvancedFieldsConfig(advancedFieldsConfig.map((other, i) => (i === index ? { ...other, options } : other)))}
                          className="field w-full"
                          placeholder="مثلا: رسمی، نیمه رسمی، آزاد"
                        />
                        <p className="text-xs text-gray-400 mt-1">در صورت خالی بودن، فقط چک‌باکس و توضیحات نمایش داده می‌شود. گزینه «سایر» به صورت خودکار به انتهای لیست اضافه می‌شود.</p>
                      </div>
                    </div>
                  ))}
                </div>
                
                <button
                  onClick={() => {
                    setAdvancedFieldsConfig([
                      ...advancedFieldsConfig, 
                      { name: 'newField' + Date.now(), label: 'فیلد جدید', options: ['گزینه ۱', 'گزینه ۲'] }
                    ]);
                  }}
                  className="mt-4 flex items-center justify-center w-full py-3 border-2 border-dashed border-brand-300 dark:border-brand-700/50 text-brand-600 dark:text-brand-400 rounded-xl hover:bg-brand-50 dark:hover:bg-brand-900/20 transition-colors font-semibold text-sm"
                >
                  + افزودن فیلد جدید به فرم
                </button>
              </div>

              <div className="flex justify-end pt-4 border-t border-gray-200 dark:border-white/10">
                <div className="flex items-center gap-3">
                  {saveStatus === 'success' && <span className="text-sm text-emerald-600 font-semibold">تنظیمات ذخیره شد</span>}
                  {saveStatus === 'error' && <span className="text-sm text-red-600 font-semibold">خطا در ذخیره تنظیمات</span>}
                  <button
                    onClick={updateSettings}
                    disabled={actionLoading}
                    className="bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 dark:bg-brand-700 dark:hover:bg-brand-800 dark:disabled:bg-brand-600/50 text-white font-semibold py-2 px-8 rounded-xl transition-all flex items-center gap-2"
                  >
                    {actionLoading ? 'در حال ذخیره...' : 'ذخیره تمام تنظیمات'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === 'events' ? (
          <AdminEvents onChanged={fetchData} />
        ) : activeTab === 'places' ? (
          <AdminContent key="places" kind="places" noun="پاتوق" items={places} onChanged={fetchData} detail={{ title: 'نوع', of: p => placeTypeLabel(p.type) }}
            form={(item, done) => <PlaceForm isAdmin initialData={item || undefined} onSuccess={done} />} />
        ) : activeTab === 'chains' ? (
          <AdminContent key="chains" kind="chains" noun="فستیوال" items={chains} onChanged={fetchData} detail={{ title: 'رویدادها', of: c => pNum(c.eventIds?.length || 0) }}
            form={(item, done) => <ChainForm isAdmin initialData={item || undefined} onSuccess={done} />} />
        ) : activeTab === 'vibes' ? (
          <AdminContent key="vibes" kind="vibes" noun="حال و هوا" items={vibes} onChanged={fetchData} detail={{ title: 'محدوده', of: v => v.areaName || '-' }}
            form={(item, done) => <VibeForm isAdmin initialData={item || undefined} onSuccess={done} />} />
        ) : activeTab === 'flows' ? (
          <AdminContent key="flows" kind="flows" noun="جریان" items={flows} onChanged={fetchData}
            form={(item, done) => <FlowForm isAdmin initialData={item || undefined} onSuccess={done} />} />
        ) : null}
      </div>
      {isBgIconsModalOpen && <BgIconsDialog value={bgIconsConfig} onChange={setBgIconsConfig} onClose={() => setIsBgIconsModalOpen(false)} />}
    </div>
  );
}
