import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  BellRing,
  CalendarClock,
  Check,
  Copy,
  FileText,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ParticleRays } from './ParticleRays';
import './nightGlass.css';

const LINES = ['MCT 2030,', 'built properly.'];
const BASE = import.meta.env.BASE_URL || '/';

const CAPABILITIES = [
  {
    icon: MapPin,
    accent: '#047857',
    soft: 'rgba(13, 148, 104, 0.12)',
    title: 'Geofenced Check-In',
    description:
      'Set exact hall coordinates and adjustable coverage zones (10m–100km) with live 6-digit class PINs and automatic indoor drift handling.',
  },
  {
    icon: ShieldCheck,
    accent: '#0369a1',
    soft: 'rgba(2, 132, 199, 0.12)',
    title: 'Anti-Proxy Device Lock',
    description:
      'One verified device per student with instant verification logs and automatic hold-and-retry queueing during peak check-in bursts.',
  },
  {
    icon: FileText,
    accent: '#b45309',
    soft: 'rgba(217, 119, 6, 0.12)',
    title: 'Scores, Payments & PDF',
    description:
      'Real-time attendance analytics, class dues and textbook receipt verification, and clean PDF exports stamped with the Course Rep signature.',
  },
  {
    icon: CalendarClock,
    accent: '#047857',
    soft: 'rgba(13, 148, 104, 0.12)',
    title: 'Auto-Archive & Reset',
    description:
      'Completed lectures move cleanly to Past Courses after 15 hours while student views reset fresh at midnight every day.',
  },
  {
    icon: BellRing,
    accent: '#0369a1',
    soft: 'rgba(2, 132, 199, 0.12)',
    title: 'Persistent Alerts & Push',
    description:
      'Unread notification center and lock-screen push alerts whenever a new course, lecture, payment item, or student check-in arrives.',
  },
  {
    icon: Users,
    accent: '#b45309',
    soft: 'rgba(217, 119, 6, 0.12)',
    title: 'Live Presence & Recovery',
    description:
      'See live online student counts, run manual overrides for students without phones, restore deleted records from Trash, and download backups.',
  },
];

const PORTALS = [
  {
    id: 'student',
    tag: 'MCT AS',
    title: 'Student Portal',
    description:
      'Check in with live GPS & class PIN, track your attendance score, view alerts, and submit payment receipts.',
    href: `${BASE}mct-as/`,
    icon: `${BASE}icon-student-192.png?v=4`,
    deep: '#064e3b',
    soft: 'rgba(13, 148, 104, 0.11)',
    border: 'rgba(13, 148, 104, 0.22)',
    glassClass: 'mct-night-jade',
    cta: 'Open Portal',
  },
  {
    id: 'cr',
    tag: 'MCT CR',
    title: 'Course Rep Console',
    description:
      'Schedule lectures, tune live hall geofences, approve payments, manage whitelist accounts, and export signed PDFs.',
    href: `${BASE}mct-cr/`,
    icon: `${BASE}icon-mct-cr-192.png?v=4`,
    deep: '#0c4a6e',
    soft: 'rgba(2, 132, 199, 0.11)',
    border: 'rgba(2, 132, 199, 0.22)',
    glassClass: 'mct-night-cobalt',
    cta: 'Open Console',
  },
  {
    id: 'admin',
    tag: 'MCT AD',
    title: 'Admin Console',
    description:
      'Manage sub-admins, system lockdown messages, full backups, audit logs, accounts, and trash recovery.',
    href: `${BASE}mct-ad/`,
    icon: `${BASE}icon-mct-ad-192.png?v=4`,
    deep: '#78350f',
    soft: 'rgba(217, 119, 6, 0.12)',
    border: 'rgba(217, 119, 6, 0.24)',
    glassClass: 'mct-night-amber',
    cta: 'Open Admin',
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
  glassClass = 'mct-night-jade',
  size = 'md',
  reduced = false,
  onAction,
}: {
  label: string;
  busyLabel?: string;
  doneLabel?: string;
  glassClass?: string;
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
    }, 340);
    timers.current.push(t1);
  };

  return (
    <button
      type="button"
      aria-busy={phase === 'busy'}
      onClick={handleClick}
      className={`mct-night mct-night-wide ${size === 'sm' ? 'sm' : ''} ${glassClass}`}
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
  glassClass = 'mct-night-jade',
  small = false,
  reduced = false,
  onAction,
}: {
  ariaLabel: string;
  direction?: 'diag' | 'down';
  glassClass?: string;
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
      onClick={handleClick}
      className={`mct-night mct-night-round ${small ? 'sm' : ''} ${direction} ${glassClass} ${
        flying ? (direction === 'diag' ? 'fly-diag' : 'fly-down') : ''
      }`}
    >
      <span className="mct-clip">
        {direction === 'diag' ? (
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
        ) : (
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
        )}
      </span>
    </button>
  );
}

