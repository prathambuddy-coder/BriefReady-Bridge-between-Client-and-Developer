import { useEffect, useState } from "react";
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  History,
  Lock,
  Menu,
  X,
} from "lucide-react";
import ColorBends from "./ColorBends";

const COLOR_BENDS_PALETTE = ["#9478FF", "#5B37C8", "#D946EF", "#311B92"];

interface LandingPageProps {
  onOpenAuth: (mode: "login" | "register") => void;
}

const HERO_VIDEO_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260506_081238_406ed0e3-5d83-436e-a512-0bbff7ec5b95.mp4";

interface AuditDimensionSpec {
  id: string;
  code: string;
  name: string;
  clientSignal: string;
  guardrailRule: string;
  followUpQuestion: string;
  outputState: "Confirmed Quote" | "Clarification Triggered" | "Marked To Be Confirmed";
}

const AUDIT_DIMENSIONS: AuditDimensionSpec[] = [
  {
    id: "scope",
    code: "01",
    name: "Scope & Deliverables",
    clientSignal: "\"Make a clean business site with all the standard sections.\"",
    guardrailRule:
      "Flags broad labels like \"standard sections\" instead of guessing page counts or unapproved modules.",
    followUpQuestion: "Which exact pages and standalone deliverables are required for v1?",
    outputState: "Clarification Triggered",
  },
  {
    id: "features",
    code: "02",
    name: "Features & Functionality",
    clientSignal: "\"It should have product listings and online payment.\"",
    guardrailRule:
      "Locks stated flows verbatim to source quotes while checking whether gateway and checkout rules were named.",
    followUpQuestion: "Which payment provider and checkout rules (tax, coupons, refunds) do you need?",
    outputState: "Confirmed Quote",
  },
  {
    id: "design",
    code: "03",
    name: "Design & UX",
    clientSignal: "\"Looking for something modern, premium, and fast.\"",
    guardrailRule:
      "Separates subjective style adjectives from concrete brand guidelines, wireframes, or reference URLs.",
    followUpQuestion: "Can you share 2–3 visual references and brand colors that match your expectations?",
    outputState: "Clarification Triggered",
  },
  {
    id: "tech",
    code: "04",
    name: "Technical Constraints",
    clientSignal: "No hosting platform, CMS, or browser requirement mentioned.",
    guardrailRule:
      "Refuses to assume React, WordPress, or hosting ownership when the client never stated a stack preference.",
    followUpQuestion: "Do you have an existing host, domain, CMS, or required integration APIs?",
    outputState: "Marked To Be Confirmed",
  },
  {
    id: "timeline",
    code: "05",
    name: "Timeline & Budget",
    clientSignal: "\"Need this ready ASAP on a reasonable budget.\"",
    guardrailRule:
      "Never invents dates or dollar ceilings from urgency phrases; marks timeline and budget unset until confirmed.",
    followUpQuestion: "What concrete launch date and approved budget range should the estimate match?",
    outputState: "Marked To Be Confirmed",
  },
  {
    id: "ownership",
    code: "06",
    name: "Ownership & Acceptance",
    clientSignal: "\"I will provide the logo and send the final text later.\"",
    guardrailRule:
      "Documents who supplies copy, media, and hosting credentials, plus what sign-off counts as done.",
    followUpQuestion: "When will final copy arrive, and what criteria finalize project acceptance?",
    outputState: "Confirmed Quote",
  },
];

const NAV_LINKS = [
  { label: "CAPABILITIES", href: "#capabilities" },
  { label: "6-POINT AUDIT", href: "#audit" },
  { label: "WORKFLOW", href: "#workflow" },
];

