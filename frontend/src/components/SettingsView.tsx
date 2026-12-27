import { useState } from "react";
import { Loader2, Save, Settings as SettingsIcon, ShieldCheck, UserCheck } from "lucide-react";
import { updateUserProfile } from "../api/client";
import type { AccountRole, UserHistoryResponse, UserPublic } from "../types/api";

interface SettingsViewProps {
  user: UserPublic;
  history: UserHistoryResponse | null;
  onUserUpdated: (nextUser: UserPublic) => void;
  onSuccessToast: (title: string, description?: string) => void;
  onErrorToast: (title: string, description?: string) => void;
}

const ROLES: AccountRole[] = ["Freelancer", "Small Team / Agency", "Project Coordinator"];

export default function SettingsView({
  user,
  history,
  onUserUpdated,
  onSuccessToast,
  onErrorToast,
}: SettingsViewProps) {
  const [fullName, setFullName] = useState(user.full_name);
  const [role, setRole] = useState<AccountRole>(
    (ROLES.includes(user.role as AccountRole) ? user.role : "Freelancer") as AccountRole
  );
  const [saving, setSaving] = useState(false);

  const isDirty = fullName.trim() !== user.full_name || role !== user.role;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = fullName.trim();
    if (cleaned.length < 2) {
      onErrorToast("Invalid name", "Full name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      const updated = await updateUserProfile({ full_name: cleaned, role });
      onUserUpdated(updated);
      onSuccessToast("Profile updated", "Your workspace profile details have been saved.");
    } catch (err) {
      onErrorToast(
        "Could not update settings",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <div className="rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-6 backdrop-blur-md">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#c8b9ff]">
          <SettingsIcon className="h-4 w-4 text-[#9478FF]" />
          <span>Account &amp; Workspace Preferences</span>
        </div>
        <h1 className="mt-1 text-xl font-semibold text-white">Settings</h1>
        <p className="mt-1 text-xs text-zinc-400">
          Manage your profile details and inspect your private BriefReady workspace metrics.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-6 backdrop-blur-md"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <UserCheck className="h-4 w-4 text-[#b8a4ff]" />
          <h2>Profile Details</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-zinc-300">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              minLength={2}
              maxLength={80}
              required
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#151515] px-3.5 py-2.5 text-sm text-white focus:border-[#9478FF] focus:outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-zinc-300">Workspace Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AccountRole)}
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#151515] px-3.5 py-2.5 text-sm text-white focus:border-[#9478FF] focus:outline-none"
            >
              {ROLES.map((item) => (
                <option key={item} value={item} className="bg-[#151515]">
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-zinc-300">Email Address</label>
            <input
              type="email"
              value={user.email}
              disabled
              className="mt-1.5 w-full cursor-not-allowed rounded-xl border border-white/[0.06] bg-[#0b0b0c] px-3.5 py-2.5 text-sm text-zinc-400"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-zinc-300">Account Created</label>
            <input
              type="text"
              value={new Date(user.created_at).toLocaleDateString()}
              disabled
              className="mt-1.5 w-full cursor-not-allowed rounded-xl border border-white/[0.06] bg-[#0b0b0c] px-3.5 py-2.5 text-sm text-zinc-400"
            />
          </div>
        </div>

        <div className="flex items-center justify-end pt-2">
          <button
            type="submit"
            disabled={saving || !isDirty}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-6 backdrop-blur-md">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <h2>Privacy &amp; Audit Integrity</h2>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/[0.07] bg-[#151515] p-3.5">
            <p className="text-[11px] text-zinc-400">Saved Brief Audits</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-white">
              {history?.analysis_count ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#151515] p-3.5">
            <p className="text-[11px] text-zinc-400">Assistant Questions</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-white">
              {history?.help_count ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#151515] p-3.5">
            <p className="text-[11px] text-zinc-400">Account Data Isolation</p>
            <p className="mt-1 text-sm font-semibold text-emerald-300">Active (Private)</p>
          </div>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-zinc-400">
          Every brief audit, edited deliverable checklist, clarification question, and export is strictly isolated to your authenticated BriefReady account.
        </p>
      </div>
    </section>
  );
}
