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
  const [page, setPage] = useState(1);
  const paged = pageSlice(items, page);

  return (
    <section className="mt-5" aria-label="Generated reports">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-venflo-text">Generated Reports</h2>
        <span className="text-[11px] text-venflo-text-soft">
          Frozen snapshots — later edits never change a generated report.
        </span>
      </div>

      <div className="overflow-hidden rounded-[16px] border border-venflo-border bg-white">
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
              Export a report and it will appear here as a frozen snapshot with its
              source version or simulation run.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-venflo-bg text-[10.5px] font-semibold uppercase tracking-[0.06em] text-venflo-text-soft">
                  <th className="px-6 py-3 font-semibold">Type</th>
                  <th className="px-6 py-3 font-semibold">Format</th>
                  <th className="px-6 py-3 font-semibold">Generated</th>
                  <th className="px-6 py-3 font-semibold">Source</th>
                  <th className="px-6 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-venflo-border">
                {paged.map((r) => (
                  <tr key={r.Rprt_ID} className="h-14">
                    <td className="px-6 text-[13px] font-medium text-venflo-gray-900">
                      {r.Rprt_Type === 'Flow Analytics' ? 'Heat Map' : r.Rprt_Type}
                    </td>
                    <td className="px-6 text-[13px] text-venflo-text-soft">{r.Rprt_Format}</td>
                    <td className="whitespace-nowrap px-6 text-[13px] text-venflo-text-soft">
                      {r.Rprt_GeneratedAt ? formatDateTime(r.Rprt_GeneratedAt, prefs) : '—'}
                    </td>
                    <td className="px-6 text-[13px] text-venflo-text-soft">{sourceLabel(r)}</td>
                    <td className="px-6 text-right">
                      <button
                        onClick={() => onDownload(r)}
                        className="rounded-lg border border-venflo-blue/40 px-3 py-1.5 text-[12px] font-semibold text-venflo-blue hover:bg-venflo-blue-tint"
                      >
                        Download
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {status !== 'loading' && status !== 'failed' && (
          <TablePagination page={page} total={items.length} onPageChange={setPage} />
        )}
      </div>
    </section>
  );
}
