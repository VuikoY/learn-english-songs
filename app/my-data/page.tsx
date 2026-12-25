"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useLanguage } from "@/context/LanguageContext";

export default function MyDataPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getSupabaseBrowserClient()?.auth.getUser().then(({ data }) => {
      const currentName = data.user?.user_metadata?.name ?? data.user?.user_metadata?.full_name;
      if (active && typeof currentName === "string") setName(currentName);
    });
    return () => { active = false; };
  }, []);

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) { setMessage(t("auth.profile.nameRequired")); return; }
    const client = getSupabaseBrowserClient();
    if (!client) { setMessage(t("auth.error.supabase")); return; }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await client.auth.updateUser({ data: { name: trimmedName } });
      if (error) setMessage(t("auth.profile.error"));
      else {
        setMessage(t("auth.profile.saved"));
        router.refresh();
      }
    } catch {
      setMessage(t("auth.profile.error"));
    } finally {
      setBusy(false);
    }
  }

  return <main className="mx-auto w-full max-w-md flex-1 px-4 pb-8 pt-3 sm:px-6 sm:pb-10 sm:pt-6">
    <h1 className="mb-5 text-xl font-bold tracking-tight sm:text-2xl">{t("auth.profile.title")}</h1>
    <form onSubmit={(event) => void saveName(event)}>
      <label className="mb-2 block text-sm" htmlFor="profile-name">{t("auth.profile.name")}</label>
      <input id="profile-name" type="text" autoComplete="name" maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} className="mb-4 w-full rounded border bg-background px-3 py-2" />
      <button type="submit" className="w-full rounded bg-primary px-4 py-2 text-primary-foreground" disabled={busy}>{t("auth.profile.save")}</button>
    </form>
    {message && <p className="mt-4 text-sm" role="status">{message}</p>}
  </main>;
}
