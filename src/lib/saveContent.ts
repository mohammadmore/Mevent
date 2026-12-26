import { api, showToast } from './apiClient';

/** Creates or edits a place, vibe, flow or chain: admins anyone's, organizers their own (reviewed again by an admin). */
export async function saveContent(kind: 'places' | 'vibes' | 'flows' | 'chains', body: Record<string, unknown>, opts: { id?: number; isAdmin?: boolean }) {
  const url = !opts.id ? `/api/${kind}` : opts.isAdmin ? `/api/admin/${kind}/${opts.id}` : `/api/organizer/content/${kind}/${opts.id}`;
  const saved = await api<any>(url, { method: opts.id ? 'PUT' : 'POST', body });
  const status = saved?.data?.status ?? saved?.status;
  showToast(status === 'PENDING' ? 'ثبت شد و پس از بررسی مدیر منتشر می‌شود.' : 'با موفقیت ذخیره شد.', 'success');
}
