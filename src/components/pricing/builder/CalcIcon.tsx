import {
  Activity,
  BookOpen,
  Calculator,
  CalendarDays,
  Compass,
  Flag,
  Landmark,
  LockKeyhole,
  Mail,
  MessageCircle,
  MessageCircleQuestion,
  Monitor,
  ReceiptText,
  Send,
  Sun,
  TrendingUp,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { IconName } from '@/lib/packagePlain';

export const ICONS: Record<IconName, LucideIcon> = {
  bank: Landmark,
  bill: ReceiptText,
  books: BookOpen,
  calculator: Calculator,
  calendar: CalendarDays,
  chat: MessageCircle,
  compass: Compass,
  flag: Flag,
  help: MessageCircleQuestion,
  lock: LockKeyhole,
  mail: Mail,
  people: Users,
  person: UserRound,
  pulse: Activity,
  screen: Monitor,
  send: Send,
  sun: Sun,
  trend: TrendingUp,
};

/** One icon in the site's tinted square. */
export function CalcIcon({ name }: { name: IconName }) {
  const Icon = ICONS[name];
  return (
    <span aria-hidden className="svc-icon calc-icon">
      <Icon className="h-5 w-5" strokeWidth={1.75} />
    </span>
  );
}
