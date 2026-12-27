import logo160 from '../assets/brand/logotype-160.webp';
import logo320 from '../assets/brand/logotype-320.webp';
import logo480 from '../assets/brand/logotype-480.webp';
import logo720 from '../assets/brand/logotype-720.webp';

// The logotype (Latin "MEVENT" artwork). The browser picks the smallest file that is sharp on the
// screen. In the header it stays small enough to share one row with the buttons on narrow phones.
const SRCSET = `${logo160} 160w, ${logo320} 320w, ${logo480} 480w, ${logo720} 720w`;

export default function Brand({ size = 'md' }: { size?: 'md' | 'lg' }) {
  if (size === 'lg') {
    return (
      <span className="flex flex-col items-center gap-3 leading-none">
        <img src={logo480} srcSet={SRCSET} sizes="260px" width={260} height={70} alt="Mevent" className="w-[260px] h-auto select-none" draggable={false} />
        <span className="text-2xl font-bold text-brand-800 dark:text-brand-200">می‌ونت</span>
      </span>
    );
  }
  return (
    <img src={logo320} srcSet={SRCSET} sizes="124px" width={124} height={34} alt="Mevent"
      className="w-[clamp(88px,28vw,124px)] h-auto select-none" draggable={false} />
  );
}
