import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import ProblemVideosManager from "@/components/admin/ProblemVideosManager";

export default async function ProblemVideosPage() {
  const db = await createSupabaseServerClient();
  if (!db) redirect("/auth");
  const { data: { user } } = await db.auth.getUser();
  if (!user || user.is_anonymous) redirect("/auth");
  if (user.app_metadata?.role !== "admin") redirect("/");
  return <ProblemVideosManager />;
}
