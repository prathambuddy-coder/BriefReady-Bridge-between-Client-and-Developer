import { useState, type ReactNode } from "react";
import { motion, MotionConfig } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  LogIn,
  UserPlus,
} from "lucide-react";
import { loginAccount, registerAccount, setAuthToken } from "../api/client";
import CrystalizedBall from "./CrystalizedBall";
import type { AccountRole, UserPublic } from "../types/api";

interface AuthPageProps {
  onAuthenticated: (user: UserPublic) => void;
  initialMode?: "login" | "register";
  onBack?: () => void;
}

type AuthMode = "login" | "register";

const AUTH_VIDEO_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260506_081238_406ed0e3-5d83-436e-a512-0bbff7ec5b95.mp4";

const heroContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.15,
      delayChildren: 0.2,
    },
  },
};

const heroChildVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5 },
  },
};

export default function AuthPage({
  onAuthenticated,
  initialMode = "login",
  onBack,
}: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);

  // Registration & login state
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [role, setRole] = useState<AccountRole>("Freelancer");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    if (nextMode === "register") {
      setSuccessMsg(null);
    }
    setPassword("");
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const combinedName = `${firstName.trim()} ${lastName.trim()}`.trim();
    if (combinedName.length < 2) {
      setErrorMsg("Please enter your first and last name (at least 2 characters).");
      return;
    }
    if (password.length < 8) {
      setErrorMsg("Password requires at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerAccount({
        full_name: combinedName,
        email: email.trim(),
        password,
        role,
      });
      setMode("login");
      setEmail(res.user.email);
      setPassword("");
      setSuccessMsg(
        `Account created for ${res.user.full_name}. Sign in below to open BriefReady.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg("Please enter both your email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const auth = await loginAccount({
        email: email.trim(),
        password,
      });
      setAuthToken(auth.access_token);
      onAuthenticated(auth.user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="flex min-h-screen w-full bg-black text-white selection:bg-white/30 p-2 transition-[padding,background-color] duration-500 lg:h-screen lg:overflow-hidden lg:p-4">
        {/* Left Column — Hero, Background Video & CrystalizedBall */}
        <section className="hidden lg:flex w-[52%] relative flex-col items-center justify-center px-12 rounded-3xl overflow-hidden shadow-2xl h-full">
          <video
            autoPlay
            muted
            loop
            playsInline
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover"
          >
            <source src={AUTH_VIDEO_URL} type="video/mp4" />
          </video>

          {/* Interactive CrystalizedBall behind foreground text */}
          <div aria-hidden="true" className="absolute inset-0 z-[1] pointer-events-none">
            <CrystalizedBall
              preset="nebula"
              color="#9478FF"
              size={0.78}
              crackle={0.85}
              fill={0.45}
              glow={0.95}
              interactive
              hoverStrength={0.75}
            />
          </div>

          <motion.div
            variants={heroContainerVariants}
            initial="hidden"
            animate="visible"
            className="relative z-10 w-full max-w-xs space-y-8"
          >
            {/* Brand Logo */}
            <motion.div variants={heroChildVariants} className="flex items-center gap-2.5">
              <Circle className="w-5 h-5 fill-white text-white" />
              <span className="text-xl font-semibold tracking-tight text-white">BriefReady</span>
            </motion.div>

            {/* Heading + BriefReady Description */}
            <motion.div variants={heroChildVariants} className="space-y-2.5">
              <h1 className="text-4xl font-medium tracking-tight text-white whitespace-nowrap">
                Join BriefReady
              </h1>
              <p className="text-white/60 text-sm leading-relaxed">
                The bridge between client and developer. Create your account and sign in to audit
                client briefs with clear evidence.
              </p>
            </motion.div>

            {/* Step Progress List */}
            <motion.div variants={heroChildVariants} className="space-y-3">
              <StepItem
                number={1}
                text="Create your BriefReady account"
                active={mode === "register"}
                onClick={() => switchMode("register")}
              />
              <StepItem
                number={2}
                text="Sign in to your workspace"
                active={mode === "login"}
                onClick={() => switchMode("login")}
              />
            </motion.div>
          </motion.div>
        </section>

        {/* Right Column — Login / Create Account Form */}
        <section className="flex-1 flex flex-col items-center justify-center py-10 lg:py-6 px-4 sm:px-12 lg:px-16 xl:px-24 overflow-y-auto lg:overflow-hidden relative">
          {onBack && (
            <div className="w-full max-w-xl mb-6">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-white/50 hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to BriefReady</span>
              </button>
            </div>
          )}

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="w-full max-w-xl space-y-7 lg:space-y-5 sm:space-y-8"
          >
            {/* Header */}
            <div className="space-y-1.5">
              <h2 className="text-3xl font-medium tracking-tight text-white">
                {mode === "register" ? "Create New Profile" : "Sign In to Workspace"}
              </h2>
              <p className="text-white/40 text-sm">
                {mode === "register"
                  ? "Input your basic details to set up your BriefReady space."
                  : "Enter your registered credentials to open your briefs and query history."}
              </p>
            </div>

            {/* Mode Switcher Row */}
            <div className="grid grid-cols-2 gap-4">
              <ActionButton
                icon={<LogIn className="w-4 h-4" />}
                label="Sign In"
                active={mode === "login"}
                onClick={() => switchMode("login")}
              />
              <ActionButton
                icon={<UserPlus className="w-4 h-4" />}
                label="Create Account"
                active={mode === "register"}
                onClick={() => switchMode("register")}
              />
            </div>

            {/* Divider */}
            <div className="relative flex items-center justify-center">
              <div className="w-full border-t border-white/10" />
              <span className="bg-black px-4 text-xs font-medium text-white/40 uppercase tracking-widest absolute">
                Or
              </span>
            </div>

            {/* Feedback Messages */}
            {successMsg && (
              <div className="p-3 rounded-xl bg-white/10 border border-white/20 text-xs text-white flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#B8A4FF] shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>{errorMsg}</p>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => switchMode("register")}
                      className="text-white font-semibold underline cursor-pointer"
                    >
                      New user? Create an account
                    </button>
                  )}
                </div>
              </div>
            )}

            {mode === "register" ? (
              <form onSubmit={(e) => void handleRegister(e)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <InputGroup
                    id="reg-first-name"
                    label="First Name"
                    placeholder="Pratham"
                    type="text"
                    value={firstName}
                    onChange={setFirstName}
                    required
                    autoComplete="given-name"
                  />
                  <InputGroup
                    id="reg-last-name"
                    label="Last Name"
                    placeholder="Wankhade"
                    type="text"
                    value={lastName}
                    onChange={setLastName}
                    autoComplete="family-name"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-role" className="block text-sm font-medium text-white">
                    Workspace Role
                  </label>
                  <select
                    id="reg-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as AccountRole)}
                    className="w-full bg-brand-gray border-none rounded-xl h-11 px-4 text-sm text-white focus:outline-none focus:ring-2 focus:ring-white/20 cursor-pointer"
                  >
                    <option value="Freelancer" className="bg-[#1A1A1A] text-white">
                      Freelancer
                    </option>
                    <option value="Small Team / Agency" className="bg-[#1A1A1A] text-white">
                      Small Team / Agency
                    </option>
                    <option value="Project Coordinator" className="bg-[#1A1A1A] text-white">
                      Project Coordinator
                    </option>
                  </select>
                </div>

                <InputGroup
                  id="reg-email"
                  label="Email"
                  placeholder="you@example.com"
                  type="email"
                  value={email}
                  onChange={setEmail}
                  required
                  autoComplete="email"
                />

                <div className="space-y-1.5">
                  <label htmlFor="reg-password" className="block text-sm font-medium text-white">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a password"
                      className="w-full bg-brand-gray border-none rounded-xl h-11 px-4 pr-11 text-sm text-white placeholder:text-white/20 focus:outline-none focus:ring-2 focus:ring-white/20"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-white/40">Requires at least 8 symbols.</p>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-14 bg-white text-black font-semibold rounded-xl hover:bg-white/90 active:scale-[0.98] disabled:opacity-55 transition-[transform,background-color] duration-150 mt-4 cursor-pointer"
                >
                  {submitting ? "Creating Account..." : "Create Account"}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
                <InputGroup
                  id="login-email"
                  label="Email"
                  placeholder="you@example.com"
                  type="email"
                  value={email}
                  onChange={setEmail}
                  required
                  autoComplete="email"
                />

                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="block text-sm font-medium text-white">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full bg-brand-gray border-none rounded-xl h-11 px-4 pr-11 text-sm text-white placeholder:text-white/20 focus:outline-none focus:ring-2 focus:ring-white/20"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-14 bg-white text-black font-semibold rounded-xl hover:bg-white/90 active:scale-[0.98] disabled:opacity-55 transition-[transform,background-color] duration-150 mt-4 cursor-pointer"
                >
                  {submitting ? "Signing In..." : "Sign In"}
                </button>
              </form>
            )}

            {/* Footer Link */}
            <p className="text-center text-sm text-white/40">
              {mode === "register" ? (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="text-white font-medium hover:underline cursor-pointer"
                  >
                    Log in
                  </button>
                </>
              ) : (
                <>
                  New to BriefReady?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("register")}
                    className="text-white font-medium hover:underline cursor-pointer"
                  >
                    Create Account
                  </button>
                </>
              )}
            </p>
          </motion.div>
        </section>
      </main>
    </MotionConfig>
  );
}

interface StepItemProps {
  number: number;
  text: string;
  active?: boolean;
  onClick?: () => void;
}

function StepItem({ number, text, active = false, onClick }: StepItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-left transition-colors duration-150 ${active
        ? "bg-white text-black border border-white"
        : "bg-brand-gray text-white border-none"
        } ${onClick ? "cursor-pointer" : "cursor-default"}`}
    >
      <span
        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${active ? "bg-black text-white" : "bg-white/10 text-white/40"
          }`}
      >
        {number}
      </span>
      <span className="text-sm font-medium">{text}</span>
    </button>
  );
}

interface ActionButtonProps {
  icon: ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
}

function ActionButton({ icon, label, active = false, onClick }: ActionButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-11 px-4 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer ${active
        ? "bg-brand-gray border-white/30 text-white"
        : "bg-black border-white/10 text-white/65 hover:bg-white/5 hover:text-white"
        }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

interface InputGroupProps {
  id: string;
  label: string;
  placeholder: string;
  type: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  autoComplete?: string;
}

function InputGroup({
  id,
  label,
  placeholder,
  type,
  value,
  onChange,
  required = false,
  autoComplete,
}: InputGroupProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-white">
        {label}
      </label>
      <input
        id={id}
        type={type}
        required={required}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-brand-gray border-none rounded-xl h-11 px-4 text-sm text-white placeholder:text-white/20 focus:outline-none focus:ring-2 focus:ring-white/20"
      />
    </div>
  );
}
