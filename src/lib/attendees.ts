export interface Attendee {
  userId: number;
  name: string | null;
  code: string | null;
  amount: number;
  createdAt: string | null;
  checkedInAt: string | null;
  ticketId: number | null;
}

/** Quotes a value, and stops spreadsheets from running a name such as "=HYPERLINK(...)" as a formula. */
function cell(value: string | number | null): string {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
}

const tehran = (time: string | null) => time && new Date(time).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });

export function attendeesCsv(list: Attendee[], currency = 'IRT'): string {
  const rows = list.map((a) => [a.name, a.code, a.amount, tehran(a.createdAt), tehran(a.checkedInAt)]);
  // Excel reads the file as UTF-8 only when it starts with a BOM.
  return '\uFEFF' + [['نام', 'کد پیگیری', `مبلغ (${currency === 'IRT' ? 'تومان' : currency})`, 'زمان ثبت', 'زمان ورود'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
