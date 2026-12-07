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
      ruleMetrics: vi.fn(),
      ruleVerification: vi.fn(),
      createRule: vi.fn(),
      deleteRule: vi.fn(),
      setRuleStatus: vi.fn(),
      updateRuleMetadata: vi.fn(),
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
    adminApi.ruleMetrics.mockResolvedValue([
      {
        metric: 'Min_Wall_Clearance',
        label: 'Minimum Asset-to-Wall Clearance',
        unit: 'meters',
        operator: '>=',
        default_value: 0.5,
        description: 'Minimum clear distance from placed assets to perimeter walls.',
      },
    ]);
    adminApi.ruleVerification.mockResolvedValue({
      edition: 'RA 9514 — 2019 RIRR',
      url: 'https://bfp.gov.ph/revised-irr-of-ra-9514-the-fire-code-of-the-philippines/',
      lastVerifiedAt: new Date().toISOString(),
      reviewIntervalDays: 90,
      effectiveStatus: 'verified',
    });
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
    expect(complianceApi.listRules).not.toHaveBeenCalledWith();
  });

  it('creates a custom rule via + Add Rule and allows removing custom rules', async () => {
    const customRule = {
      Frcode_ID: 99,
      Frcode_Title: 'Perimeter Wall Clearance',
      Frcode_Section: '§10.2.8.X',
      Frcode_Metric: 'Min_Wall_Clearance',
      Frcode_CurrentValue: 0.75,
      Frcode_Unit: 'meters',
      Frcode_Version: 1,
      Frcode_Category: 'Egress',
    };
    adminApi.createRule.mockResolvedValue(customRule);
    adminApi.deleteRule.mockResolvedValue(null);
    complianceApi.listRules.mockResolvedValue([customRule]);

    renderFireCodeRules([customRule]);

    fireEvent.click(screen.getByRole('button', { name: '+ Add Rule' }));
    const dialog = screen.getByRole('dialog', { name: 'Add Fire Code Rule' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create Rule' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/required/i);

    fireEvent.change(within(dialog).getByLabelText(/Rule Title/i), {
      target: { value: 'Perimeter Wall Clearance' },
    });
    fireEvent.change(within(dialog).getByLabelText(/RA 9514 Section/i), {
      target: { value: '§10.2.8.X' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Threshold Value/i), {
      target: { value: '0.75' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create Rule' }));

    await waitFor(() => {
      expect(adminApi.createRule).toHaveBeenCalledWith({
        title: 'Perimeter Wall Clearance',
        section: '§10.2.8.X',
        category: 'Egress',
        metric: 'Min_Wall_Clearance',
        value: 0.75,
        compliance_level: 'mandatory',
        description: null,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(adminApi.deleteRule).toHaveBeenCalledWith(99));
  });

  it('archives a built-in rule with a required reason, guards the last Occupant_Load_Factor, and restores archived rules', async () => {
    const activeRules = [
      {
        Frcode_ID: 3,
        Frcode_Title: 'Exit Clearance Zone',
        Frcode_Section: 'RA 9514 § 10.2.5.2.B',
        Frcode_Metric: 'Exit_Clearance_Min',
        Frcode_CurrentValue: 1.5,
        Frcode_Unit: 'meters',
        Frcode_Version: 1,
        Frcode_IsActive: true,
      },
      {
        Frcode_ID: 8,
        Frcode_Title: 'Occupant Load Factor — Assembly',
        Frcode_Section: 'RA 9514 § 8.1.1',
        Frcode_Metric: 'Occupant_Load_Factor',
        Frcode_CurrentValue: 0.65,
        Frcode_Unit: 'sqm/person',
        Frcode_Version: 1,
        Frcode_IsActive: true,
      },
    ];
    const archivedExitClearance = { ...activeRules[0], Frcode_IsActive: false, Frcode_Value: 1.5 };

    adminApi.setRuleStatus.mockResolvedValue({ Frcode_ID: 3, Frcode_IsActive: false });
    complianceApi.listRules
      .mockResolvedValueOnce(activeRules) // initial mount listRules(false)
      .mockResolvedValueOnce([activeRules[1]]) // fetchRules() after archive
      .mockResolvedValueOnce([archivedExitClearance, activeRules[1]]) // refreshArchivedRules()
      .mockResolvedValueOnce(activeRules) // fetchRules() after restore
      .mockResolvedValueOnce(activeRules); // refreshArchivedRules() after restore

    renderFireCodeRules(activeRules);

    const archiveButtons = screen.getAllByRole('button', { name: 'Archive' });
    expect(archiveButtons).toHaveLength(2);
    expect(archiveButtons[0]).not.toBeDisabled();
    expect(archiveButtons[1]).toBeDisabled();

    fireEvent.click(archiveButtons[0]);
    const dialog = screen.getByRole('dialog', { name: 'Archive Fire Code Rule' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Archive Rule' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/at least 5 characters/i);

    fireEvent.change(within(dialog).getByLabelText(/Reason for archiving/i), {
      target: { value: 'Superseded by updated BFP guidance' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Archive Rule' }));

    await waitFor(() => {
      expect(adminApi.setRuleStatus).toHaveBeenCalledWith(3, {
        is_active: false,
        reason: 'Superseded by updated BFP guidance',
      });
    });

    expect(await screen.findByText(/Archived Built-in Rules \(1\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => {
      expect(adminApi.setRuleStatus).toHaveBeenCalledWith(3, { is_active: true });
    });
  });

  it('edits rule title, section, and description via Edit Details while keeping metric locked', async () => {
    const rules = [
      {
        Frcode_ID: 7,
        Frcode_Title: 'Dead-End Corridor Limit',
        Frcode_Section: 'RA 9514 RIRR 2019 § 10.2.5.2.E',
        Frcode_Metric: 'DeadEnd_Corridor_Max',
        Frcode_CurrentValue: 6,
        Frcode_Unit: 'meters',
        Frcode_Description: 'Old description',
        Frcode_Version: 1,
        Frcode_IsActive: true,
      },
    ];
    adminApi.updateRuleMetadata.mockResolvedValue({
      ...rules[0],
      Frcode_Title: 'Dead-End Corridor Limit (Updated)',
      Frcode_Section: 'RA 9514 RIRR 2026 § 10.3.1',
    });
    complianceApi.listRules
      .mockResolvedValueOnce(rules)
      .mockResolvedValueOnce([
        {
          ...rules[0],
          Frcode_Title: 'Dead-End Corridor Limit (Updated)',
          Frcode_Section: 'RA 9514 RIRR 2026 § 10.3.1',
        },
      ]);

    renderFireCodeRules(rules);

    fireEvent.click(screen.getByRole('button', { name: 'Edit Details' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit Rule Details' });
    expect(within(dialog).getByText('DeadEnd_Corridor_Max')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/Rule Title/i), {
      target: { value: 'Dead-End Corridor Limit (Updated)' },
    });
    fireEvent.change(within(dialog).getByLabelText(/RA 9514 Section/i), {
      target: { value: 'RA 9514 RIRR 2026 § 10.3.1' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Description/i), {
      target: { value: 'Clarified corridor limit.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Details' }));

    await waitFor(() => {
      expect(adminApi.updateRuleMetadata).toHaveBeenCalledWith(7, {
        title: 'Dead-End Corridor Limit (Updated)',
        section: 'RA 9514 RIRR 2026 § 10.3.1',
        description: 'Clarified corridor limit.',
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit Rule Details' })).not.toBeInTheDocument();
    });
    expect(toast.success).toHaveBeenCalledWith('Updated details for "Dead-End Corridor Limit (Updated)".');
  });
});
