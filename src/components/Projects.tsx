import { PROJECTS } from '../data/portfolioData';
import { ScreenFrame } from './ScreenFrame';
import '../styles/projects.css';

export interface ProjectsProps {
  readonly activeStep: number;
  readonly onSelectStep: (stepIndex: number) => void;
}

export function Projects({ activeStep, onSelectStep }: ProjectsProps) {
  return (
    <section id="projects" className="projects-section" data-theme="dark">
      <div className="project-stage" id="project-stage">
        <div className="project-stage__sticky">
          <div className="container project-stage__layout">
            <div>
              <p className="eyebrow eyebrow--dark">Selected Works</p>
              <h2 className="section-heading" tabIndex={-1}>
                Projects
              </h2>
              <div className="project-stage__copy-stack">
                {PROJECTS.map((project) => (
                  <div
                    key={project.index}
                    className="project-stage__copy-item"
                    data-stage-copy={project.index}
                  >
                    <p className="project-card__creator">{project.creator}</p>
                    <h3 className="project-card__title">{project.title}</h3>
                    <p className="project-card__description">{project.description}</p>
                  </div>
                ))}
              </div>
              <div className="project-stage__steps" role="group" aria-label="Choose project">
                {PROJECTS.map((project) => (
                  <button
                    key={project.index}
                    type="button"
                    className={
                      activeStep === project.index
                        ? 'project-stage__step-btn project-stage__step-btn--active'
                        : 'project-stage__step-btn'
                    }
                    data-step={project.index}
                    onClick={() => onSelectStep(project.index)}
                  >
                    {project.stepLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="project-stage__right" aria-hidden="true">
              <div className="project-stage__frames">
                {PROJECTS.map((project) => (
                  <div
                    key={project.index}
                    className="project-stage__frame-wrap"
                    data-stage-frame={project.index}
                  >
                    <ScreenFrame
                      frameLabel={project.frameLabel}
                      previewLabel={project.previewLabel}
                      sublabel={project.stageSublabel}
                      onDark
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile / Tablet / Reduced Motion Stacked View */}
      <div className="container projects-stacked">
        <div className="projects-stacked__header">
          <p className="eyebrow eyebrow--dark">Selected Works</p>
          <h2 className="section-heading" tabIndex={-1}>
            Projects
          </h2>
        </div>
        <div className="projects-stacked__list">
          {PROJECTS.map((project) => (
            <article key={project.index} className="project-card" data-stacked-card>
              <div>
                <p className="project-card__creator">{project.creator}</p>
                <h3 className="project-card__title">{project.title}</h3>
                <p className="project-card__description">{project.description}</p>
              </div>
              <ScreenFrame
                frameLabel={project.frameLabel}
                previewLabel={project.previewLabel}
                sublabel={project.stackedSublabel}
                onDark
              />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
