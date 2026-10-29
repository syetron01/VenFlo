import { useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, TextInput, TouchableOpacity, View } from 'react-native';
import { complianceApi } from '../../api/endpoints';
import type { NlpQueryCitation } from '../../api/types';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import SectionHeader from '../../components/SectionHeader';
import { IconSend, IconSpark } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  /** Assistant turns only: how the answer was produced and what it cites. */
  source?: string;
  citations?: NlpQueryCitation[];
}

const SUGGESTIONS = [
  'What fire-code issues does this layout have?',
  'Which items are blocking an exit or aisle?',
  'Does this layout fit the expected occupancy?',
  'Where is the stage in the room?',
];

/** Turns sent as conversation context — matches the backend's own cap. */
const HISTORY_TURNS = 4;
/** The transcript scrolls instead of stretching the report page. */
const TRANSCRIPT_MAX_HEIGHT = 320;

/**
 * Fire-code chatbot — answers from the live RA 9514 rules via the backend's
 * compliance endpoint (`POST /compliance/projects/{id}/nlp-query`). The
 * backend grounds each answer in the matched rule, the compliance knowledge
 * base and this project's violations, and phrases it with Gemini when a key is
 * configured; `answer_source` says which path answered, so the badge here is
 * honest either way. The asset-placement assistant stays web-only.
 */
export default function ComplianceChat({ projectId }: { projectId: number }) {
  const { palette } = useTheme();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const transcriptRef = useRef<ScrollView>(null);

  const send = async (preset?: string) => {
    const query = (preset ?? input).trim();
    if (!query || busy) return;
    // Recent turns give follow-ups their referent ("and travel distance?").
    const history = turns.slice(-HISTORY_TURNS).map((turn) => ({
      role: turn.role,
      content: turn.content,
    }));
    setTurns((prev) => [...prev, { role: 'user', content: query }]);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const result = await complianceApi.nlpQuery(projectId, query, history);
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: result.response,
          source: result.answer_source,
          citations: result.citations,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The chatbot could not answer right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <SectionHeader title="Fire code chatbot" />
      <Card className="p-4">
        <View className="mb-3 flex-row items-center gap-2">
          <IconSpark size={15} color={palette.blue} />
          <AppText variant="body-semibold" className="text-[13px]">
            Ask about this layout and RA 9514
          </AppText>
        </View>
        <AppText tone="soft" className="mb-3 text-[11px] leading-relaxed">
          Ask about placements, exits, occupancy, compliance findings, or fire-code requirements.
          Answers use this project's current layout and cite related rules or code references.
        </AppText>

        {error ? <Banner tone="error" message={error} onDismiss={() => setError('')} /> : null}

        {turns.length > 0 ? (
          <ScrollView
            ref={transcriptRef}
            style={{ maxHeight: TRANSCRIPT_MAX_HEIGHT }}
            nestedScrollEnabled
            showsVerticalScrollIndicator
            onContentSizeChange={() => transcriptRef.current?.scrollToEnd({ animated: true })}
          >
            {turns.map((turn, index) =>
              turn.role === 'user' ? (
                <View
                  key={`user-${index}`}
                  style={{ backgroundColor: palette.blue }}
                  className="mb-2 max-w-[88%] self-end rounded-xl px-3.5 py-2.5"
                >
                  <AppText tone="white" className="text-[12.5px] leading-relaxed">
                    {turn.content}
                  </AppText>
                </View>
              ) : (
                <View key={`assistant-${index}`} className="mb-2 max-w-[88%] self-start">
                  <View className="rounded-xl bg-venflo-gray-100 px-3.5 py-2.5">
                    <AppText className="text-[12.5px] leading-relaxed">{turn.content}</AppText>
                  </View>
                  <AppText variant="body-semibold" tone="soft" className="mt-1 text-[10px]">
                    {turn.source === 'gemini'
                      ? '✦ AI-phrased from the rule engine + knowledge base'
                      : 'Answered from the live rule engine'}
                  </AppText>
                  {turn.citations?.length ? (
                    <AppText tone="soft" className="mt-0.5 text-[10px] leading-relaxed">
                      {turn.citations
                        .map((citation) => `${citation.title}${citation.section ? ` · ${citation.section}` : ''}`)
                        .join('  |  ')}
                    </AppText>
                  ) : null}
                </View>
              )
            )}
            {busy ? (
              <View className="mb-2 max-w-[88%] self-start rounded-xl bg-venflo-gray-100 px-3.5 py-2.5">
                <AppText tone="soft" className="text-[12px]">
                  Checking the rules and knowledge base…
                </AppText>
              </View>
            ) : null}
          </ScrollView>
        ) : null}

        {turns.length === 0 ? (
          <View className="mt-1 flex-row flex-wrap gap-2">
            {SUGGESTIONS.map((suggestion) => (
              <TouchableOpacity
                key={suggestion}
                onPress={() => send(suggestion)}
                className="rounded-full border border-venflo-border bg-white px-3 py-1.5"
              >
                <AppText variant="body-semibold" tone="soft" className="text-[11px]">
                  {suggestion}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        <View className="mt-3 flex-row items-center gap-2">
          <TextInput
            className="flex-1 rounded-xl border border-venflo-border bg-white px-3.5 py-2.5 font-body text-[13px] text-venflo-text"
            placeholder="e.g. Is the stage blocking an exit?"
            placeholderTextColor="#9AA1B2"
            value={input}
            onChangeText={setInput}
            editable={!busy}
            returnKeyType="send"
            onSubmitEditing={() => send()}
          />
          <TouchableOpacity
            accessibilityLabel="Send question"
            disabled={busy || !input.trim()}
            onPress={() => send()}
            style={{ backgroundColor: palette.blue }}
            className={`h-11 w-11 items-center justify-center rounded-xl ${busy || !input.trim() ? 'opacity-40' : ''}`}
          >
            {busy ? <ActivityIndicator color="#fff" size="small" /> : <IconSend size={16} color="#FFFFFF" />}
          </TouchableOpacity>
        </View>
      </Card>
    </View>
  );
}
