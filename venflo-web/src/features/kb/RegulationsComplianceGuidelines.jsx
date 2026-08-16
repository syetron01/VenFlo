import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { toggleGuidelineItemAsync } from '../../store/complianceSlice';
import { IconSearch, IconDownload, IconAward } from '../../components/icons/Icons';

export default function RegulationsComplianceGuidelines() {
  const dispatch = useDispatch();
  const { guidelineStages, complianceChecklist } = useSelector((state) => state.compliance);
  const [search, setSearch] = useState('');

  /* Calculate progress from guidelineStages */
  const allItems = guidelineStages.flatMap((s) => s.items);
  const doneItems = allItems.filter((i) => i.done).length;
  const totalItems = allItems.length;
  const progress = Math.round((doneItems / totalItems) * 100);

  const stagesComplete = guidelineStages.filter((s) => s.status === 'complete').length;
  const totalStages = guidelineStages.length;
  const itemsRemaining = totalItems - doneItems;

  const filteredStages = search
    ? guidelineStages.filter((s) =>
        s.stage.toLowerCase().includes(search.toLowerCase()) ||
        s.items.some((i) => i.text.toLowerCase().includes(search.toLowerCase()))
      )
    : guidelineStages;

  return (
    <div className="space-y-5">
      {/* Badge + Title */}
      <div>
        <span className="inline-flex bg-venflo-blue text-white text-[11px] font-bold tracking-wider px-2.5 py-1 rounded-md mb-2">STEP-BY-STEP</span>
        <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Compliance Guidelines &amp; Submission Checklist</h1>
        <p className="text-[13px] text-venflo-text-soft mt-1">A guided walkthrough for bringing your event floor plan into full compliance before submission, from initial layout to final sign-off.</p>
      </div>

      {/* Search */}
      <div className="bg-white rounded-lg border border-venflo-border flex items-center gap-2.5 px-3.5 py-3">
        <IconSearch size={15} className="text-venflo-text-soft" />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search guidelines by stage or keyword..." className="flex-1 outline-none text-[13px] text-venflo-text placeholder:text-venflo-text-soft" />
      </div>

      {/* Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-5">
        {/* Left Column */}
        <div className="space-y-4">
          {/* Progress Card */}
          <div className="bg-white rounded-xl border border-venflo-border p-5">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[12.5px] font-semibold text-venflo-gray-900">Checklist Progress ({doneItems} of {totalItems} items complete)</span>
              <span className="text-[22px] font-bold text-venflo-green" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>{progress}%</span>
            </div>
            <div className="w-full bg-venflo-border rounded-full h-2.5">
              <div className="bg-venflo-green h-2.5 rounded-full transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>

          {/* Stage Cards */}
          <div className="space-y-3.5">
            {filteredStages.map((stage, idx) => (
              <StageCard
                key={stage.id}
                stage={stage}
                index={idx + 1}
                // The API keys items by CmpI_ID, not by position in the array.
                onToggleItem={(itemIdx) => {
                  const itemId = stage.items?.[itemIdx]?.itemId;
                  if (itemId == null) return;
                  dispatch(toggleGuidelineItemAsync({ stageId: stage.id, itemId }));
                }}
              />
            ))}
            {filteredStages.length === 0 && (
              <p className="text-sm text-venflo-text-soft text-center py-8">No matching guidelines found.</p>
            )}
          </div>
        </div>

        {/* Right Side Panel */}
        <div className="lg:sticky lg:top-6 self-start space-y-4">
          <SubmissionSummary
            stagesComplete={stagesComplete}
            totalStages={totalStages}
            itemsRemaining={itemsRemaining}
          />
        </div>
      </div>
    </div>
  );
}

