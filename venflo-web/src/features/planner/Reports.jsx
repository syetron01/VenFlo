import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import PremiumGate from '../../components/PremiumGate';
import StatisticsPanel from '../reports/StatisticsPanel';
import ComplianceAuditPanel from '../reports/ComplianceAuditPanel';
import FlowAnalyticsPanel from '../reports/FlowAnalyticsPanel';
import ReportHistory from '../reports/ReportHistory';
import { fetchReportsAsync, generateReportAsync } from '../../store/reportsSlice';
import { reportsApi } from '../../api/endpoints';

const TABS = [
  { key: 'statistics', label: 'Project Statistics' },
  { key: 'compliance', label: 'Compliance Audit' },
  { key: 'flow', label: 'Heat Map' },
];

function fallbackName(report) {
  const type = (report.Rprt_Type || 'report').toLowerCase().replace(/\s+/g, '-');
  return `venflo-${type}.${(report.Rprt_Format || 'file').toLowerCase()}`;
}

export default function Reports() {
  const { id } = useParams();
  const projectId = Number(id);
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects } = useSelector((state) => state.projects);
  const { byProject, generating } = useSelector((state) => state.reports);
  const { venueTypes } = useSelector((state) => state.assets);
  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const venueType = venueTypes.find((v) => String(v.VenuT_ID) === String(project?.Proj_VenueTypeID)) || null;
  const isFree = currentUser?.User_Tier === 'free';

  const [tab, setTab] = useState('statistics');
  const [toast, setToast] = useState('');

  const history = byProject[projectId] || { items: [], status: 'idle', error: null };

  useEffect(() => {
    if (project && Number.isInteger(projectId)) {
      dispatch(fetchReportsAsync(projectId));
    }
  }, [dispatch, projectId, project]);

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-venflo-text-soft">Project not found.</p>
        <Link to="/planner/projects" className="mt-3 inline-block text-[13px] font-semibold text-venflo-blue">
          Back to Project List
        </Link>
      </div>
    );
  }

  const handleGenerate = async (body) => {
    if (isFree || generating) return;
    try {
      const { report } = await dispatch(generateReportAsync({ projId: projectId, body })).unwrap();
      await reportsApi.download(report.Rprt_ID, fallbackName(report));
      setToast('Report generated and downloaded.');
    } catch (err) {
      setToast(err?.message || (typeof err === 'string' ? err : 'Could not generate the report.'));
    } finally {
      setTimeout(() => setToast(''), 3200);
    }
  };

  const handleDownload = async (report) => {
    try {
      await reportsApi.download(report.Rprt_ID, fallbackName(report));
    } catch (err) {
      setToast(err?.message || 'Could not download the report.');
      setTimeout(() => setToast(''), 3200);
    }
  };

  return (
    <div>
      {/* ===== PAGE HEADER ===== */}
      <div className="flex items-center justify-between mb-3.5">
        <div className="flex flex-col gap-[3px]">
          <div className="text-[11px] text-venflo-text-soft font-semibold">
            Project List / <b className="text-venflo-blue">{project.Proj_Name}</b>
          </div>
          <div className="text-[19px] font-bold text-venflo-text">Project Statistics & Reports</div>
        </div>
        <Link
          to="/planner/projects"
          className="rounded-lg border border-venflo-border bg-white px-3.5 py-2 text-xs font-semibold text-venflo-text hover:bg-[#F7F8FC]"
        >
          Back to Project List
        </Link>
      </div>

      {/* ===== TABS ===== */}
      <div className="flex items-center gap-1 border-b border-venflo-border mb-4" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2.5 text-[13px] font-bold border-b-2 -mb-px transition-colors ${
              tab === t.key
                ? 'text-venflo-blue border-venflo-blue'
                : 'text-venflo-text-soft border-transparent hover:text-venflo-text'
            }`}
          >
            {t.label}
            {t.key === 'flow' && isFree && ' 🔒'}
          </button>
        ))}
      </div>

      {tab === 'statistics' && (
        <StatisticsPanel
          project={project}
          venueType={venueType}
          isFree={isFree}
          generating={generating}
          onGenerate={handleGenerate}
        />
      )}

      {tab === 'compliance' && (
        <ComplianceAuditPanel
          project={project}
          isFree={isFree}
          generating={generating}
          onGenerate={handleGenerate}
        />
      )}

      {tab === 'flow' && (
        isFree ? (
          <PremiumGate title="Heat Map reports are a Premium feature">
            Density heatmaps, RSET, bottleneck analysis and the per-minute crowd chart come
            from a simulation run, which is Premium. Real-time RA 9514 compliance checking
            stays available on the Free plan.
          </PremiumGate>
        ) : (
          <FlowAnalyticsPanel
            project={project}
            generating={generating}
            onGenerate={handleGenerate}
          />
        )
      )}

      <ReportHistory
        items={history.items}
        status={history.status}
        error={history.error}
        onRetry={() => dispatch(fetchReportsAsync(projectId))}
        onDownload={handleDownload}
      />

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-venflo-blue text-white text-[12.5px] font-semibold px-5 py-3 rounded-xl shadow-[0_12px_28px_rgba(10,15,40,0.35)] z-50">
          {toast}
        </div>
      )}
    </div>
  );
}
