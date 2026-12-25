import { connection } from "next/server";
import Link from "next/link";
import { Logo } from "@/components/AuthCard";

export const metadata = { title: "Page not found" };

export default async function NotFound() {
  // Made for each request, so its scripts carry the page's nonce (lib/page-policy.ts).
  await connection();
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="card max-w-sm p-6 text-center">
        <Logo />
        <h1 className="mt-3 text-lg font-bold">Page not found</h1>
        <p className="mt-1 text-sm text-ink-2">It may have moved or been deleted, or the address has a typo.</p>
        <Link href="/" className="btn-primary mt-4 inline-flex">
          Go to your courses
        </Link>
      </div>
    </main>
  );
}