function TiltCard({
  children,
  className = '',
  disabled = false,
  glowColor = 'rgba(13, 148, 104, 0.12)',
  borderColor,
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  glowColor?: string;
  borderColor?: string;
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
        style={{
          borderColor,
          ...(disabled
            ? {}
            : {
                transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(0)`,
                transformStyle: 'preserve-3d',
              }),
        }}
      >
        {!disabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: tilt.active ? 1 : 0,
              background: `radial-gradient(360px circle at ${tilt.gx}% ${tilt.gy}%, ${glowColor}, transparent 68%)`,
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
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [copied, setCopied] = useState(false);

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

  const navigate = (href: string) => {
    window.location.href = href;
  };

  const handleCopyLink = async () => {
    const link = `${window.location.origin}${BASE}mct-as/`;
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
            className="flex items-center gap-3 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#34d399] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
          >
            <img
              src={`${BASE}icon-student-192.png?v=4`}
              alt="MCT"
              className="size-8 rounded-[10px] shadow-[0_0_24px_rgba(16,185,129,0.45)] sm:size-9 sm:rounded-[11px]"
            />
            <span className="text-[15px] font-medium tracking-[-0.02em] text-white">
              MCT <span className="text-[#34d399]">2030</span>
            </span>
          </a>

          <nav aria-label="Main" className="hidden items-center gap-8 md:flex">
            {[
              { label: 'Overview', id: 'overview' },
              { label: 'Features', id: 'features' },
              { label: 'Portals', id: 'portals' },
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
            glassClass="mct-night-jade"
            reduced={reduced}
            onAction={() => navigate(`${BASE}mct-as/`)}
          />
        </header>

        {/* BOTTOM CORNER HEADLINE + COPY + NIGHT GLASS ROUND BUTTON */}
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
                  animate={{ y: 0 }}
                  transition={{
                    duration: 1.15,
                    delay: 0.15 + i * 0.12,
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
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.85, delay: 0.38, ease: [0.16, 1, 0.3, 1] }}
              className="max-w-[230px] text-[14px] leading-[1.55] text-white/65 sm:text-[15px] lg:text-right"
            >
              Attendance, geofenced check-ins, payments, and live alerts for Mechatronics Engineering — Class of 2030.
            </motion.p>

            <div className="flex items-center gap-3">
              <NightRoundButton
                ariaLabel="Open Student Portal"
                direction="diag"
                glassClass="mct-night-jade"
                reduced={reduced}
                onAction={() => navigate(`${BASE}mct-as/`)}
              />
              <NightRoundButton
                ariaLabel="Scroll to the next section"
                direction="down"
                glassClass="mct-night-jade"
                reduced={reduced}
                onAction={() => scrollTo('overview')}
              />
            </div>
          </div>
        </motion.div>
      </section>

      {/* SLIDING ROUNDED-TOP LIGHT SHEET */}
      <section
        id="overview"
        className="relative z-10 rounded-t-[28px] bg-[#eef6f3] px-5 pt-12 pb-16 text-[#07241b] shadow-[0_-24px_80px_rgba(0,0,0,0.45)] sm:rounded-t-[36px] sm:px-9 sm:pt-14 md:px-14 md:pt-16 md:pb-20"
      >
        {/* OVERVIEW HEADER */}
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
              One department platform. Every lecture, device, and record.
            </h2>
          </div>

          <NightWideButton
            label="See all portals"
            busyLabel="Scrolling"
            doneLabel="Below"
            glassClass="mct-night-jade"
            reduced={reduced}
            onAction={() => scrollTo('portals')}
          />
        </motion.div>

        {/* 3-COLUMN FEATURE CARDS */}
        <div id="features" className="mt-10 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:mt-12 lg:grid-cols-3 lg:gap-4">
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
                  glowColor={cap.soft}
                  className="rounded-[24px] border border-[#0e3e30]/10 bg-white p-6 shadow-[0_8px_32px_rgba(6,78,59,0.05)] sm:rounded-[26px] sm:p-7"
                >
                  <div className="flex h-full min-h-[235px] flex-col justify-between gap-8 sm:min-h-[260px]">
                    <span
                      aria-hidden="true"
                      className="grid size-13 place-items-center rounded-[16px] sm:size-14 sm:rounded-[18px]"
                      style={{ background: cap.soft, color: cap.accent }}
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

        {/* PORTALS LAUNCH SECTION WITH PAIRED NIGHT GLASS BUTTONS */}
        <div id="portals" className="mt-16 border-t border-[#0e3e30]/12 pt-14 md:mt-20 md:pt-16">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.14em] text-[#047857]">
                Access Portals
              </p>
              <h2
                className="font-medium tracking-[-0.035em] leading-[1.08] text-[#07241b]"
                style={{ fontSize: 'clamp(1.7rem, 3.3vw, 2.6rem)' }}
              >
                Choose your workspace.
              </h2>
            </div>

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex h-[42px] items-center gap-2 rounded-full border border-[#0e3e30]/15 bg-white px-4 text-[13px] font-medium text-[#064e3b] transition-colors hover:bg-[#e3eee9] outline-none focus-visible:ring-2 focus-visible:ring-[#047857]"
            >
              {copied ? <Check className="size-4 text-[#047857]" /> : <Copy className="size-4" />}
              <span>{copied ? 'Student link copied!' : 'Copy student link'}</span>
            </button>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-3">
            {PORTALS.map((portal, idx) => (
              <motion.div
                key={portal.id}
                initial={reduced ? false : { opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.65, delay: reduced ? 0 : idx * 0.08, ease: [0.16, 1, 0.3, 1] }}
                className="h-full"
              >
                <TiltCard
                  disabled={reduced || isMobile}
                  glowColor={portal.soft}
                  borderColor={portal.border}
                  className="rounded-[26px] border bg-white p-6 shadow-[0_10px_36px_rgba(6,78,59,0.06)] sm:p-7"
                >
                  <div className="flex h-full min-h-[260px] flex-col justify-between gap-8">
                    <div className="flex items-start justify-between gap-4">
                      <img
                        src={portal.icon}
                        alt={portal.tag}
                        className="size-14 rounded-[16px] shadow-md"
                      />
                      <span
                        className="rounded-full px-3 py-1 text-[11px] font-semibold tracking-[0.06em]"
                        style={{ background: portal.soft, color: portal.deep }}
                      >
                        {portal.tag}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-[22px] font-medium tracking-[-0.028em] text-[#07241b]">
                        {portal.title}
                      </h3>
                      <p className="mt-2 text-[14px] leading-[1.6] text-[#07241b]/65">
                        {portal.description}
                      </p>

                      {/* Paired Night Glass Round + Wide Buttons */}
                      <div className="mt-6 flex items-center gap-3">
                        <NightRoundButton
                          ariaLabel={`Launch ${portal.title}`}
                          direction="diag"
                          small
                          glassClass={portal.glassClass}
                          reduced={reduced}
                          onAction={() => navigate(portal.href)}
                        />
                        <NightWideButton
                          label={portal.cta}
                          busyLabel="Loading"
                          doneLabel="Ready"
                          size="sm"
                          glassClass={portal.glassClass}
                          reduced={reduced}
                          onAction={() => navigate(portal.href)}
                        />
                      </div>
                    </div>
                  </div>
                </TiltCard>
              </motion.div>
            ))}
          </div>
        </div>

        {/* MINIMAL FOOTER */}
        <footer className="mt-16 flex flex-col items-start justify-between gap-3 border-t border-[#0e3e30]/12 pt-8 text-[13px] text-[#07241b]/60 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <img src={`${BASE}icon-student-192.png?v=4`} alt="MCT" className="size-5 rounded-[6px]" />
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
