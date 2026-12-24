import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

interface ScrollOptions {
  readonly duration?: number;
  readonly onComplete?: () => void;
}

let activeLenis: Lenis | null = null;
let tickerHandler: ((time: number) => void) | null = null;
let refCount = 0;

function easeInOutQuint(t: number): number {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

export function acquireSmoothScroll(): () => void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  refCount += 1;

  if (!reducedMotion && !activeLenis) {
    const lenis = new Lenis({
      lerp: 0.065,
      wheelMultiplier: 0.85,
      touchMultiplier: 1.15,
      smoothWheel: true,
      syncTouch: false,
      autoRaf: false,
    });

    lenis.on('scroll', ScrollTrigger.update);

    const onTick = (time: number): void => {
      lenis.raf(time * 1000);
    };

    // Priority `true` ensures Lenis advances sub-pixel scroll BEFORE Three.js & GSAP read it on the same vsync tick
    gsap.ticker.add(onTick, false, true);
    gsap.ticker.lagSmoothing(0);

    activeLenis = lenis;
    tickerHandler = onTick;
  }

  return () => {
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0 && activeLenis) {
      if (tickerHandler) {
        gsap.ticker.remove(tickerHandler);
        tickerHandler = null;
      }
      activeLenis.destroy();
      activeLenis = null;
    }
  };
}

// Pure in-memory IEEE-754 sub-pixel float scroll position (ZERO DOM layout reflow & ZERO integer-pixel quantization!)
export function getSmoothScrollY(): number {
  return activeLenis ? activeLenis.animatedScroll : window.scrollY;
}

export function smoothScrollTo(targetY: number, options?: ScrollOptions): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clampedY = Math.max(0, Math.round(targetY));

  if (reducedMotion || !activeLenis) {
    window.scrollTo({ top: clampedY, behavior: 'auto' });
    ScrollTrigger.update();
    options?.onComplete?.();
    return;
  }

  const dist = Math.abs(clampedY - activeLenis.animatedScroll);
  const duration = options?.duration ?? Math.min(1.4, Math.max(0.75, dist / 1600));

  activeLenis.scrollTo(clampedY, {
    duration,
    easing: easeInOutQuint,
    force: false,
    onComplete: () => {
      ScrollTrigger.update();
      options?.onComplete?.();
    },
  });
}
