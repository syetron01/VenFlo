import { Link } from 'react-router-dom';
import LandingDepth from './LandingDepth';
import './Landing.css';

/* The seven rules the engine actually enforces, mirroring the FireCodeRule
   rows seeded in migrations 002 + 004. Values and citations are the verified
   RA 9514 RIRR 2019 figures — this table is the product's substance, so it is
   printed rather than summarized. */
const SCHEDULE = [
  { metric: 'Exit_Width_Min', rule: 'Minimum exit width', limit: '0.915', unit: 'm', op: 'min', cite: 'RIRR 2019 · Rule 10 Div. 5', level: 'mandatory' },
  { metric: 'Aisle_Width_Min', rule: 'Minimum aisle width', limit: '1.12', unit: 'm', op: 'min', cite: 'RIRR 2019 · Rule 10', level: 'mandatory' },
  { metric: 'Exit_Clearance_Min', rule: 'Exit clearance zone buffer', limit: '1.50', unit: 'm', op: 'min', cite: 'RIRR 2019 · 10.2.5.2.B', level: 'recommended' },
  { metric: 'Occupant_Load_Factor', rule: 'Occupant load — assembly, no fixed seats', limit: '0.65', unit: 'm²/person', op: 'min', cite: 'RIRR 2019 · 10.2.8.1.A', level: 'mandatory' },
  { metric: 'Travel_Dist_Max', rule: 'Travel distance to nearest exit', limit: '30.0', unit: 'm', op: 'max', cite: 'RIRR 2019 · 10.2.8.2.C', level: 'mandatory' },
  { metric: 'Extinguisher_Spacing_Max', rule: 'Travel distance to a fire extinguisher (outer ceiling)', limit: '15.0', unit: 'm', op: 'max', cite: 'RIRR 2019 · 10.2.6.9 Tables 7–8', level: 'mandatory' },
  { metric: 'DeadEnd_Corridor_Max', rule: 'Dead-end corridor depth', limit: '6.0', unit: 'm', op: 'max', cite: 'RIRR 2019 · 10.2.5.2.E', level: 'recommended' },
];

const STAGES = [
  {
    name: 'Capture',
    title: 'Photograph four corners',
    body: 'Stand in each corner of the room and shoot. VenFlo returns a scaled 2D plan with the walls and openings placed.',
    tier: 'Premium',
  },
  {
    name: 'Place',
    title: 'Arrange the floor',
    body: 'Drag tables, booths, and stages onto the plan, or hand the room to the constraint solver and adjust what it proposes.',
    tier: 'Free + Premium tools',
  },
  {
    name: 'Check',
    title: 'Read the violations',
    body: 'Every move re-runs the rule engine. Flags land on the plan at the spot that caused them, with the measurement that failed.',
    tier: 'Free',
  },
  {
    name: 'Export',
    title: 'Export the preliminary report',
    body: 'Produce the preliminary RA 9514 compliance report as a PDF. Each finding carries its code section, its threshold, and the value measured on your plan.',
    tier: 'Premium',
  },
];

/* --- Hero figure ---------------------------------------------------------
   An inline plan that plots itself in, measures its own aisle at 0.90 m,
   red-lines it against Aisle_Width_Min, then moves the table row and
   re-measures at 1.25 m. Geometry is drawn at 40 user units per meter:
   a 13.00 × 8.00 m room with walls 0.25 m thick.
   ------------------------------------------------------------------------- */
