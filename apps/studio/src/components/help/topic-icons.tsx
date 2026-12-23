import type { TopicId } from "@/lib/help";
import { Blocks, Bot, Camera, GraduationCap, Languages, ListChecks, MessagesSquare, Palette, Rocket, Server, Users, type LucideIcon } from "lucide-react";

const ICONS: Record<TopicId, LucideIcon> = {
  "getting-started": Rocket, "lessons-and-blocks": Blocks, "questions-and-practice": ListChecks, "screenshots-and-images": Camera, "look-and-brand": Palette, "review-and-share": MessagesSquare,
  "learning-platforms": GraduationCap, translation: Languages, "ai-assistants": Bot, "accounts-and-administration": Users, "running-carmia": Server,
};
export function TopicIcon({ id, size = 18 }: { id: TopicId; size?: number }) {
  const I = ICONS[id];
  return <I size={size} strokeWidth={1.9} aria-hidden />;
}
