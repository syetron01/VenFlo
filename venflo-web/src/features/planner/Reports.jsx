import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import StatisticsPanel from '../reports/StatisticsPanel';
import ReportHistory from '../reports/ReportHistory';
import { fetchReportsAsync, generateReportAsync } from '../../store/reportsSlice';
import { reportsApi } from '../../api/endpoints';
import { toast } from '../../utils/toast';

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
      toast.success('Report generated and downloaded.');
    } catch (err) {
      toast.error(err?.message || (typeof err === 'string' ? err : 'Could not generate the report.'));
    }
  };

  const handleDownload = async (report) => {
    try {
      await reportsApi.download(report.Rprt_ID, fallbackName(report));
    } catch (err) {
      toast.error(err?.message || 'Could not download the report.');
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

      {/* ===== PROJECT STATISTICS =====
          Compliance Audit and Heat Map exports live on their own pages
          (Violation Check and Heat Map) so they are not duplicated here. */}
      <StatisticsPanel
        project={project}
        venueType={venueType}
        isFree={isFree}
        generating={generating}
        onGenerate={handleGenerate}
      />

      <ReportHistory
        items={history.items}
        status={history.status}
        error={history.error}
        onRetry={() => dispatch(fetchReportsAsync(projectId))}
        onDownload={handleDownload}
      />
    </div>
  );
}
