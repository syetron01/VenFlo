import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import GeminiUsageCard from './GeminiUsageCard';

function makeStore() {
  return configureStore({
    reducer: {
      auth: (state = { currentUser: { User_Preferences: {} } }) => state,
      admin: (state = { adminSettings: { timezone: 'Asia/Manila' } }) => state,
    },
  });
}

function renderCard(props) {
  return render(
    <Provider store={makeStore()}>
      <GeminiUsageCard {...props} />
    </Provider>
  );
}

const BASE_USAGE = {
  configured: true,
  model: 'gemini-3.7-flash',
  quotaSource: 'unavailable',
  checkedAt: '2026-11-25T04:00:00Z',
  lastCallAt: '2026-11-25T03:55:00Z',
  lastStatus: 'success',
  rateLimitedRecently: false,
  consumed: {
    today: {
      requests: 7,
      successRequests: 7,
      rateLimitedRequests: 0,
      failedRequests: 0,
      promptTokens: 1400,
      candidatesTokens: 600,
      totalTokens: 2000,
    },
    month: {
      requests: 42,
      successRequests: 41,
      rateLimitedRequests: 0,
      failedRequests: 1,
      promptTokens: 12000,
      candidatesTokens: 4500,
      totalTokens: 16500,
    },
    allTime: {
      requests: 120,
      successRequests: 118,
      rateLimitedRequests: 0,
      failedRequests: 2,
      promptTokens: 35000,
      candidatesTokens: 12000,
      totalTokens: 47000,
    },
    byFeatureMonth: [
      { feature: 'assistant', requests: 30, totalTokens: 10500 },
      { feature: 'capture', requests: 12, totalTokens: 6000 },
    ],
  },
  limits: { dailyRequests: null, monthlyTokens: null },
  remaining: { dailyRequests: null, monthlyTokens: null },
};

describe('GeminiUsageCard', () => {
  it('displays consumed requests, tokens, and unavailable remaining notice when no limits are set', () => {
    renderCard({ usage: BASE_USAGE, status: 'succeeded', error: null, onRefresh: vi.fn() });

    expect(screen.getByText('Gemini API Usage')).toBeInTheDocument();
    expect(screen.getByText('gemini-3.7-flash')).toBeInTheDocument();
    expect(screen.getByText('Key Configured')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText(/2,000 tokens/)).toBeInTheDocument();
    expect(screen.getByText('16.5k')).toBeInTheDocument();
    expect(screen.getByText('No quota cap configured')).toBeInTheDocument();
    expect(screen.getByText('Assistant: 30')).toBeInTheDocument();
  });

  it('displays remaining requests and tokens when quota limits are configured', () => {
    const withLimits = {
      ...BASE_USAGE,
      quotaSource: 'configured',
      limits: { dailyRequests: 100, monthlyTokens: 50000 },
      remaining: { dailyRequests: 93, monthlyTokens: 33500 },
    };
    renderCard({ usage: withLimits, status: 'succeeded', error: null, onRefresh: vi.fn() });

    expect(screen.getByText('93 requests left')).toBeInTheDocument();
    expect(screen.getByText('33,500 tokens left')).toBeInTheDocument();
  });

  it('shows Quota Reached badge when rateLimitedRecently is true', () => {
    renderCard({
      usage: { ...BASE_USAGE, rateLimitedRecently: true },
      status: 'succeeded',
      error: null,
      onRefresh: vi.fn(),
    });

    expect(screen.getByText('Quota Reached (429)')).toBeInTheDocument();
    expect(screen.getByText('Quota exhausted (HTTP 429) in the last hour.')).toBeInTheDocument();
  });

  it('allows saving quota limits from the inline editor', () => {
    const onSaveLimits = vi.fn().mockResolvedValue(undefined);
    renderCard({
      usage: BASE_USAGE,
      status: 'succeeded',
      error: null,
      onRefresh: vi.fn(),
      onSaveLimits,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Set Quota Limits' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. 1500'), { target: { value: '500' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000000'), { target: { value: '250000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Limits' }));

    expect(onSaveLimits).toHaveBeenCalledWith({
      geminiDailyRequestLimit: 500,
      geminiMonthlyTokenLimit: 250000,
    });
  });

  it('omits the Refresh button when onRefresh is not provided', () => {
    renderCard({ usage: BASE_USAGE, status: 'succeeded', error: null });

    expect(screen.queryByRole('button', { name: /refresh/i })).not.toBeInTheDocument();
  });

  it('keeps the quota editor open and shows an error when saving fails', async () => {
    const onSaveLimits = vi.fn().mockRejectedValue(new Error('Network down'));
    renderCard({
      usage: BASE_USAGE,
      status: 'succeeded',
      error: null,
      onSaveLimits,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Set Quota Limits' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. 1500'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Limits' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Network down');
    });
    expect(screen.getByRole('button', { name: 'Save Limits' })).toBeInTheDocument();
  });
});
