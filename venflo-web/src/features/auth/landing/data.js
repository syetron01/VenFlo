/* Content used by the public landing page. Figures quoted here mirror the
   values the compliance engine actually enforces (see migrations 002 + 004). */

export const NAV_LINKS = [
  { href: '#home', label: 'Home' },
  { href: '#challenges', label: 'Challenges' },
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#contact', label: 'Contact' },
];

export const CHALLENGES = [
  {
    icon: 'map',
    title: 'Complex Venue Layouts',
    body: 'Making the best use of the space you have — every corner, wall, and opening.',
    visual: 'venue',
    span: 'wide',
  },
  {
    icon: 'layout',
    title: 'Equipment Organization',
    body: 'Arranging tables, chairs, stages, booths, and other resources without creating dead space.',
    visual: 'assets',
    span: 'narrow',
  },
  {
    icon: 'shield',
    title: 'Safety Considerations',
    body: 'Accounting for emergency exits, accessible pathways, and clear escape routes.',
    visual: 'exits',
    span: 'narrow',
  },
  {
    icon: 'activity',
    title: 'Crowd Movement',
    body: 'Understanding where attendees may crowd, queue, and slow each other down.',
    visual: 'crowd',
    span: 'wide',
  },
];

export const STEPS = [
  {
    icon: 'layout',
    title: 'Create Your Project',
    body: 'Start a project and select your event venue.',
  },
  {
    icon: 'scan',
    title: 'Capture Your Venue',
    body: 'Upload or capture venue images and provide the venue information.',
  },
  {
    icon: 'map',
    title: 'Design Your Layout',
    body: 'Arrange equipment and use AI-assisted placement recommendations.',
  },
  {
    icon: 'shield',
    title: 'Evaluate Safety',
    body: 'Review exits, pathways, and applicable safety requirements.',
  },
  {
    icon: 'activity',
    title: 'Simulate and Analyze',
    body: 'Explore crowd movement, heatmaps, and evacuation analysis.',
  },
  {
    icon: 'file',
    title: 'Generate Reports',
    body: 'Review your results and generate reports for the team.',
  },
];