/* ───────── Stage Card ───────── */
function StageCard({ stage, index, onToggleItem }) {
  const statusClass = `status-chip ${stage.status}`;
  const statusLabel = stage.status === 'complete' ? 'Complete' : stage.status === 'progress' ? 'In Progress' : 'Not Started';

  return (
    <div className="bg-white rounded-xl border border-venflo-border p-5">
      {/* Stage head */}
      <div className="flex items-start gap-3.5 mb-3.5">
        {/* Numbered circle */}
        <div className={`w-[34px] h-[34px] rounded-full flex items-center justify-center flex-shrink-0 border-2 text-[14px] font-bold ${
          stage.status === 'complete'
            ? 'bg-venflo-green-tint border-venflo-green text-venflo-green'
            : 'bg-venflo-navy-tint border-venflo-blue text-venflo-blue'
        }`}>
          {stage.status === 'complete' ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M7 13l3 3 7-7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
          ) : index}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-[15px] font-bold text-venflo-gray-900">{stage.stage}</h3>
            <span className={statusClass}>{statusLabel}</span>
          </div>
          <p className="text-[12px] text-venflo-text-soft mt-0.5">{stage.description}</p>
        </div>
      </div>

      {/* Sub-checklist items */}
      <div className="ml-[46px] space-y-2">
        {stage.items.map((item, i) => (
          <button
            key={i}
            onClick={() => onToggleItem(i)}
            className="flex items-center gap-2.5 w-full text-left group"
          >
            {item.done ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
                <circle cx="12" cy="12" r="10" fill="#E7F5EE" stroke="#1E8E5A" strokeWidth="1.4"/>
                <path d="M8 12l3 3 5-5" stroke="#1E8E5A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
                <circle cx="12" cy="12" r="10" stroke="#CDD1DC" strokeWidth="1.4"/>
              </svg>
            )}
            <span className={`text-[13px] ${item.done ? 'text-venflo-text-soft line-through' : 'text-venflo-gray-900 font-medium group-hover:text-venflo-blue transition-colors'}`}>
              {item.text}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ───────── Submission Summary Panel ───────── */
function SubmissionSummary({ stagesComplete, totalStages, itemsRemaining }) {
  return (
    <div className="bg-white rounded-xl border border-venflo-border p-5 space-y-4">
      <div>
        <h3 className="text-[15px] font-bold text-venflo-gray-900">Submission Summary</h3>
        <p className="text-[11.5px] text-venflo-text-soft mt-0.5">Tech Summit 2026</p>
      </div>

      {/* Stats */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-venflo-text-soft">Stages Complete</span>
          <span className="font-bold text-venflo-green">{stagesComplete} of {totalStages}</span>
        </div>
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-venflo-text-soft">Items Remaining</span>
          <span className="font-bold text-venflo-accent">{itemsRemaining}</span>
        </div>
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-venflo-text-soft">Target Filing Date</span>
          <span className="font-bold text-venflo-gray-900">Aug 1, 2026</span>
        </div>
      </div>

      <div className="border-t border-venflo-border pt-4 space-y-2.5">
        {/* Resources */}
        <a href="#" className="flex items-center gap-2.5 text-[13px] font-semibold text-venflo-blue hover:text-venflo-blue-light transition-colors">
          <IconDownload size={14} />
          Download Full Checklist (PDF)
        </a>
        <a href="#" className="flex items-center gap-2.5 text-[13px] font-semibold text-venflo-blue hover:text-venflo-blue-light transition-colors">
          <IconAward size={14} />
          View RA 9514 Reference Guide
        </a>
      </div>

      {/* CTA */}
      <div className="bg-venflo-blue rounded-lg p-4 text-white space-y-2.5">
        <h4 className="text-[13px] font-bold">Continue to Stage 3</h4>
        <p className="text-[11.5px] text-white/70 leading-relaxed">Complete the Fire Safety Systems Review to keep your filing on schedule.</p>
        <button className="w-full bg-white text-venflo-blue text-[13px] font-bold py-2.5 rounded-lg hover:bg-white/95 transition-colors">
          Resume Checklist
        </button>
      </div>
    </div>
  );
}
