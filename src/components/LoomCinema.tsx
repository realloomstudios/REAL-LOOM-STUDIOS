import { useCallback, useEffect, useRef } from 'react';
import type { MouseEvent } from 'react';
import { initLoomCinema } from '../animations/loomCinemaScene';
import type { LoomCinemaController } from '../animations/loomCinemaScene';
import '../styles/loom-cinema.css';

const CHAPTER_LABELS = [
  'The Beginning',
  'The Connection',
  'Digital Formation',
  'Woven Into Form',
] as const;

export function LoomCinema() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const beat1Ref = useRef<HTMLDivElement | null>(null);
  const beat2Ref = useRef<HTMLDivElement | null>(null);
  const beat3Ref = useRef<HTMLDivElement | null>(null);
  const beat4Ref = useRef<HTMLDivElement | null>(null);
  const dot0Ref = useRef<HTMLButtonElement | null>(null);
  const dot1Ref = useRef<HTMLButtonElement | null>(null);
  const dot2Ref = useRef<HTMLButtonElement | null>(null);
  const dot3Ref = useRef<HTMLButtonElement | null>(null);
  const skipBtnRef = useRef<HTMLButtonElement | null>(null);
  const controllerRef = useRef<LoomCinemaController | null>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const b1 = beat1Ref.current;
    const b2 = beat2Ref.current;
    const b3 = beat3Ref.current;
    const b4 = beat4Ref.current;
    const d0 = dot0Ref.current;
    const d1 = dot1Ref.current;
    const d2 = dot2Ref.current;
    const d3 = dot3Ref.current;
    const skipButton = skipBtnRef.current;

    if (
      !section ||
      !stage ||
      !canvas ||
      !b1 ||
      !b2 ||
      !b3 ||
      !b4 ||
      !d0 ||
      !d1 ||
      !d2 ||
      !d3 ||
      !skipButton
    ) {
      return;
    }

    const controller = initLoomCinema({
      section,
      stage,
      canvas,
      beats: [b1, b2, b3, b4],
      dotButtons: [d0, d1, d2, d3],
      skipButton,
    });
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  const scrollToHero = useCallback(() => {
    controllerRef.current?.scrollToHero();
  }, []);

  const handleCtaClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    scrollToHero();
  };

  const handleSelectBeat = (beatIndex: number) => {
    controllerRef.current?.goToBeat(beatIndex);
  };

  const dotRefs = [dot0Ref, dot1Ref, dot2Ref, dot3Ref] as const;

  return (
    <section
      id="loom-story"
      ref={sectionRef}
      className="loom-cinema"
      data-theme="dark"
      aria-label="REAL LOOM interactive 3D story"
    >
      <div className="loom-cinema__sticky">
        <div className="container loom-cinema__layout">
          {/* Left Column: Editorial Storyboard Beats + 4 Clickable Dots */}
          <div className="loom-cinema__copy">
            <div className="loom-beats">
              {/* Act 1 */}
              <div ref={beat1Ref} className="loom-beat">
                <p className="loom-beat__eyebrow">01 / The Beginning</p>
                <h2 className="loom-beat__title">
                  Every product starts as a <em>single thread</em>.
                </h2>
              </div>

              {/* Act 2 */}
              <div ref={beat2Ref} className="loom-beat">
                <p className="loom-beat__eyebrow">02 / The Connection</p>
                <h2 className="loom-beat__title">
                  Code. Craft.
                  <br />
                  <em>Intelligence.</em>
                </h2>
              </div>

              {/* Act 3 */}
              <div ref={beat3Ref} className="loom-beat">
                <p className="loom-beat__eyebrow">03 / Digital Formation</p>
                <h2 className="loom-beat__title">
                  From raw concept to <em>living architecture</em>.
                </h2>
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

            <div className="loom-cinema__controls">
              <div className="loom-cinema__dots" role="group" aria-label="Story chapters">
                {CHAPTER_LABELS.map((label, idx) => (
                  <button
                    key={label}
                    ref={dotRefs[idx]}
                    type="button"
                    className={
                      idx === 0 ? 'loom-cinema__dot loom-cinema__dot--active' : 'loom-cinema__dot'
                    }
                    aria-label={`Jump to chapter ${idx + 1}: ${label}`}
                    aria-pressed={idx === 0}
                    onClick={() => handleSelectBeat(idx)}
                  />
                ))}
              </div>
              <button
                ref={skipBtnRef}
                type="button"
                className="loom-cinema__skip"
                onClick={scrollToHero}
              >
                Skip ↓
              </button>
            </div>
          </div>

          {/* Right Column: Opaque DirectComposition 3D Stage */}
          <div ref={stageRef} className="loom-cinema__stage" aria-hidden="true">
            <canvas ref={canvasRef} className="loom-cinema__canvas" />
          </div>
        </div>
      </div>
    </section>
  );
}
