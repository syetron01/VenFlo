import { Link } from 'react-router-dom';
import Icon from './Icon';
import Reveal from './Reveal';

export default function Hero() {
  return (
    <section className="lv-hero" id="home" aria-labelledby="hero-title">
      <div className="lv-hero-glow" aria-hidden="true" />
      <div className="lv-shell">
        <Reveal className="lv-hero-copy">
          <span className="lv-pill">
            <span className="lv-pill-dot" aria-hidden="true" />
            Built for event planners and venue teams
          </span>

          <h1 className="lv-h1" id="hero-title">
            Plan Better Events.
            <br />
            <span className="lv-grad">Design Safer Spaces.</span>
          </h1>

          <p className="lv-hero-deck">
            From venue layouts to safety compliance, VenFlo helps event planners organize
            equipment, optimize event spaces, and evaluate crowd movement — all in one platform.
          </p>

          <div className="lv-hero-actions">
            <Link to="/login" className="lv-btn lv-btn--primary lv-btn--lg">
              Start a Project
              <Icon name="arrow" size={16} />
            </Link>
            <a href="#contact" className="lv-btn lv-btn--ghost lv-btn--lg">
              Contact Us
              <Icon name="arrowUpRight" size={16} />
            </a>
          </div>

          <p className="lv-hero-proof">
            One workspace for layout, equipment, safety, and flow.
          </p>
        </Reveal>

      </div>
    </section>
  );
}
