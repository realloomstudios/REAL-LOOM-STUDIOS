import type { MouseEvent } from 'react';
import { CONTACT_INFO } from '../data/portfolioData';
import type { SectionId } from '../types/portfolio';
import '../styles/contact.css';

export interface ContactProps {
  readonly onNavigate: (sectionId: SectionId) => void;
}

export function Contact({ onNavigate }: ContactProps) {
  const handleAnchorNav = (event: MouseEvent<HTMLAnchorElement>, sectionId: SectionId) => {
    event.preventDefault();
    onNavigate(sectionId);
  };

  return (
    <section id="contact" className="contact-section" data-theme="dark">
      <div className="container">
        <div className="contact-section__content">
          <p className="eyebrow eyebrow--dark">{CONTACT_INFO.eyebrow}</p>
          <h2 className="section-heading" tabIndex={-1}>
            {CONTACT_INFO.heading}
          </h2>
          <p className="contact-section__message">{CONTACT_INFO.message}</p>
          <ul className="contact-section__details">
            <li>
              <span className="contact-section__detail-label">Email</span>
              {CONTACT_INFO.email}
            </li>
            <li>
              <span className="contact-section__detail-label">Phone</span>
              {CONTACT_INFO.phone}
            </li>
          </ul>
          <div className="contact-section__actions">
            <a href={`mailto:${CONTACT_INFO.email}`} className="btn btn--primary">
              Send email
            </a>
            <a href={`tel:${CONTACT_INFO.phone}`} className="btn btn--outline-dark">
              Call us
            </a>
          </div>
        </div>
        <footer className="site-footer">
          <span>{CONTACT_INFO.copyright}</span>
          <div className="site-footer__links">
            <a
              href="#contact"
              className="site-footer__link"
              data-nav="contact"
              onClick={(e) => handleAnchorNav(e, 'contact')}
            >
              Contact
            </a>
            <button
              type="button"
              className="site-footer__link site-footer__link--accent"
              data-nav="home"
              onClick={() => onNavigate('home')}
            >
              Back to top
            </button>
          </div>
        </footer>
      </div>
    </section>
  );
}
