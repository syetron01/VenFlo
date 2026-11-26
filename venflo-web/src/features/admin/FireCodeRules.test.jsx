import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';

import FireCodeRules from './FireCodeRules';
import adminReducer from '../../store/adminSlice';
import complianceReducer from '../../store/complianceSlice';
import authReducer from '../../store/authSlice';
import { adminApi, complianceApi } from '../../api/endpoints';
import { toast } from '../../utils/toast';

vi.mock('../../api/endpoints', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    adminApi: {
      ...actual.adminApi,
      rollbackRule: vi.fn(),
      commitRules: vi.fn(),
    },
    complianceApi: {
      ...actual.complianceApi,
      listRules: vi.fn(),
    },
  };
});

function renderFireCodeRules(rules) {
  const store = configureStore({
    reducer: {
      admin: adminReducer,
      compliance: complianceReducer,
      auth: authReducer,
    },
    preloadedState: {
      auth: { currentUser: { User_ID: 1, User_Type: 'admin' } },
      compliance: {
        fireCodeRules: rules,
        violations: [],
        articles: [],
        guidelineStages: [],
        occupancyFactors: [],
        checkResult: null,
        status: 'succeeded',
        error: null,
      },
    },
  });

  return {
    store,
    ...render(
      <Provider store={store}>
        <FireCodeRules />
      </Provider>
    ),
  };
}

describe('FireCodeRules rollback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(toast, 'success').mockImplementation(() => 'ok');
    vi.spyOn(toast, 'error').mockImplementation(() => 'err');
  });

  it('rolls back only the rule(s) with a previous version and re-fetches rules', async () => {
    const rules = [
      { Frcode_ID: 1, Frcode_Title: 'Minimum Aisle Width', Frcode_Section: 'Sec 1', Frcode_CurrentValue: 1.12, Frcode_Unit: 'meters', Frcode_Version: 1, Frcode_Category: 'Egress' },
      { Frcode_ID: 2, Frcode_Title: 'Minimum Exit Width', Frcode_Section: 'Sec 2', Frcode_CurrentValue: 1.25, Frcode_Unit: 'meters', Frcode_Version: 2, Frcode_Category: 'Egress' },
    ];
    adminApi.rollbackRule.mockResolvedValue({ Frcode_ID: 2, Frcode_Version: 1, Frcode_Value: 0.91 });
    complianceApi.listRules.mockResolvedValue([
      rules[0],
      { ...rules[1], Frcode_CurrentValue: 0.91, Frcode_Version: 1 },
    ]);

    const { store } = renderFireCodeRules(rules);

    fireEvent.click(screen.getByRole('button', { name: 'Rollback to Previous Version' }));
    const dialog = screen.getByRole('dialog', { name: 'Rollback to Previous Version' });
    expect(within(dialog).getByText('Minimum Exit Width')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Rollback' }));

    await waitFor(() => expect(adminApi.rollbackRule).toHaveBeenCalledWith(2));
    expect(adminApi.rollbackRule).not.toHaveBeenCalledWith(1);
    await waitFor(() => expect(complianceApi.listRules).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rollback to Previous Version' })).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Rolled back 1 rule to the previous version.');
    expect(store.getState().compliance.fireCodeRules[1].Frcode_Version).toBe(1);
  });

  it('surfaces rollback errors instead of swallowing them and keeps modal open', async () => {
    const rules = [
      { Frcode_ID: 2, Frcode_Title: 'Minimum Exit Width', Frcode_Section: 'Sec 2', Frcode_CurrentValue: 1.25, Frcode_Unit: 'meters', Frcode_Version: 2, Frcode_Category: 'Egress' },
    ];
    adminApi.rollbackRule.mockRejectedValue(new Error('No previous version to roll back to'));

    renderFireCodeRules(rules);

    fireEvent.click(screen.getByRole('button', { name: 'Rollback to Previous Version' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Rollback' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Minimum Exit Width: No previous version to roll back to');
    expect(toast.error).toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Rollback to Previous Version' })).toBeInTheDocument();
    expect(complianceApi.listRules).not.toHaveBeenCalled();
  });
});
