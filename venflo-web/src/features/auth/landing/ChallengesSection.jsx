import Icon from './Icon';
import Reveal from './Reveal';
import { CHALLENGES } from './data';

function ChallengeVisual({ kind }) {
  if (kind === 'venue') {
    return (
      <div className="lv-cv lv-cv--venue" aria-hidden="true">
        <span className="lv-cv-wall lv-cv-wall--top" />
        <span className="lv-cv-wall lv-cv-wall--left" />
        <span className="lv-cv-wall lv-cv-wall--right" />
        <span className="lv-cv-wall lv-cv-wall--bottom" />
        <span className="lv-cv-door" />
        <span className="lv-cv-dim">13.00 m</span>
      </div>
    );
  }

  if (kind === 'assets') {
    return (
      <div className="lv-cv lv-cv--assets" aria-hidden="true">
        <span>Table</span>
        <span>Booth</span>
        <span>Stage</span>
        <span>Chair</span>
        <span>Screen</span>
        <span>Aisle</span>
      </div>
    );
  }

  if (kind === 'exits') {
    return (
      <div className="lv-cv lv-cv--exits" aria-hidden="true">
        <span className="lv-cv-exit lv-cv-exit--a">Exit A</span>
        <span className="lv-cv-exit lv-cv-exit--b">Exit B</span>
        <span className="lv-cv-path" />
        <span className="lv-cv-clear">1.50 m clear</span>
      </div>
    );
  }

  return (
    <div className="lv-cv lv-cv--crowd" aria-hidden="true">
      {Array.from({ length: 24 }).map((_, index) => (
        <i key={index} style={{ '--d': `${(index % 7) * 0.11}s` }} />
      ))}
      <span className="lv-cv-bottleneck">Bottleneck</span>
    </div>
  );
}

export default function ChallengesSection() {
  return (
    <section className="lv-section lv-challenges" id="challenges" aria-labelledby="challenges-title">
      <div className="lv-shell">
        <Reveal className="lv-section-head lv-section-head--center">
          <span className="lv-eyebrow">The planning reality</span>
          <h2 className="lv-h2" id="challenges-title">
            Every Event Comes with <span className="lv-grad">Planning Challenges.</span>
          </h2>
          <p className="lv-section-note">
            The room is only part of the job. The way you fill it changes how people move, how the
            event feels, and how prepared you are for the unexpected.
          </p>
        </Reveal>

        <div className="lv-challenge-grid">
          {CHALLENGES.map((item, index) => (
            <Reveal
              className={`lv-challenge-card lv-challenge-card--${item.span}`}
              key={item.title}
              delay={index * 80}
            >
              <div className="lv-challenge-copy">
                <span className="lv-icon-tile"><Icon name={item.icon} size={20} /></span>
                <span className="lv-challenge-index">0{index + 1}</span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </div>
              <ChallengeVisual kind={item.visual} />
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
