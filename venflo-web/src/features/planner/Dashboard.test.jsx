import { expect, it } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from './Dashboard';

it('filters owned venues at the review threshold and keeps unmeasured scores distinct', () => {
  const project = (id, name, score, owner = 7) => ({ Proj_ID: id, Proj_UserID: owner, Proj_Status: 'active', Proj_Name: name, Proj_ComplianceScore: score });
  const state = {
    auth: { currentUser: { User_ID: 7, User_FirstName: 'Alex', User_Tier: 'free' } },
    projects: { status: 'succeeded', projects: [project(1, 'Review room', 79), project(2, 'Clear room', 80), project(3, 'Unmeasured room', null), project(4, 'Other planner room', 10, 8)] },
    notifications: { notifications: [] }, assets: { venueTypes: [] },
  };
  const store = configureStore({ reducer: () => state });
  render(<Provider store={store}><MemoryRouter><Dashboard /></MemoryRouter></Provider>);
  const venues = within(screen.getByRole('region', { name: 'Your venues' }));
  expect(venues.queryByText('Other planner room')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Needs review\s*1/ }));
  expect(venues.getByText('Review room')).toBeInTheDocument();
  expect(venues.queryByText('Clear room')).not.toBeInTheDocument();
  expect(venues.queryByText('Unmeasured room')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Unchecked\s*1/ }));
  expect(venues.getByText('Unmeasured room')).toBeInTheDocument();
  expect(venues.getByText('—')).toBeInTheDocument();
  expect(venues.queryByText('Review room')).not.toBeInTheDocument();
});
