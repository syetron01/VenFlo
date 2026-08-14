import { useParams, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';

export default function ProjectStatisticsReports() {
  const { id } = useParams();
  const { projects, projectStats } = useSelector((state) => state.projects);
  const project = projects.find((p) => String(p.Proj_ID) === String(id));
  const stats = projectStats[id] || [];

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-venflo-gray-500">Project not found.</p>
        <Link to="/planner/projects" className="text-venflo-blue text-sm hover:underline">Back to Projects</Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <Link to={`/planner/projects/${id}/editor`} className="text-sm text-venflo-blue hover:underline">← Back to Editor</Link>
        <h1 className="text-xl font-bold text-venflo-gray-900 mt-2">Project Statistics & Reports — {project.Proj_Name}</h1>
      </div>

      {/* Headline metrics */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Layout Accuracy', value: stats.length > 0 ? stats[stats.length - 1].layoutAccuracy : 0, change: stats.length > 1 ? `+${stats[stats.length - 1].layoutAccuracy - stats[0].layoutAccuracy}` : '—' },
          { label: 'Safety Compliance', value: project.Proj_ComplianceScore, change: stats.length > 1 ? `+${stats[stats.length - 1].safetyCompliance - stats[0].safetyCompliance}` : '—' },
          { label: 'Optimization', value: project.Proj_OptimizationScore, change: stats.length > 1 ? `+${stats[stats.length - 1].optimization - stats[0].optimization}` : '—' },
        ].map((m) => (
          <div key={m.label} className="bg-white rounded-xl border border-venflo-gray-200 p-5">
            <p className="text-xs text-venflo-gray-500 uppercase">{m.label}</p>
            <p className="text-3xl font-bold text-venflo-gray-900 mt-1">{m.value}%</p>
            <p className="text-xs text-venflo-green mt-1">{m.change} since v1</p>
          </div>
        ))}
      </div>

      {/* Version history */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-venflo-gray-50 border-b border-venflo-gray-200">
            <tr>
              <th className="text-left px-4 py-3 font-semibold">Version</th>
              <th className="text-left px-4 py-3 font-semibold">Date</th>
              <th className="text-left px-4 py-3 font-semibold">Accuracy</th>
              <th className="text-left px-4 py-3 font-semibold">Compliance</th>
              <th className="text-left px-4 py-3 font-semibold">Optimization</th>
              <th className="text-left px-4 py-3 font-semibold">Changes</th>
            </tr>
          </thead>
          <tbody>
            {stats.map((v) => (
              <tr key={v.version} className="border-b border-venflo-gray-100">
                <td className="px-4 py-3 font-medium">v{v.version}</td>
                <td className="px-4 py-3 text-venflo-gray-500">{v.date}</td>
                <td className="px-4 py-3">{v.layoutAccuracy}%</td>
                <td className="px-4 py-3">{v.safetyCompliance}%</td>
                <td className="px-4 py-3">{v.optimization}%</td>
                <td className="px-4 py-3 text-venflo-gray-500 text-xs">{v.changes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Export */}
      <div className="flex gap-3 justify-end">
        <button className="px-4 py-2 border border-venflo-gray-300 rounded-lg text-sm hover:bg-venflo-gray-50">
          Export CSV
        </button>
        <button className="px-4 py-2 bg-venflo-blue text-white rounded-lg text-sm font-semibold hover:bg-venflo-blue-light">
          Generate PDF Report
        </button>
      </div>
    </div>
  );
}
