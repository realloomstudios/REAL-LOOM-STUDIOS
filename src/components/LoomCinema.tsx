import { useEffect, useRef } from 'react';
import type { MouseEvent } from 'react';
import { initLoomCinema } from '../animations/loomCinemaScene';
import '../styles/loom-cinema.css';

export function LoomCinema() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const beat1Ref = useRef<HTMLDivElement | null>(null);
  const beat2Ref = useRef<HTMLDivElement | null>(null);
  const beat3Ref = useRef<HTMLDivElement | null>(null);
  const beat4Ref = useRef<HTMLDivElement | null>(null);
  const hudLabelRef = useRef<HTMLSpanElement | null>(null);
  const hudFillRef = useRef<HTMLDivElement | null>(null);
  const hudCueRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const sticky = stickyRef.current;
    const canvas = canvasRef.current;
    const b1 = beat1Ref.current;
    const b2 = beat2Ref.current;
    const b3 = beat3Ref.current;
    const b4 = beat4Ref.current;
    const hudLabel = hudLabelRef.current;
    const hudFill = hudFillRef.current;
    const hudCue = hudCueRef.current;

    if (!section || !sticky || !canvas || !b1 || !b2 || !b3 || !b4 || !hudLabel || !hudFill || !hudCue) {
      return;
    }

    const controller = initLoomCinema({
      section,
      sticky,
      canvas,
      beats: [b1, b2, b3, b4],
      hudLabel,
      hudFill,
      hudCue,
    });

    return () => {
      controller.destroy();
    };
  }, []);

  const handleCtaClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const heroEl = document.getElementById('home');
    if (!heroEl) return;
    const navbar = document.querySelector<HTMLElement>('[data-navbar]');
    const navH = navbar?.getBoundingClientRect().height || 72;
    const targetY = Math.max(0, Math.round(heroEl.getBoundingClientRect().top + window.scrollY - navH));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: targetY, behavior: reducedMotion ? 'auto' : 'smooth' });
    heroEl.querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
  };

  return (
    <section
      id="loom-story"
      ref={sectionRef}
      className="loom-cinema"
      data-theme="dark"
      aria-label="REAL LOOM interactive 3D story"
    >
      <div ref={stickyRef} className="loom-cinema__sticky">
        <canvas ref={canvasRef} className="loom-cinema__canvas" />
        <div className="loom-cinema__vignette" aria-hidden="true" />

        <div className="loom-beats">
          {/* Act 1 */}
          <div ref={beat1Ref} className="loom-beat">
            <p className="loom-beat__eyebrow">01 / The Beginning</p>
            <h2 className="loom-beat__title">
              Every product starts as a <em>single thread</em>.
            </h2>
            <p className="loom-beat__sub">
              Independent sparks of logic, design, and ambition—suspended in digital space, waiting
              to converge.
            </p>
          </div>

          {/* Act 2 */}
          <div ref={beat2Ref} className="loom-beat">
            <p className="loom-beat__eyebrow">02 / The Connection</p>
            <h2 className="loom-beat__title">
              Code. Craft.
              <br />
              <em>Intelligence.</em>
            </h2>
            <p className="loom-beat__sub">
              Ideas lock into collaboration as engineering precision, creative direction, and modern
              technology intertwine.
            </p>
          </div>

          {/* Act 3 */}
          <div ref={beat3Ref} className="loom-beat">
            <p className="loom-beat__eyebrow">03 / Digital Formation</p>
            <h2 className="loom-beat__title">
              From raw concept to <em>living architecture</em>.
            </h2>
            <p className="loom-beat__sub">
              Scalable web applications, intelligent AI workflows, and interactive digital systems
              taking form in real time.
            </p>
          </div>

          {/* Act 4 */}
          <div ref={beat4Ref} className="loom-beat loom-beat--brand">
            <p className="loom-beat__eyebrow">04 / Woven Into Form</p>
            <h2 className="loom-beat__title">
              REAL <em>LOOM</em>
            </h2>
            <p className="loom-beat__sub">
              Software freelancing &amp; digital solutions—weaving visions into form.
            </p>
            <div className="loom-beat__cta-wrap">
              <a href="#home" className="btn btn--primary" onClick={handleCtaClick}>
                Meet REAL LOOM
              </a>
            </div>
          </div>
        </div>

        {/* Minimal Bottom Progress HUD */}
        <div className="loom-hud">
          <div className="container loom-hud__inner">
            <div className="loom-hud__chapter">
              <span className="loom-hud__dot" aria-hidden="true" />
              <span ref={hudLabelRef}>01 / The Beginning</span>
            </div>
            <div className="loom-hud__progress" aria-hidden="true">
              <div ref={hudFillRef} className="loom-hud__progress-fill" />
            </div>
            <span ref={hudCueRef} className="loom-hud__cue">
              Scroll to weave
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
