export type NavSectionId = 'home' | 'projects' | 'team';

export type SectionId = NavSectionId | 'contact';

export interface NavItem {
  readonly id: NavSectionId;
  readonly label: string;
  readonly href: `#${NavSectionId}`;
}

export interface HeroScreenItem {
  readonly index: 0 | 1 | 2;
  readonly frameLabel: string;
  readonly previewLabel: string;
  readonly sublabel: string;
}

export interface ProjectItem {
  readonly index: 0 | 1 | 2;
  readonly stepLabel: string;
  readonly frameLabel: string;
  readonly creator: string;
  readonly title: string;
  readonly description: string;
  readonly previewLabel: string;
  readonly stageSublabel: string;
  readonly stackedSublabel: string;
}

export interface CreatorProfile {
  readonly index: 0 | 1 | 2;
  readonly initials: string;
  readonly name: string;
  readonly role: string;
  readonly bio: string;
}

export interface ContactInfo {
  readonly eyebrow: string;
  readonly heading: string;
  readonly message: string;
  readonly email: string;
  readonly phone: string;
  readonly copyright: string;
}

export interface PortfolioAnimationCallbacks {
  readonly onActiveStepChange: (stepIndex: number) => void;
  readonly onActiveSectionChange: (sectionId: NavSectionId) => void;
}

export interface PortfolioAnimationController {
  readonly navigateTo: (sectionId: SectionId) => void;
  readonly goToProjectStep: (stepIndex: number) => void;
  readonly destroy: () => void;
}
