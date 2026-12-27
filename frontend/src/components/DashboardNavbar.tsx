import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  CircleHelp,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  User as UserIcon,
  X,
} from "lucide-react";
import type { UserPublic } from "../types/api";

export type AppSection = "dashboard" | "history" | "help" | "settings";

interface DashboardNavbarProps {
  user: UserPublic;
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onCreateNewBrief: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{
  id: AppSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "history", label: "History", icon: History },
  { id: "help", label: "Help Centre", icon: CircleHelp },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function DashboardNavbar({
  user,
  activeSection,
  onSelectSection,
  onCreateNewBrief,
  onLogout,
}: DashboardNavbarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    window.addEventListener("mousedown", handleClickOutside);
    return () => window.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const initials = user.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#080808]/92 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => onSelectSection("dashboard")}
            className="group flex items-center gap-2.5 text-left"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#9478FF]/40 bg-[#9478FF]/15 transition group-hover:border-[#9478FF]/70 group-hover:bg-[#9478FF]/25">
              <span className="h-2.5 w-2.5 rounded-full bg-[#b8a4ff] shadow-[0_0_12px_#9478FF]" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-white">BriefReady</span>
                <span className="hidden rounded-full border border-[#9478FF]/30 bg-[#9478FF]/10 px-2 py-0.5 text-[10px] font-medium text-[#c8b9ff] sm:inline-flex">
                  Requirement Auditor
                </span>
              </div>
              <p className="hidden text-[10px] text-zinc-500 xl:block">
                Evidence-backed client scope & brief workspace
              </p>
            </div>
          </button>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectSection(id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border border-[#9478FF]/40 bg-[#9478FF]/15 text-white shadow-[0_0_18px_rgba(148,120,255,0.16)]"
                      : "border border-transparent text-zinc-400 hover:border-white/10 hover:bg-white/[0.04] hover:text-white"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? "text-[#b8a4ff]" : "text-zinc-500"}`} />
                  {label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCreateNewBrief}
            className="hidden items-center gap-1.5 rounded-xl bg-[#9478FF] px-3.5 py-2 text-xs font-semibold text-black transition hover:bg-[#a992ff] active:scale-[0.98] sm:inline-flex"
          >
            <Plus className="h-3.5 w-3.5" />
            New Brief
          </button>

          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setDropdownOpen((prev) => !prev)}
              aria-expanded={dropdownOpen}
              aria-label="Open account menu"
              className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#111111] px-2.5 py-1.5 text-left transition hover:border-white/20 hover:bg-[#151515]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#9478FF]/20 text-[11px] font-bold text-[#c8b9ff]">
                {initials || <UserIcon className="h-3.5 w-3.5" />}
              </span>
              <div className="hidden text-left sm:block">
                <p className="max-w-[130px] truncate text-xs font-medium text-white">
                  {user.full_name}
                </p>
                <p className="text-[10px] text-zinc-500">{user.role}</p>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
            </button>

            {dropdownOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-white/12 bg-[#151515] p-2 shadow-2xl shadow-black/80">
                <div className="border-b border-white/[0.08] px-3 py-2.5">
                  <p className="truncate text-xs font-semibold text-white">{user.full_name}</p>
                  <p className="truncate text-[11px] text-zinc-400">{user.email}</p>
                  <span className="mt-1.5 inline-flex rounded-full border border-[#9478FF]/30 bg-[#9478FF]/10 px-2 py-0.5 text-[10px] font-medium text-[#c8b9ff]">
                    {user.role}
                  </span>
                </div>

                <div className="mt-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      onSelectSection("settings");
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-zinc-200 transition hover:bg-white/[0.06]"
                  >
                    <Settings className="h-3.5 w-3.5 text-zinc-400" />
                    Account Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      onSelectSection("help");
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-zinc-200 transition hover:bg-white/[0.06]"
                  >
                    <CircleHelp className="h-3.5 w-3.5 text-zinc-400" />
                    Help Centre
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      onLogout();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="inline-flex rounded-xl border border-white/10 bg-[#111111] p-2 text-zinc-300 transition hover:text-white lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="border-t border-white/[0.08] bg-[#111111] px-4 py-3 lg:hidden">
          <div className="space-y-1">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeSection === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onSelectSection(id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                    active
                      ? "border border-[#9478FF]/40 bg-[#9478FF]/15 text-white"
                      : "text-zinc-300 hover:bg-white/[0.05]"
                  }`}
                >
                  <Icon className="h-4 w-4 text-[#b8a4ff]" />
                  {label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                onCreateNewBrief();
                setMobileMenuOpen(false);
              }}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#9478FF] px-3 py-2.5 text-xs font-semibold text-black"
            >
              <Plus className="h-4 w-4" />
              Create New Brief
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
