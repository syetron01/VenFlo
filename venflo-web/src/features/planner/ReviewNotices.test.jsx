import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ReviewNotices from './ReviewNotices';

describe('ReviewNotices', () => {
  it('names units the arranger could not place safely', () => {
    render(<ReviewNotices notes={{ unplaced: ['Fire Ext. 2'], limitations: [] }} />);

    expect(screen.getByText(/auto-arrange notes/i)).toBeInTheDocument();
    expect(screen.getByText(/no safe position for fire ext\. 2/i)).toBeInTheDocument();
  });

  it('reports swing limitations instead of implying they were checked', () => {
    render(
      <ReviewNotices
        notes={{ limitations: ['Door-swing clearance was not verified for door(s) d1.'] }}
      />
    );

    expect(screen.getByText(/door-swing clearance was not verified/i)).toBeInTheDocument();
  });

  it('does not render the failing RA 9514 banner on Review & Confirm', () => {
    const { container } = render(
      <ReviewNotices failing={[{ title: 'Minimum Aisle Width', detail: '0.9 m gap' }]} />
    );

    expect(screen.queryByText(/failing ra 9514 checks/i)).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it('shows warnings as needing review, never as all-pass', () => {
    render(
      <ReviewNotices
        warnings={[{
          title: 'Fire Extinguisher Placement',
          detail: 'hazard class and rating not recorded',
        }]}
      />
    );

    expect(screen.getByText(/checks needing review/i)).toBeInTheDocument();
    expect(screen.queryByText(/all checks pass/i)).not.toBeInTheDocument();
  });

  it('renders nothing when every check passes and the solver has no notes', () => {
    const { container } = render(<ReviewNotices notes={{}} failing={[]} warnings={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