export default function LandingPage({ onOpenAuth }: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeDimensionId, setActiveDimensionId] = useState<string>("scope");
  const [evidenceLocked, setEvidenceLocked] = useState(true);
  const [demoAccountView, setDemoAccountView] = useState<"active" | "fresh">("active");
  const [copiedQuestion, setCopiedQuestion] = useState(false);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 26,
    restDelta: 0.001,
  });
  const bendsOpacity = useTransform(smoothProgress, [0, 0.02, 0.14, 0.35], [0, 0.12, 0.78, 0.95]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mobileMenuOpen) setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const activeDimension =
    AUDIT_DIMENSIONS.find((d) => d.id === activeDimensionId) ?? AUDIT_DIMENSIONS[0];

  const handleSpotlightMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
  };

  const handleDemoCopy = () => {
    const sampleText =
      "Hi! Before quoting, could you confirm your target launch date, payment provider preference, and 2–3 style examples?";
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(sampleText).catch(() => {});
    }
    setCopiedQuestion(true);
    window.setTimeout(() => setCopiedQuestion(false), 1800);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-black text-white relative">
        {/* Scroll Progress Hairline */}
        <motion.div
          style={{ scaleX: smoothProgress, transformOrigin: "0% 50%" }}
          className="fixed top-0 left-0 right-0 h-[2px] bg-[#9478FF] z-50 pointer-events-none"
          aria-hidden="true"
        />

        {/* Scroll-Driven ColorBends Canvas Background (invisible at top, bends on scroll) */}
        <motion.div
          aria-hidden="true"
          style={{ opacity: bendsOpacity }}
          className="fixed inset-0 z-0 pointer-events-none"
        >
          <ColorBends
            colors={COLOR_BENDS_PALETTE}
            rotation={90}
            speed={0.18}
            scale={1.05}
            frequency={1.1}
            warpStrength={1}
            mouseInfluence={1}
            noise={0.12}
            parallax={0.5}
            iterations={2}
            intensity={1.35}
            bandWidth={6}
            transparent
            scrollProgress={smoothProgress}
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0.24) 0%, rgba(0, 0, 0, 0.56) 100%)",
            }}
          />
        </motion.div>

        {/* Global Minimalist Header */}
        <header
          className={`fixed top-0 inset-x-0 z-40 transition-colors duration-200 ${
            scrolled
              ? "bg-black/85 backdrop-blur-md border-b border-white/10"
              : "bg-transparent"
          }`}
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 h-20 flex items-center justify-between gap-6">
            {/* Minimalist Brand Mark */}
            <a
              href="#top"
              className="inline-flex items-center gap-3 text-white focus-visible:outline-2 focus-visible:outline-[#9478FF] rounded-md shrink-0"
            >
              <span className="w-8 h-8 rounded-lg border border-white/20 bg-white/[0.06] flex items-center justify-center">
                <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4 text-white" aria-hidden="true">
                  <path
                    d="M5 17.5C5 13 8.5 9.5 12 9.5s7 3.5 7 8"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                  <circle cx="5" cy="17.5" r="2" fill="#9478FF" />
                  <circle cx="19" cy="17.5" r="2" fill="#ffffff" />
                  <path
                    d="M8.5 6.5h7"
                    stroke="#9478FF"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span className="text-[17px] font-bold tracking-tight whitespace-nowrap">
                BriefReady
              </span>
            </a>

            {/* Desktop Menu (Inter 16px, Hover #9478FF) */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-8 text-[16px] font-medium text-white/80"
            >
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="hover:text-[#B8A4FF] transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#9478FF] rounded-sm"
                >
                  {item.label}
                </a>
              ))}
            </nav>

            {/* Top-Right Sign In & Create Account Actions */}
            <div className="hidden md:flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="px-4 py-2 text-[15px] font-medium text-white/85 hover:text-white transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#9478FF] rounded-full"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("register")}
                className="px-5 py-2.5 rounded-full bg-white hover:bg-white/90 active:translate-y-[1px] text-black text-xs font-bold uppercase tracking-wider transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#9478FF]"
              >
                Create Account
              </button>
            </div>

            {/* Mobile Hamburger Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-lg border border-white/15 text-white hover:border-[#9478FF] hover:text-[#B8A4FF] transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* Full-Screen Black Mobile Menu Overlay */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-50 bg-black flex flex-col justify-between p-6 md:hidden"
            >
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold tracking-tight text-white">BriefReady</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close mobile menu"
                  className="p-2 rounded-lg border border-white/15 text-white hover:text-[#B8A4FF]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-col gap-6">
                {NAV_LINKS.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="text-2xl font-bold tracking-tight text-white hover:text-[#B8A4FF] transition-colors"
                  >
                    {item.label}
                  </a>
                ))}
              </div>

              <div className="space-y-3 pt-6 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth("login");
                  }}
                  className="w-full py-3.5 rounded-full border border-white/20 text-white text-sm font-semibold hover:border-[#9478FF] hover:text-[#B8A4FF] transition-colors cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth("register");
                  }}
                  className="w-full py-3.5 rounded-full bg-white text-black text-sm font-bold uppercase tracking-wider cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* HERO SECTION */}
        <section
          id="top"
          className="relative z-10 bg-transparent min-h-screen flex items-end overflow-hidden pt-28 pb-14 sm:pb-20 lg:pt-32 lg:pb-24"
        >
          {/* Direct MP4 Background Video matching the Login Hero Atmospheric Palette */}
          <video
            src={HERO_VIDEO_URL}
            autoPlay
            loop
            muted
            playsInline
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-65 pointer-events-none"
          />

          {/* Left-to-Right Dark Gradient */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "linear-gradient(90deg, rgba(0, 0, 0, 0.92) 0%, rgba(0, 0, 0, 0.65) 45%, rgba(0, 0, 0, 0.05) 100%)",
            }}
          />

          {/* Bottom-Up Gradient for crisp legibility */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                "linear-gradient(to top, rgba(0, 0, 0, 0.85) 0%, rgba(0, 0, 0, 0.42) 38%, transparent 100%)",
            }}
          />

          {/* Three Vertical Desktop Grid Lines at 25%, 50%, 75% */}
          <div
            aria-hidden="true"
            className="hidden lg:block absolute inset-y-0 left-[25%] w-px bg-white/10 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="hidden lg:block absolute inset-y-0 left-[50%] w-px bg-white/10 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="hidden lg:block absolute inset-y-0 left-[75%] w-px bg-white/10 pointer-events-none"
          />

          {/* Central SVG Ellipse Glow matching Violet Login Palette (25px Gaussian Blur) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1200 420"
            className="absolute -top-12 left-1/2 -translate-x-1/2 w-[1100px] max-w-[140vw] h-[360px] pointer-events-none opacity-80"
          >
            <defs>
              <filter id="briefready-hero-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="25" />
              </filter>
              <linearGradient id="briefready-glow-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#3B1E8C" stopOpacity="0.24" />
                <stop offset="50%" stopColor="#9478FF" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#2E1766" stopOpacity="0.24" />
              </linearGradient>
            </defs>
            <ellipse
              cx="600"
              cy="150"
              rx="420"
              ry="95"
              fill="url(#briefready-glow-grad)"
              filter="url(#briefready-hero-glow)"
            />
          </svg>

          {/* Foreground Hero Content Container */}
          <div className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 pt-10">
            {/* Floating 200x200px Liquid Glass Card shifted translate-y-[-50px] */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
              className="mb-2"
            >
              <div className="liquid-glass-card w-[200px] h-[200px] rounded-2xl p-5 flex flex-col justify-between translate-y-[-50px]">
                <span className="text-[14px] font-medium tracking-wider text-white/80 tabular-nums">
                  [ 2026 ]
                </span>

                <div className="space-y-2">
                  <div className="text-[18px] leading-[1.2] font-semibold text-white">
                    Built for <span className="font-instrument-italic font-normal">Client</span>{" "}
                    Clarity
                  </div>
                  <p className="text-[11px] leading-snug text-white/65">
                    Every scope fact quoted verbatim. Every unknown flagged before development starts.
                  </p>
                </div>
              </div>
            </motion.div>

            {/* Asymmetric Left-Anchored Editorial Hero Block */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-4xl -mt-4"
            >
              <div className="font-jakarta text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8A4FF]">
                BriefReady · The Bridge Between Client &amp; Developer
              </div>

              <h1 className="mt-4 font-extrabold uppercase tracking-tight text-[40px] sm:text-[56px] lg:text-[72px] leading-[0.98] text-white break-words">
                THE BRIDGE BETWEEN CLIENT AND DEVELOPER
                <span className="text-[#9478FF]">.</span>
              </h1>

              <p className="mt-5 text-[14px] leading-relaxed text-white/70 max-w-[512px]">
                BriefReady translates unstructured emails and messy chat requests into quote-verified
                project briefs, ambiguity alerts, and client follow-up questions—so freelancers and
                engineers build what clients actually meant.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onOpenAuth("register")}
                  className="inline-flex items-center gap-2.5 rounded-full bg-white hover:bg-white/90 active:translate-y-[1px] text-black text-xs sm:text-sm font-bold uppercase tracking-wider px-7 py-3.5 transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#9478FF]"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenAuth("login")}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.04] hover:border-[#9478FF] hover:text-[#B8A4FF] text-white/90 text-xs sm:text-sm font-semibold uppercase tracking-wider px-6 py-3.5 transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#9478FF]"
                >
                  <span>Sign In</span>
                </button>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ASYMMETRIC BENTO CAPABILITIES SECTION */}
        <section
          id="capabilities"
          className="relative z-10 border-t border-white/10 bg-transparent py-20 sm:py-28"
        >
          {/* Continuous Vertical Grid Guides */}
          <div
            aria-hidden="true"
            className="hidden lg:block absolute inset-y-0 left-[25%] w-px bg-white/[0.06] pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="hidden lg:block absolute inset-y-0 left-[50%] w-px bg-white/[0.06] pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="hidden lg:block absolute inset-y-0 left-[75%] w-px bg-white/[0.06] pointer-events-none"
          />

          <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8">
            <div className="max-w-2xl mb-12">
              <span className="font-jakarta text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8A4FF]">
                Built Against Scope Creep
              </span>
              <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold tracking-tight text-white uppercase">
                Less guesswork. Tighter handoffs
                <span className="text-[#9478FF]">.</span>
              </h2>
            </div>

            {/* Irregular 2:1 / 1:2 Architectural Bento Grid with Violet Spotlight */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Wide Tile 1: Verbatim Quote Offset Visualizer */}
              <motion.div
                onMouseMove={handleSpotlightMove}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="bento-spotlight lg:col-span-7 rounded-2xl border border-white/10 bg-[#111113]/85 backdrop-blur-md p-6 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
                      01 / Verbatim Evidence Lock
                    </span>
                    <button
                      type="button"
                      onClick={() => setEvidenceLocked((prev) => !prev)}
                      className="text-[11px] px-3 py-1 rounded-full border border-white/15 bg-brand-gray text-white/85 hover:border-[#9478FF] hover:text-[#B8A4FF] transition-colors cursor-pointer"
                    >
                      {evidenceLocked ? "Verifier: Active" : "Simulate Unverified"}
                    </button>
                  </div>
                  <h3 className="mt-3 text-xl font-bold text-white">
                    Every confirmed claim must exist word-for-word in the message
                  </h3>
                  <p className="mt-2 text-sm text-white/60 max-w-[58ch]">
                    Each requirement binds to exact character offsets inside the client text. If an
                    assumption lacks verbatim proof, it is stripped cleanly instead of sneaking into
                    your brief.
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/90 font-medium">
                      &ldquo;products and online payment&rdquo;
                    </span>
                    <span className="text-[#B8A4FF] tabular-nums shrink-0">span [68..95]</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <span
                      className={
                        evidenceLocked ? "text-white/40 line-through" : "text-amber-300"
                      }
                    >
                      &ldquo;Assumed Stripe gateway &amp; 2-week deadline&rdquo;
                    </span>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        evidenceLocked ? "text-rose-300" : "text-amber-300"
                      }`}
                    >
                      {evidenceLocked ? "Dropped — unquoted" : "Unchecked assumption"}
                    </span>
                  </div>
                </div>
              </motion.div>

              {/* Narrow Tile 2: Honest Missing Fields */}
              <motion.div
                onMouseMove={handleSpotlightMove}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
                className="bento-spotlight lg:col-span-5 rounded-2xl border border-white/10 bg-[#111113]/85 backdrop-blur-md p-6 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
                    02 / No Silent Guesses
                  </span>
                  <h3 className="mt-3 text-xl font-bold text-white">
                    Unstated fields stay explicitly marked &ldquo;To be confirmed&rdquo;
                  </h3>
                  <p className="mt-2 text-sm text-white/60">
                    Missing deadlines, budget caps, content ownership, and acceptance definitions are
                    surfaced upfront as questions rather than hidden risks.
                  </p>
                </div>

                <div className="space-y-2 text-xs">
                  {[
                    ["Target Timeline", "To be confirmed"],
                    ["Budget Ceiling", "To be confirmed"],
                    ["Definition of Done", "To be confirmed"],
                  ].map(([field, value]) => (
                    <div
                      key={field}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-black px-3.5 py-2.5"
                    >
                      <span className="text-white/75">{field}</span>
                      <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                        <Lock className="w-3 h-3" />
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
              </motion.div>

              {/* Narrow Tile 3: Per-Login Query History Vault */}
              <motion.div
                onMouseMove={handleSpotlightMove}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                className="bento-spotlight lg:col-span-5 rounded-2xl border border-white/10 bg-[#111113]/85 backdrop-blur-md p-6 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
                      03 / Account History Vault
                    </span>
                    <div className="inline-flex rounded-full bg-black border border-white/10 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setDemoAccountView("active")}
                        className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                          demoAccountView === "active"
                            ? "bg-white text-black font-bold"
                            : "text-white/60 hover:text-white"
                        }`}
                      >
                        Login A
                      </button>
                      <button
                        type="button"
                        onClick={() => setDemoAccountView("fresh")}
                        className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                          demoAccountView === "fresh"
                            ? "bg-white text-black font-bold"
                            : "text-white/60 hover:text-white"
                        }`}
                      >
                        Login B
                      </button>
                    </div>
                  </div>
                  <h3 className="mt-3 text-xl font-bold text-white">
                    Every login keeps its own private brief history
                  </h3>
                  <p className="mt-2 text-sm text-white/60">
                    Reload any past client analysis under your credentials—new accounts always start
                    clean with 0 queries stored.
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-[#9478FF]/15 border border-[#9478FF]/35 flex items-center justify-center text-[#B8A4FF]">
                      <History className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-white">
                        {demoAccountView === "active" ? "alex@studio.dev" : "new-user@team.io"}
                      </div>
                      <div className="text-[11px] text-white/50">
                        {demoAccountView === "active"
                          ? "Saved analyses ready to reload"
                          : "Fresh isolated workspace"}
                      </div>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-[#B8A4FF] tabular-nums">
                    {demoAccountView === "active" ? "3 queries" : "0 queries"}
                  </span>
                </div>
              </motion.div>

              {/* Wide Tile 4: One-Click Client Question Export */}
              <motion.div
                onMouseMove={handleSpotlightMove}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
                className="bento-spotlight lg:col-span-7 rounded-2xl border border-white/10 bg-[#111113]/85 backdrop-blur-md p-6 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
                    04 / Ready-to-Send Clarifications
                  </span>
                  <h3 className="mt-3 text-xl font-bold text-white">
                    Editable scope brief, deliverables checklist, and prioritized questions
                  </h3>
                  <p className="mt-2 text-sm text-white/60 max-w-[58ch]">
                    Refine wording directly inside the workspace and copy prioritized follow-ups for
                    email, WhatsApp, or Slack in one click.
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-black p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 text-xs">
                    <div className="inline-flex items-center gap-1.5 text-[#B8A4FF] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>High Priority · Timeline &amp; Stack</span>
                    </div>
                    <p className="text-white/75">
                      &ldquo;Could you confirm your target launch date, preferred payment gateway,
                      and 2–3 style references?&rdquo;
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDemoCopy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/15 bg-brand-gray hover:border-[#9478FF] hover:text-[#B8A4FF] text-xs font-semibold text-white transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                  >
                    {copiedQuestion ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#B8A4FF]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Question</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* 6-DIMENSION SCOPE AUDIT SECTION (Interactive Ledger) */}
        <section
          id="audit"
          className="relative z-10 border-t border-white/10 bg-transparent py-20 sm:py-28"
        >
          <div
            aria-hidden="true"
            className="hidden lg:block absolute inset-y-0 left-[25%] w-px bg-white/[0.06] pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="hidden lg:block absolute inset-y-0 left-[50%] w-px bg-white/[0.06] pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="hidden lg:block absolute inset-y-0 left-[75%] w-px bg-white/[0.06] pointer-events-none"
          />

          <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12"
            >
              <div className="max-w-xl">
                <span className="font-jakarta text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8A4FF]">
                  Six-Dimension Audit Coverage
                </span>
                <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold tracking-tight text-white uppercase">
                  Six checkpoints every brief clears before code begins
                  <span className="text-[#9478FF]">.</span>
                </h2>
              </div>
              <p className="text-sm text-white/60 max-w-[44ch]">
                Select any project dimension to see how BriefReady enforces client clarity without
                assuming unstated details.
              </p>
            </motion.div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left Index: 6 Checkpoints */}
              <div className="lg:col-span-5 divide-y divide-white/10 rounded-2xl border border-white/10 bg-[#111113]/85 backdrop-blur-md overflow-hidden">
                {AUDIT_DIMENSIONS.map((dim) => {
                  const isSelected = dim.id === activeDimension.id;
                  return (
                    <button
                      key={dim.id}
                      type="button"
                      onClick={() => setActiveDimensionId(dim.id)}
                      className={`relative w-full text-left px-5 py-4 flex items-center justify-between gap-4 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#9478FF] ${
                        isSelected
                          ? "bg-brand-gray text-white"
                          : "text-white/65 hover:bg-white/[0.03] hover:text-white"
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="audit-dimension-bar"
                          transition={{ type: "spring", stiffness: 320, damping: 30 }}
                          className="absolute left-0 inset-y-2 w-[3px] rounded-r bg-[#9478FF]"
                        />
                      )}
                      <div className="flex items-center gap-4 min-w-0">
                        <span
                          className={`text-xs font-bold tracking-widest tabular-nums shrink-0 ${
                            isSelected ? "text-[#B8A4FF]" : "text-white/35"
                          }`}
                        >
                          {dim.code}
                        </span>
                        <span className="text-sm font-semibold truncate">{dim.name}</span>
                      </div>
                      <ArrowRight
                        className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                          isSelected ? "text-[#B8A4FF] translate-x-0.5" : "text-white/25"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Right Dynamic Specification Ledger */}
              <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#111113]/85 backdrop-blur-md p-6 sm:p-9 flex flex-col justify-between">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeDimension.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-white/10">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8A4FF]">
                          Dimension {activeDimension.code} of 06
                        </div>
                        <h3 className="mt-1.5 text-xl sm:text-2xl font-bold text-white">
                          {activeDimension.name}
                        </h3>
                      </div>

                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full ${
                          activeDimension.outputState === "Confirmed Quote"
                            ? "bg-[#9478FF]/20 text-[#C4B5FD]"
                            : activeDimension.outputState === "Clarification Triggered"
                              ? "bg-amber-400/15 text-amber-300"
                              : "bg-rose-400/15 text-rose-300"
                        }`}
                      >
                        {activeDimension.outputState}
                      </span>
                    </div>

                    <div className="space-y-5">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
                          Typical Client Wording
                        </div>
                        <p className="mt-1.5 rounded-xl border border-white/10 bg-black px-4 py-3 text-sm text-white/90">
                          {activeDimension.clientSignal}
                        </p>
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
                          BriefReady Guardrail
                        </div>
                        <p className="mt-1.5 text-sm leading-relaxed text-white/75 max-w-[60ch]">
                          {activeDimension.guardrailRule}
                        </p>
                      </div>

                      <div className="rounded-xl border border-[#9478FF]/35 bg-[#9478FF]/[0.07] p-4">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
                          Follow-Up Question Generated
                        </div>
                        <p className="mt-1 text-sm font-medium text-white">
                          &ldquo;{activeDimension.followUpQuestion}&rdquo;
                        </p>
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>

                <div className="mt-8 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                  <span className="text-xs text-white/50">
                    Every session saves full quote verification to your account history.
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenAuth("register")}
                    className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#B8A4FF] hover:text-white transition-colors cursor-pointer"
                  >
                    <span>Test On Your Next Client Email</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* WORKFLOW STEPS + MINIMALIST CLOSE */}
        <section
          id="workflow"
          className="relative z-10 border-t border-white/10 bg-transparent py-20 sm:py-28"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5 lg:sticky lg:top-28">
              <span className="font-jakarta text-[11px] font-bold uppercase tracking-[0.2em] text-[#B8A4FF]">
                Three-Stage Flow
              </span>
              <h2 className="mt-3 text-2xl sm:text-4xl font-extrabold tracking-tight text-white uppercase">
                From informal message to signed-off clarity
                <span className="text-[#9478FF]">.</span>
              </h2>
              <p className="mt-4 text-sm text-white/60 max-w-[46ch]">
                No bloated project boards. Sign in, audit the client request, verify every quote,
                and reply with exact questions.
              </p>
            </div>

            <div className="lg:col-span-7 divide-y divide-white/10 border-t border-b border-white/10">
              {[
                {
                  step: "01",
                  title: "Paste unfiltered client wording",
                  body: "Drop an email, chat thread summary, or WhatsApp request straight into your workspace.",
                },
                {
                  step: "02",
                  title: "Inspect quote links and scope gaps",
                  body: "See Confirmed facts linked to verbatim quotes, Unclear phrases explained clearly, and Missing items flagged early.",
                },
                {
                  step: "03",
                  title: "Edit brief & send follow-up questions",
                  body: "Finalize the draft brief, adjust deliverables, copy prioritized questions, and keep every query saved in your account history.",
                },
              ].map((item) => (
                <div key={item.step} className="py-7 flex items-start gap-6">
                  <span className="text-xs font-bold text-[#9478FF] tracking-widest pt-1 tabular-nums shrink-0">
                    {item.step}
                  </span>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-white">{item.title}</h3>
                    <p className="mt-1.5 text-sm text-white/60 max-w-[56ch]">{item.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Minimalist Statement Footer */}
        <footer className="relative z-10 border-t border-white/10 bg-black/75 backdrop-blur-md py-14 sm:py-16">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="text-lg font-extrabold uppercase tracking-tight text-white">
                BriefReady — Client to Developer, Verified<span className="text-[#9478FF]">.</span>
              </div>
              <p className="mt-1 text-xs text-white/45">
                Built for clear freelance estimates and predictable engineering delivery.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onOpenAuth("login")}
                className="px-5 py-2.5 rounded-full border border-white/20 hover:border-[#9478FF] hover:text-[#B8A4FF] text-xs font-semibold uppercase tracking-wider text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth("register")}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-white hover:bg-white/90 text-black text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Create Account</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
