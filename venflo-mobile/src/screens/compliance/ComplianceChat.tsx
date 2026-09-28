import { useState } from 'react';
import { ActivityIndicator, TextInput, TouchableOpacity, View } from 'react-native';
import { complianceApi } from '../../api/endpoints';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import SectionHeader from '../../components/SectionHeader';
import { IconSend, IconSpark } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTIONS = [
  'How wide must exits be?',
  'What is the maximum travel distance?',
  'How much floor space per person?',
];

/**
 * Fire-code chatbot — answers from the live RA 9514 rules via the backend's
 * keyword engine (`POST /compliance/projects/{id}/nlp-query`). This is the
 * compliance chatbot only; the asset-placement assistant stays web-only.
 */
export default function ComplianceChat({ projectId }: { projectId: number }) {
  const { palette } = useTheme();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (preset?: string) => {
    const query = (preset ?? input).trim();
    if (!query || busy) return;
    setTurns((prev) => [...prev, { role: 'user', content: query }]);
    setInput('');
    setBusy(true);
    setError('');
    try {
      const result = await complianceApi.nlpQuery(projectId, query);
      setTurns((prev) => [...prev, { role: 'assistant', content: result.response }]);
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
            Ask about RA 9514
          </AppText>
        </View>
        <AppText tone="soft" className="mb-3 text-[11px] leading-relaxed">
          Answers come from the active fire-code rules for this project — thresholds, clearances, and occupancy limits.
        </AppText>

        {error ? <Banner tone="error" message={error} onDismiss={() => setError('')} /> : null}

        {turns.map((turn, index) => (
          <View
            key={`${turn.role}-${index}`}
            style={turn.role === 'user' ? { backgroundColor: palette.blue } : undefined}
            className={`mb-2 max-w-[88%] rounded-xl px-3.5 py-2.5 ${
              turn.role === 'user' ? 'self-end' : 'self-start bg-venflo-gray-100'
            }`}
          >
            <AppText
              tone={turn.role === 'user' ? 'white' : 'default'}
              className="text-[12.5px] leading-relaxed"
            >
              {turn.content}
            </AppText>
          </View>
        ))}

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
            placeholder="e.g. What is the aisle width minimum?"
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
