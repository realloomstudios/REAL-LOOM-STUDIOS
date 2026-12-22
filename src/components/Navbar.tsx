import type { MouseEvent } from 'react';
import { NAV_ITEMS } from '../data/portfolioData';
import type { NavSectionId, SectionId } from '../types/portfolio';
import { BrandLogo } from './BrandLogo';
import '../styles/navbar.css';

export interface NavbarProps {
  readonly activeSection: NavSectionId;
  readonly onNavigate: (sectionId: SectionId) => void;
}

export function Navbar({ activeSection, onNavigate }: NavbarProps) {
  const handleNavClick = (event: MouseEvent<HTMLAnchorElement>, sectionId: SectionId) => {
    event.preventDefault();
    onNavigate(sectionId);
  };

  return (
    <header className="navbar" data-navbar>
      <div className="container navbar__inner">
        <a
          href="#home"
          className="navbar__brand"
          data-nav="home"
          aria-label="Real Loom Studios — Back to top"
          onClick={(e) => handleNavClick(e, 'home')}
        >
          <BrandLogo />
          <span className="navbar__brand-text">Real Loom Studios</span>
        </a>
        <nav aria-label="Primary navigation">
          <ul className="navbar__list">
            {NAV_ITEMS.map((item) => (
              <li key={item.id}>
                <a
                  href={item.href}
                  className={
                    activeSection === item.id
                      ? 'navbar__link navbar__link--active'
                      : 'navbar__link'
                  }
                  data-nav={item.id}
                  onClick={(e) => handleNavClick(e, item.id)}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
