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

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function acquireSmoothScroll(): () => void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  refCount += 1;

  if (!reducedMotion && !activeLenis) {
    const lenis = new Lenis({
      lerp: 0.085,
      wheelMultiplier: 0.92,
      smoothWheel: true,
      syncTouch: false,
      autoRaf: false,
    });

    lenis.on('scroll', ScrollTrigger.update);

    const onTick = (time: number): void => {
      lenis.raf(time * 1000);
    };

    // Priority `true` ensures Lenis updates scroll position BEFORE Three.js & GSAP listeners on the same vsync tick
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

export function smoothScrollTo(targetY: number, options?: ScrollOptions): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clampedY = Math.max(0, Math.round(targetY));

  if (reducedMotion || !activeLenis) {
    window.scrollTo({ top: clampedY, behavior: 'auto' });
    ScrollTrigger.update();
    options?.onComplete?.();
    return;
  }

  const dist = Math.abs(clampedY - window.scrollY);
  const duration = options?.duration ?? Math.min(1.25, Math.max(0.65, dist / 1900));

  activeLenis.scrollTo(clampedY, {
    duration,
    easing: easeInOutCubic,
    force: false,
    onComplete: () => {
      ScrollTrigger.update();
      options?.onComplete?.();
    },
  });
}

export function stopSmoothScrollMotion(): void {
  activeLenis?.stop();
  activeLenis?.start();
}
