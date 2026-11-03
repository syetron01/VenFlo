export const TABLE_PAGE_SIZE = 10;

export function pageSlice(rows, page, pageSize = TABLE_PAGE_SIZE) {
  const start = (page - 1) * pageSize;
  return rows.slice(start, start + pageSize);
}

export default function TablePagination({ page, total, pageSize = TABLE_PAGE_SIZE, onPageChange }) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const current = Math.min(Math.max(1, page), pageCount);
  const pages = [];
  const first = Math.max(1, Math.min(current - 2, pageCount - 4));
  const last = Math.min(pageCount, first + 4);
  for (let number = first; number <= last; number += 1) pages.push(number);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-venflo-border px-5 py-3">
      <p className="text-[11.5px] text-venflo-text-soft">
        Showing {(current - 1) * pageSize + 1}–{Math.min(current * pageSize, total)} of {total}
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Previous page"
          onClick={() => onPageChange(current - 1)}
          disabled={current <= 1}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-venflo-border text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {'<'}
        </button>
        {pages.map((number) => (
          <button
            key={number}
            type="button"
            onClick={() => onPageChange(number)}
            aria-current={number === current ? 'page' : undefined}
            className={`min-w-[28px] rounded-md border px-2 py-1 text-[11.5px] font-semibold ${
              number === current
                ? 'border-venflo-blue bg-venflo-blue text-white'
                : 'border-venflo-border text-venflo-text hover:bg-[#F7F8FC]'
            }`}
          >
            {number}
          </button>
        ))}
        <button
          type="button"
          aria-label="Next page"
          onClick={() => onPageChange(current + 1)}
          disabled={current >= pageCount}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-venflo-border text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {'>'}
        </button>
      </div>
    </div>
  );
}
