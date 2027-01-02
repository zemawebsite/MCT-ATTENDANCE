import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface PreloaderProps {
  onComplete: () => void;
  reduced?: boolean;
}

const LETTERS = ['M', 'C', 'T'];

export function Preloader({ onComplete, reduced = false }: PreloaderProps) {
  const [visible, setVisible] = useState(!reduced);

  useEffect(() => {
    if (reduced) {
      onComplete();
      return;
    }

    const doneTimer = window.setTimeout(() => {
      setVisible(false);
    }, 1850);

    const completeTimer = window.setTimeout(() => {
      onComplete();
    }, 2450);

    return () => {
      window.clearTimeout(doneTimer);
      window.clearTimeout(completeTimer);
    };
  }, [onComplete, reduced]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-label="Loading MCT Class of 2030"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black px-6 text-white"
          initial={{ y: 0 }}
          exit={{
            y: '-100%',
            transition: { duration: 0.72, ease: [0.76, 0, 0.24, 1] },
          }}
        >
          <div className="flex flex-col items-center gap-6">
            {/* Emblem: dot bounces in -> tick draws -> circle sweeps around -> letters reveal */}
            <div className="flex items-center gap-4">
              <div className="relative grid size-14 place-items-center sm:size-16">
                {/* Initial bouncing dot */}
                <motion.span
                  aria-hidden="true"
                  className="size-3 rounded-full bg-[#34d399]"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{
                    scale: [0, 1.35, 0.9, 0],
                    opacity: [0, 1, 1, 0],
                  }}
                  transition={{
                    duration: 0.55,
                    times: [0, 0.35, 0.65, 1],
                    ease: [0.22, 1, 0.36, 1],
                  }}
                />

                {/* Circle & Tick SVG (matte, zero glow) */}
                <svg
                  viewBox="0 0 64 64"
                  fill="none"
                  className="absolute inset-0 size-full"
                  aria-hidden="true"
                >
                  <motion.circle
                    cx="32"
                    cy="32"
                    r="26"
                    stroke="#10b981"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{
                      pathLength: { duration: 0.65, delay: 0.48, ease: [0.16, 1, 0.3, 1] },
                      opacity: { duration: 0.15, delay: 0.48 },
                    }}
                  />
                  <motion.path
                    d="M21 33.5L28.5 41L44 24.5"
                    stroke="#34d399"
                    strokeWidth="3.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{
                      pathLength: { duration: 0.45, delay: 0.3, ease: [0.22, 1, 0.36, 1] },
                      opacity: { duration: 0.1, delay: 0.3 },
                    }}
                  />
                </svg>
              </div>

              {/* Staggered MCT 2030 letters */}
              <div className="flex flex-col">
                <div className="flex items-baseline gap-0.5 overflow-hidden">
                  {LETTERS.map((ch, idx) => (
                    <motion.span
                      key={ch}
                      className="inline-block text-[32px] font-medium leading-none tracking-[-0.04em] text-white sm:text-[38px]"
                      initial={{ y: '110%', opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      transition={{
                        duration: 0.52,
                        delay: 0.78 + idx * 0.08,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                    >
                      {ch}
                    </motion.span>
                  ))}
                  <motion.span
                    className="ml-2 inline-block text-[32px] font-medium leading-none tracking-[-0.04em] text-[#34d399] sm:text-[38px]"
                    initial={{ x: -12, opacity: 0 }}
                    animate={{ x: 0, opacity: 1 }}
                    transition={{
                      duration: 0.55,
                      delay: 1.06,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  >
                    2030
                  </motion.span>
                </div>
                <motion.span
                  className="mt-1.5 text-[11px] font-medium uppercase tracking-[0.18em] text-white/45"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 1.15, ease: [0.16, 1, 0.3, 1] }}
                >
                  Mechatronics Engineering
                </motion.span>
              </div>
            </div>

            {/* Minimal hairline progress track */}
            <div className="h-[2px] w-44 overflow-hidden rounded-full bg-white/10 sm:w-52">
              <motion.div
                className="h-full origin-left rounded-full bg-[#10b981]"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 1.65, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