function PlanFigure() {
  const rowX = [180, 300, 420, 540];

  return (
    <svg
      className="lp-plan-svg"
      viewBox="35 30 655 470"
      role="img"
      aria-label="An event floor plan drawing itself. VenFlo measures the aisle between two rows of tables at 0.90 metres, flags it against the RA 9514 minimum aisle width of 1.12 metres, then moves the lower row and re-measures the aisle at 1.25 metres — cleared."
    >
      <g className="lp-plan">
        {/* Wall poché, filling in behind the linework */}
        <path
          className="lp-wall-fill"
          fillRule="evenodd"
          d="M80,90 H620 V430 H80 Z M90,100 H610 V420 H90 Z"
        />

        {/* Openings knocked out of the wall band */}
        <g className="lp-detail">
          <rect className="lp-knockout" x="326" y="419" width="48" height="12" />
          <rect className="lp-knockout" x="501" y="89" width="37" height="12" />
          <rect className="lp-knockout" x="79" y="150" width="12" height="60" />
          <rect className="lp-knockout" x="79" y="310" width="12" height="60" />
          <rect className="lp-knockout" x="609" y="150" width="12" height="60" />
          <rect className="lp-knockout" x="609" y="310" width="12" height="60" />
        </g>

        {/* Wall lines, broken at every opening — these ink in first */}
        <path
          className="lp-wall-line"
          d="M80,90 H501 M538,90 H620 M90,100 H501 M538,100 H610
             M80,430 H326 M374,430 H620 M90,420 H326 M374,420 H610
             M80,90 V150 M80,210 V310 M80,370 V430
             M90,100 V150 M90,210 V310 M90,370 V420
             M620,90 V150 M620,210 V310 M620,370 V430
             M610,100 V150 M610,210 V310 M610,370 V420"
        />

        <g className="lp-detail">
          {/* Jambs */}
          <path
            className="lp-jamb"
            d="M326,420 V430 M374,420 V430 M501,90 V100 M538,90 V100
               M80,150 H90 M80,210 H90 M80,310 H90 M80,370 H90
               M610,150 H620 M610,210 H620 M610,310 H620 M610,370 H620"
          />

          {/* Glazing */}
          <path
            className="lp-glazing"
            d="M85,150 V210 M85,310 V370 M615,150 V210 M615,310 V370"
          />

          {/* Entrance, bottom wall — 1.20 m leaf, hinged left, swinging in */}
          <path className="lp-swing" d="M374,420 A48,48 0 0 0 326,372" />
          <line className="lp-leaf lp-leaf--entry" x1="326" y1="420" x2="326" y2="372" />

          {/* Exit, top wall — 0.915 m leaf, hinged left, swinging out */}
          <path className="lp-swing" d="M538,90 A37,37 0 0 0 501,53" />
          <line className="lp-leaf lp-leaf--exit" x1="501" y1="90" x2="501" y2="53" />

          {/* Overall dimensions */}
          <path className="lp-ext-line" d="M80,430 V468 M620,430 V468" />
          <path className="lp-dim-line" d="M80,460 H620 M74,466 L86,454 M614,466 L626,454" />
          <rect className="lp-knockout" x="316" y="450" width="68" height="20" />
          <text className="lp-dim-text" x="350" y="464" textAnchor="middle">13.00 m</text>

          <path className="lp-ext-line" d="M620,90 H668 M620,430 H668" />
          <path className="lp-dim-line" d="M660,90 V430 M654,96 L666,84 M654,436 L666,424" />
          <rect className="lp-knockout" x="650" y="226" width="20" height="68" />
          <text
            className="lp-dim-text"
            x="660"
            y="260"
            textAnchor="middle"
            transform="rotate(-90 660 260)"
          >
            8.00 m
          </text>
        </g>

        {/* Seating — 1.80 m round tables */}
        <g>
          {rowX.map((cx, i) => (
            <circle key={`a${cx}`} className="lp-table" style={{ '--i': i }} cx={cx} cy="200" r="36" />
          ))}
        </g>
        <g className="lp-row-b">
          {rowX.map((cx, i) => (
            <circle key={`b${cx}`} className="lp-table" style={{ '--i': i + 4 }} cx={cx} cy="308" r="36" />
          ))}
        </g>

        {/* Aisle clearance — measured under the 1.12 m minimum */}
        <g className="lp-dim lp-dim--bad">
          <rect className="lp-band" x="90" y="236" width="520" height="36" />
          <path className="lp-dim-line" d="M240,236 V272 M234,242 L246,230 M234,278 L246,266 M240,254 H262" />
          <rect className="lp-chip-box" x="262" y="243" width="104" height="22" rx="2" />
          <text className="lp-chip-text" x="314" y="258.5" textAnchor="middle">0.90 m</text>
        </g>

        {/* Aisle clearance — re-measured after the row moves */}
        <g className="lp-dim lp-dim--good">
          <rect className="lp-band" x="90" y="236" width="520" height="50" />
          <path className="lp-dim-line" d="M240,236 V286 M234,242 L246,230 M234,292 L246,280 M240,261 H262" />
          <rect className="lp-chip-box" x="262" y="250" width="104" height="22" rx="2" />
          <text className="lp-chip-text" x="314" y="265.5" textAnchor="middle">1.25 m</text>
        </g>

        {/* Violation marker, dropped where the measurement failed */}
        <g className="lp-pin">
          <circle className="lp-pin-ring" cx="560" cy="254" r="12" />
          <text className="lp-pin-glyph" x="560" y="259" textAnchor="middle">!</text>
        </g>
      </g>
    </svg>
  );
}

