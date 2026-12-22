import { useCallback, useEffect, useRef, useState } from 'react';
import { initPortfolioAnimations } from './animations/animations';
import { Contact } from './components/Contact';
import { Hero } from './components/Hero';
import { LoomCinema } from './components/LoomCinema';
import { Navbar } from './components/Navbar';
import { Projects } from './components/Projects';
import { Team } from './components/Team';
import type {
  NavSectionId,
  PortfolioAnimationController,
  SectionId,
} from './types/portfolio';

export function App() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<PortfolioAnimationController | null>(null);
  const [activeSection, setActiveSection] = useState<NavSectionId>('home');
  const [activeProjectStep, setActiveProjectStep] = useState<number>(0);

  useEffect(() => {
    const rootEl = rootRef.current;
    if (!rootEl) return;

    const controller = initPortfolioAnimations(rootEl, {
      onActiveStepChange: setActiveProjectStep,
      onActiveSectionChange: setActiveSection,
    });
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  const handleNavigate = useCallback((sectionId: SectionId) => {
    if (sectionId === 'home' || sectionId === 'projects' || sectionId === 'team') {
      setActiveSection(sectionId);
    }
    controllerRef.current?.navigateTo(sectionId);
  }, []);

  const handleSelectProjectStep = useCallback((stepIndex: number) => {
    controllerRef.current?.goToProjectStep(stepIndex);
  }, []);

  return (
    <div ref={rootRef}>
      <Navbar activeSection={activeSection} onNavigate={handleNavigate} />
      <main>
        <LoomCinema />
        <Hero onNavigate={handleNavigate} />
        <Projects activeStep={activeProjectStep} onSelectStep={handleSelectProjectStep} />
        <Team />
        <Contact onNavigate={handleNavigate} />
      </main>
    </div>
  );
}

export default App;
