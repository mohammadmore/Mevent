export interface Attendee {
  userId: number;
  name: string | null;
  code: string | null;
  amount: number;
  createdAt: string | null;
}

/** Quotes a value, and stops spreadsheets from running a name such as "=HYPERLINK(...)" as a formula. */
function cell(value: string | number | null): string {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
}

export function attendeesCsv(list: Attendee[]): string {
  const rows = list.map((a) => [a.name, a.code, a.amount, a.createdAt && new Date(a.createdAt).toLocaleString('fa-IR')]);
  // Excel reads the file as UTF-8 only when it starts with a BOM.
  return '\uFEFF' + [['نام', 'کد پیگیری', 'مبلغ (تومان)', 'زمان ثبت'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
