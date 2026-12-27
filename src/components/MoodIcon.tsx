import { Baby, Calendar, Clock, Coffee, Coins, GraduationCap, Heart, Moon, Palette, PartyPopper, Smile, Sun, Trees, User, UserPlus, Users, Wallet, Zap } from 'lucide-react';

// One line-icon per choice in the mood, time, company and budget questions.
const ICONS: Record<string, typeof Coffee> = {
  chill: Coffee, energetic: Zap, artsy: Palette, social: UserPlus, outdoor: Trees, learn: GraduationCap, fun: PartyPopper,
  solo: User, date: Heart, friends: Users, family: Baby,
  now: Clock, tonight: Moon, tomorrow: Sun, weekend: Calendar,
  free: Smile, cheap: Coins, any: Wallet,
};

export function MoodIcon({ name, className = 'w-4 h-4' }: { name: string; className?: string }) {
  const Icon = ICONS[name] || Smile;
  return <Icon aria-hidden className={`shrink-0 ${className}`} />;
}
