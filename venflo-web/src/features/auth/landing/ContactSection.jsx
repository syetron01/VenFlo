import { useState } from 'react';
import Icon from './Icon';
import Reveal from './Reveal';

const POINTS = [
  'Share the venue and the type of event you are planning.',
  'Tell us where the layout or safety review feels stuck.',
  'We will follow up with the right next step.',
];

export default function ContactSection() {
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (event) => {
    event.preventDefault();
    event.currentTarget.reset();
    setSubmitted(true);
  };

  return (
    <section className="lv-section lv-contact" id="contact" aria-labelledby="contact-title">
      <div className="lv-shell">
        <div className="lv-contact-panel">
          <Reveal className="lv-contact-copy">
            <span className="lv-eyebrow">Contact</span>
            <h2 className="lv-h2" id="contact-title">
              Let&rsquo;s Plan Something <span className="lv-grad">Better.</span>
            </h2>
            <p className="lv-section-note">
              Planning a conference, exhibition, or another indoor event? Tell us about the venue
              and the questions you need answered before the layout is final.
            </p>

            <ul className="lv-contact-points">
              {POINTS.map((point, index) => (
                <li key={point}>
                  <span className="lv-contact-check"><Icon name="check" size={12} /></span>
                  <span>{point}</span>
                  <span className="lv-contact-index" aria-hidden="true">0{index + 1}</span>
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal className="lv-contact-card" delay={100}>
            <form className="lv-contact-form" onSubmit={handleSubmit}>
              <div className="lv-contact-row">
                <label htmlFor="contact-name">
                  <span>Name</span>
                  <input id="contact-name" name="name" type="text" autoComplete="name" required />
                </label>
                <label htmlFor="contact-email">
                  <span>Email</span>
                  <input id="contact-email" name="email" type="email" autoComplete="email" required />
                </label>
              </div>

              <label htmlFor="contact-event">
                <span>Event type</span>
                <select id="contact-event" name="event" defaultValue="">
                  <option value="">Select an event type</option>
                  <option>Conference</option>
                  <option>Trade exhibition</option>
                  <option>Corporate event</option>
                  <option>Other indoor event</option>
                </select>
              </label>

              <label htmlFor="contact-message">
                <span>How can we help?</span>
                <textarea
                  id="contact-message"
                  name="message"
                  rows="4"
                  placeholder="Tell us about the venue, the layout, or the safety question on your mind."
                  required
                />
              </label>

              <button type="submit" className="lv-btn lv-btn--primary lv-contact-submit">
                Send Message
                <Icon name="arrowUpRight" size={15} />
              </button>

              <p className="lv-contact-status" role="status" aria-live="polite">
                {submitted
                  ? 'Thank you — the form is working. Live message delivery is not connected yet.'
                  : 'This contact form is a preview and is not connected to a mailbox yet.'}
              </p>
            </form>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
