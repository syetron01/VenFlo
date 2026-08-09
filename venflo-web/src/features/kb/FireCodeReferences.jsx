import { useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { togglePinArticle } from '../../store/complianceSlice';

export default function FireCodeReferences() {
  const dispatch = useDispatch();
  const { kbArticles } = useSelector((state) => state.compliance);
  const { currentUser } = useSelector((state) => state.auth);
  const [search, setSearch] = useState('');
  const [chapterFilter, setChapterFilter] = useState('');
  const [complianceFilter, setComplianceFilter] = useState('');

  const chapters = [...new Set(kbArticles.map((a) => a.chapter))];

  const filtered = kbArticles.filter((a) => {
    if (search && !a.title.toLowerCase().includes(search.toLowerCase()) && !a.section.toLowerCase().includes(search.toLowerCase())) return false;
    if (chapterFilter && a.chapter !== chapterFilter) return false;
    if (complianceFilter && a.compliance !== complianceFilter) return false;
    return true;
  });

  const pinned = filtered.filter((a) => a.isPinned);
  const unpinned = filtered.filter((a) => !a.isPinned);

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <h1 className="text-xl font-bold text-venflo-gray-900">Fire Code References</h1>
      <p className="text-sm text-venflo-gray-500">
        RA 9514 (Fire Code of the Philippines) and NFPA 101 rules enforced by VenFlo.
      </p>

      {/* Project compliance score */}
      <div className="bg-white rounded-xl border border-venflo-gray-200 p-4 flex items-center gap-4">
        <div className="text-sm text-venflo-gray-700">Live Compliance Score (active project):</div>
        <span className="text-2xl font-bold text-venflo-green">87%</span>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search codes..." className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm w-64 outline-none focus:ring-2 focus:ring-venflo-blue" />
        <select value={chapterFilter} onChange={(e) => setChapterFilter(e.target.value)}
          className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
          <option value="">All Chapters</option>
          {chapters.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={complianceFilter} onChange={(e) => setComplianceFilter(e.target.value)}
          className="px-3 py-2 border border-venflo-gray-300 rounded-lg text-sm outline-none">
          <option value="">All Levels</option>
          <option value="mandatory">Mandatory</option>
          <option value="recommended">Recommended</option>
        </select>
      </div>

      {/* Pinned */}
      {pinned.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-venflo-gray-700 mb-2">📌 Pinned</h2>
          <div className="space-y-2">
            {pinned.map((a) => (
              <ArticleCard key={a.id} article={a} onTogglePin={() => dispatch(togglePinArticle(a.id))} />
            ))}
          </div>
        </div>
      )}

      {/* All articles */}
      <div>
        <h2 className="text-sm font-semibold text-venflo-gray-700 mb-2">All References ({unpinned.length})</h2>
        <div className="space-y-2">
          {unpinned.map((a) => (
            <ArticleCard key={a.id} article={a} onTogglePin={() => dispatch(togglePinArticle(a.id))} />
          ))}
        </div>
        {filtered.length === 0 && <p className="text-sm text-venflo-gray-500 text-center py-8">No matching fire code references found.</p>}
      </div>
    </div>
  );
}

function ArticleCard({ article, onTogglePin }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="bg-white rounded-lg border border-venflo-gray-200 p-4">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold uppercase ${
              article.compliance === 'mandatory' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
            }`}>{article.compliance}</span>
            <span className="text-[10px] text-venflo-gray-500">{article.chapter}</span>
          </div>
          <h3 className="text-sm font-semibold text-venflo-gray-900">{article.section}</h3>
          <p className="text-sm font-medium text-venflo-gray-700 mt-0.5">{article.title}</p>
          {expanded && <p className="text-xs text-venflo-gray-500 mt-2 leading-relaxed">{article.plainText}</p>}
        </div>
        <button onClick={onTogglePin} className="text-sm ml-2" title={article.isPinned ? 'Unpin' : 'Pin'}>
          {article.isPinned ? '📌' : '📌'}
        </button>
      </div>
      <button onClick={() => setExpanded(!expanded)}
        className="text-xs text-venflo-blue hover:underline mt-2">
        {expanded ? 'Show Less' : 'Read More'}
      </button>
    </div>
  );
}
