import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { deleteProjectAsync, duplicateProjectAsync } from '../../store/projectSlice';

export default function ProjectList() {
  const dispatch = useDispatch();
  const { currentUser } = useSelector((state) => state.auth);
  const { projects } = useSelector((state) => state.projects);
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');

  const userProjects = projects.filter((p) => p.Proj_UserID === currentUser?.User_ID);
  const filtered = userProjects.filter((p) => {
    if (filterStatus && p.Proj_Status !== filterStatus) return false;
    if (search && !p.Proj_Name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const isFree = currentUser?.User_Tier === 'free';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-venflo-gray-900">Projects</h1>
        <Link
          to={isFree && userProjects.length >= 2 ? '#' : '/planner?new=1'}
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            isFree && userProjects.length >= 2
              ? 'bg-venflo-gray-300 text-venflo-gray-500 cursor-not-allowed'
              : 'bg-venflo-blue text-white hover:bg-venflo-blue-light'
          }`}
          onClick={(e) => { if (isFree && userProjects.length >= 2) e.preventDefault(); }}
        >
          + New Project
        </Link>
      </div>

      {/* Filters */}
      <div className="flex gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search projects..."
          className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm w-64 outline-none focus:ring-2 focus:ring-venflo-blue"
        />
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-venflo-gray-50 border-b border-venflo-gray-200">
            <tr>
              <th className="text-left px-4 py-3 font-semibold text-venflo-gray-700">Compliance</th>
              <th className="text-left px-4 py-3 font-semibold text-venflo-gray-700">Project Name</th>
              <th className="text-left px-4 py-3 font-semibold text-venflo-gray-700">Venue</th>
              <th className="text-left px-4 py-3 font-semibold text-venflo-gray-700">Event Date</th>
              <th className="text-left px-4 py-3 font-semibold text-venflo-gray-700">Safety Score</th>
              <th className="text-left px-4 py-3 font-semibold text-venflo-gray-700">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((proj) => (
              <tr key={proj.Proj_ID} className="border-b border-venflo-gray-100 hover:bg-venflo-gray-50">
                <td className="px-4 py-3">
                  <span className={`inline-block w-2 h-2 rounded-full mr-2 ${
                    proj.Proj_ComplianceScore == null ? 'bg-venflo-gray-300' :
                    proj.Proj_ComplianceScore >= 80 ? 'bg-venflo-green' :
                    proj.Proj_ComplianceScore >= 60 ? 'bg-venflo-accent' : 'bg-venflo-red'
                  }`} />
                  {proj.Proj_ComplianceScore == null ? 'Not checked'
                    : proj.Proj_ComplianceScore >= 80 ? 'Safe'
                    : proj.Proj_ComplianceScore >= 60 ? 'Warning' : 'Violation'}
                </td>
                <td className="px-4 py-3 font-medium text-venflo-gray-900">
                  <Link to={`/planner/projects/${proj.Proj_ID}/editor`} className="hover:text-venflo-blue">
                    {proj.Proj_Name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-venflo-gray-500">{proj.Proj_VenueName}</td>
                <td className="px-4 py-3 text-venflo-gray-500">{proj.Proj_EventDate}</td>
                <td className="px-4 py-3">
                  <span className={`font-semibold ${
                    proj.Proj_ComplianceScore == null ? 'text-venflo-gray-500' :
                    proj.Proj_ComplianceScore >= 80 ? 'text-venflo-green' :
                    proj.Proj_ComplianceScore >= 60 ? 'text-venflo-accent' : 'text-venflo-red'
                  }`}>{proj.Proj_ComplianceScore == null ? '—' : `${proj.Proj_ComplianceScore}%`}</span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-2">
                    <Link to={`/planner/projects/${proj.Proj_ID}/editor`}
                      className="text-xs px-2 py-1 bg-venflo-blue text-white rounded hover:bg-venflo-blue-light">Open</Link>
                    <button onClick={() => dispatch(duplicateProjectAsync(proj.Proj_ID))}
                      className="text-xs px-2 py-1 bg-venflo-gray-100 text-venflo-gray-700 rounded hover:bg-venflo-gray-200">Copy</button>
                    <button onClick={() => { if (confirm('Delete this project?')) dispatch(deleteProjectAsync(proj.Proj_ID)); }}
                      className="text-xs px-2 py-1 bg-red-50 text-venflo-red rounded hover:bg-red-100">Del</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <p className="text-center py-8 text-venflo-gray-500">No projects found.</p>
        )}
      </div>
    </div>
  );
}
