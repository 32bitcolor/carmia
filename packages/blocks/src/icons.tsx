import type { IconName } from "@courseforge/schema";
import {
  AlertTriangle, BookOpen, Briefcase, Calendar, ChartColumn, Check, Clock, Cloud, Compass, Flag, Gift, Globe, GraduationCap, Handshake, Heart, House, Key, Layers,
  Leaf, Lightbulb, Lock, Mail, MessageCircle, Phone, PiggyBank, Puzzle, Rocket, Search, Settings, Shield, Smile, Sparkles, Star, Target, TrendingUp, Trophy, User,
  Users, Wrench, Zap, type LucideIcon,
} from "lucide-react";

const ICONS: Record<IconName, LucideIcon> = {
  lightbulb: Lightbulb, target: Target, shield: Shield, users: Users, user: User, clock: Clock, chart: ChartColumn, "trending-up": TrendingUp, heart: Heart, star: Star,
  check: Check, alert: AlertTriangle, book: BookOpen, graduation: GraduationCap, rocket: Rocket, globe: Globe, lock: Lock, key: Key, message: MessageCircle, calendar: Calendar,
  trophy: Trophy, zap: Zap, leaf: Leaf, compass: Compass, flag: Flag, gift: Gift, wrench: Wrench, cloud: Cloud, home: House, mail: Mail, phone: Phone, search: Search,
  settings: Settings, smile: Smile, puzzle: Puzzle, layers: Layers, money: PiggyBank, briefcase: Briefcase, handshake: Handshake, sparkles: Sparkles,
};

/** A named icon (decorative: the text next to it carries the meaning). */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  const C = ICONS[name] ?? Sparkles;
  return <C className={className} size="1em" aria-hidden strokeWidth={1.9} />;
}
