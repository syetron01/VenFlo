import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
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
  it('displays consumed requests and tokens without quota budgeting UI', () => {
    renderCard({ usage: BASE_USAGE, status: 'succeeded', error: null });

    expect(screen.getByText('Gemini API Usage')).toBeInTheDocument();
    expect(screen.getByText('gemini-3.7-flash')).toBeInTheDocument();
    expect(screen.getByText('Key Configured')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText(/2,000 tokens/)).toBeInTheDocument();
    expect(screen.getByText('16.5k')).toBeInTheDocument();
    expect(screen.getByText('Assistant: 30')).toBeInTheDocument();
    expect(screen.queryByText('Remaining Budget')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /quota limits/i })).not.toBeInTheDocument();
  });

  it('shows Quota Reached badge when rateLimitedRecently is true', () => {
    renderCard({
      usage: { ...BASE_USAGE, rateLimitedRecently: true },
      status: 'succeeded',
      error: null,
    });

    expect(screen.getByText('Quota Reached (429)')).toBeInTheDocument();
    expect(screen.getByText('Quota exhausted (HTTP 429) in the last hour.')).toBeInTheDocument();
  });

  it('omits the Refresh button when onRefresh is not provided', () => {
    renderCard({ usage: BASE_USAGE, status: 'succeeded', error: null });

    expect(screen.queryByRole('button', { name: /refresh/i })).not.toBeInTheDocument();
  });
});
