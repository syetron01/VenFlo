import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import complianceReducer from '../../store/complianceSlice';
import { complianceApi } from '../../api/endpoints';
import ComplianceChat from './ComplianceChat';

vi.mock('../../api/endpoints', () => ({
  complianceApi: { nlpQuery: vi.fn() },
}));

function renderChat(props = {}) {
  const store = configureStore({ reducer: { compliance: complianceReducer } });
  const view = render(
    <Provider store={store}>
      <ComplianceChat
        projectId={1}
        open
        onToggle={vi.fn()}
        maximized={false}
        onToggleMaximize={vi.fn()}
        {...props}
      />
    </Provider>
  );
  return { ...view, store };
}

const input = () => screen.getByPlaceholderText(/why is my aisle width failing/i);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ComplianceChat — structure', () => {
  it('reflects the open state on the toggle and calls onToggle', () => {
    const onToggle = vi.fn();
    const { unmount } = renderChat({ open: false, onToggle });

    const toggle = screen.getByRole('button', { name: /ai chatbot for fire code compliance/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
    unmount();

    renderChat({ open: true });
    expect(screen.getByRole('button', { name: /ai chatbot for fire code compliance/i }))
      .toHaveAttribute('aria-expanded', 'true');
  });

  it('offers expand/restore only while open', () => {
    const onToggleMaximize = vi.fn();
    const { unmount } = renderChat({ open: false, onToggleMaximize });
    expect(screen.queryByRole('button', { name: /expand the transcript/i })).not.toBeInTheDocument();
    unmount();

    renderChat({ open: true, onToggleMaximize });
    fireEvent.click(screen.getByRole('button', { name: /expand the transcript/i }));
    expect(onToggleMaximize).toHaveBeenCalledTimes(1);

    renderChat({ open: true, maximized: true });
    expect(screen.getAllByRole('button', { name: /restore to compact/i }).length).toBeGreaterThan(0);
  });

  it('keeps Send disabled until a question is typed', () => {
    renderChat();

    expect(screen.getByRole('button', { name: /^send$/i })).toBeDisabled();
    fireEvent.change(input(), { target: { value: 'aisle width?' } });
    expect(screen.getByRole('button', { name: /^send$/i })).toBeEnabled();
  });
});

describe('ComplianceChat — question and answer', () => {
  it('sends a question and appends the rule answer to the transcript', async () => {
    complianceApi.nlpQuery.mockResolvedValue({
      query: 'aisle?',
      response: 'Aisles shall be at least 1.12 meters wide (RA 9514).',
    });
    renderChat();

    fireEvent.change(input(), { target: { value: 'What is the aisle width?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByText(/at least 1.12 meters wide/i)).toBeInTheDocument();
    expect(screen.getByText('What is the aisle width?')).toBeInTheDocument();
    expect(complianceApi.nlpQuery).toHaveBeenCalledWith(1, 'What is the aisle width?', []);
  });

  it('sends with Enter and clears the input', async () => {
    complianceApi.nlpQuery.mockResolvedValue({ query: 'q', response: 'Answer.' });
    renderChat();

    fireEvent.change(input(), { target: { value: 'travel distance?' } });
    fireEvent.keyDown(input(), { key: 'Enter' });

    expect(await screen.findByText('Answer.')).toBeInTheDocument();
    expect(input()).toHaveValue('');
  });

  it('a suggestion chip asks its question directly', async () => {
    complianceApi.nlpQuery.mockResolvedValue({ query: 'q', response: 'Food stations stay clear of exits.' });
    renderChat();

    fireEvent.click(screen.getByRole('button', { name: /pwede ba ang food station malapit sa exit/i }));

    expect(await screen.findByText(/food stations stay clear of exits/i)).toBeInTheDocument();
    expect(complianceApi.nlpQuery).toHaveBeenCalledWith(1, 'Pwede ba ang food station malapit sa exit?', []);
  });

  it('labels AI-phrased answers and lists their citations', async () => {
    complianceApi.nlpQuery.mockResolvedValue({
      query: 'q',
      response: 'Aisles must stay at least 1.12 m wide.',
      answer_source: 'gemini',
      citations: [{
        title: 'Minimum Aisle Width',
        section: 'RIRR 2019 Rule 10',
        metric: 'Aisle_Width_Min',
        value: 1.12,
        unit: 'meters',
      }],
    });
    renderChat();

    fireEvent.change(input(), { target: { value: 'aisle?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByText(/AI-phrased from the rule engine \+ knowledge base/i)).toBeInTheDocument();
    expect(screen.getByText(/Minimum Aisle Width · RIRR 2019 Rule 10/)).toBeInTheDocument();
  });

  it('labels deterministic answers as coming from the live rule engine', async () => {
    complianceApi.nlpQuery.mockResolvedValue({
      query: 'q',
      response: 'Aisles shall be 1.12 meters wide.',
      answer_source: 'rules',
      citations: [],
    });
    renderChat();

    fireEvent.change(input(), { target: { value: 'aisle?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByText(/answered from the live rule engine/i)).toBeInTheDocument();
  });

  it('sends the recent turns as history for follow-ups', async () => {
    complianceApi.nlpQuery
      .mockResolvedValueOnce({ query: 'first?', response: 'First answer.', answer_source: 'rules', citations: [] })
      .mockResolvedValueOnce({ query: 'second?', response: 'Second answer.', answer_source: 'rules', citations: [] });
    renderChat();

    fireEvent.change(input(), { target: { value: 'first?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    await screen.findByText('First answer.');

    fireEvent.change(input(), { target: { value: 'second?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    await screen.findByText('Second answer.');

    const lastCall = complianceApi.nlpQuery.mock.calls.at(-1);
    expect(lastCall[2]).toEqual([
      { role: 'user', content: 'first?' },
      { role: 'assistant', content: 'First answer.' },
    ]);
  });

  it('shows a failure without dropping the question', async () => {
    complianceApi.nlpQuery.mockRejectedValue(new Error('Backend unavailable'));
    renderChat();

    fireEvent.change(input(), { target: { value: 'minimum aisle width' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/backend unavailable/i);
    expect(screen.getByText('minimum aisle width')).toBeInTheDocument();
  });

  it('starts a new conversation when the project changes', async () => {
    complianceApi.nlpQuery.mockResolvedValue({ query: 'q', response: 'Old project answer.' });
    const { rerender, store } = renderChat({ projectId: 1 });

    fireEvent.change(input(), { target: { value: 'aisle?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    expect(await screen.findByText('Old project answer.')).toBeInTheDocument();

    rerender(
      <Provider store={store}>
        <ComplianceChat projectId={2} open onToggle={vi.fn()} maximized={false} onToggleMaximize={vi.fn()} />
      </Provider>
    );

    await waitFor(() => expect(screen.queryByText('Old project answer.')).not.toBeInTheDocument());
    expect(screen.queryByText('aisle?')).not.toBeInTheDocument();
  });
});
