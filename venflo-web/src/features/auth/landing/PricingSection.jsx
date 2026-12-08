import { Link } from 'react-router-dom';
import Icon from './Icon';
import Reveal from './Reveal';

const PREMIUM_FEATURES = [
  'Unlimited active projects & Pro Asset Library',
  'AI 4-corner venue capture and blueprint import',
  'Heuristic constraint solver and AI Auto-Fix',
  'Crowd simulation and flow analytics',
  'Preliminary RA 9514 report / PDF export',
];

const PREMIUM_USAGE = [
  ['AI tokens', '1,000,000 tokens'],
  ['AI venue captures', '10 captures'],
  ['AI blueprint generations', '5 generations'],
  ['Heuristic Auto-Fix & Auto-Arrange runs', '100 runs'],
  ['Crowd simulations & 2D heatmaps', '30 runs'],
  ['RA 9514 PDF & CSV exports', '25 exports'],
];

const PLANS = [
  {
    name: 'Free',
    tag: 'For getting started',
    description: 'Draw and check a venue before committing to a layout.',
    price: '₱0',
    cadence: 'forever',
    action: 'Start for free',
    features: [
      'Up to 2 active projects',
      'Standard floor plan and asset tools',
      'Live fire-code checks and violation details',
      'Fire Code knowledge base',
    ],
  },
  {
    name: 'Premium Monthly',
    tag: 'For full event planning',
    description: 'Capture, simulate, and prepare a report from the same plan.',
    price: '₱499',
    cadence: '/ month',
    sample: true,
    action: 'Create an account',
    features: PREMIUM_FEATURES,
    usage: PREMIUM_USAGE,
    featured: true,
  },
  {
    name: 'Premium Annual',
    tag: 'Best value',
    description: 'The same Premium toolkit, billed once for the year.',
    price: '₱4,790',
    cadence: '/ year',
    sample: true,
    action: 'Create an account',
    features: [
      ...PREMIUM_FEATURES,
      '2 months free compared to monthly billing',
      'Priority compliance rule & template updates',
    ],
    usage: PREMIUM_USAGE,
  },
];

const INCLUDED = [
  'RA 9514 checks',
  'Standard asset library',
  'Fire Code knowledge base',
];

export default function PricingSection() {
  return (
    <section className="lv-section lv-pricing" id="pricing" aria-labelledby="pricing-title">
      <div className="lv-shell">
        <Reveal className="lv-section-head lv-section-head--center lv-pricing-head">
          <span className="lv-eyebrow">Pricing</span>
          <h2 className="lv-h2" id="pricing-title">
            Plans That Grow <span className="lv-grad">with Your Events.</span>
          </h2>
          <p className="lv-section-note">
            Start with the layout. Add venue capture, simulation, auto-fix, and reporting when
            your events call for them.
          </p>
          <span className="lv-pricing-badge">
            <span className="lv-pricing-badge-dot" aria-hidden="true" />
            Free to start · Upgrade only when you need more
          </span>
        </Reveal>

        <div className="lv-price-grid">
          {PLANS.map((plan, index) => (
            <Reveal
              className={`lv-price-card${plan.featured ? ' lv-price-card--featured' : ''}`}
              key={plan.name}
              delay={index * 100}
            >
              <div className="lv-price-top">
                <span className="lv-card-kicker">{plan.tag}</span>
                <h3>{plan.name}</h3>
                <p>{plan.description}</p>
              </div>

              <div className="lv-price-amount">
                <strong>{plan.price}</strong>
                <span>
                  {plan.cadence}
                  {plan.sample && <small>sample price</small>}
                </span>
              </div>

              <Link
                to="/login"
                className={`lv-btn ${plan.featured ? 'lv-btn--primary' : 'lv-btn--ghost'} lv-price-action`}
              >
                {plan.action}
                <Icon name="arrowUpRight" size={15} />
              </Link>

              <span className="lv-price-list-label">
                {plan.featured ? 'Everything in Free, plus' : 'What you get'}
              </span>

              <ul className="lv-price-list">
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <span className="lv-price-check"><Icon name="check" size={13} /></span>
                    {feature}
                  </li>
                ))}
              </ul>

              {plan.usage?.length > 0 && (
                <div className="lv-price-usage">
                  <span className="lv-price-usage-title">Monthly usage</span>
                  <ul>
                    {plan.usage.map(([label, value]) => (
                      <li key={label}>
                        <span>{label}</span>
                        <strong>{value}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Reveal>
          ))}
        </div>

        <Reveal className="lv-price-included" delay={160}>
          <span className="lv-price-included-title">Every plan includes</span>
          {INCLUDED.map((item) => (
            <span className="lv-price-included-item" key={item}>
              <Icon name="check" size={13} />
              {item}
            </span>
          ))}
        </Reveal>

        <Reveal as="p" className="lv-pricing-note" delay={200}>
          Sample price for design preview only. Online billing and self-service Premium upgrades
          are not available yet; creating an account starts on Free.
        </Reveal>
      </div>
    </section>
  );
}
