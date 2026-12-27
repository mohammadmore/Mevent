/** The pin of the logo, in one colour. The same path is used for the app icons (public/icons). */
export const LOGO_PATH = 'M31 7C14 7 8 22 8 36c0 22 22 40 42 61 20-21 42-39 42-61C92 22 86 7 69 7a13 13 0 0 0 0 26c-2 1-3 4-3 7a16 16 0 0 1-32 0c0-3-1-6-3-7a13 13 0 0 0 0-26Z';

export default function Brand({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const lg = size === 'lg';
  return (
    <span className={`inline-flex items-center align-middle leading-none text-brand-600 dark:text-brand-400 ${lg ? 'gap-3' : 'gap-2'}`}>
      <svg viewBox="8 4 84 96" aria-hidden className={lg ? 'h-12 w-auto' : 'h-8 w-auto'}><path d={LOGO_PATH} fill="currentColor" /></svg>
      <span className={`font-bold text-gray-900 dark:text-gray-100 ${lg ? 'text-3xl' : 'text-xl'}`}>می‌ونت</span>
    </span>
  );
}
