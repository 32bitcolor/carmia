import type { QuestionKind } from "@carmia/schema";
import { ArrowDownUp, CheckSquare, CircleDot, Crosshair, Hash, Link2, MessageSquareText, SlidersHorizontal, TextCursorInput, type LucideIcon } from "lucide-react";

/** Question types by what learners do: the same names in a knowledge check, a quiz and a question bank. */
export const QUESTION_KINDS: { id: QuestionKind; label: string; icon: LucideIcon }[] = [
  { id: "single", label: "One answer", icon: CircleDot },
  { id: "multiple", label: "Several answers", icon: CheckSquare },
  { id: "fill-in", label: "Fill in the blank", icon: TextCursorInput },
  { id: "matching", label: "Matching", icon: Link2 },
  { id: "ordering", label: "Put in order", icon: ArrowDownUp },
  { id: "hotspot", label: "Click the picture", icon: Crosshair },
  { id: "numeric", label: "A number", icon: Hash },
  { id: "likert", label: "Rating scale", icon: SlidersHorizontal },
  { id: "reflection", label: "Reflection", icon: MessageSquareText },
];
