import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';
import logoUrl from '../../../assets/logo.png';
import { NAV_LINKS } from './data';

export default function LandingNav({ theme, onToggleTheme }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const isLight = theme === 'light';

  return (
    <header className="lv-nav-shell">
      <nav className="lv-nav" aria-label="Primary">
        <Link to="/" className="lv-brand" aria-label="VenFlo home">
          <span className="lv-brand-mark" aria-hidden="true">
            <img src={logoUrl} alt="" className="brand-logo-img" />
          </span>
          <span className="lv-wordmark">VenFlo</span>
        </Link>

        <div className="lv-nav-links">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href}>{link.label}</a>
          ))}
        </div>

        <div className="lv-nav-actions">
          <Link to="/login" className="lv-btn lv-btn--primary">
            Get Started
            <Icon name="arrow" size={15} />
          </Link>
        </div>

        <div className="lv-nav-trail">
          <button
            type="button"
            className="lv-theme-toggle"
            aria-label={isLight ? 'Switch to black mode' : 'Switch to light mode'}
            aria-pressed={isLight}
            title={isLight ? 'Switch to black mode' : 'Switch to light mode'}
            onClick={onToggleTheme}
          >
            <Icon name={isLight ? 'moon' : 'sun'} size={17} />
          </button>

          <button
            type="button"
            className="lv-nav-toggle"
            aria-expanded={open}
            aria-controls="lv-mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((value) => !value)}
          >
            <Icon name={open ? 'close' : 'menu'} size={20} />
          </button>
        </div>
      </nav>

      {open && (
        <div id="lv-mobile-menu" className="lv-mobile-menu">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} onClick={close}>{link.label}</a>
          ))}
          <div className="lv-mobile-actions">
            <Link to="/login" className="lv-btn lv-btn--primary" onClick={close}>
              Get Started
              <Icon name="arrow" size={15} />
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
