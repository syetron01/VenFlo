import { useState } from 'react';
import { formatDateTime } from '../../utils/datetime';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';

function sourceLabel(report) {
  const meta = report.Rprt_Meta || {};
  if (report.Rprt_Type === 'Flow Analytics') {
    const phase = meta.phase ? `${meta.phase} · ` : '';
    return report.Rprt_SourceRun != null ? `${phase}Run #${report.Rprt_SourceRun}` : 'Run not recorded';
  }
  if (report.Rprt_Type === 'Compliance Audit') {
    return report.Rprt_SourceVersion != null
      ? `Evaluated at v${report.Rprt_SourceVersion}`
      : 'Version not recorded';
  }
  const versionCount = meta.version_count;
  return report.Rprt_SourceVersion != null
    ? `v${report.Rprt_SourceVersion}${versionCount ? ` of ${versionCount} versions` : ''}`
    : 'All versions';
}

export default function ReportHistory({ items = [], status = 'idle', error, onRetry, onDownload }) {
  const prefs = useDateTimePrefs();
  const [page,setPage]=useState(1);
  const paged=pageSlice(items,page);

  return (
    <section className="mt-5" aria-label="Generated reports">
      <div className="flex items-center justify-between mb-2.5">
        <h2 className="text-[15px] font-bold text-venflo-text">Generated Reports</h2>
        <span className="text-[11px] text-venflo-text-soft">
          Frozen snapshots — later edits never change a generated report.
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-venflo-border bg-white">
        {status === 'loading' ? (
          <div className="space-y-2 p-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-5 animate-pulse rounded bg-venflo-gray-100" />
            ))}
          </div>
        ) : status === 'failed' ? (
          <div className="p-10 text-center">
            <p className="text-[14px] font-bold text-venflo-text">Could not load generated reports</p>
            <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
              {error || 'The server did not answer. Check your connection and try again.'}
            </p>
            <button
              onClick={onRetry}
              className="mt-4 rounded-lg border border-venflo-border px-4 py-2 text-[13px] font-semibold text-venflo-text hover:bg-venflo-gray-50"
            >
              Try again
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-[14px] font-bold text-venflo-text">No reports generated yet</p>
            <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-venflo-text-soft">
              Generate a Project Statistics, Compliance Audit, or Heat Map report above
              and it will appear here with its source version or simulation run.
            </p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-venflo-gray-200 bg-venflo-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Type</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Format</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Generated</th>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Source</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {paged.map((r) => (
                <tr key={r.Rprt_ID} className="border-b border-venflo-gray-100 last:border-b-0">
                  <td className="px-4 py-3 font-medium">{r.Rprt_Type === 'Flow Analytics' ? 'Heat Map' : r.Rprt_Type}</td>
                  <td className="px-4 py-3">{r.Rprt_Format}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-venflo-gray-500">
                    {r.Rprt_GeneratedAt ? formatDateTime(r.Rprt_GeneratedAt, prefs) : '—'}
                  </td>
                  <td className="px-4 py-3 text-venflo-gray-500">{sourceLabel(r)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => onDownload(r)}
                      className="rounded-lg border border-venflo-border px-3 py-1.5 text-[12px] font-semibold text-venflo-blue hover:bg-venflo-navy-tint"
                    >
                      Download
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {status !== 'loading' && status !== 'failed' && (
          <TablePagination page={page} total={items.length} onPageChange={setPage} />
        )}
      </div>
    </section>
  );
}
