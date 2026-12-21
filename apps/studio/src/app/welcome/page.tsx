import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { welcomeState } from "@/lib/welcome";
import { Welcome } from "@/components/welcome/Welcome";

export const metadata = { title: "Set up Carmia" };

/** First-run setup, after the owner account is created (and from the home page until it's finished). */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await requireUser();
  if (user.role !== "OWNER") redirect("/");
  const { step } = await searchParams;
  return <Welcome state={await welcomeState()} me={{ name: user.name, email: user.email }} initialStep={step} />;
}
