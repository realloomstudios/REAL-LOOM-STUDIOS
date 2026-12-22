import type {
  ContactInfo,
  CreatorProfile,
  HeroScreenItem,
  NavItem,
  ProjectItem,
} from '../types/portfolio';

export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'projects', label: 'Projects', href: '#projects' },
  { id: 'team', label: 'Team', href: '#team' },
] as const;

export const HERO_SCREENS: readonly HeroScreenItem[] = [
  {
    index: 0,
    frameLabel: 'FRAME 01',
    previewLabel: 'Preview coming soon',
    sublabel: 'Project 01',
  },
  {
    index: 1,
    frameLabel: 'FRAME 02',
    previewLabel: 'Preview coming soon',
    sublabel: 'Project 02',
  },
  {
    index: 2,
    frameLabel: 'FRAME 03',
    previewLabel: 'Preview coming soon',
    sublabel: 'Project 03',
  },
] as const;

export const PROJECTS: readonly ProjectItem[] = [
  {
    index: 0,
    stepLabel: '01',
    frameLabel: 'FRAME 01',
    creator: 'Creator 01',
    title: 'Project 01',
    description:
      'Spatial interface study exploring layered depth, crisp typography, and restrained motion for editorial web experiences.',
    previewLabel: 'Preview coming soon',
    stageSublabel: 'Project 01 · Creator 01',
    stackedSublabel: 'Creator 01',
  },
  {
    index: 1,
    stepLabel: '02',
    frameLabel: 'FRAME 02',
    creator: 'Creator 02',
    title: 'Project 02',
    description:
      'Interactive frontend architecture designed around tactile transitions, responsive grids, and clear visual hierarchy.',
    previewLabel: 'Preview coming soon',
    stageSublabel: 'Project 02 · Creator 02',
    stackedSublabel: 'Creator 02',
  },
  {
    index: 2,
    stepLabel: '03',
    frameLabel: 'FRAME 03',
    creator: 'Creator 03',
    title: 'Project 03',
    description:
      'Component-driven design system pairing high-contrast branding with lightweight CSS 3D stage choreography.',
    previewLabel: 'Preview coming soon',
    stageSublabel: 'Project 03 · Creator 03',
    stackedSublabel: 'Creator 03',
  },
] as const;

export const CREATORS: readonly CreatorProfile[] = [
  {
    index: 0,
    initials: 'C1',
    name: 'Creator 01',
    role: 'Frontend Architect',
    bio: 'Focuses on layout systems, accessible interaction patterns, and crisp visual geometry.',
  },
  {
    index: 1,
    initials: 'C2',
    name: 'Creator 02',
    role: 'Motion & Interface Designer',
    bio: 'Crafts scroll choreography, spatial transitions, and responsive 3D presentation.',
  },
  {
    index: 2,
    initials: 'C3',
    name: 'Creator 03',
    role: 'UI Systems Engineer',
    bio: 'Builds modular frontend components with performance budgets and keyboard-first ergonomics.',
  },
] as const;

export const CONTACT_INFO: ContactInfo = {
  eyebrow: 'Get in Touch',
  heading: "Let's Connect",
  message:
    'Have a frontend project in mind or want to collaborate with Loom Studios? Reach out directly by email or phone.',
  email: 'test@gmail.com',
  phone: '9999999999',
  copyright: '© 2026 Loom Studios',
} as const;
