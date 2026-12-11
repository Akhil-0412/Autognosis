import { cn } from "@/lib/utils";
import {
  Activity,
  ArrowRight,
  ArrowUp,
  Bell,
  BellRing,
  Bot,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleCheck,
  Clock,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  Gauge,
  Globe,
  History,
  Info,
  Loader2,
  LogIn,
  LogOut,
  MessageSquarePlus,
  OctagonAlert,
  Pencil,
  Plus,
  Radio,
  Receipt,
  RotateCcw,
  Ruler,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
  User,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";

const LUCIDE_MAP: Record<string, LucideIcon> = {
  // Navigation & core
  directions_car: Car,
  smart_toy: Bot,
  credit_card: CreditCard,
  settings: Settings,
  person: User,
  notifications: Bell,
  notifications_active: BellRing,
  login: LogIn,
  logout: LogOut,
  bolt: Zap,
  sparkles: Sparkles,

  // Diagnostics
  speed: Gauge,
  troubleshoot: Activity,
  sensors: Radio,
  build: Wrench,
  precision_manufacturing: Wrench,
  shield: Shield,
  shield_ok: ShieldCheck,
  shield_alert: ShieldAlert,
  warning: TriangleAlert,
  stop: OctagonAlert,
  info: Info,
  history: History,
  receipt: Receipt,
  description: FileText,
  schedule: Clock,

  // Actions & states
  add: Plus,
  edit: Pencil,
  delete: Trash2,
  close: X,
  check: Check,
  check_circle: CircleCheck,
  arrow_forward: ArrowRight,
  send: ArrowUp,
  chevron_right: ChevronRight,
  expand: ChevronDown,
  sync: Loader2,
  retry: RotateCcw,
  new_chat: MessageSquarePlus,
  open_in_new: ExternalLink,
  download: Download,
  upload: Upload,
  file_upload: FileUp,
  public: Globe,
  straighten: Ruler,
  database: Database,
};

export function Icon({
  name,
  className,
  filled = false,
}: {
  name: string;
  className?: string;
  filled?: boolean;
}) {
  const Component = LUCIDE_MAP[name];

  if (Component) {
    return (
      <Component
        aria-hidden="true"
        className={cn("inline-block shrink-0", filled ? "fill-current" : "", className)}
      />
    );
  }

  // No Material Symbols webfont is loaded, so an unmapped name used to render
  // as its literal text (the "sync" spinner showed the word "sync"). Fall back
  // to a neutral glyph instead and surface the gap in development.
  if (import.meta.env.DEV) {
    console.warn(`Icon: "${name}" is not in LUCIDE_MAP; rendering placeholder.`);
  }

  return (
    <Circle
      aria-hidden="true"
      className={cn("inline-block shrink-0", filled ? "fill-current" : "", className)}
    />
  );
}
