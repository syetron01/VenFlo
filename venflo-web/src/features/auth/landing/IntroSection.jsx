import Icon from './Icon';
import Reveal from './Reveal';

const PILLARS = [
  {
    icon: 'layout',
    title: 'Design with the room in mind',
    body: 'Turn a venue into a working plan, then place equipment where the space — and the flow — make sense.',
  },
  {
    icon: 'shield',
    title: 'Check safety as you go',
    body: 'Exits, aisles, and clearances are measured against your plan while you are still deciding.',
  },
];

export default function IntroSection() {
  return (
    <section className="lv-section lv-intro" aria-labelledby="intro-title">
      <div className="lv-shell">
        <Reveal className="lv-section-head lv-section-head--center">
          <span className="lv-eyebrow">Why VenFlo</span>
          <h2 className="lv-h2" id="intro-title">
            Everything You Need to Plan <span className="lv-grad">with Confidence.</span>
          </h2>
          <p className="lv-section-note">
            Event planning involves more than arranging tables and chairs. VenFlo brings layout
            design, equipment organization, and safety analysis together to help you make better
            planning decisions.
          </p>
        </Reveal>

        <div className="lv-intro-grid">
          <Reveal className="lv-intro-feature" delay={40}>
            <img
              src="/images/event-hall-editorial.jpg"
              alt="An event hall with arranged tables, open floor space, and visible exits"
              loading="lazy"
            />
            <div className="lv-intro-feature-shade" aria-hidden="true" />
            <div className="lv-intro-tag">One workspace</div>
            <div className="lv-intro-feature-copy">
              <span className="lv-eyebrow lv-eyebrow--light">The whole plan</span>
              <h3>Layout, equipment, and safety — finally in the same place.</h3>
              <p>
                No more juggling a floor plan, a checklist, and a separate code review. VenFlo
                keeps every decision connected to the space it affects.
              </p>
            </div>
            <div className="lv-intro-float">
              <span>Exits connected</span>
              <strong>4</strong>
            </div>
          </Reveal>

          <div className="lv-intro-side">
            {PILLARS.map((pillar, index) => (
              <Reveal className="lv-intro-card" key={pillar.title} delay={100 + index * 90}>
                <span className="lv-icon-tile"><Icon name={pillar.icon} size={20} /></span>
                <h3>{pillar.title}</h3>
                <p>{pillar.body}</p>
              </Reveal>
            ))}

            <Reveal className="lv-intro-metric" delay={240}>
              <span className="lv-intro-metric-label">Every change</span>
              <strong>Re-checked</strong>
              <p>Aisle widths, exit clearances, and travel distances re-run automatically.</p>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
