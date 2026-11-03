/**
 * Where a chat citation should land in the Fire Code References library.
 *
 * The backend tags each citation with the ids behind it, so a click can open
 * the exact provision instead of a search result list. Older answers (or a
 * citation without ids) fall back to the best readable join: the rule the
 * article is checked against, then the section text, then the title.
 *
 * Returns the article id the library focuses (`?article=`), or null when the
 * citation cannot be pinned to a provision and the library should open plainly.
 */
export function citationTarget(citation, articles = []) {
  if (!citation || !articles.length) return null;
  if (citation.article_id != null) {
    const exact = articles.find((a) => a.id === citation.article_id);
    if (exact) return exact.id;
  }
  if (citation.rule_id != null) {
    const linked = articles.find((a) => a.ruleId === citation.rule_id);
    if (linked) return linked.id;
  }
  const section = citation.section?.trim().toLowerCase();
  if (section) {
    const bySection = articles.find((a) => a.section?.trim().toLowerCase() === section);
    if (bySection) return bySection.id;
  }
  const metric = citation.metric;
  if (metric) {
    const byMetric = articles.find((a) => a.metric === metric);
    if (byMetric) return byMetric.id;
  }
  const title = citation.title?.trim().toLowerCase();
  if (title) {
    const byTitle = articles.find((a) => a.title?.trim().toLowerCase() === title);
    if (byTitle) return byTitle.id;
  }
  return null;
}

/** The library URL that opens (and scrolls to) a cited provision. */
export function citationHref(citation, articles = []) {
  const target = citationTarget(citation, articles);
  return target == null
    ? '/planner/regulations/fire-codes'
    : `/planner/regulations/fire-codes?article=${target}`;
}
