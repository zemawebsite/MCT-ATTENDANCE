import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  BellRing,
  Calculator,
  CalendarClock,
  Check,
  Copy,
  CreditCard,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { ParticleRays } from './ParticleRays';
import { SplashReveal } from '../components/MorphingWaveHeader';
import './nightGlass.css';

const LINES = ['MCT 2030,', 'built properly.'];
const BASE = import.meta.env.BASE_URL || '/';
const STUDENT_PORTAL_URL = `${BASE}mct-as/`;

const CAPABILITIES = [
  {
    icon: MapPin,
    title: 'Geofenced Check-In',
    description:
      'Mark attendance only while the class window is ON and you are inside the lecture hall, paired with the live 6-digit class PIN from your Course Rep.',
  },
  {
    icon: ShieldCheck,
    title: 'One Device Per Student',
    description:
      'Your account stays securely bound to your own phone, with automatic hold-and-retry queueing so submissions never drop during busy check-in rushes.',
  },
  {
    icon: Calculator,
    title: '75% Eligibility Score & PDF',
    description:
      'Calculate your exact attendance percentage inside History → Score, see how many classes you need, and export a Course Rep-signed eligibility PDF.',
  },
  {
    icon: CreditCard,
    title: 'Payments & Receipt Uploads',
    description:
      'See required textbooks and class dues with exact amounts, upload payment receipts directly, and track approval status from one place.',
  },
  {
    icon: CalendarClock,
    title: 'Midnight Daily Course Reset',
    description:
      'Previous days’ active lectures clear cleanly at 12:00 AM so your dashboard always stays focused on today, while full History remains saved.',
  },
  {
    icon: BellRing,
    title: 'Alerts & Lock-Screen Push',
    description:
      'Keep an unread count inside History → Alerts and receive push notifications whenever a new course, lecture, or payment item is posted.',
  },
];

const ONBOARDING_STEPS = [
  {
    step: '01',
    title: 'Verify Your Reg Number',
    description:
      'Complete the quick step-by-step signup using your official registration number (e.g. 2025030221234), email address, and 5-minute verification code.',
  },
  {
    step: '02',
    title: 'Accept Policy & Bind Phone',
    description:
      'Review the Student Portal instructions and bind your personal device once — registering your phone cleanly with your Course Rep.',
  },
  {
    step: '03',
    title: 'Check In & Track Everything',
    description:
      'Enter the 6-digit class PIN inside the hall, monitor your 75% exam eligibility score, upload receipts, and stay updated with live alerts.',
  },
];

const POLICY_RULES = [
  {
    num: '1',
    icon: Smartphone,
    title: 'Strict 1-Device-to-1-Account Binding',
    description:
      'Once verified, your MCT AS account is permanently bound to your personal device and registered with your Course Rep.',
  },
  {
    num: '2',
    icon: ShieldAlert,
    title: 'Zero Proxy Attendance (6-Hour Lockout)',
    description:
      'Do not sign into another student’s account on your phone — even in Incognito or Private mode. Any second-account attempt immediately rejects login, logs out all sessions on that device, and locks the bound account for 6 hours.',
  },
  {
    num: '3',
    icon: MapPin,
    title: 'Geofenced & Active Class Window',
    description:
      'Attendance check-in is only valid while your Course Rep has turned the class window ON and you are physically inside the lecture hall.',
  },
  {
    num: '4',
    icon: ShieldCheck,
    title: 'Lost or Damaged Phone',
    description:
      'Changed phones or lost access to your bound device? Contact your Course Rep directly for an Emergency Device Reset.',
  },
];

function NightSpinner() {
  return (
    <svg className="mct-ng-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" strokeDasharray="40 100" strokeLinecap="round" />
    </svg>
  );
}

