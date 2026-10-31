import { redirect } from "next/navigation";

/** Members moved into Admin. */
export default function MembersPage() {
  redirect("/admin/members");
}
