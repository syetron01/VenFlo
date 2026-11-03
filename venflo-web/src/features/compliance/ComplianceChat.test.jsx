import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter } from 'react-router-dom';
import complianceReducer, { fetchArticles } from '../../store/complianceSlice';
import { complianceApi, kbApi } from '../../api/endpoints';
import { citationHref, citationTarget } from '../kb/citationTarget';
import ComplianceChat from './ComplianceChat';

vi.mock('../../api/endpoints', () => ({
  complianceApi: { nlpQuery: vi.fn() },
  kbApi: { listArticles: vi.fn() },
}));

function renderChat(props = {}) {
  const store = configureStore({ reducer: { compliance: complianceReducer } });
  const view = render(
    <MemoryRouter>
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
    </MemoryRouter>
  );
  return { ...view, store };
}

const input = () => screen.getByPlaceholderText(/why is my aisle width failing/i);

const ARTICLES = [
  {
    id: 41,
    ruleId: 2,
    metric: 'Aisle_Width_Min',
    section: 'RA 9514 § 10.2.3',
    title: 'Aisle Width — Plain Language',
  },
  {
    id: 17,
    ruleId: 5,
    metric: 'Travel_Dist_Max',
    section: 'RIRR 2019 Rule 12',
    title: 'Travel Distance',
  },
];

function seededStore() {
  return configureStore({
    reducer: { compliance: complianceReducer },
    preloadedState: { compliance: { ...complianceReducer(undefined, { type: '@@init' }), kbArticles: ARTICLES } },
  });
}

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
  it('shows a pending status and blocks duplicate submissions', async () => {
    let finish;
    complianceApi.nlpQuery.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    renderChat();
    fireEvent.change(input(), { target: { value: 'Why is my aisle flagged?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    expect(screen.getByRole('status')).toHaveTextContent('Checking the layout and rules');
    expect(screen.getByRole('button', { name: /^send$/i })).toBeDisabled();
    fireEvent.keyDown(input(), { key: 'Enter' });
    expect(complianceApi.nlpQuery).toHaveBeenCalledTimes(1);
    finish({ response: 'The aisle is flagged.', citations: [] });
    expect(await screen.findByText('The aisle is flagged.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'How can I fix the aisle?' })).toBeInTheDocument();
  });

  it('dismisses suggestions without affecting the composer', () => {
    renderChat();
    fireEvent.click(screen.getByRole('button', { name: /dismiss suggestions/i }));
    expect(screen.queryByText('Try asking')).not.toBeInTheDocument();
    expect(input()).toBeInTheDocument();
  });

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

  it('puts supporting rules and checked measurements in expandable sources', async () => {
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
      checked_measurements: ['Aisle between tables is 0.90 m.'],
    });
    renderChat();

    fireEvent.change(input(), { target: { value: 'aisle?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByText(/Aisles must stay at least/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Sources / How this was checked'));
    expect(screen.getByText('Minimum Aisle Width')).toBeInTheDocument();
    expect(screen.getByText(/Checked: Aisle between tables is 0.90 m/)).toBeInTheDocument();
  });

  it('loads the reference set so a citation can open its provision', async () => {
    complianceApi.nlpQuery.mockResolvedValue({ query: 'q', response: 'Answer.' });
    kbApi.listArticles.mockResolvedValue([]);
    renderChat();
    await waitFor(() => expect(kbApi.listArticles).toHaveBeenCalledTimes(1));
  });

  it('opens a cited provision by its article id', async () => {
    complianceApi.nlpQuery.mockResolvedValue({
      query: 'q',
      response: 'Aisles must stay at least 1.12 m wide.',
      citations: [{
        title: 'Aisle Width — Plain Language',
        section: 'RA 9514 § 10.2.3',
        metric: 'Aisle_Width_Min',
        article_id: 41,
        rule_id: 2,
      }],
    });
    const store = seededStore();
    render(
      <MemoryRouter>
        <Provider store={store}>
          <ComplianceChat projectId={1} open onToggle={vi.fn()} maximized={false} onToggleMaximize={vi.fn()} />
        </Provider>
      </MemoryRouter>
    );

    fireEvent.change(input(), { target: { value: 'aisle?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    await screen.findByText(/Aisles must stay at least/i);
    fireEvent.click(screen.getByText('Sources / How this was checked'));

    expect(screen.getByRole('link', { name: /aisle width — plain language/i }))
      .toHaveAttribute('href', '/planner/regulations/fire-codes?article=41');
  });

  it('does not expose technical answer-source labels', async () => {
    complianceApi.nlpQuery.mockResolvedValue({
      query: 'q',
      response: 'Aisles shall be 1.12 meters wide.',
      answer_source: 'rules',
      citations: [],
    });
    renderChat();

    fireEvent.change(input(), { target: { value: 'aisle?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByText(/Aisles shall be 1.12 meters wide/i)).toBeInTheDocument();
    expect(screen.queryByText(/rule engine|AI-phrased/i)).not.toBeInTheDocument();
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

  it('retries the failed question once with the original history', async () => {
    complianceApi.nlpQuery.mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({ response: 'Here is the aisle finding.' });
    renderChat();
    fireEvent.change(input(), { target: { value: 'Why is my aisle flagged?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Here is the aisle finding.')).toBeInTheDocument();
    expect(screen.getAllByText('Why is my aisle flagged?')).toHaveLength(1);
    expect(complianceApi.nlpQuery).toHaveBeenNthCalledWith(2, 1, 'Why is my aisle flagged?', []);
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

  it('does not show a late reply from a previous project', async () => {
    let finishOld;
    complianceApi.nlpQuery.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }))
      .mockResolvedValueOnce({ response: 'New project answer.' });
    const { rerender, store } = renderChat({ projectId: 1 });
    fireEvent.change(input(), { target: { value: 'old exit?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    rerender(<Provider store={store}>
      <ComplianceChat projectId={2} open onToggle={vi.fn()} maximized={false} onToggleMaximize={vi.fn()} />
    </Provider>);
    fireEvent.change(input(), { target: { value: 'new aisle?' } });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    finishOld({ response: 'Old project answer.' });
    expect(await screen.findByText('New project answer.')).toBeInTheDocument();
    expect(screen.queryByText('Old project answer.')).not.toBeInTheDocument();
  });
});
