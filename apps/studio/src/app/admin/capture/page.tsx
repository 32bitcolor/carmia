import { notFound } from "next/navigation";
import { AdminShell, ago } from "@/components/admin/AdminShell";
import { ProfileEditor } from "@/components/capture/ProfileEditor";
import { requireOwner } from "@/lib/auth";
import { open, type Credentials } from "@/lib/capture";
import { prisma } from "@/lib/db";
import { screenCaptureEnabled } from "@/lib/features";
import { orgSettings } from "@/lib/org";
import { formatWall, nextSlot } from "@/lib/schedule";

export const metadata = { title: "Screen capture · Admin" };

export default async function CaptureAdmin() {
  if (!screenCaptureEnabled()) notFound();
  const user = await requireOwner();
  const { timezone } = await orgSettings();
  const now = new Date();
  const profiles = await prisma.captureProfile.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { recipes: true } } } });
  return (
    <AdminShell
      user={user}
      active="capture"
      title="Screen capture"
      intro="Web apps Carmia can screenshot for courses, such as a demo tenant's admin portal. Editors and AI assistants use these profiles to capture images into the image library, and refresh them when the app changes. Use demo environments, not production: captures sign in and click through the app."
    >
      <div className="space-y-4">
        {profiles.map((p) => {
          const c = open<Credentials>(p.credentials) ?? {};
          return (
            <ProfileEditor
              key={p.id}
              profile={{
                id: p.id,
                name: p.name,
                startUrl: p.startUrl,
                allowedHosts: p.allowedHosts.join(", "),
                loginMode: p.loginMode as "auto" | "steps" | "none",
                loginSteps: p.loginSteps ? JSON.stringify(p.loginSteps, null, 2) : "",
                // Write-only: the page only learns whether each is set.
                has: { username: c.username ? c.username : "", password: !!c.password, totp: !!c.totp },
                signedIn: p.sessionAt ? ago(p.sessionAt) : null,
                recipes: p._count.recipes,
                cleanup: p.cleanup,
                hideSelectors: p.hideSelectors.join("\n"),
                hideWords: p.hideWords.join("\n"),
                schedule: p.schedule as "off" | "daily" | "weekly",
                scheduleHour: p.scheduleHour,
                scheduleDay: p.scheduleDay,
                nextRun: (() => {
                  const n = nextSlot(now, timezone, p);
                  return n === null ? null : formatWall(n);
                })(),
              }}
              timezone={timezone}
            />
          );
        })}
        <ProfileEditor timezone={timezone} />
      </div>
    </AdminShell>
  );
}
