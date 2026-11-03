import { describe, expect, it } from 'vitest';
import { citationHref, citationTarget } from './citationTarget';

const ARTICLES = [
  { id: 41, ruleId: 2, metric: 'Aisle_Width_Min', section: 'RA 9514 § 10.2.3', title: 'Aisle Width — Plain Language' },
  { id: 17, ruleId: 5, metric: 'Travel_Dist_Max', section: 'RIRR 2019 Rule 12', title: 'Travel Distance' },
  { id: 22, ruleId: null, metric: 'Aisle_Width_Min', section: 'RIRR 2019 Rule 16', title: 'Tables and Seating' },
];

describe('citationTarget', () => {
  it('opens the article the backend named', () => {
    expect(citationTarget({ title: 'Anything', article_id: 17 }, ARTICLES)).toBe(17);
  });

  it('falls back to the article explaining the cited rule', () => {
    expect(citationTarget({ title: 'Minimum Aisle Width', rule_id: 2 }, ARTICLES)).toBe(41);
  });

  it('matches a section before a shared metric', () => {
    expect(citationTarget({ title: 'Minimum Aisle Width', section: 'rirr 2019 rule 16' }, ARTICLES)).toBe(22);
  });

  it('matches on metric and then on title for untagged citations', () => {
    expect(citationTarget({ metric: 'Travel_Dist_Max' }, ARTICLES)).toBe(17);
    expect(citationTarget({ title: 'travel distance' }, ARTICLES)).toBe(17);
  });

  it('gives up rather than guessing when nothing matches', () => {
    expect(citationTarget({ title: 'Extinguisher Spacing' }, ARTICLES)).toBeNull();
    expect(citationTarget({ article_id: 999 }, ARTICLES)).toBeNull();
    expect(citationTarget({ article_id: 17 }, [])).toBeNull();
    expect(citationTarget(null, ARTICLES)).toBeNull();
  });

  it('builds the library href, plain list when unresolvable', () => {
    expect(citationHref({ article_id: 41 }, ARTICLES)).toBe('/planner/regulations/fire-codes?article=41');
    expect(citationHref({ title: 'Extinguisher Spacing' }, ARTICLES)).toBe('/planner/regulations/fire-codes');
  });
});
