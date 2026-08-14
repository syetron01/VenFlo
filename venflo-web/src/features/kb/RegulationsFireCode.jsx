import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { togglePinArticle } from '../../store/complianceSlice';
import { IconSearch, IconBuilding, IconDoor, IconFireExtinguisher, IconThunder } from '../../components/icons/Icons';

const FILTER_CHIPS = ['ALL CHAPTERS', 'LAYOUT & EGRESS', 'EQUIPMENT PLACEMENT', 'CLEARANCE'];

const ARTICLE_ICON_MAP = {
  'Building Design': IconBuilding,
  'Occupancy': IconBuilding,
  'Egress': IconDoor,
  'Fire Systems': IconFireExtinguisher,
};

export default function RegulationsFireCode() {
  const dispatch = useDispatch();
  const { kbArticles, complianceChecks } = useSelector((state) => state.compliance);
  const { currentUser } = useSelector((state) => state.auth);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL CHAPTERS');

  /* -- Filtering -- */
  const chapterMap = {
    'ALL CHAPTERS': null,
    'LAYOUT & EGRESS': ['Building Design', 'Egress'],
    'EQUIPMENT PLACEMENT': ['Fire Systems'],
    'CLEARANCE': ['Building Design', 'Occupancy'],
  };

  const filtered = kbArticles.filter((a) => {
    if (search && !a.title.toLowerCase().includes(search.toLowerCase()) && !a.section.toLowerCase().includes(search.toLowerCase())) return false;
    const allowed = chapterMap[activeFilter];
    if (allowed && !allowed.includes(a.chapter)) return false;
    return true;
  });

  const pinned = filtered.filter((a) => a.isPinned);
  const unpinned = filtered.filter((a) => !a.isPinned);

  /* -- Score calculation -- */
  const okCount = complianceChecks.filter((c) => c.status === 'ok').length;
  const totalCount = complianceChecks.length;
  const score = Math.round((okCount / totalCount) * 100);
  const passedText = `${okCount} of ${totalCount} checks passed`;

  return (
    <div className="space-y-5">
      {/* Badge + Title */}
      <div>
        <span className="inline-flex bg-venflo-blue text-white text-[11px] font-bold tracking-wider px-2.5 py-1 rounded-md mb-2">RA 9514</span>
        <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Fire Code for Event Floor Plans: RA 9514 &amp; NFPA 101 Reference</h1>
        <p className="text-[13px] text-venflo-text-soft mt-1">Specialized compliance guidelines for assembly occupancy, event layouts, and temporary structures under the Philippine Fire Code.</p>
      </div>

      {/* Search */}
      <div className="bg-white rounded-lg border border-venflo-border flex items-center gap-2.5 px-3.5 py-3">
        <IconSearch size={15} className="text-venflo-text-soft" />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by Article, Section, Keyword..." className="flex-1 outline-none text-[13px] text-venflo-text placeholder:text-venflo-text-soft" />
      </div>

      {/* Filter Chips */}
      <div className="flex gap-2 flex-wrap">
        {FILTER_CHIPS.map((chip) => (
          <button key={chip} onClick={() => setActiveFilter(chip)}
            className={`px-4 py-2 rounded-lg text-[12px] font-bold border transition-colors ${
              activeFilter === chip
                ? 'bg-venflo-blue text-white border-venflo-blue'
                : 'bg-white text-venflo-text-soft border-venflo-border hover:bg-[#F7F8FC]'
            }`}>
            {chip}
          </button>
        ))}
      </div>

      {/* Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-5">
        {/* Left Column */}
        <div className="space-y-4">
          {/* Pinned Section */}
          {pinned.length > 0 && (
            <div>
              <h2 className="text-[11px] font-bold text-venflo-text-soft tracking-widest uppercase mb-2.5">📌 Pinned</h2>
              <div className="space-y-2.5">
                {pinned.map((a) => (
                  <ArticleCard key={a.id} article={a} onTogglePin={() => dispatch(togglePinArticle(a.id))} />
                ))}
              </div>
            </div>
          )}

          {/* All Articles */}
          <div>
            <h2 className="text-[11px] font-bold text-venflo-text-soft tracking-widest uppercase mb-2.5">All References ({unpinned.length})</h2>
            <div className="space-y-2.5">
              {unpinned.map((a) => (
                <ArticleCard key={a.id} article={a} onTogglePin={() => dispatch(togglePinArticle(a.id))} />
              ))}
            </div>
            {filtered.length === 0 && <p className="text-sm text-venflo-text-soft text-center py-8">No matching fire code references found.</p>}
          </div>

          {/* Quick Reference Table */}
          <QuickReferenceTable />
        </div>

        {/* Right Side Panel */}
        <div className="lg:sticky lg:top-6 self-start space-y-4">
          <ScorePanel score={score} passedText={passedText} checks={complianceChecks} />
        </div>
      </div>
    </div>
  );
}

