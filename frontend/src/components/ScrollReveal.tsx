import { useEffect, useState, type ReactNode } from "react";
import { motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import SoftAurora from "./SoftAurora";

export function DashboardAuroraBackdrop() {
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 65,
    damping: 24,
    mass: 0.9,
  });
  const [scrollRatio, setScrollRatio] = useState(0);

  useMotionValueEvent(smoothProgress, "change", (latest) => {
    setScrollRatio(latest);
  });

  // Gentle scroll-linked aurora shift while keeping opacity low for crisp text contrast
  const dynamicBandHeight = 0.56 - scrollRatio * 0.14;
  const dynamicLayerOffset = scrollRatio * 1.15;
  const dynamicTilt = -4 + scrollRatio * 8;
  const dynamicOpacity = 0.22 + scrollRatio * 0.08;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#080808]"
    >
      <SoftAurora
        speed={0.45}
        scale={1.6}
        brightness={0.65}
        color1="#cbbfff"
        color2="#9478ff"
        spectrum={0.35}
        noiseFrequency={2.2}
        noiseAmplitude={0.9}
        bandHeight={dynamicBandHeight}
        bandSpread={0.7}
        octaveDecay={0.1}
        layerOffset={dynamicLayerOffset}
        tilt={dynamicTilt}
        enableMouseInteraction
        mouseInfluence={0.16}
        clickPulse={false}
        intro
        opacity={dynamicOpacity}
      />
      {/* Soft dark readability veil so text and cards above stay sharp */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 25%, rgba(8, 8, 8, 0.28) 0%, rgba(8, 8, 8, 0.68) 78%, rgba(8, 8, 8, 0.88) 100%)",
        }}
      />
    </div>
  );
}

interface ScrollRevealProps {
  children: ReactNode;
  delay?: number;
  yOffset?: number;
  className?: string;
}

export function ScrollReveal({
  children,
  delay = 0,
  yOffset = 28,
  className = "",
}: ScrollRevealProps) {
  const [prefersReduced, setPrefersReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    setPrefersReduced(mq.matches);
    const onChange = () => setPrefersReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset, scale: 0.985 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: false, amount: 0.06 }}
      transition={{
        duration: 0.85,
        delay,
        ease: [0.16, 1, 0.3, 1],
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
