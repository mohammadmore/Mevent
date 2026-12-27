import { Overlay } from './Overlay';
import { motion } from 'motion/react';
import { Choice, SlideGroup } from './Slide';
import { VibePicker } from './VibeChips';
import { api } from '../lib/apiClient';
import { useState, useRef, FormEvent, useEffect, useMemo } from 'react';
import { Image as ImageIcon, Upload, FileSpreadsheet, Info, Ticket, Trash2 } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { useAppData } from '../lib/appData';
import { availableIcons, defaultBackgroundIcons } from '../lib/icons';
import { MoreHorizontal, X } from 'lucide-react';
import { MultiPick } from './MultiPick';
import { FormSection } from './FormSection';
import LocationPicker from './LocationPicker';
import { useToast } from './Toast';
import { readSheet } from 'read-excel-file/browser';
import { DateTimeField } from './DateTimeField';
import { ListInput, splitUrls } from './ListInput';
import { jalaliToGregorian } from './JalaliCalendarPicker';
import { useEscape } from '../lib/useEscape';
import { uploadImage, uploadImages } from '../lib/upload';
import { cleanUrl } from '../lib/links';
import { parseTehran, tehranParts, toTehranInput } from '../lib/time';
import { toLatinDigits } from '../lib/phone';
import { pNum } from '../lib/format';
import { advancedFields, basicFields, CINEMA_TAG, isCinemaEvent, type BasicField } from '../lib/eventFields';

