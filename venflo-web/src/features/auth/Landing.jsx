import { Link } from 'react-router-dom';

export default function Landing() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-venflo-blue-dark via-venflo-blue to-venflo-blue-light text-white">
      <nav className="flex items-center justify-between px-8 py-4 max-w-7xl mx-auto">
        <span className="text-2xl font-bold tracking-tight">VenFlo</span>
        <div className="flex gap-4">
          <Link to="/login" className="px-4 py-2 rounded-lg border border-white/30 hover:bg-white/10 transition-colors text-sm">
            Log In
          </Link>
          <Link to="/register" className="px-4 py-2 rounded-lg bg-venflo-accent text-venflo-blue-dark hover:bg-venflo-accent-light transition-colors text-sm font-semibold">
            Get Started Free
          </Link>
        </div>
      </nav>

      <main className="max-w-5xl mx-auto px-8 pt-20 pb-32">
        <div className="text-center mb-16">
          <h1 className="text-5xl font-bold mb-4 leading-tight">
            Design Safer Events.<br />Comply with Fire Code.
          </h1>
          <p className="text-xl text-white/70 max-w-2xl mx-auto">
            AI-powered spatial optimization for event floor planning — automated compliance
            checking against RA 9514, the Fire Code of the Philippines.
          </p>
          <div className="mt-8 flex gap-4 justify-center">
            <Link to="/register" className="px-8 py-3 rounded-lg bg-venflo-accent text-venflo-blue-dark font-semibold hover:bg-venflo-accent-light transition-colors">
              Start Designing Now
            </Link>
            <Link to="/login" className="px-8 py-3 rounded-lg border border-white/30 hover:bg-white/10 transition-colors">
              I Have an Account
            </Link>
          </div>
        </div>

        {/* 4-step workflow */}
        <div className="grid grid-cols-4 gap-6 mb-20">
          {[
            { step: '01', title: 'Design', desc: 'Drag and drop assets onto a scaled venue canvas.' },
            { step: '02', title: 'Analyze', desc: 'Real-time compliance check against RA 9514 rules.' },
            { step: '03', title: 'Simulate', desc: 'Crowd-flow modeling with heatmap visualization.' },
            { step: '04', title: 'Export', desc: 'Generate BFP-compliant audit reports in PDF.' },
          ].map((s) => (
            <div key={s.step} className="bg-white/10 backdrop-blur rounded-xl p-6 text-center">
              <div className="text-3xl font-bold text-venflo-accent mb-2">{s.step}</div>
              <h3 className="font-semibold mb-1">{s.title}</h3>
              <p className="text-sm text-white/60">{s.desc}</p>
            </div>
          ))}
        </div>

        {/* Trust section */}
        <div className="grid grid-cols-2 gap-8">
          <div className="bg-white/10 backdrop-blur rounded-xl p-8">
            <h2 className="text-2xl font-bold mb-4">Built on RA 9514 & NFPA 101</h2>
            <p className="text-white/70 text-sm leading-relaxed">
              VenFlo&apos;s rule-based compliance engine enforces the Fire Code of the Philippines
              (Republic Act No. 9514) and NFPA 101 Life Safety Code. Every layout is checked
              against minimum aisle widths, exit clearances, occupant load limits, and egress
              travel distances — automatically, in real time.
            </p>
          </div>
          <div className="bg-white/10 backdrop-blur rounded-xl p-8">
            <h2 className="text-2xl font-bold mb-4">Transparent & Explainable</h2>
            <p className="text-white/70 text-sm leading-relaxed">
              Unlike black-box AI systems, VenFlo v1 uses a deterministic rule engine.
              Every compliance flag cites the exact code section, shows what triggered it,
              and lets you adjust manually. You stay in control — VenFlo advises, you decide.
            </p>
          </div>
        </div>
      </main>

      <footer className="text-center py-8 text-white/40 text-xs border-t border-white/10">
        VenFlo — University of Cebu Capstone Project 2026. Built for event safety in the Philippines.
      </footer>
    </div>
  );
}
