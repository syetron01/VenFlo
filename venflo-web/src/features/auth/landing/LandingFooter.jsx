import { Link } from 'react-router-dom';
import logoUrl from '../../../assets/logo.png';

const PRODUCT_LINKS = [
  { href: '#challenges', label: 'Challenges' },
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#contact', label: 'Contact' },
  { href: '#pricing', label: 'Pricing' },
];

const PLATFORM_LINKS = [
  { href: '#how-it-works', label: 'Floor Planning' },
  { href: '#how-it-works', label: 'Safety Compliance' },
  { href: '#how-it-works', label: 'Crowd Simulation' },
  { href: '#how-it-works', label: 'Safety Reports' },
];

export default function LandingFooter() {
  return (
    <footer className="lv-footer">
      <div className="lv-shell">
        <div className="lv-footer-grid">
          <div className="lv-footer-brand">
            <Link to="/" className="lv-brand" aria-label="VenFlo home">
              <span className="lv-brand-mark" aria-hidden="true">
                <img src={logoUrl} alt="" className="brand-logo-img" />
              </span>
              <span className="lv-wordmark">VenFlo</span>
            </Link>
            <p>
              Plan better events and design safer spaces with layout design, equipment
              organization, and safety analysis in one workspace.
            </p>
            <span className="lv-footer-badge">RA 9514 · RIRR 2019</span>
          </div>

          <nav className="lv-footer-col" aria-label="Product">
            <span className="lv-footer-title">Product</span>
            {PRODUCT_LINKS.map((link) => (
              <a key={link.label} href={link.href}>{link.label}</a>
            ))}
          </nav>

          <nav className="lv-footer-col" aria-label="Platform">
            <span className="lv-footer-title">Platform</span>
            {PLATFORM_LINKS.map((link) => (
              <a key={link.label} href={link.href}>{link.label}</a>
            ))}
          </nav>

          <nav className="lv-footer-col" aria-label="Account">
            <span className="lv-footer-title">Account</span>
            <Link to="/login">Get Started</Link>
            <Link to="/register">Create Account</Link>
            <span>University of Cebu · 2026</span>
          </nav>
        </div>

        <div className="lv-footer-bottom">
          <span>© 2026 VenFlo · SlugCats. All rights reserved.</span>
          <span>Preliminary checks only. Final approval rests with the authority having jurisdiction.</span>
        </div>
      </div>
    </footer>
  );
}
