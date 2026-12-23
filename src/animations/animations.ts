import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import type {
  NavSectionId,
  PortfolioAnimationCallbacks,
  PortfolioAnimationController,
  SectionId,
} from '../types/portfolio';

gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);

interface FloatConfig {
  readonly y: number;
  readonly rotateX: number;
  readonly duration: number;
}

const FLOAT_CONFIGS: readonly FloatConfig[] = [
  { y: -10, rotateX: 8, duration: 3.6 },
  { y: 12, rotateX: 2, duration: 4.3 },
  { y: -8, rotateX: 5, duration: 3.9 },
] as const;

const STAGE_STEP_STOPS = [0, 0.5, 1] as const;
const OBSERVED_SECTIONS: readonly NavSectionId[] = ['home', 'projects', 'team'] as const;

function isNavSectionId(id: string): id is NavSectionId {
  return id === 'home' || id === 'projects' || id === 'team';
}

export function initPortfolioAnimations(
  root: HTMLElement,
  callbacks: PortfolioAnimationCallbacks
): PortfolioAnimationController {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isFineDesktop = window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches;
  const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
  const canHoverFine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const floatTweens: gsap.core.Tween[] = [];
  const cleanupListeners: Array<() => void> = [];
  let projectSync: (() => void) | null = null;
  let activeTrip: gsap.core.Tween | null = null;
  let clearInterrupt: (() => void) | null = null;

  const setFloatSpeed = (scale: number): void => {
    floatTweens.forEach((tween) => tween.timeScale(scale));
  };

  const cancelTrip = (): void => {
    if (activeTrip) {
      activeTrip.kill();
      activeTrip = null;
    }
    if (clearInterrupt) {
      clearInterrupt();
      clearInterrupt = null;
    }
    setFloatSpeed(1);
  };

  const ctx = gsap.context(() => {
    // 1. Hero assembly, float, and desktop pointer shift
    if (!reducedMotion) {
      const slots = gsap.utils.toArray<HTMLElement>('[data-hero-slot]');
      if (isFineDesktop && slots.length > 0) {
        gsap.from(slots, {
          opacity: 0,
          y: 44,
          z: -110,
          rotateY: -28,
          duration: 0.9,
          stagger: 0.12,
          ease: 'power3.out',
          clearProps: 'opacity',
        });
      }

      slots.forEach((slot, i) => {
        const cfg = FLOAT_CONFIGS[i];
        if (!cfg) return;
        floatTweens.push(
          gsap.to(slot, {
            y: cfg.y,
            rotateX: cfg.rotateX,
            duration: cfg.duration,
            ease: 'sine.inOut',
            yoyo: true,
            repeat: -1,
            delay: isFineDesktop ? 0.95 + i * 0.14 : i * 0.2,
          })
        );
      });

      if (isFineDesktop) {
        const hero = document.getElementById('home');
        const cluster = document.getElementById('hero-cluster');
        if (hero && cluster) {
          const rotY = gsap.quickTo(cluster, 'rotateY', { duration: 0.7, ease: 'power3.out' });
          const rotX = gsap.quickTo(cluster, 'rotateX', { duration: 0.7, ease: 'power3.out' });
          const moveX = gsap.quickTo(cluster, 'x', { duration: 0.7, ease: 'power3.out' });
          const moveY = gsap.quickTo(cluster, 'y', { duration: 0.7, ease: 'power3.out' });

          const onPointerMove = (e: PointerEvent): void => {
            const rect = hero.getBoundingClientRect();
            const nx = (e.clientX - rect.left) / rect.width - 0.5;
            const ny = (e.clientY - rect.top) / rect.height - 0.5;
            rotY(nx * 10);
            rotX(-ny * 8);
            moveX(nx * 14);
            moveY(ny * 10);
          };

          const onPointerLeave = (): void => {
            rotY(0);
            rotX(0);
            moveX(0);
            moveY(0);
          };

          hero.addEventListener('pointermove', onPointerMove);
          hero.addEventListener('pointerleave', onPointerLeave);
          cleanupListeners.push(() => {
            hero.removeEventListener('pointermove', onPointerMove);
            hero.removeEventListener('pointerleave', onPointerLeave);
          });
        }
      }
    }

    // 2. Desktop sticky 3D project stage
    const stage = document.getElementById('project-stage');
    if (!reducedMotion && isDesktop && stage) {
      const frames = ([0, 1, 2] as const).map((i) =>
        root.querySelector<HTMLElement>(`[data-stage-frame="${i}"]`)
      );
      const copies = ([0, 1, 2] as const).map((i) =>
        root.querySelector<HTMLElement>(`[data-stage-copy="${i}"]`)
      );

      const [frame0, frame1, frame2] = frames;
      const [copy0, copy1, copy2] = copies;

      if (frame0 && frame1 && frame2 && copy0 && copy1 && copy2) {
        gsap.set(frame0, {
          x: 0,
          y: 0,
          z: 0,
          rotateY: -8,
          rotateX: 2,
          scale: 1,
          opacity: 1,
          zIndex: 3,
        });
        gsap.set(frame1, {
          x: 42,
          y: 18,
          z: -150,
          rotateY: -14,
          rotateX: 3,
          scale: 0.91,
          opacity: 0.62,
          zIndex: 2,
        });
        gsap.set(frame2, {
          x: 84,
          y: 36,
          z: -300,
          rotateY: -20,
          rotateX: 4,
          scale: 0.82,
          opacity: 0.32,
          zIndex: 1,
        });
        gsap.set(copy0, { opacity: 1, y: 0 });
        gsap.set(copy1, { opacity: 0, y: 24 });
        gsap.set(copy2, { opacity: 0, y: 24 });

        const tl = gsap.timeline({ defaults: { ease: 'none' } });
        tl.to(
          frame0,
          {
            x: -64,
            y: -20,
            z: -220,
            rotateY: 22,
            rotateX: 5,
            scale: 0.82,
            opacity: 0.12,
            zIndex: 1,
            duration: 0.5,
          },
          0
        )
          .to(
            frame1,
            {
              x: 0,
              y: 0,
              z: 0,
              rotateY: -8,
              rotateX: 2,
              scale: 1,
              opacity: 1,
              zIndex: 3,
              duration: 0.5,
            },
            0
          )
          .to(
            frame2,
            {
              x: 42,
              y: 18,
              z: -150,
              rotateY: -14,
              rotateX: 3,
              scale: 0.91,
              opacity: 0.62,
              zIndex: 2,
              duration: 0.5,
            },
            0
          )
          .to(copy0, { opacity: 0, y: -18, duration: 0.2 }, 0.14)
          .to(copy1, { opacity: 1, y: 0, duration: 0.22 }, 0.28)
          .to(
            frame0,
            {
              x: -96,
              y: -32,
              z: -340,
              rotateY: 28,
              scale: 0.74,
              opacity: 0,
              duration: 0.5,
            },
            0.5
          )
          .to(
            frame1,
            {
              x: -64,
              y: -20,
              z: -220,
              rotateY: 22,
              rotateX: 5,
              scale: 0.82,
              opacity: 0.12,
              zIndex: 1,
              duration: 0.5,
            },
            0.5
          )
          .to(
            frame2,
            {
              x: 0,
              y: 0,
              z: 0,
              rotateY: -8,
              rotateX: 2,
              scale: 1,
              opacity: 1,
              zIndex: 3,
              duration: 0.5,
            },
            0.5
          )
          .to(copy1, { opacity: 0, y: -18, duration: 0.2 }, 0.64)
          .to(copy2, { opacity: 1, y: 0, duration: 0.22 }, 0.78);

        let lastStep = 0;
        const st = ScrollTrigger.create({
          trigger: stage,
          start: 'top 72px',
          end: 'bottom bottom',
          scrub: 0.85,
          animation: tl,
          onUpdate: (self) => {
            const idx = self.progress < 0.34 ? 0 : self.progress < 0.72 ? 1 : 2;
            if (idx !== lastStep) {
              lastStep = idx;
              callbacks.onActiveStepChange(idx);
            }
          },
        });

        projectSync = () => {
          tl.progress(st.progress);
        };
      }
    } else if (!reducedMotion) {
      gsap.utils.toArray<HTMLElement>('[data-stacked-card]').forEach((card) => {
        gsap.fromTo(
          card,
          { rotateX: 7, y: 20, opacity: 0.9 },
          {
            rotateX: 0,
            y: 0,
            opacity: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: card,
              start: 'top 90%',
              end: 'top 55%',
              scrub: 0.6,
            },
          }
        );
      });
    }

    // 3. Team card 8° pointer tilt (fine pointer only)
    if (!reducedMotion && canHoverFine) {
      root.querySelectorAll<HTMLElement>('[data-tilt-card]').forEach((card) => {
        const rx = gsap.quickTo(card, 'rotateX', { duration: 0.55, ease: 'power3.out' });
        const ry = gsap.quickTo(card, 'rotateY', { duration: 0.55, ease: 'power3.out' });

        const onPointerMove = (e: PointerEvent): void => {
          if (e.pointerType === 'touch') return;
          const rect = card.getBoundingClientRect();
          const px = (e.clientX - rect.left) / rect.width;
          const py = (e.clientY - rect.top) / rect.height;
          rx(Math.max(-8, Math.min(8, (0.5 - py) * 16)));
          ry(Math.max(-8, Math.min(8, (px - 0.5) * 16)));
        };

        const onPointerLeave = (): void => {
          rx(0);
          ry(0);
        };

        card.addEventListener('pointermove', onPointerMove);
        card.addEventListener('pointerleave', onPointerLeave);
        cleanupListeners.push(() => {
          card.removeEventListener('pointermove', onPointerMove);
          card.removeEventListener('pointerleave', onPointerLeave);
        });
      });
    }
  }, root);

  // 4. Accelerated navigation (2.5x float speed, wheel/touch cancel, focus restore)
  const navigateTo = (id: SectionId): void => {
    const target = document.getElementById(id);
    if (!target) return;
    cancelTrip();

    const navbar = document.querySelector<HTMLElement>('[data-navbar]');
    const navH = navbar?.getBoundingClientRect().height || 72;
    const targetY =
      id === 'home'
        ? 0
        : Math.max(0, Math.round(target.getBoundingClientRect().top + window.scrollY - navH));
    const heading = target.querySelector<HTMLElement>('h1, h2');

    if (reducedMotion) {
      window.scrollTo({ top: targetY, behavior: 'auto' });
      history.replaceState(null, '', `#${id}`);
      heading?.focus({ preventScroll: true });
      return;
    }

    const dist = Math.abs(targetY - window.scrollY);
    const duration = Math.min(1.0, Math.max(0.6, dist / 2400));
    setFloatSpeed(2.5);

    const interrupt = (): void => cancelTrip();
    window.addEventListener('wheel', interrupt, { passive: true, once: true });
    window.addEventListener('touchstart', interrupt, { passive: true, once: true });
    clearInterrupt = () => {
      window.removeEventListener('wheel', interrupt);
      window.removeEventListener('touchstart', interrupt);
    };

    activeTrip = gsap.to(window, {
      duration,
      ease: 'power3.inOut',
      scrollTo: { y: targetY, autoKill: false },
      onUpdate: () => {
        ScrollTrigger.update();
        projectSync?.();
      },
      onComplete: () => {
        cancelTrip();
        ScrollTrigger.update();
        projectSync?.();
        history.replaceState(null, '', `#${id}`);
        heading?.focus({ preventScroll: true });
      },
    });
  };

  const goToProjectStep = (idx: number): void => {
    const stage = document.getElementById('project-stage');
    if (!stage) return;
    const stop = STAGE_STEP_STOPS[idx];
    if (stop === undefined) return;
    cancelTrip();

    const navbar = document.querySelector<HTMLElement>('[data-navbar]');
    const navH = navbar?.getBoundingClientRect().height || 72;
    const stageTop = stage.getBoundingClientRect().top + window.scrollY - navH;
    const scrollable = Math.max(0, stage.offsetHeight - window.innerHeight + navH);
    const targetY = Math.round(stageTop + scrollable * stop);

    if (reducedMotion) {
      window.scrollTo({ top: targetY, behavior: 'auto' });
      return;
    }

    const interrupt = (): void => cancelTrip();
    window.addEventListener('wheel', interrupt, { passive: true, once: true });
    window.addEventListener('touchstart', interrupt, { passive: true, once: true });
    clearInterrupt = () => {
      window.removeEventListener('wheel', interrupt);
      window.removeEventListener('touchstart', interrupt);
    };

    activeTrip = gsap.to(window, {
      duration: 0.9,
      ease: 'power3.inOut',
      scrollTo: { y: targetY, autoKill: false },
      onUpdate: () => {
        ScrollTrigger.update();
        projectSync?.();
      },
      onComplete: () => {
        cancelTrip();
        ScrollTrigger.update();
        projectSync?.();
      },
    });
  };

  // 5. IntersectionObserver for active navigation highlight
  const observer = new IntersectionObserver(
    (entries) => {
      const top = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (top && isNavSectionId(top.target.id)) {
        callbacks.onActiveSectionChange(top.target.id);
      }
    },
    { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.4] }
  );

  OBSERVED_SECTIONS.forEach((id) => {
    const el = document.getElementById(id);
    if (el) observer.observe(el);
  });

  return {
    navigateTo,
    goToProjectStep,
    destroy: () => {
      cancelTrip();
      observer.disconnect();
      cleanupListeners.forEach((cleanup) => cleanup());
      ctx.revert();
    },
  };
}
