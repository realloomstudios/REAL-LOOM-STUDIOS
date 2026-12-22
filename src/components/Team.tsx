import { CREATORS } from '../data/portfolioData';
import '../styles/team.css';

export function Team() {
  return (
    <section id="team" className="team-section">
      <div className="container">
        <div className="team-section__header">
          <p className="eyebrow eyebrow--light">The Makers</p>
          <h2 className="section-heading" tabIndex={-1}>
            Team
          </h2>
          <p className="team-section__intro">
            Three frontend creators behind the three works—each bringing structure, motion, and
            precision to every frame.
          </p>
        </div>
        <div className="team-arc">
          {CREATORS.map((creator) => (
            <div key={creator.index} className={`team-arc__slot team-arc__slot--${creator.index}`}>
              <article className="creator-card" data-tilt-card>
                <div className="creator-card__avatar" aria-hidden="true">
                  {creator.initials}
                </div>
                <h3 className="creator-card__name">{creator.name}</h3>
                <p className="creator-card__role">{creator.role}</p>
                <p className="creator-card__bio">{creator.bio}</p>
              </article>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