/* ───────── Article Card ───────── */
function ArticleCard({ article, onTogglePin }) {
  const [expanded, setExpanded] = useState(false);
  const IconComp = ARTICLE_ICON_MAP[article.chapter] || IconBuilding;

  return (
    <div className="bg-white rounded-xl border border-venflo-border p-4">
      <div className="flex gap-3.5">
        {/* Icon square */}
        <div className="w-[38px] h-[38px] rounded-[9px] bg-venflo-navy-tint flex items-center justify-center flex-shrink-0 text-venflo-blue">
          <IconComp size={18} />
        </div>
        {/* Body */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold text-venflo-gray-900 leading-tight">{article.title}</h3>
              <p className="text-[11.5px] text-venflo-text-soft mt-0.5">{article.section}</p>
            </div>
            <button onClick={onTogglePin} className={`text-sm flex-shrink-0 mt-0.5 ${article.isPinned ? 'text-venflo-accent' : 'text-venflo-text-soft hover:text-venflo-accent'}`} title={article.isPinned ? 'Unpin' : 'Pin'}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill={article.isPinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8">
                <path d="M12 2L3 7v6c0 5 4 8.5 9 9 5-.5 9-4 9-9V7l-9-5z" />
              </svg>
            </button>
          </div>
          {expanded && (
            <p className="text-[12.5px] text-venflo-text-soft mt-2.5 leading-relaxed">{article.plainText}</p>
          )}
          {/* Footer: compliance tag + rule tag */}
          <div className="flex items-center gap-2.5 mt-2.5">
            <span className={`inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide ${
              article.compliance === 'mandatory' ? 'text-venflo-red' : 'text-venflo-blue'
            }`}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none"><path d="M12 3l9 16H3l9-16z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>
              {article.compliance}
            </span>
            {article.ruleTag && (
              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-venflo-text-soft bg-venflo-bg px-2 py-0.5 rounded-full">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.6"/><path d="M5 20c1.2-3.5 4-5.5 7-5.5s5.8 2 7 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
                {article.ruleTag}
              </span>
            )}
          </div>
          <button onClick={() => setExpanded(!expanded)}
            className="text-[11.5px] text-venflo-blue hover:underline font-semibold mt-2">
            {expanded ? 'Show Less' : 'Read More'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ───────── Quick Reference Table ───────── */
function QuickReferenceTable() {
  const { occupancyFactors } = useSelector((state) => state.compliance);

  return (
    <div className="bg-white rounded-xl border border-venflo-border overflow-hidden">
      <div className="px-5 py-4 border-b border-venflo-border">
        <h3 className="text-[14px] font-bold text-venflo-gray-900">Quick Reference: Occupancy Load Factors</h3>
      </div>
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="bg-venflo-bg text-venflo-text-soft text-[11px] font-bold tracking-wider uppercase">
            <td className="px-5 py-2.5">Occupancy Type</td>
            <td className="px-5 py-2.5">Area / Person (sqm)</td>
            <td className="px-5 py-2.5">Exit Width (mm)</td>
            <td className="px-5 py-2.5">Status</td>
          </tr>
        </thead>
        <tbody>
          {occupancyFactors.map((row, i) => (
            <tr key={i} className="border-t border-venflo-border">
              <td className="px-5 py-3 font-semibold text-venflo-gray-900">{row.type}</td>
              <td className="px-5 py-3 text-venflo-text-soft">{row.areaPerPerson.toFixed(2)}</td>
              <td className="px-5 py-3 text-venflo-text-soft">{row.exitWidth}</td>
              <td className="px-5 py-3">
                <span className={`status-chip ${row.status}`}>{row.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────── Score Panel (Right Column) ───────── */
function ScorePanel({ score, passedText, checks }) {
  const size = 140;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className="bg-white rounded-xl border border-venflo-border p-5 space-y-4">
      <div>
        <h3 className="text-[15px] font-bold text-venflo-gray-900">Overall Compliance Score</h3>
        <p className="text-[11.5px] text-venflo-text-soft mt-0.5">Tech Summit 2026 — Floor Plan v3</p>
      </div>

      {/* Score Ring */}
      <div className="flex flex-col items-center">
        <div className="relative flex flex-col items-center">
          <svg width={size} height={size}>
            <circle cx={size / 2} cy={size / 2} r={radius} stroke="#E2E5EE" strokeWidth={strokeWidth} fill="none" />
            <circle cx={size / 2} cy={size / 2} r={radius} stroke="#1E8E5A" strokeWidth={strokeWidth} fill="none"
              strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round"
              transform={`rotate(-90 ${size / 2} ${size / 2})`} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[28px] font-bold text-venflo-green" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>{score}%</span>
            <span className="text-[11px] text-venflo-text-soft font-semibold">{passedText}</span>
          </div>
        </div>
      </div>

      {/* Check List */}
      <div className="space-y-2">
        {checks.map((check) => (
          <div key={check.id} className="flex items-center gap-2.5">
            {check.status === 'ok' ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="#1E8E5A" strokeWidth="1.4"/><path d="M8 12l3 3 5-5" stroke="#1E8E5A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
            ) : check.status === 'warn' ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 3l9 16H3l9-16z" stroke="#E0A82E" strokeWidth="1.6" strokeLinejoin="round"/><circle cx="12" cy="17.5" r="1" fill="#E0A82E"/><path d="M12 10v4" stroke="#E0A82E" strokeWidth="1.6" strokeLinecap="round"/></svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="#CBD0DE" strokeWidth="1.4"/></svg>
            )}
            <div>
              <p className="text-[13px] font-semibold text-venflo-gray-900 leading-tight">{check.label}</p>
              <p className="text-[11px] text-venflo-text-soft">{check.detail}</p>
            </div>
          </div>
        ))}
      </div>

      {/* CTA */}
      <div className="bg-venflo-blue rounded-lg p-4 text-white space-y-2.5">
        <div className="flex items-center gap-2">
          <IconThunder size={15} />
          <span className="text-[13px] font-bold">Run Compliance Check</span>
        </div>
        <p className="text-[11.5px] text-white/70 leading-relaxed">Re-scan the current floor plan against this chapter.</p>
        <button className="w-full bg-white text-venflo-blue text-[13px] font-bold py-2.5 rounded-lg hover:bg-white/95 transition-colors">
          Run Check Now
        </button>
      </div>
    </div>
  );
}
