import { useEffect, useState } from 'react';
import LandingNav from './landing/LandingNav';
import Hero from './landing/Hero';
import IntroSection from './landing/IntroSection';
import ChallengesSection from './landing/ChallengesSection';
import WorkflowSection from './landing/WorkflowSection';
import ContactSection from './landing/ContactSection';
import PricingSection from './landing/PricingSection';
import LandingFooter from './landing/LandingFooter';
import './LandingV2.css';

const THEME_KEY = 'venflo-landing-theme';

function readTheme() {
  if (typeof window === 'undefined') return 'dark';
  const fromUrl = new URLSearchParams(window.location.search).get('theme');
  if (fromUrl === 'light' || fromUrl === 'dark') return fromUrl;
  return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
}

export default function Landing() {
  const [theme, setTheme] = useState(readTheme);

  useEffect(() => {
    window.localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = () => setTheme((value) => (value === 'light' ? 'dark' : 'light'));

  return (
    <div className={`lv${theme === 'light' ? ' lv-theme-light' : ''}`} data-theme={theme}>
      <a className="lv-skip" href="#main-content">Skip to content</a>
      <LandingNav theme={theme} onToggleTheme={toggleTheme} />
      <main id="main-content">
        <Hero />
        <IntroSection />
        <ChallengesSection />
        <WorkflowSection />
        <PricingSection />
        <ContactSection />
      </main>
      <LandingFooter />
    </div>
  );
}
