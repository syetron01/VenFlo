import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import AccountSettings from './AccountSettings';
import authReducer from '../../store/authSlice';
import { authApi } from '../../api/endpoints';

vi.mock('../../api/endpoints', () => ({ authApi: { updateProfile: vi.fn() }, adminApi: {} }));
const user = { User_ID: 7, User_FirstName: 'Alex', User_LastName: 'Reyes', User_Email: 'alex@example.com',
  User_Company: 'Events', User_Avatar: 'planner-director', User_Tier: 'premium' };
beforeEach(() => vi.clearAllMocks());
function mount() {
  const store = configureStore({ reducer: { auth: authReducer }, preloadedState: { auth: { ...authReducer(undefined, { type: 'init' }), currentUser: user } } });
  render(<Provider store={store}><AccountSettings /></Provider>);
  return store;
}

it('replaces photo upload with 12 avatars, saves the choice, and updates the account', async () => {
  authApi.updateProfile.mockImplementation(async (data) => ({ ...user, ...data }));
  const store = mount();
  expect(screen.queryByText('Upload New Photo')).toBeNull();
  expect(screen.getAllByRole('button', { name: /^Choose The/ })).toHaveLength(12);
  fireEvent.click(screen.getByRole('button', { name: 'Choose The Producer' }));
  expect(screen.getByRole('button', { name: 'Choose The Producer' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getAllByRole('button', { name: 'Save All Changes' })[0]);
  await waitFor(() => expect(store.getState().auth.currentUser.User_Avatar).toBe('planner-producer'));
  expect(authApi.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ User_Avatar: 'planner-producer' }));
});

it('discards a choice and retains the saved avatar when saving fails', async () => {
  authApi.updateProfile.mockRejectedValue(new Error('Offline. Please try again.'));
  const store = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Choose The Designer' }));
  fireEvent.click(screen.getByRole('button', { name: 'Discard Changes' }));
  expect(screen.getByRole('button', { name: 'Choose The Director' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Choose The Host' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Save All Changes' })[0]);
  expect(await screen.findByText('Offline. Please try again.')).toBeInTheDocument();
  expect(store.getState().auth.currentUser.User_Avatar).toBe('planner-director');
});
