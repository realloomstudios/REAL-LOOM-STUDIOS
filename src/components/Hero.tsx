import type { MouseEvent } from "react";
import { HERO_SCREENS } from "../data/portfolioData";
import type { SectionId } from "../types/portfolio";
import { ScreenFrame } from "./ScreenFrame";
import "../styles/hero.css";

export interface HeroProps {
  readonly onNavigate: (sectionId: SectionId) => void;
}

export function Hero({ onNavigate }: HeroProps) {
  const handleExploreClick = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    onNavigate("projects");
  };

  return (
    <section id="home" className="hero">
      <div className="container hero__grid">
        <div className="hero__content">
          <p className="eyebrow eyebrow--light">3D Frontend Portfolio</p>
          <h1 className="hero__title" tabIndex={-1}>
            Real Loom Studios
          </h1>
          <p className="hero__tagline">Weaving visions into form.</p>
          <a
            href="#projects"
            className="btn btn--primary"
            data-nav="projects"
            onClick={handleExploreClick}
          >
            Explore projects
          </a>
        </div>
        <div className="hero__scene" aria-hidden="true">
          <div className="hero__cluster" id="hero-cluster">
            {HERO_SCREENS.map((screen) => (
              <div
                key={screen.index}
                className={`hero__screen-slot hero__screen-slot--${screen.index}`}
                data-hero-slot
              >
                <ScreenFrame
                  frameLabel={screen.frameLabel}
                  previewLabel={screen.previewLabel}
                  sublabel={screen.sublabel}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