// The current Jalali year, for the examples and year choices below.
const JALALI_YEAR = Number(toLatinDigits(new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric' }).format(new Date())).replace(/\D/g, ''));
const toNumber = (text: unknown) => Number(toLatinDigits(String(text ?? '')).replace(/[,٬\s]/g, '')) || 0;

/** A time in an Excel cell: a date cell, or text in the Gregorian or Jalali calendar. Always Tehran time. */
function readSheetTime(cell: unknown): string | null {
  // Date cells have no zone; the library hands their clock time over as UTC.
  if (cell instanceof Date) return parseTehran(cell.toISOString().slice(0, 16))?.toISOString() ?? null;
  const text = toLatinDigits(String(cell ?? '')).trim();
  const m = text.match(/^(1[34]\d\d)[/-](\d{1,2})[/-](\d{1,2})(?:[T ]+(\d{1,2}):(\d{2}))?$/);
  if (!m) return parseTehran(text)?.toISOString() ?? null;
  const [gy, gm, gd] = jalaliToGregorian(+m[1], +m[2], +m[3]);
  const two = (n: number | string) => String(n).padStart(2, '0');
  return parseTehran(`${gy}-${two(gm)}-${two(gd)}T${two(m[4] || 0)}:${m[5] || '00'}`)?.toISOString() ?? null;
}

const cinemaAdvancedFieldsConfig = [
  { name: 'director', label: 'کارگردان', options: ["دارد", "ندارد"] },
  { name: 'producer', label: 'تهیه‌کننده', options: ["دارد", "ندارد"] },
  { name: 'writer', label: 'نویسنده / فیلمنامه‌نویس', options: ["دارد", "ندارد"] },
  { name: 'mainCast', label: 'بازیگران اصلی', options: ["دارد", "ندارد"] },
  { name: 'supportingCast', label: 'بازیگران فرعی', options: ["دارد", "ندارد"] },
  { name: 'cinematographer', label: 'مدیر فیلمبرداری', options: ["دارد", "ندارد"] },
  { name: 'editor', label: 'تدوین‌گر', options: ["دارد", "ندارد"] },
  { name: 'composer', label: 'آهنگساز', options: ["دارد", "ندارد"] },
  { name: 'soundDesigner', label: 'طراح صدا / صداگذار', options: ["دارد", "ندارد"] },
  { name: 'productionDesign', label: 'طراح صحنه و لباس', options: ["دارد", "ندارد"] },
  { name: 'makeupArtist', label: 'طراح چهره‌پردازی', options: ["دارد", "ندارد"] },
  { name: 'vfx', label: 'جلوه‌های ویژه (VFX)', options: ["دارد", "ندارد"] },
  { name: 'genre', label: 'ژانر فیلم', options: ["درام", "کمدی", "اکشن", "عاشقانه", "ترسناک", "علمی-تخیلی", "مستند", "انیمیشن", "سایر"] },
  { name: 'ageRating', label: 'رده سنی', options: ["مناسب برای همه", "بالای ۱۲ سال", "بالای ۱۵ سال", "بالای ۱۸ سال"] },
  { name: 'productionYear', label: 'سال ساخت', options: [...[0, 1, 2, 3].map(n => pNum(JALALI_YEAR - n)), `قبل از ${pNum(JALALI_YEAR - 3)}`] },
  { name: 'duration', label: 'مدت زمان فیلم', options: ["کمتر از ۹۰ دقیقه", "۹۰ تا ۱۲۰ دقیقه", "بیشتر از ۱۲۰ دقیقه"] },
  { name: 'originalLanguage', label: 'زبان اصلی', options: ["فارسی", "انگلیسی", "فرانسوی", "سایر"] },
  { name: 'subtitles', label: 'وضعیت زیرنویس/دوبله', options: ["زیرنویس فارسی", "دوبله فارسی", "زبان اصلی بدون زیرنویس"] },
  { name: 'nationalAwards', label: 'جوایز داخلی', options: ["سیمرغ بلورین", "جشن خانه سینما", "سایر جوایز داخلی", "بدون جایزه"] },
  { name: 'internationalAwards', label: 'جوایز بین‌المللی', options: ["جشنواره کن", "جشنواره ونیز", "جشنواره برلین", "اسکار", "سایر جوایز"] },
  { name: 'festivals', label: 'حضور در جشنواره‌ها', options: ["فجر", "کن", "ونیز", "برلین", "سایر"] },
];

export default function EventForm({ onSuccess, initialData, isAdmin = false, coOrganizer = false }: { onSuccess: () => void, initialData?: any, isAdmin?: boolean, /** Editing someone else's event as part of its team: price and team stay with the organizer. */ coOrganizer?: boolean }) {
  const { dbUserId } = useAuth();
  const { profile } = useAppData();
  const { addToast } = useToast();
  const [importMode, setImportMode] = useState<'single' | 'batch'>('single');
  const [isForeignCurrency, setIsForeignCurrency] = useState(['USD', 'EUR'].includes(initialData?.currency));
  const [loading, setLoading] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [galleryFiles, setGalleryFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [batchCity, setBatchCity] = useState(profile?.city || '');
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [batchResults, setBatchResults] = useState<{ total: number; success: number; errors: string[] } | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [mainBranch, setMainBranch] = useState<'event' | 'cinema'>(isCinemaEvent(initialData?.tags) ? 'cinema' : 'event');
  const [location, setLocation] = useState<{lat: number, lng: number} | null>(initialData?.lat != null && initialData?.lng != null ? { lat: initialData.lat, lng: initialData.lng } : null);
  const [batchProgress, setBatchProgress] = useState('');
  const [hubs, setHubs] = useState<any[]>([]);
  const [organizers, setOrganizers] = useState<any[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [bgIconsConfig, setBgIconsConfig] = useState<any[]>(defaultBackgroundIcons);
  const [showAllIcons, setShowAllIcons] = useState(false);
  const [advancedFieldsConfig, setAdvancedFieldsConfig] = useState<any[]>(() => advancedFields(null));
  const [basicFieldsConfig, setBasicFieldsConfig] = useState<BasicField[]>(() => basicFields(null));
  const field = (name: BasicField['name']) => basicFieldsConfig.find(f => f.name === name)!;
  const [selectedTags, setSelectedTags] = useState<string[]>(initialData?.tags || []);
  const [moods, setMoods] = useState<string[]>(initialData?.moods || []);
  const [tagSearch, setTagSearch] = useState("");
  const [showTagDropdown, setShowTagDropdown] = useState(false);

  const [newCinemaName, setNewCinemaName] = useState('');
  const [newCinemaAddress, setNewCinemaAddress] = useState('');
  const [newShowtimeDate, setNewShowtimeDate] = useState('');
  const [newShowtimeTime, setNewShowtimeTime] = useState('');
  const [newShowtimeTicketUrl, setNewShowtimeTicketUrl] = useState('');
  const [selectedCinemaIndex, setSelectedCinemaIndex] = useState(-1);

  
  useEffect(() => {
    api('/api/hubs', { silent: true }).then(data => setHubs((data.data || []).filter((h: any) => isAdmin || h.isMember || h.isOwner || (initialData?.hubIds || []).includes(h.id)))).catch(() => {});
    api('/api/organizers', { silent: true }).then(data => setOrganizers(data.data || [])).catch(() => {});
    api('/api/admin/settings', { silent: true })
      .then(data => {
        const cats = data.data?.event_categories;
        if (typeof cats === 'string') {
          setCategories(cats.split(',').map(c => c.trim()).filter(Boolean));
        } else if (Array.isArray(cats)) {
          setCategories(cats);
        } else {
          setCategories([]);
        }
        if (data.data?.event_bg_icons) {
          setBgIconsConfig(data.data.event_bg_icons);
        }
        setBasicFieldsConfig(basicFields(data.data?.event_basic_fields));
        setAdvancedFieldsConfig(advancedFields(data.data?.event_advanced_fields));
      })
      .catch(console.error);
  }, []);
  // Times are Tehran wall-clock text ("2026-05-01T18:00"); the server reads a time without a zone the same way.
  const initialStart = toTehranInput(initialData?.startTime);
  const initialEnd = toTehranInput(initialData?.endTime);
  
  const [formData, setFormData] = useState({
    hubId: initialData?.hubId || '',
    hubIds: initialData?.hubIds || [],
    galleryUrls: initialData?.galleryUrls || [],
    organizerId: initialData?.organizerId || dbUserId || '',
    coOrganizerIds: initialData?.coOrganizerIds || [],
    title: initialData?.title || '',
    city: initialData?.city === 'نامشخص' ? '' : initialData?.city || profile?.city || '',
    description: initialData?.description || '',
    startTime: initialStart,
    endTime: initialEnd,
    address: initialData?.address || '',
    cost: String(initialData?.cost || 0),
    capacity: String(initialData?.capacity ?? 100),
    ticketUrl: initialData?.ticketUrl || '',
    bgIcon: initialData?.bgIcon || '',
    fuzzyTime: initialData?.fuzzyTime || '',
    website: initialData?.website || '',
    instagram: initialData?.instagram || '',
    telegram: initialData?.telegram || '',
    twitter: initialData?.twitter || '',
    currency: initialData?.currency || 'IRT',
    advancedDetails: initialData?.advancedDetails || {},
  });

  const [showAdvancedDetailsModal, setShowAdvancedDetailsModal] = useState(false);
  useEscape(showAdvancedDetailsModal, () => setShowAdvancedDetailsModal(false));
  useEscape(showAllIcons, () => setShowAllIcons(false));

  const initialFuzzyTimeParsed = useMemo(() => {
    try {
      if (initialData?.fuzzyTime?.startsWith('{')) {
        return JSON.parse(initialData.fuzzyTime);
      }
    } catch {}
    return null;
  }, [initialData?.fuzzyTime]);

  const [fuzzyType, setFuzzyType] = useState<'none' | 'year' | 'season' | 'month' | 'custom'>(
    initialFuzzyTimeParsed?.type || (initialData?.fuzzyTime && !initialData?.fuzzyTime?.startsWith('{') ? 'custom' : 'none')
  );
  const [fuzzyYear, setFuzzyYear] = useState<string>(initialFuzzyTimeParsed?.year?.toString() || '');
  const setYear = (text: string) => setFuzzyYear(toLatinDigits(text).replace(/\D/g, '').slice(0, 4));
  const [fuzzyValue, setFuzzyValue] = useState<string>(initialFuzzyTimeParsed?.value?.toString() || '');

  useEffect(() => {
    if (fuzzyType === 'none') {
      setFormData(prev => ({ ...prev, fuzzyTime: '' }));
    } else if (fuzzyType === 'custom') {
      // Allow manual edits via text input
    } else {
      if (fuzzyYear) {
        let label = pNum(fuzzyYear);
        if (fuzzyType === 'season' && fuzzyValue) {
          const seasons = ['بهار', 'تابستان', 'پاییز', 'زمستان'];
          label = `${seasons[parseInt(fuzzyValue) - 1]} ${pNum(fuzzyYear)}`;
        } else if (fuzzyType === 'month' && fuzzyValue) {
          const months = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
          label = `${months[parseInt(fuzzyValue) - 1]} ${pNum(fuzzyYear)}`;
        }
        setFormData(prev => ({ 
          ...prev, 
          fuzzyTime: JSON.stringify({ type: fuzzyType, year: parseInt(fuzzyYear), value: parseInt(fuzzyValue) || null, label }) 
        }));
      }
    }
  }, [fuzzyType, fuzzyYear, fuzzyValue]);

  
  const sortedIcons = useMemo(() => {
    const title = (formData.title || '').toLowerCase();
    const desc = (formData.description || '').toLowerCase();
    
    return [...bgIconsConfig].sort((a, b) => {
      let aScore = 0;
      let bScore = 0;
      
      a.tags.forEach(tag => {
        if (title.includes(tag)) aScore += 2;
        if (desc.includes(tag)) aScore += 1;
      });
      b.tags.forEach(tag => {
        if (title.includes(tag)) bScore += 2;
        if (desc.includes(tag)) bScore += 1;
      });
      
      return bScore - aScore;
    });
  }, [formData.title, formData.description, bgIconsConfig]);

  const displayedIcons = showAllIcons ? sortedIcons : sortedIcons.slice(0, 7);

  // A new start moves an end on the same day along with it; an end the organizer put on another day stays.
  const changeStart = (startTime: string) => setFormData(prev => {
    const day = startTime.slice(0, 10);
    let { endTime } = prev;
    if (day && (!endTime || endTime.slice(0, 10) === prev.startTime.slice(0, 10))) endTime = `${day}T${endTime ? endTime.slice(11) : '23:59'}`;
    if (day && endTime <= startTime) endTime = startTime < `${day}T23:59` ? `${day}T23:59` : '';
    return { ...prev, startTime, endTime: day ? endTime : '' };
  });

  /** The server takes a limited number of events a minute: a long sheet waits for its turn instead of losing rows. */
  const postWhenAllowed = async (body: Record<string, unknown>) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await api('/api/events', { silent: true, body });
      } catch (err: any) {
        if (err?.status !== 429 || attempt >= 5) throw err;
        await new Promise(r => setTimeout(r, (Math.min(60, Number(err.data?.retryAfter) || 10) + 1) * 1000));
      }
    }
  };

  const handleBatchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dbUserId || !excelFile) return;
    setLoading(true);
    setBatchResults(null);
    try {
      const rows: any[][] = await readSheet(excelFile);
      const errors: string[] = [];
      let success = 0;
      const dataRows = rows.slice(1).map((row, i) => ({ row, line: i + 2 })).filter(({ row }) => row.some(cell => cell !== null && cell !== ''));
      if (!dataRows.length) {
        addToast('در برگه اول این فایل ردیفی زیر سطر عنوان‌ها پیدا نشد.', 'error');
        return;
      }
      // Columns: title, description, time, address, cost, lat, lng, city, capacity
      for (const [index, { row, line }] of dataRows.entries()) {
        setBatchProgress(`${pNum(index + 1)} از ${pNum(dataRows.length)}`);
        const text = (i: number) => (row[i] === null || row[i] === undefined ? '' : String(row[i]).trim());
        const startTime = readSheetTime(row[2]);
        if (!text(0) || !startTime) {
          errors.push(`ردیف ${pNum(line)}: ${text(0) ? 'زمان برگزاری خوانده نشد' : 'عنوان خالی است'}.`);
          continue;
        }
        const lat = toNumber(row[5]);
        const lng = toNumber(row[6]);
        try {
          await postWhenAllowed({
            title: text(0),
            description: text(1),
            startTime,
            cost: text(4) || 0,
            city: text(7) || batchCity.trim(),
            ...(text(8) ? { capacity: text(8) } : {}),
            // No coordinates is better than a wrong place on the map.
            location: { address: text(3), lat: lat || null, lng: lng || null },
          });
          success++;
        } catch (err: any) {
          errors.push(`ردیف ${pNum(line)}: ${err?.message || 'ثبت نشد.'}`);
        }
      }
      setBatchResults({ total: dataRows.length, success, errors });
    } catch (err) {
      console.error(err);
      addToast('خطا در خواندن فایل اکسل. لطفا فرمت فایل را بررسی کنید.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dbUserId) return;
    const website = formData.website ? cleanUrl(formData.website) : '';
    const ticketUrl = formData.ticketUrl ? cleanUrl(formData.ticketUrl) : '';
    if (website === null || ticketUrl === null) {
      addToast(website === null ? 'نشانی وب‌سایت درست نیست.' : 'نشانی صفحه خرید بلیت درست نیست.', 'error');
      return;
    }
    if (isForeignCurrency && toNumber(formData.cost) > 0 && !ticketUrl) {
      addToast('پرداخت ارزی در می‌ونت انجام نمی‌شود؛ نشانی صفحه خرید بلیت را وارد کنید.', 'error');
      return;
    }
    setLoading(true);
    try {
      let imageUrl = initialData?.imageUrl;
      const galleryUrls = [...formData.galleryUrls];
      try {
        if (imageFile) imageUrl = await uploadImage(imageFile);
        await uploadImages(galleryFiles, (url, file) => {
          galleryUrls.push(url);
          setFormData(prev => ({ ...prev, galleryUrls: [...prev.galleryUrls, url] }));
          setGalleryFiles(prev => prev.filter(f => f !== file));
        });
      } catch {
        return; // the reason is on screen; nothing is saved without the pictures the organizer chose
      }

      const { startTime, endTime, cost, currency, organizerId, coOrganizerIds, ...rest } = formData;
      await api(initialData ? `/api/events/${initialData.id}` : '/api/events', {
        method: initialData ? 'PUT' : 'POST',
        body: {
          ...rest,
          website,
          ticketUrl,
          // Times that were not touched are left out: the minutes shown here drop any seconds.
          ...(startTime !== initialStart || !initialData ? { startTime: startTime || null } : {}),
          ...(endTime !== initialEnd || !initialData ? { endTime: endTime || null } : {}),
          ...(coOrganizer ? { ticketUrl: undefined } : { cost: toNumber(cost), currency, coOrganizerIds }),
          ...(isAdmin && organizerId ? { organizerId } : {}),
          capacity: toNumber(formData.capacity),
          imageUrl,
          galleryUrls,
          hubId: formData.hubIds.length > 0 ? formData.hubIds[0] : null,
          tags: selectedTags,
          moods,
          location: { address: formData.address, lat: location?.lat ?? null, lng: location?.lng ?? null },
          address: undefined,
        },
      });
      addToast(initialData ? 'رویداد با موفقیت ویرایش شد' : 'رویداد با موفقیت ایجاد شد', 'success');
      onSuccess();
    } catch { /* the server's reason is shown by api() */ } finally {
      setLoading(false);
    }
  };

  return (
    <div className="text-right" dir="rtl">
      {!initialData && (
        <div className="mb-6">
          <div className="inline-flex soft p-1 rounded-xl">
            <button 
              type="button"
              onClick={() => setImportMode('single')}
              className="relative whitespace-nowrap px-4 py-1.5 rounded-full text-sm font-medium outline-none transition-colors group"
            >
              {importMode === 'single' && (
                 <motion.div
                    layoutId="import-mode"
                    className="absolute inset-0 bg-white dark:bg-white/10 rounded-[0.5rem] z-0 shadow-sm"
                    transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                 />
              )}
              <span className={`relative z-10 ${importMode === 'single' ? 'text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>تکی</span>
            </button>
            <button 
              type="button"
              onClick={() => setImportMode('batch')}
              className="relative whitespace-nowrap px-4 py-1.5 rounded-full text-sm font-medium outline-none transition-colors group"
            >
              {importMode === 'batch' && (
                 <motion.div
                    layoutId="import-mode"
                    className="absolute inset-0 bg-white dark:bg-white/10 rounded-[0.5rem] z-0 shadow-sm"
                    transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                 />
              )}
              <span className={`relative z-10 ${importMode === 'batch' ? 'text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>ورود گروهی (اکسل)</span>
            </button>
          </div>
        </div>
      )}

      {importMode === 'batch' ? (
        <form onSubmit={handleBatchSubmit} className="space-y-6">
          <div className="soft rounded-xl p-4 flex gap-3 items-start relative">
            <Info className="w-5 h-5 text-brand-500 flex-shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-1">راهنمای فایل اکسل</h4>
              <p className="text-sm text-gray-700 dark:text-gray-300 mb-2 leading-relaxed">
                فایل اکسل شما باید دارای ستون‌های زیر به ترتیب از چپ به راست باشد (ردیف اول به عنوان هدر نادیده گرفته می‌شود):
              </p>
              <ul className="text-sm text-gray-700 dark:text-gray-300 list-disc list-inside space-y-1 mb-3">
                <li>ستون A: <strong>عنوان رویداد</strong> (الزامی)</li>
                <li>ستون B: <strong>توضیحات</strong></li>
                <li>ستون C: <strong>زمان برگزاری</strong> به وقت ایران، مثلا <span dir="ltr">{pNum(JALALI_YEAR)}/۰۷/۱۵ ۱۸:۰۰</span> یا <span dir="ltr">{tehranParts(new Date()).year}-10-07T18:00</span> (الزامی)</li>
                <li>ستون D: <strong>آدرس مکان</strong></li>
                <li>ستون E: <strong>هزینه (تومان)</strong> (عدد)</li>
                <li>ستون F: <strong>عرض جغرافیایی (Lat)</strong> (اختیاری)</li>
                <li>ستون G: <strong>طول جغرافیایی (Lng)</strong> (اختیاری)</li>
                <li>ستون H: <strong>شهر</strong> (اگر خالی باشد، شهر پایین همین صفحه)</li>
                <li>ستون I: <strong>ظرفیت</strong> (اگر خالی باشد، ۱۰۰ نفر)</li>
              </ul>
            </div>
          </div>

          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            شهر برگزاری
            <input required value={batchCity} onChange={(e) => setBatchCity(e.target.value)} placeholder="مثلا: تهران"
              className="field mt-1 w-full" />
          </label>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">فایل اکسل خود را انتخاب کنید</label>
            <div 
              className="border-2 border-dashed border-gray-300 dark:border-white/20 rounded-xl p-6 flex flex-col items-center justify-center cursor-pointer hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
              onClick={() => excelInputRef.current?.click()}
            >
              {excelFile ? (
                <>
                  <FileSpreadsheet className="w-10 h-10 text-emerald-500 mb-3" />
                  <div className="text-sm text-gray-900 dark:text-gray-100 font-bold mb-1">{excelFile.name}</div>
                  <div className="text-xs text-gray-600 dark:text-gray-400">{(excelFile.size / 1024).toFixed(1)} KB</div>
                </>
              ) : (
                <>
                  <Upload className="w-10 h-10 text-gray-400 mb-3" />
                  <span className="text-sm font-bold text-gray-700 mb-1">برای انتخاب فایل اکسل کلیک کنید</span>
                  <span className="text-xs text-gray-400 leading-relaxed">فقط فایل‌های .xlsx پشتیبانی می‌شوند</span>
                </>
              )}
              <input 
                type="file" 
                className="hidden" 
                ref={excelInputRef}
                accept=".xlsx, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    setExcelFile(e.target.files[0]);
                    setBatchResults(null);
                  }
                }}
              />
            </div>
          </div>

          {batchResults && (
            <div className="soft border border-gray-300 dark:border-white/20 rounded-xl p-4 text-sm">
              <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-2">نتیجه ورود گروهی:</h4>
              <div className="flex gap-4">
                <span className="text-gray-700 dark:text-gray-300">تعداد کل: <strong>{pNum(batchResults.total)}</strong></span>
                <span className="text-emerald-600">موفق: <strong>{pNum(batchResults.success)}</strong></span>
                <span className="text-red-600">ناموفق: <strong>{pNum(batchResults.errors.length)}</strong></span>
              </div>
              {batchResults.errors.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-red-700 dark:text-red-300 max-h-40 overflow-y-auto">
                  {batchResults.errors.map(e => <li key={e}>{e}</li>)}
                </ul>
              )}
              {batchResults.success > 0 && (
                <button 
                  type="button"
                  onClick={onSuccess}
                  className="mt-4 bg-brand-600/20 dark:bg-brand-600/20 text-brand-600 dark:text-brand-300 px-4 py-2 rounded-xl font-medium text-sm hover:bg-brand-600/30 dark:bg-brand-600/30 transition-colors"
                >
                  بازگشت به لیست رویدادها
                </button>
              )}
            </div>
          )}

          <div className="pt-4 border-t border-gray-200 dark:border-white/10">
            <button
              type="submit"
              disabled={loading || !excelFile}
              className="w-full bg-brand-600 dark:bg-brand-700 text-white font-semibold py-3 px-4 rounded-xl hover:bg-brand-700 dark:hover:bg-brand-800 transition-colors disabled:opacity-70 flex justify-center"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  در حال ثبت{batchProgress ? ` (ردیف ${batchProgress})` : ''}؛ این صفحه را نبندید.
                </span>
              ) : 'شروع ورود گروهی'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSubmit} className="text-right" dir="rtl">
      {isAdmin && (
        <div className="soft p-4 rounded-xl mb-6">
          <label className="block text-sm font-bold text-gray-900 dark:text-gray-100 mb-3">شاخه اصلی (فقط مدیر)</label>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input 
                type="radio" 
                name="mainBranch" 
                value="event"
                checked={mainBranch === 'event'}
                onChange={() => { setMainBranch('event'); setSelectedTags(selectedTags.filter(t => !isCinemaEvent([t]))); }}
                className="w-4 h-4 text-brand-600 focus:ring-brand-500"
              />
              <span className="text-sm font-medium text-gray-800 dark:text-gray-200">رویداد معمولی</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input 
                type="radio" 
                name="mainBranch" 
                value="cinema"
                checked={mainBranch === 'cinema'}
                onChange={() => {
                  setMainBranch('cinema');
                  if (!isCinemaEvent(selectedTags)) {
                    setSelectedTags([...selectedTags, CINEMA_TAG]);
                  }
                }}
                className="w-4 h-4 text-brand-600 focus:ring-brand-500"
              />
              <span className="text-sm font-medium text-gray-800 dark:text-gray-200">فیلم سینمایی</span>
            </label>
          </div>
        </div>
      )}
      <FormSection title="درباره رویداد">
      <div>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">عنوان رویداد</label>
        <div className="relative">
          <input
            required
            type="text"
            className="field w-full"
            placeholder="مثلا: شب شعر یلدا"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          />
        </div>
      </div>

      {field('category').enabled && <div className="relative">
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">{field('category').label} </label>
        <div 
          className="relative mb-3 flex flex-wrap gap-2 field !p-2"
          onClick={() => setShowTagDropdown(true)}
        >
          {selectedTags.map(cat => (
            <span
              key={cat}
              className="bg-brand-600 dark:bg-brand-700 text-white px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1"
            >
              {cat}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedTags(selectedTags.filter(t => t !== cat));
                }}
                className="hover:opacity-75"
              >
                ×
              </button>
            </span>
          ))}
          <input
            type="text"
            className="flex-1 bg-transparent !outline-none min-w-[120px] text-sm py-1"
            placeholder={selectedTags.length === 0 ? "جستجو..." : ""}
            value={tagSearch}
            onChange={(e) => setTagSearch(e.target.value)}
            onFocus={() => setShowTagDropdown(true)}
            onBlur={() => setTimeout(() => setShowTagDropdown(false), 200)}
          />
        </div>
        {showTagDropdown && (
          <div className="absolute z-10 w-full mt-[-10px] mb-3 sheet border rounded-xl shadow-xl max-h-48 overflow-y-auto overflow-hidden">
            {categories.filter(cat => cat.includes(tagSearch) && !selectedTags.includes(cat)).length > 0 ? (
              categories.filter(cat => cat.includes(tagSearch) && !selectedTags.includes(cat)).map(cat => (
                <div
                  key={cat}
                  className="px-4 py-2 hover:bg-brand-50 dark:hover:bg-white/5 cursor-pointer text-sm"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSelectedTags([...selectedTags, cat]);
                    setTagSearch("");
                  }}
                >
                  {cat}
                </div>
              ))
            ) : (
              <div className="px-4 py-3 text-sm text-gray-500">موردی یافت نشد.</div>
            )}
          </div>
        )}
      </div>}

      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">توضیحات</label>
        <div className="relative">
          <textarea rows={3}
            className="field w-full resize-none"
            placeholder="درباره رویداد بنویسید..."
            value={formData.description || ''}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          />
        </div>
      </div>

      
      {field('poster').enabled && <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">{field('poster').label} (اختیاری)</label>
        <div 
          className="border-2 border-dashed border-gray-300 dark:border-white/20 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer hover:bg-gray-100 dark:hover:bg-white/5"
          onClick={() => fileInputRef.current?.click()}
        >
          {imageFile ? (
            <div className="text-sm text-brand-600 dark:text-brand-300 font-medium">{imageFile.name}</div>
          ) : (
            <>
              <ImageIcon className="w-8 h-8 text-gray-400 mb-2" />
              <span className="text-sm text-gray-500 leading-relaxed">برای انتخاب تصویر کلیک کنید</span>
            </>
          )}
          <input 
            type="file" 
            className="hidden" 
            ref={fileInputRef}
            accept="image/*"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                setImageFile(e.target.files[0]);
              }
            }}
          />
        </div>
      </div>}

      </FormSection>

      <FormSection title={mainBranch === 'cinema' ? 'شهر' : 'زمان و مکان'}>
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">شهر</label>
        <div className="relative">
          <input
            required
            type="text"
            className="field w-full"
            placeholder="مثلا: تهران"
            value={formData.city}
            onChange={(e) => setFormData({ ...formData, city: e.target.value })}
          />
        </div>
      </div>

      {mainBranch !== 'cinema' && (<>
<div>
        <div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-3">
            <DateTimeField label="شروع به وقت ایران (اختیاری)" value={formData.startTime} disabled={fuzzyType !== 'none'} onChange={changeStart} />
            <DateTimeField label="پایان (اختیاری)" value={formData.endTime} disabled={fuzzyType !== 'none'} onChange={(endTime) => setFormData({ ...formData, endTime })} />
          </div>
          
          <div className="mb-4">
             <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700 dark:text-gray-300 select-none">
               <input 
                 type="checkbox" 
                 className="w-4 h-4 text-brand-600 rounded border-gray-300 dark:border-gray-600 soft focus:ring-brand-500"
                 checked={fuzzyType !== 'none'}
                 onChange={(e) => {
                   if (e.target.checked) {
                     setFuzzyType('year');
                     setFormData({...formData, startTime: '', endTime: ''});
                   } else {
                     setFuzzyType('none');
                   }
                 }}
               />
               تاریخ دقیق مشخص نیست (ثبت زمان تقریبی)
             </label>
          </div>
          
          {fuzzyType !== 'none' && (
             <div className="mt-4 soft p-4 rounded-xl">
               <p className="text-xs text-gray-500 mb-4 leading-relaxed">
                 رویدادهایی که تاریخ حدودی دارند، اولویت پایین‌تری خواهند داشت. بلافاصله بعد از مشخص شدن تاریخ دقیق رویداد، این بخش را ویرایش کنید.
               </p>
               
               <SlideGroup><div className="flex gap-2 mb-3 overflow-x-auto pb-1">
                 <Choice selected={fuzzyType === 'year'} pill="rounded-xl bg-brand-600 dark:bg-brand-700" onClick={() => setFuzzyType('year')} className={`whitespace-nowrap px-3 min-h-[36px] rounded-xl text-xs font-medium border ${fuzzyType === 'year' ? 'text-white border-transparent' : 'bg-white dark:bg-black/20 border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300'}`}>سال</Choice>
                 <Choice selected={fuzzyType === 'season'} pill="rounded-xl bg-brand-600 dark:bg-brand-700" onClick={() => setFuzzyType('season')} className={`whitespace-nowrap px-3 min-h-[36px] rounded-xl text-xs font-medium border ${fuzzyType === 'season' ? 'text-white border-transparent' : 'bg-white dark:bg-black/20 border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300'}`}>فصل</Choice>
                 <Choice selected={fuzzyType === 'month'} pill="rounded-xl bg-brand-600 dark:bg-brand-700" onClick={() => setFuzzyType('month')} className={`whitespace-nowrap px-3 min-h-[36px] rounded-xl text-xs font-medium border ${fuzzyType === 'month' ? 'text-white border-transparent' : 'bg-white dark:bg-black/20 border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300'}`}>ماه</Choice>
               </div></SlideGroup>

               <div className="flex gap-3">
                 <input
                     type="text"
                     inputMode="numeric"
                     aria-label="سال"
                     placeholder={`سال (مثلا ${pNum(JALALI_YEAR)})`}
                     value={fuzzyYear}
                     onChange={(e) => setYear(e.target.value)}
                     className="field w-1/2"
                   />
                 
                 {fuzzyType === 'season' && (
                   <select
                     value={fuzzyValue}
                     onChange={(e) => setFuzzyValue(e.target.value)}
                     className="field w-1/2"
                   >
                     <option value="" disabled>انتخاب فصل...</option>
                     <option value="1">بهار</option>
                     <option value="2">تابستان</option>
                     <option value="3">پاییز</option>
                     <option value="4">زمستان</option>
                   </select>
                 )}

                 {fuzzyType === 'month' && (
                   <select
                     value={fuzzyValue}
                     onChange={(e) => setFuzzyValue(e.target.value)}
                     className="field w-1/2"
                   >
                     <option value="" disabled>انتخاب ماه...</option>
                     {['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'].map((m, i) => (
                       <option key={i+1} value={i+1}>{m}</option>
                     ))}
                   </select>
                 )}
               </div>
            </div>
          )}
        </div>
      </div>

      {field('address').enabled && <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">{field('address').label}</label>
        <div className="relative mb-3">
          <input
            required
            type="text"
            className="field w-full"
            placeholder="نام مکان یا آدرس..."
            value={formData.address}
            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
          />
        </div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">موقعیت روی نقشه</label>
        <LocationPicker value={location} onChange={setLocation} />
        {location
          ? <button type="button" onClick={() => setLocation(null)} className="mt-1 text-xs text-red-600 dark:text-red-400 underline">برداشتن نقطه از نقشه</button>
          : <p className="mt-1 text-xs text-gray-500">اگر نقطه‌ای انتخاب نکنید، رویداد روی نقشه نشان داده نمی‌شود.</p>}
      </div>}
      </>)}
      </FormSection>

      {mainBranch !== 'cinema' && !(coOrganizer && !field('capacity').enabled) && <FormSection title="ظرفیت و هزینه">
      {field('capacity').enabled && (
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
          {field('capacity').label} (نفر)
          <input required type="text" inputMode="numeric" dir="ltr" value={formData.capacity}
            onChange={(e) => setFormData({ ...formData, capacity: toLatinDigits(e.target.value).replace(/\D/g, '') })}
            className="field mt-1 w-full text-left" />
        </label>
      )}
      {!coOrganizer && (<>
{field('cost').enabled && <div>
        <div className="flex justify-between items-center mb-1">
          <label htmlFor="event-cost" className="block text-sm font-medium text-gray-700 dark:text-gray-300">{field('cost').label} ({isForeignCurrency ? '' : 'تومان، '}۰ برای رایگان)</label>
          <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400 cursor-pointer">
            <input 
              type="checkbox" 
              checked={isForeignCurrency} 
              onChange={(e) => {
                setIsForeignCurrency(e.target.checked);
                setFormData({ ...formData, currency: e.target.checked ? 'USD' : 'IRT' });
              }}
              className="rounded text-brand-600 focus:ring-brand-500" 
            />
            واحد پول خارجی
          </label>
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              id="event-cost"
              type="text"
              inputMode="numeric"
              className="field w-full text-left"
              dir="ltr"
              placeholder="0 برای رایگان"
              value={formData.cost}
              onChange={(e) => setFormData({ ...formData, cost: toLatinDigits(e.target.value).replace(/\D/g, '') })}
            />
          </div>
          {isForeignCurrency && (
            <select
              value={formData.currency}
              onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
              className="field w-32"
            >
              <option value="USD">دلار (USD)</option>
              <option value="EUR">یورو (EUR)</option>
            </select>
          )}
        </div>
        {!isForeignCurrency && toNumber(formData.cost) > 0 && <p className="text-xs text-gray-500 mt-1">{pNum(toNumber(formData.cost).toLocaleString('en-US'))} تومان</p>}
        {(toNumber(formData.cost) > 0 || formData.ticketUrl) && (
          <label className="block mt-3 text-sm font-medium text-gray-700 dark:text-gray-300">
            نشانی خرید بلیت در سایت دیگر {isForeignCurrency ? '(لازم؛ پرداخت ارزی در می‌ونت انجام نمی‌شود)' : '(اختیاری؛ اگر خالی باشد، بلیت در می‌ونت فروخته می‌شود)'}
            <input type="text" inputMode="url" dir="ltr" value={formData.ticketUrl} placeholder="https://..."
              onChange={(e) => setFormData({ ...formData, ticketUrl: e.target.value })}
              className="field mt-1 w-full text-left" />
          </label>
        )}
        {toNumber(formData.cost) > 0 && profile && profile.role !== 'ADMIN' && (profile as any).kycStatus !== 'VERIFIED' && (
          <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">برای فروش بلیت پولی، ابتدا احراز هویت برگزارکننده را در پنل برگزارکننده کامل کنید.</p>
        )}
      </div>}
      </>)}
      </FormSection>}
      {isCinemaEvent(selectedTags) && (
        <div className="soft p-5 rounded-2xl border border-brand-200 dark:border-brand-900/50 mt-6 shadow-sm">
          <h3 className="font-bold text-brand-800 dark:text-brand-300 mb-2 flex items-center gap-2">
            <Ticket className="w-5 h-5" />
            سینماها و سانس‌های اکران
          </h3>
          <p className="text-xs text-gray-500 mb-6">این فرمت ویژه فقط برای رویدادهای دسته‌بندی سینما نمایش داده می‌شود.</p>
          
          <div className="space-y-4 mb-6">
            {((formData.advancedDetails as any).cinemas || []).map((cinema: any, cIdx: number) => (
              <div key={cIdx} className="card border p-4 rounded-xl relative">
                <button 
                  type="button"
                  onClick={() => {
                    const newCinemas = [...((formData.advancedDetails as any).cinemas || [])];
                    newCinemas.splice(cIdx, 1);
                    setFormData({...formData, advancedDetails: { ...formData.advancedDetails, cinemas: newCinemas }});
                  }}
                  className="absolute top-4 left-4 text-red-500 hover:text-red-700 bg-red-50 dark:bg-red-500/10 p-1.5 rounded-xl transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <h4 className="font-bold text-gray-800 dark:text-gray-200 mb-1 pr-12">{cinema.name}</h4>
                {cinema.address && <p className="text-xs text-gray-500 mb-4">{cinema.address}</p>}
                
                <div className="flex flex-wrap gap-2 mb-4">
                  {(cinema.showtimes || []).map((st: any, sIdx: number) => (
                    <div key={sIdx} className="soft px-3 py-1.5 rounded-xl flex items-center gap-2 text-xs border border-gray-200 dark:border-white/5">
                      <span className="text-gray-600 dark:text-gray-400">{st.date}</span>
                      <strong className="text-brand-700 dark:text-brand-300">{st.time}</strong>
                      <button 
                        type="button"
                        onClick={() => {
                          const newCinemas = [...((formData.advancedDetails as any).cinemas || [])];
                          newCinemas[cIdx].showtimes.splice(sIdx, 1);
                          setFormData({...formData, advancedDetails: { ...formData.advancedDetails, cinemas: newCinemas }});
                        }}
                        className="text-red-500 hover:text-red-700 mr-2"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                
                <div className="flex gap-2 items-end border-t border-gray-100 dark:border-white/5 pt-3">
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-gray-500 mb-1">تاریخ</label>
                    <input type="text" placeholder="مثلا: پنجشنبه ۲۵ مرداد" value={selectedCinemaIndex === cIdx ? newShowtimeDate : ''} onChange={(e) => { setSelectedCinemaIndex(cIdx); setNewShowtimeDate(e.target.value); }} className="field w-full" />
                  </div>
                  <div className="w-20">
                    <label className="block text-xs font-bold text-gray-500 mb-1">ساعت</label>
                    <input type="text" placeholder="۱۴:۳۰" value={selectedCinemaIndex === cIdx ? newShowtimeTime : ''} onChange={(e) => { setSelectedCinemaIndex(cIdx); setNewShowtimeTime(e.target.value); }} className="field w-full text-left" dir="ltr" />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-gray-500 mb-1">لینک خرید</label>
                    <input type="text" placeholder="https://..." value={selectedCinemaIndex === cIdx ? newShowtimeTicketUrl : ''} onChange={(e) => { setSelectedCinemaIndex(cIdx); setNewShowtimeTicketUrl(e.target.value); }} className="field w-full text-left" dir="ltr" />
                  </div>
                  <button 
                    type="button"
                    onClick={() => {
                      if (!newShowtimeDate || !newShowtimeTime) return;
                      const newCinemas = [...((formData.advancedDetails as any).cinemas || [])];
                      newCinemas[cIdx] = { ...newCinemas[cIdx], showtimes: [...(newCinemas[cIdx].showtimes || [])] };
                      newCinemas[cIdx].showtimes.push({ date: newShowtimeDate, time: newShowtimeTime, ticketUrl: newShowtimeTicketUrl });
                      setFormData({...formData, advancedDetails: { ...formData.advancedDetails, cinemas: newCinemas }});
                      setNewShowtimeDate(''); setNewShowtimeTime(''); setNewShowtimeTicketUrl('');
                    }}
                    className="bg-brand-600 text-white dark:bg-brand-700 dark:text-white px-3 py-1.5 rounded-xl text-xs font-semibold hover:bg-brand-700 transition-colors"
                  >
                    افزودن
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-brand-200 dark:border-brand-900/50 pt-5">
            <h4 className="font-bold text-sm text-gray-700 dark:text-gray-300 mb-3">افزودن سینمای جدید</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">نام سینما / پردیس</label>
                <input type="text" placeholder="مثلا: پردیس سینمایی کوروش" value={newCinemaName} onChange={(e) => setNewCinemaName(e.target.value)} className="field w-full" />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 mb-1">آدرس (اختیاری)</label>
                <input type="text" placeholder="بزرگراه ستاری..." value={newCinemaAddress} onChange={(e) => setNewCinemaAddress(e.target.value)} className="field w-full" />
              </div>
            </div>
            <button 
              type="button"
              onClick={() => {
                if (!newCinemaName) return;
                const newCinemas = [...((formData.advancedDetails as any).cinemas || []), { name: newCinemaName, address: newCinemaAddress, showtimes: [] }];
                setFormData({...formData, advancedDetails: { ...formData.advancedDetails, cinemas: newCinemas }});
                setNewCinemaName(''); setNewCinemaAddress('');
              }}
              className="bg-gray-200 dark:bg-white/10 text-gray-800 dark:text-gray-200 px-4 py-2 rounded-xl text-sm font-bold hover:bg-gray-300 dark:hover:bg-white/20 transition-colors w-full sm:w-auto"
            >
              افزودن سینما به لیست
            </button>
          </div>
        </div>
      )}

      <FormSection optional title="جزئیات بیشتر" hint="حال و هوا، گالری، نماد و توضیحات تخصصی" defaultOpen={!!initialData}>
      <VibePicker value={moods} onChange={setMoods} />
      
      
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">گالری تصاویر رویداد (هر لینک در یک خط)</label>
        <div className="relative mb-3">
          <ListInput
            rows={3}
            split={splitUrls}
            className="field w-full resize-none"
            placeholder="لینک تصاویر گالری را وارد کنید..."
            value={formData.galleryUrls}
            onChange={(galleryUrls) => setFormData({ ...formData, galleryUrls })}
          />
        </div>
        <div 
          className="border-2 border-dashed border-gray-300 dark:border-white/20 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer hover:bg-gray-100 dark:hover:bg-white/5"
          onClick={() => galleryInputRef.current?.click()}
        >
          {galleryFiles.length > 0 ? (
            <div className="text-sm text-brand-600 dark:text-brand-300 font-medium">{pNum(galleryFiles.length)} تصویر انتخاب شده</div>
          ) : (
            <>
              <ImageIcon className="w-8 h-8 text-gray-400 mb-2" />
              <span className="text-sm text-gray-500 leading-relaxed">برای انتخاب و آپلود مستقیم تصاویر گالری کلیک کنید</span>
            </>
          )}
          <input 
            type="file" 
            className="hidden" 
            ref={galleryInputRef} 
            multiple
            onChange={(e) => {
              if (e.target.files) {
                setGalleryFiles(Array.from(e.target.files));
              }
            }}
            accept="image/*"
          />
        </div>
      </div>

      
      
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">نماد برنامه</label>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-3 relative">
          {sortedIcons.slice(0, 7).map((iconDef) => {
            const Icon = availableIcons[iconDef.icon];
            if (!Icon) return null;
            return (
              <button
                key={iconDef.icon}
                type="button"
                onClick={() => setFormData({ ...formData, bgIcon: formData.bgIcon === iconDef.icon ? 'none' : iconDef.icon })}
                className={`p-3 flex items-center justify-center rounded-xl border-2 transition-all ${
 formData.bgIcon === iconDef.icon
 ? 'border-brand-600 bg-brand-50 dark:border-brand-400 dark:bg-brand-600/10 text-brand-600 dark:text-brand-300'
 : ' text-gray-500 hover:border-brand-300 dark:hover:border-white/20 card'
 }`}
                title={iconDef.icon + ' - ' + iconDef.tags.join(', ')}
              >
                <Icon className="w-6 h-6" />
              </button>
            );
          })}
          {sortedIcons.length > 7 && (
             <button
              type="button"
              onClick={() => setShowAllIcons(true)}
              className="p-3 flex items-center justify-center rounded-xl border-2 border-dashed border-gray-300 dark:border-white/20 text-gray-500 hover:border-brand-500 dark:hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-300 transition-all card"
              title="بیشتر"
             >
               <MoreHorizontal className="w-6 h-6" />
             </button>
          )}
        </div>
        
        {showAllIcons && (
          <Overlay className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setShowAllIcons(false)}>
            <div className="sheet rounded-2xl p-6 w-full max-w-3xl max-h-[80vh] overflow-y-auto shadow-xl" onClick={e => e.stopPropagation()}>
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100">همه نمادها</h3>
                <button type="button" aria-label="بستن" onClick={() => setShowAllIcons(false)} className="text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
                  <X className="w-6 h-6" />
                </button>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-4">
                {sortedIcons.map((iconDef) => {
                  const Icon = availableIcons[iconDef.icon];
                  if (!Icon) return null;
                  return (
                    <button
                      key={iconDef.icon}
                      type="button"
                      onClick={() => setFormData({ ...formData, bgIcon: formData.bgIcon === iconDef.icon ? 'none' : iconDef.icon })}
                      className={`p-4 flex flex-col items-center gap-2 justify-center rounded-xl border-2 transition-all ${
 formData.bgIcon === iconDef.icon
 ? 'border-brand-600 bg-brand-50 dark:border-brand-400 dark:bg-brand-600/10 text-brand-600 dark:text-brand-300'
 : ' text-gray-500 hover:border-brand-300 dark:hover:border-white/20 card'
 }`}
                      title={iconDef.icon + ' - ' + iconDef.tags.join(', ')}
                    >
                      <Icon className="w-8 h-8" />
                    </button>
                  );
                })}
              </div>
            </div>
          </Overlay>
        )}
        <p className="text-xs text-gray-500 mt-2">اگر عکسی انتخاب نکنید، این نماد به جای عکس روی کارت می‌آید.</p>
      </div>

      <div className="pt-2">
        <button
          type="button"
          onClick={() => setShowAdvancedDetailsModal(true)}
          className="w-full flex items-center justify-between px-4 py-3 soft border border-gray-200 dark:border-white/10 rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 transition-colors"
        >
          <span className="font-bold text-brand-700 dark:text-brand-300">توضیحات تخصصی رویداد (اختیاری)</span>
          <span className="text-xs bg-brand-600/10 dark:bg-brand-600/10 text-brand-700 dark:text-brand-300 px-2 py-1 rounded-xl">
            {pNum(Object.values(formData.advancedDetails as any || {}).filter((v: any) => v && typeof v === "object" && v.hasFeature !== undefined).length)} مورد پر شده
          </span>
        </button>
      </div>

      
      </FormSection>

      <FormSection optional title="ارتباط و همکاران" hint="وب‌سایت، شبکه‌های اجتماعی، همکاران و اکیپ‌ها" defaultOpen={!!initialData}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">وب‌سایت</label>
          <input
            type="text"
            inputMode="url"
            dir="ltr"
            className="field w-full text-left"
            value={formData.website}
            onChange={(e) => setFormData({ ...formData, website: e.target.value })}
            placeholder="https://..."
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">اینستاگرام</label>
          <input
            type="text"
            dir="ltr"
            className="field w-full text-left"
            value={formData.instagram}
            onChange={(e) => setFormData({ ...formData, instagram: e.target.value })}
            placeholder="@username"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">تلگرام</label>
          <input
            type="text"
            dir="ltr"
            className="field w-full text-left"
            value={formData.telegram}
            onChange={(e) => setFormData({ ...formData, telegram: e.target.value })}
            placeholder="@username"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">توییتر (X)</label>
          <input
            type="text"
            dir="ltr"
            className="field w-full text-left"
            value={formData.twitter}
            onChange={(e) => setFormData({ ...formData, twitter: e.target.value })}
            placeholder="@username"
          />
        </div>
      </div>
      <p className="text-xs text-gray-500 mt-1 mb-4">اگر این موارد را خالی بگذارید، شبکه‌های اجتماعی برگزارکننده در صفحه رویداد نمایش داده می‌شود.</p>

      {!coOrganizer && (<>
      {isAdmin && <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">برگزارکننده اصلی</label>
        <div className="relative mb-3">
          <select
            className="field w-full"
            value={formData.organizerId}
            onChange={(e) => setFormData({ ...formData, organizerId: Number(e.target.value) })}
          >
            <option value="">-- انتخاب برگزارکننده --</option>
            {organizers.map(org => (
              <option key={org.id} value={org.id}>{org.name}</option>
            ))}
          </select>
        </div>
      </div>}
      
      <MultiPick label="همکاران برگزارکننده" empty="برگزارکننده دیگری ثبت نشده است." value={formData.coOrganizerIds}
        options={organizers.filter(org => org.id !== formData.organizerId)} onChange={(coOrganizerIds) => setFormData({ ...formData, coOrganizerIds })} />
      </>)}
      <MultiPick label="اکیپ‌ها" empty="هنوز اکیپی ساخته نشده است." value={formData.hubIds} options={hubs} onChange={(hubIds) => setFormData({ ...formData, hubIds })} />
      </FormSection>

      <div className="pt-4 flex gap-3">
        <button
          type="submit"
          disabled={loading}
          className="w-2/3 bg-brand-600 dark:bg-brand-700 text-white font-semibold py-3 px-4 rounded-xl hover:bg-brand-700 dark:hover:bg-brand-800 transition-colors disabled:opacity-70 flex justify-center"
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              در حال ذخیره‌سازی...
            </span>
          ) : (initialData ? 'ثبت تغییرات' : 'ثبت رویداد')}
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onSuccess}
          className="w-1/3 bg-gray-200 dark:bg-white/10 text-gray-700 dark:text-gray-200 font-bold py-3 px-4 rounded-xl hover:bg-gray-300 dark:hover:bg-white/20 transition-colors shadow-sm disabled:opacity-70 flex justify-center"
        >
          انصراف
        </button>
      </div>

      {showAdvancedDetailsModal && (
        <Overlay className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowAdvancedDetailsModal(false)}>
          <div 
            className="w-full max-w-2xl sheet rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-white/10 shrink-0">
              <h3 className="font-bold text-lg text-gray-900 dark:text-gray-100">توضیحات تخصصی رویداد</h3>
              <button 
                type="button"
                onClick={() => setShowAdvancedDetailsModal(false)}
                className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 dark:text-gray-400 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-4 overflow-y-auto flex-1 custom-scrollbar">
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">این اطلاعات اختیاری هستند اما به شرکت‌کنندگان کمک می‌کنند تا تصمیم بهتری برای حضور در رویداد بگیرند.</p>
              
              <div className="flex flex-col gap-6">
                {(mainBranch === 'cinema' ? cinemaAdvancedFieldsConfig : advancedFieldsConfig).map((field) => {
                  const currentValue = (formData.advancedDetails as any)[field.name] as any || {};
                  const hasFeature = currentValue.hasFeature;
                  const option = currentValue.option || '';
                  const description = currentValue.description || '';
                  
                  const handleUpdate = (updates: any) => {
                    setFormData({
                      ...formData,
                      advancedDetails: {
                        ...formData.advancedDetails,
                        [field.name]: { ...currentValue, ...updates }
                      }
                    });
                  };

                  return (
                  <div key={field.name} className="soft p-4 rounded-xl border border-gray-100 dark:border-white/10">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                      <label className="text-sm font-bold text-gray-900 dark:text-gray-200">{field.label}</label>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-sm font-medium cursor-pointer">
                          <input 
                            type="radio" 
                            name={`hasFeature-${field.name}`} 
                            checked={hasFeature === true} 
                            onChange={() => handleUpdate({ hasFeature: true })}
                            className="w-4 h-4 text-brand-600 focus:ring-brand-500"
                          />
                          دارد / بلی
                        </label>
                        <label className="flex items-center gap-1.5 text-sm font-medium cursor-pointer">
                          <input 
                            type="radio" 
                            name={`hasFeature-${field.name}`} 
                            checked={hasFeature === false} 
                            onChange={() => handleUpdate({ hasFeature: false })}
                            className="w-4 h-4 text-brand-600 focus:ring-brand-500"
                          />
                          ندارد / خیر
                        </label>
                      </div>
                    </div>

                    {hasFeature === true && (
                      <div className="mt-3 pr-2 sm:pr-4 border-r-2 border-brand-600/30 dark:border-brand-600/30 space-y-3">
                        <div className="flex flex-wrap gap-2">
                          {(field.options || []).map(opt => (
                            <label key={opt} className={`flex items-center gap-1.5 text-xs sm:text-sm px-2.5 py-1.5 rounded-xl cursor-pointer transition-colors ${option === opt ? 'bg-brand-100 dark:bg-brand-600/20 text-brand-800 dark:text-brand-300 font-bold border border-brand-200 dark:border-brand-600/30' : 'card border text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5'}`}>
                              <input 
                                type="radio" 
                                name={`opt-${field.name}`} 
                                value={opt} 
                                checked={option === opt}
                                onChange={() => handleUpdate({ option: opt })}
                                className="sr-only"
                              />
                              {opt}
                            </label>
                          ))}
                          <label className={`flex items-center gap-1.5 text-xs sm:text-sm px-2.5 py-1.5 rounded-xl cursor-pointer transition-colors ${option === 'سایر' ? 'bg-brand-100 dark:bg-brand-600/20 text-brand-800 dark:text-brand-300 font-bold border border-brand-200 dark:border-brand-600/30' : 'card border text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5'}`}>
                            <input 
                              type="radio" 
                              name={`opt-${field.name}`} 
                              value="سایر" 
                              checked={option === 'سایر'}
                              onChange={() => handleUpdate({ option: 'سایر' })}
                              className="sr-only"
                            />
                            سایر
                          </label>
                        </div>
                        
                        {(option === 'سایر' || option !== '') && (
                          <div className="mt-3">
                            <input
                              type="text"
                              className="field w-full"
                              value={description}
                              onChange={(e) => handleUpdate({ description: e.target.value })}
                              placeholder={option === 'سایر' ? "لطفا جزئیات را بنویسید..." : "توضیحات تکمیلی (اختیاری)"}
                              autoFocus={option === 'سایر' && !description}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )})}
              </div>
            </div>
            
            <div className="p-4 border-t border-gray-100 dark:border-white/10 soft shrink-0">
              <button 
                type="button"
                onClick={() => setShowAdvancedDetailsModal(false)}
                className="w-full bg-brand-600 dark:bg-brand-700 text-white font-semibold py-3 rounded-xl hover:bg-brand-700 dark:hover:bg-brand-800 transition-colors"
              >
                تایید و بستن
              </button>
            </div>
          </div>
        </Overlay>
      )}

    </form>
      )}
    </div>
  );
}