function NightCheck() {
  return (
    <svg
      className="mct-ng-check"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function NightWideButton({
  label,
  busyLabel = 'Loading',
  doneLabel = 'Ready',
  size = 'md',
  reduced = false,
  onAction,
}: {
  label: string;
  busyLabel?: string;
  doneLabel?: string;
  size?: 'sm' | 'md';
  reduced?: boolean;
  onAction: () => void;
}) {
  const [phase, setPhase] = useState<'idle' | 'busy' | 'done'>('idle');
  const timers = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timers.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleClick = () => {
    if (phase !== 'idle') return;
    if (reduced) {
      onAction();
      return;
    }
    setPhase('busy');
    const t1 = window.setTimeout(() => {
      setPhase('done');
      const t2 = window.setTimeout(() => {
        onAction();
        const t3 = window.setTimeout(() => setPhase('idle'), 500);
        timers.current.push(t3);
      }, 220);
      timers.current.push(t2);
    }, 320);
    timers.current.push(t1);
  };

  return (
    <button
      type="button"
      aria-busy={phase === 'busy'}
      onClick={handleClick}
      className={`mct-night mct-night-wide mct-night-jade ${size === 'sm' ? 'sm' : ''}`}
    >
      {phase === 'busy' && <NightSpinner />}
      {phase === 'done' && <NightCheck />}
      <span>{phase === 'busy' ? busyLabel : phase === 'done' ? doneLabel : label}</span>
      {phase === 'idle' && (
        <svg
          className="mct-arr"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      )}
    </button>
  );
}

function NightRoundButton({
  ariaLabel,
  direction = 'diag',
  small = false,
  reduced = false,
  onAction,
}: {
  ariaLabel: string;
  direction?: 'diag' | 'down' | 'to-top';
  small?: boolean;
  reduced?: boolean;
  onAction: () => void;
}) {
  const [flying, setFlying] = useState(false);

  const handleClick = () => {
    if (reduced) {
      onAction();
      return;
    }
    setFlying(false);
    window.requestAnimationFrame(() => {
      setFlying(true);
      window.setTimeout(() => onAction(), 190);
      window.setTimeout(() => setFlying(false), 620);
    });
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      title={ariaLabel}
      onClick={handleClick}
      className={`mct-night mct-night-round mct-night-jade ${small ? 'sm' : ''} ${direction} ${
        flying
          ? direction === 'diag'
            ? 'fly-diag'
            : direction === 'to-top'
            ? 'fly-up'
            : 'fly-down'
          : ''
      }`}
    >
      <span className="mct-clip">
        {direction === 'down' ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M6 13l6 6 6-6" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M7 17L17 7M9 7h8v8" />
          </svg>
        )}
      </span>
    </button>
  );
}

function TiltCard({
  children,
  className = '',
  disabled = false,
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handleMove = (e: MouseEvent<HTMLDivElement>) => {
    if (disabled || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - y) * 7,
      ry: (x - 0.5) * 8,
      gx: x * 100,
      gy: y * 100,
      active: true,
    });
  };

  const reset = () => setTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));

  return (
    <div style={{ perspective: disabled ? undefined : '1100px' }} className="h-full">
      <div
        ref={ref}
        onMouseMove={handleMove}
        onMouseLeave={reset}
        className={`relative h-full overflow-hidden transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${className}`}
        style={
          disabled
            ? undefined
            : {
                transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(0)`,
                transformStyle: 'preserve-3d',
              }
        }
      >
        {!disabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: tilt.active ? 1 : 0,
              background: `radial-gradient(360px circle at ${tilt.gx}% ${tilt.gy}%, rgba(13, 148, 104, 0.13), transparent 68%)`,
            }}
          />
        )}
        <div className="relative h-full">{children}</div>
      </div>
    </div>
  );
}

export function LandingPage() {
  const heroRef = useRef<HTMLElement>(null);
  const reduced = Boolean(useReducedMotion());
  const [ready, setReady] = useState(reduced);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!ready && !reduced) {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
    document.body.style.overflow = '';
    return undefined;
  }, [ready, reduced]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.94]);
  const opacity = useTransform(scrollYProgress, [0, 1], [1, 0.25]);

  const scrollTo = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

  const openStudentPortal = () => {
    window.location.href = STUDENT_PORTAL_URL;
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

  const handleCopyLink = async () => {
    const link = `${window.location.origin}${STUDENT_PORTAL_URL}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt('Copy student portal link:', link);
    }
  };

  return (
    <div
      className="min-h-screen w-full overflow-x-clip bg-black text-white antialiased"
      style={{ fontFamily: '"Geist", ui-sans-serif, system-ui, -apple-system, sans-serif' }}
    >
      {!ready && !reduced && (
        <SplashReveal portal="student" onFinished={() => setReady(true)} />
      )}

      {/* STICKY CORNER HERO */}
      <section
        ref={heroRef}
        className="sticky top-0 flex h-[100svh] min-h-[600px] max-h-[1080px] flex-col justify-between overflow-hidden bg-black text-white"
      >
        <div className="absolute inset-0">
          <ParticleRays
            color="#10b981"
            particleColor="#34d399"
            intensity={1.0}
            spread={isMobile ? 1.25 : 1.15}
            length={1.08}
            rayCount={isMobile ? 9 : 12}
            particleCount={isMobile ? 5500 : 12000}
            sparkle={0.78}
            rippleStrength={0.6}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 70% 55% at 50% 0%, rgba(16,185,129,0.12), transparent 65%), linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.18) 38%, rgba(0,0,0,0.35) 100%)',
            }}
          />
        </div>

        {/* NAV */}
        <header className="relative z-30 flex h-[76px] items-center justify-between px-5 sm:px-9 md:h-[84px] md:px-14">
          <a
            href={BASE}
            className="flex items-center gap-2.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#34d399] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
          >
            <svg viewBox="0 0 32 32" fill="none" className="size-7 shrink-0" aria-hidden="true">
              <circle cx="16" cy="16" r="13" stroke="#10b981" strokeWidth="2.4" />
              <path
                d="M10.5 16.5L14.2 20.2L21.8 12.2"
                stroke="#34d399"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-[15px] font-medium tracking-[-0.02em] text-white">
              MCT <span className="text-[#34d399]">2030</span>
            </span>
          </a>

          <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
            {[
              { label: 'Features', id: 'features' },
              { label: 'How It Works', id: 'guide' },
              { label: 'Policy', id: 'policy' },
              { label: 'Portal', id: 'portal' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollTo(item.id)}
                className="rounded-full py-2 text-[14px] text-white/65 transition-colors hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <NightWideButton
            label="Get Started"
            busyLabel="Opening"
            doneLabel="Ready"
            size="sm"
            reduced={reduced}
            onAction={openStudentPortal}
          />
        </header>

        {/* BOTTOM CORNER HEADLINE + COPY + NIGHT GLASS BUTTONS */}
        <motion.div
          className="relative z-20 flex origin-bottom-left flex-col items-start justify-between gap-8 px-5 pb-8 sm:px-9 sm:pb-11 lg:flex-row lg:items-end lg:px-14 lg:pb-14"
          style={reduced ? undefined : { scale, opacity }}
        >
          <h1
            className="font-medium tracking-[-0.045em] leading-[0.95] text-white lg:-ml-1.5"
            style={{ fontSize: 'clamp(3rem, 9.6vw, 8.5rem)' }}
            aria-label={LINES.join(' ')}
          >
            {LINES.map((line, i) => (
              <span key={line} aria-hidden="true" className="-mb-[0.1em] block overflow-hidden pb-[0.14em]">
                <motion.span
                  className="block"
                  initial={reduced ? false : { y: '115%' }}
                  animate={reduced || ready ? { y: 0 } : { y: '115%' }}
                  transition={{
                    duration: 1.15,
                    delay: reduced ? 0 : 0.08 + i * 0.12,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  {line}
                </motion.span>
              </span>
            ))}
          </h1>

          <div className="flex w-full items-end justify-between gap-5 lg:grid lg:w-[270px] lg:justify-items-end lg:gap-7 lg:pb-4">
            <motion.p
              initial={reduced ? false : { opacity: 0, y: 18 }}
              animate={reduced || ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
              transition={{ duration: 0.85, delay: reduced ? 0 : 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-[230px] text-[14px] leading-[1.55] text-white/65 sm:text-[15px] lg:text-right"
            >
              Attendance, geofenced check-ins, dues, eligibility scores, and live alerts for MCT Class of 2030.
            </motion.p>

            <NightRoundButton
              ariaLabel="Scroll to platform overview"
              direction="down"
              reduced={reduced}
              onAction={() => scrollTo('features')}
            />
          </div>
        </motion.div>
      </section>

      {/* SLIDING ROUNDED-TOP LIGHT SHEET (SINGLE VIRIDIAN JADE FAMILY) */}
      <section
        id="features"
        className="relative z-10 rounded-t-[28px] bg-[#eef6f3] px-5 pt-12 pb-16 text-[#07241b] shadow-[0_-24px_80px_rgba(0,0,0,0.45)] sm:rounded-t-[36px] sm:px-9 sm:pt-14 md:px-14 md:pt-16 md:pb-20"
      >
        {/* WHAT THE PLATFORM DOES */}
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end"
        >
          <div className="max-w-[680px]">
            <p className="mb-3 text-[12px] font-medium uppercase tracking-[0.14em] text-[#047857]">
              What the platform does
            </p>
            <h2
              className="font-medium tracking-[-0.035em] leading-[1.06] text-[#07241b]"
              style={{ fontSize: 'clamp(1.9rem, 4vw, 3.2rem)' }}
            >
              Everything a student needs for every class and record.
            </h2>
          </div>

          <NightWideButton
            label="Student Policy"
            busyLabel="Scrolling"
            doneLabel="Below"
            reduced={reduced}
            onAction={() => scrollTo('policy')}
          />
        </motion.div>

        <div className="mt-10 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:mt-12 lg:grid-cols-3 lg:gap-4">
          {CAPABILITIES.map((cap, idx) => {
            const Icon = cap.icon;
            return (
              <motion.div
                key={cap.title}
                initial={reduced ? false : { opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.65, delay: reduced ? 0 : idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
              >
                <TiltCard
                  disabled={reduced || isMobile}
                  className="rounded-[24px] border border-[#0e3e30]/10 bg-white p-6 shadow-[0_8px_32px_rgba(6,78,59,0.05)] sm:rounded-[26px] sm:p-7"
                >
                  <div className="flex h-full min-h-[230px] flex-col justify-between gap-8 sm:min-h-[255px]">
                    <span
                      aria-hidden="true"
                      className="grid size-13 place-items-center rounded-[16px] bg-[#0d9468]/12 text-[#047857] sm:size-14 sm:rounded-[18px]"
                    >
                      <Icon className="size-6" />
                    </span>
                    <div>
                      <h3 className="text-[19px] font-medium tracking-[-0.025em] text-[#07241b] sm:text-[20px]">
                        {cap.title}
                      </h3>
                      <p className="mt-2.5 text-[14px] leading-[1.6] text-[#07241b]/65 sm:text-[15px]">
                        {cap.description}
                      </p>
                    </div>
                  </div>
                </TiltCard>
              </motion.div>
            );
          })}
        </div>

        {/* HOW IT WORKS (3 STEPS) */}
        <div id="guide" className="mt-16 border-t border-[#0e3e30]/12 pt-14 md:mt-20 md:pt-16">
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-[640px]"
          >
            <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.14em] text-[#047857]">
              How It Works
            </p>
            <h2
              className="font-medium tracking-[-0.035em] leading-[1.08] text-[#07241b]"
              style={{ fontSize: 'clamp(1.7rem, 3.3vw, 2.6rem)' }}
            >
              Ready for your first check-in in three steps.
            </h2>
          </motion.div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            {ONBOARDING_STEPS.map((item, idx) => (
              <motion.div
                key={item.step}
                initial={reduced ? false : { opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.65, delay: reduced ? 0 : idx * 0.08, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="flex h-full flex-col justify-between gap-6 rounded-[24px] border border-[#0e3e30]/10 bg-[#e3eee9]/65 p-6 sm:rounded-[26px] sm:p-7">
                  <span className="font-mono text-[13px] font-semibold tracking-[0.08em] text-[#047857]">
                    STEP {item.step}
                  </span>
                  <div>
                    <h3 className="text-[19px] font-medium tracking-[-0.025em] text-[#07241b]">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-[14px] leading-[1.6] text-[#07241b]/68">
                      {item.description}
                    </p>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        {/* STUDENT PORTAL INSTRUCTIONS & ANTI-PROXY POLICY */}
        <div id="policy" className="mt-16 border-t border-[#0e3e30]/12 pt-14 md:mt-20 md:pt-16">
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-[680px]"
          >
            <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.14em] text-[#047857]">
              Portal Guidelines
            </p>
            <h2
              className="font-medium tracking-[-0.035em] leading-[1.08] text-[#07241b]"
              style={{ fontSize: 'clamp(1.7rem, 3.3vw, 2.6rem)' }}
            >
              Student instructions & anti-proxy policy.
            </h2>
            <p className="mt-3 text-[15px] leading-[1.6] text-[#07241b]/65">
              Please review these rules before signing up on MCT AS to keep your account and attendance protected.
            </p>
          </motion.div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
            {POLICY_RULES.map((rule, idx) => {
              const Icon = rule.icon;
              return (
                <motion.div
                  key={rule.num}
                  initial={reduced ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.6, delay: reduced ? 0 : idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
                >
                  <div className="flex h-full items-start gap-4 rounded-[24px] border border-[#0e3e30]/10 bg-white p-6 shadow-[0_6px_24px_rgba(6,78,59,0.04)]">
                    <span
                      aria-hidden="true"
                      className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-[#0d9468]/12 text-[#047857]"
                    >
                      <Icon className="size-5" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[12px] font-semibold text-[#047857]">
                          0{rule.num}.
                        </span>
                        <h3 className="text-[17px] font-medium tracking-[-0.02em] text-[#07241b]">
                          {rule.title}
                        </h3>
                      </div>
                      <p className="mt-2 text-[14px] leading-[1.6] text-[#07241b]/65">
                        {rule.description}
                      </p>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>

        {/* STUDENT PORTAL FLAGSHIP LAUNCH CARD (NO CR / ADMIN LINKS) */}
        <div id="portal" className="mt-16 border-t border-[#0e3e30]/12 pt-14 md:mt-20 md:pt-16">
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 26 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          >
            <TiltCard
              disabled={reduced || isMobile}
              className="rounded-[28px] border border-[#047857]/20 bg-white p-7 shadow-[0_18px_56px_rgba(6,78,59,0.09)] sm:rounded-[32px] sm:p-10 md:p-12"
            >
              <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
                <div className="max-w-[560px]">
                  <div className="flex items-center gap-3.5">
                    <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-[#0d9468]/12" aria-hidden="true">
                      <svg viewBox="0 0 32 32" fill="none" className="size-7">
                        <circle cx="16" cy="16" r="13" stroke="#047857" strokeWidth="2.4" />
                        <path
                          d="M10.5 16.5L14.2 20.2L21.8 12.2"
                          stroke="#047857"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span className="rounded-full bg-[#0d9468]/12 px-3.5 py-1 text-[11px] font-semibold tracking-[0.06em] text-[#064e3b]">
                      MCT AS • STUDENT PORTAL
                    </span>
                  </div>

                  <h2
                    className="mt-6 font-medium tracking-[-0.035em] leading-[1.06] text-[#07241b]"
                    style={{ fontSize: 'clamp(1.9rem, 3.8vw, 2.9rem)' }}
                  >
                    Ready for your next class?
                  </h2>
                  <p className="mt-3 text-[15px] leading-[1.6] text-[#07241b]/65">
                    Sign up with your registration number, install the app when prompted, and check in from inside your lecture hall in seconds.
                  </p>

                  <div className="mt-5 flex flex-wrap gap-2">
                    {['5-min email verification', '24-hour login session', '75% eligibility PDF'].map((chip) => (
                      <span
                        key={chip}
                        className="rounded-full border border-[#0e3e30]/12 bg-[#eef6f3] px-3 py-1 text-[12px] font-medium text-[#064e3b]"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center lg:flex-col lg:items-end">
                  <div className="flex items-center gap-3">
                    <NightRoundButton
                      ariaLabel="Back to top"
                      direction="to-top"
                      reduced={reduced}
                      onAction={scrollToTop}
                    />
                    <NightWideButton
                      label="Open Student Portal"
                      busyLabel="Loading"
                      doneLabel="Ready"
                      reduced={reduced}
                      onAction={openStudentPortal}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex h-[40px] items-center gap-2 rounded-full border border-[#0e3e30]/15 bg-[#eef6f3] px-4 text-[13px] font-medium text-[#064e3b] transition-colors hover:bg-[#e3eee9] outline-none focus-visible:ring-2 focus-visible:ring-[#047857]"
                  >
                    {copied ? <Check className="size-4 text-[#047857]" /> : <Copy className="size-4" />}
                    <span>{copied ? 'Student link copied!' : 'Copy student link'}</span>
                  </button>
                </div>
              </div>
            </TiltCard>
          </motion.div>
        </div>

        {/* MINIMAL FOOTER */}
        <footer className="mt-16 flex flex-col items-start justify-between gap-3 border-t border-[#0e3e30]/12 pt-8 text-[13px] text-[#07241b]/60 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span className="font-medium text-[#07241b]">MCT Class of 2030</span>
            <span>•</span>
            <span>Department of Mechatronics Engineering</span>
          </div>
          <span>© 2027 MCT</span>
        </footer>
      </section>
    </div>
  );
}