export default function Landing() {
  return (
    <div className="lp">
      <a className="lp-skip" href="#main-content">Skip to content</a>
      <header className="lp-shell">
        <nav className="lp-nav">
          <div className="lp-brand">
            <span className="lp-wordmark">VenFlo</span>
            <span className="lp-tag">Sheet A-001 · Scale 1:100</span>
          </div>
          <div className="lp-nav-links" aria-label="Page sections">
            <a href="#workflow">How it works</a>
            <a href="#rules">The rules</a>
            <a href="#pricing">Pricing</a>
          </div>
          <div className="lp-nav-actions">
            <Link to="/login" className="lp-btn lp-btn--ghost">Log in</Link>
            <Link to="/register" className="lp-btn lp-btn--primary">Start a floor plan</Link>
          </div>
        </nav>
      </header>

      <main id="main-content">
        {/* Hero */}
        <section className="lp-shell lp-hero">
          <div className="lp-hero-copy">
            <span className="lp-eyebrow lp-tag">RA 9514 · RIRR 2019 · Rule 10</span>
            <h1 className="lp-h1">Measure the aisle before <em>the&nbsp;inspector</em> does.</h1>
            <p className="lp-deck">
              VenFlo checks every aisle, exit clearance, and egress path in your event layout
              against the Fire Code of the Philippines — while you are still drawing it. Each
              flag names the measurement that failed and the section it came from.
            </p>
            <div className="lp-hero-actions">
              <Link to="/register" className="lp-btn lp-btn--primary lp-btn--lg">Start a floor plan</Link>
              <a href="#workflow" className="lp-btn lp-btn--ghost lp-btn--lg">See how it works <span aria-hidden="true">↘</span></a>
            </div>
            <p className="lp-hero-footnote">Built for event planners working with the Fire Code of the Philippines.</p>
          </div>

          <figure className="lp-figure">
            <div className="lp-figure-head">
              <span className="lp-tag">Trade hall B · 13.00 × 8.00 m</span>
              <span className="lp-tag">Live check</span>
            </div>

            <PlanFigure />

            <figcaption className="lp-figure-foot">
              <div className="lp-stamp" aria-hidden="true">
                <div className="lp-stamp-state lp-stamp--flag">
                  <span className="lp-stamp-mark">!</span>
                  <span className="lp-stamp-text">
                    <span className="lp-stamp-title">Aisle_Width_Min — 0.90 m measured</span>
                    <span className="lp-stamp-note">Requires 1.12 m · RIRR 2019, Rule 10 · mandatory</span>
                  </span>
                </div>
                <div className="lp-stamp-state lp-stamp--ok">
                  <span className="lp-stamp-mark">✓</span>
                  <span className="lp-stamp-text">
                    <span className="lp-stamp-title">Aisle_Width_Min — 1.25 m measured</span>
                    <span className="lp-stamp-note">Clear of the 1.12 m minimum · row 2 moved 0.35 m</span>
                  </span>
                </div>
              </div>
            </figcaption>
          </figure>
        </section>

        {/* A venue in the real world, paired with the plan it becomes. */}
        <section className="lp-showcase" aria-labelledby="showcase-title">
          <div className="lp-shell lp-showcase-shell">
            <div className="lp-showcase-topline">
              <span className="lp-tag">From venue to verified layout</span>
              <span className="lp-tag">Spatial planning / 01</span>
            </div>
            <div className="lp-showcase-frame">
              <img src="/images/event-hall-editorial.png" alt="An event hall with tables, clear floor space, and visible exits" loading="lazy" />
              <div className="lp-showcase-grid" aria-hidden="true" />
              <LandingDepth />
              <div className="lp-showcase-corner lp-showcase-corner--tl" aria-hidden="true" />
              <div className="lp-showcase-corner lp-showcase-corner--br" aria-hidden="true" />
              <div className="lp-showcase-copy">
                <span className="lp-tag">The room is the starting point</span>
                <h2 id="showcase-title">See the space.<br /><em>Plan the flow.</em></h2>
                <p>Turn a venue into a working floor plan, then see how each table, aisle, and exit changes the measurements.</p>
              </div>
              <div className="lp-showcase-measure" aria-hidden="true"><span>EXIT PATH</span><strong>30.0 m max</strong></div>
            </div>
            <p className="lp-showcase-caption">Concept image illustrating an event venue. Measurements shown are VenFlo design examples, not measurements of this photograph.</p>
          </div>
        </section>

        {/* The schedule */}
        <section className="lp-shell lp-section" id="rules">
          <div className="lp-divider"><span className="lp-tag">Compliance schedule</span></div>

          <div className="lp-section-head">
            <h2 className="lp-h2">Seven rules, re-run on every change</h2>
            <p className="lp-section-note">
              The engine is deterministic, not a model. These are the thresholds it holds a
              layout to, and the sources it cites when one is missed.
            </p>
          </div>

          <table className="lp-schedule">
            <thead>
              <tr>
                <th scope="col">Metric</th>
                <th scope="col">Rule</th>
                <th scope="col">Limit</th>
                <th scope="col">Source</th>
                <th scope="col">Level</th>
              </tr>
            </thead>
            <tbody>
              {SCHEDULE.map((r) => (
                <tr key={r.metric}>
                  <td className="lp-cell-metric">{r.metric}</td>
                  <td className="lp-cell-rule">{r.rule}</td>
                  <td className="lp-cell-limit">
                    {r.op === 'min' ? '≥' : '≤'} {r.limit}<span>{r.unit}</span>
                  </td>
                  <td className="lp-cell-cite">{r.cite}</td>
                  <td>
                    <span className={`lp-level lp-level--${r.level}`}>{r.level}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Inverted sheet — the sequence */}
        <section className="lp-paper" id="workflow">
          <div className="lp-shell lp-section">
            <div className="lp-divider"><span className="lp-tag">Sequence</span></div>

            <div className="lp-section-head">
              <h2 className="lp-h2">From an empty room to a preliminary report</h2>
              <p className="lp-section-note">
                Four stages, in order. Free gives you a floor plan and live checks;
                Premium adds capture, solver tools, simulation, and export.
              </p>
            </div>

            <ol className="lp-stages">
              {STAGES.map((s) => (
                <li key={s.name} className="lp-stage">
                  <div className="lp-stage-name">{s.name}</div>
                  <h3 className="lp-stage-title">{s.title}</h3>
                  <p className="lp-stage-body">{s.body}</p>
                  <span className="lp-stage-tier">{s.tier}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* The tier split is real; the price is an illustrative launch figure. */}
        <section className="lp-shell lp-section lp-pricing" id="pricing">
          <div className="lp-divider"><span className="lp-tag">Pricing</span></div>
          <div className="lp-section-head">
            <h2 className="lp-h2">Start with the plan. Add the deeper analysis when you need it.</h2>
            <p className="lp-section-note">Two ways to work with the same measured floor plan. The Premium amount below is a sample price while billing is being prepared.</p>
          </div>
          <div className="lp-pricing-grid">
            <article className="lp-price-card">
              <div className="lp-price-top"><span className="lp-tag">For getting started</span><h3>Free</h3><p>Draw and check a venue before committing to a layout.</p></div>
              <div className="lp-price-amount"><strong>₱0</strong><span>/ month</span></div>
              <Link to="/register" className="lp-btn lp-btn--ghost lp-price-action">Start for free <span aria-hidden="true">↗</span></Link>
              <ul className="lp-price-list">
                <li>Up to 2 active projects</li>
                <li>Standard floor plan and asset tools</li>
                <li>Live fire-code checks and violation details</li>
                <li>Fire Code knowledge base</li>
              </ul>
            </article>
            <article className="lp-price-card lp-price-card--premium">
              <div className="lp-price-top"><span className="lp-tag">For full event planning</span><h3>Premium</h3><p>Capture, simulate, and prepare a report from the same plan.</p></div>
              <div className="lp-price-amount"><strong>₱499</strong><span>/ month <small>sample price</small></span></div>
              <Link to="/register" className="lp-btn lp-btn--primary lp-price-action">Create an account <span aria-hidden="true">↗</span></Link>
              <ul className="lp-price-list">
                <li>Unlimited active projects and Pro assets</li>
                <li>AI venue capture and layout assistance</li>
                <li>Crowd simulation and flow analytics</li>
                <li>Preliminary RA 9514 report export</li>
              </ul>
            </article>
          </div>
          <p className="lp-pricing-note">Sample price for design preview only. Online billing and self-service Premium upgrades are not available yet; creating an account starts on Free.</p>
        </section>

        <section className="lp-shell lp-section lp-questions" aria-labelledby="questions-title">
          <div className="lp-divider"><span className="lp-tag">Good to know</span></div>
          <div className="lp-section-head">
            <h2 className="lp-h2" id="questions-title">Before you bring a plan on site</h2>
            <p className="lp-section-note">The measurements support planning and review. They do not replace the authority of a site inspection.</p>
          </div>
          <div className="lp-question-list">
            <div><h3>Does a passing check mean BFP approval?</h3><p>No. VenFlo produces preliminary checks from the geometry and inputs you provide. Final approval belongs to the relevant authority.</p></div>
            <div><h3>Can I change an automatic suggestion?</h3><p>Yes. You can adjust the proposed placement, run the checks again, and undo an auto-resolve action.</p></div>
            <div><h3>Can I buy Premium today?</h3><p>Billing is still being prepared. The displayed amount is a sample, and new accounts begin on Free.</p></div>
          </div>
        </section>

        {/* Basis */}
        <section className="lp-shell lp-section">
          <div className="lp-divider"><span className="lp-tag">Basis</span></div>

          <div className="lp-panels">
            <div className="lp-panel">
              <span className="lp-tag">Governing code</span>
              <h3>Sole legal basis: Republic Act No. 9514</h3>
              <p>
                Enforced against the Fire Code of the Philippines of 2008 (RA 9514) through its 2019
                Revised Implementing Rules and Regulations (RIRR). Requirements for aisle and corridor widths,
                clear door openings, exit access, occupant load factors, travel distances, and dead ends
                trace directly to official BFP provisions.
              </p>
              <div className="lp-panel-cite">RA 9514 RIRR 2019 · Sole statutory legal basis</div>
            </div>

            <div className="lp-panel">
              <span className="lp-tag">How it decides</span>
              <h3>A rule engine you can argue with</h3>
              <p>
                Nothing is scored by a model. Every flag shows the section it came from, the
                threshold it applied, and the value it measured on your plan — so you can fix
                it, or show an inspector why the layout stands. Auto-resolve proposes the moves
                and lists them before anything shifts; one action puts them all back.
              </p>
              <div className="lp-panel-cite">Deterministic · explainable · reversible</div>
            </div>
          </div>
        </section>

        {/* Close */}
        <section className="lp-shell lp-close">
          <span className="lp-tag">Ready when you are</span>
          <h2 className="lp-h2">Draw the room. Let the code check itself.</h2>
          <div className="lp-hero-actions">
            <Link to="/register" className="lp-btn lp-btn--primary lp-btn--lg">Start a floor plan</Link>
            <Link to="/login" className="lp-btn lp-btn--ghost lp-btn--lg">Log in</Link>
          </div>
        </section>
      </main>

      {/* Title block */}
      <footer className="lp-titleblock">
        <div className="lp-shell">
          <dl className="lp-titleblock-grid">
            <div className="lp-field">
              <dt>Project</dt>
              <dd>VenFlo — spatial optimization and regulatory compliance for event floor planning</dd>
            </div>
            <div className="lp-field">
              <dt>Institution</dt>
              <dd>University of Cebu — College of Computer Studies, BS Information Technology</dd>
            </div>
            <div className="lp-field">
              <dt>Drawn by</dt>
              <dd>SlugCats — Flores, Goco, Malalay, Mendez · Adviser: Engr. Joel A. Lasola</dd>
            </div>
            <div className="lp-field lp-field--sheet">
              <dt>Sheet</dt>
              <dd>A-001 · Rev 3 · Scale 1:100</dd>
            </div>
          </dl>
          <div className="lp-colophon">
            Code basis: Republic Act No. 9514 (Fire Code of the Philippines of 2008), 2019 Revised IRR — Capstone project, 2026
          </div>
        </div>
      </footer>
    </div>
  );
}
