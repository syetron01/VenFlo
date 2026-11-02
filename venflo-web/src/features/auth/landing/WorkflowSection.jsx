import Icon from './Icon';
import Reveal from './Reveal';
import { STEPS } from './data';

export default function WorkflowSection() {
  return (
    <section className="lv-section lv-workflow" id="how-it-works" aria-labelledby="workflow-title">
      <div className="lv-shell">
        <Reveal className="lv-section-head lv-section-head--center">
          <span className="lv-eyebrow">How it works</span>
          <h2 className="lv-h2" id="workflow-title">
            From Venue to Event-Ready in <span className="lv-grad">a Few Steps.</span>
          </h2>
          <p className="lv-section-note">
            A clear path from an empty room to a plan you can review, share, and act on — without
            losing the details along the way.
          </p>
        </Reveal>

        <div className="lv-step-grid">
          <span className="lv-step-line" aria-hidden="true" />
          {STEPS.map((step, index) => (
            <Reveal className="lv-step-card" key={step.title} delay={(index % 3) * 80}>
              <div className="lv-step-top">
                <span className="lv-step-number">{String(index + 1).padStart(2, '0')}</span>
                <span className="lv-step-icon"><Icon name={step.icon} size={19} /></span>
              </div>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
