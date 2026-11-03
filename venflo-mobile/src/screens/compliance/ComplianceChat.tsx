import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, ScrollView, TextInput, TouchableOpacity, View } from 'react-native';
import { complianceApi } from '../../api/endpoints';
import type { NlpQueryCitation } from '../../api/types';
import AppText from '../../components/AppText';
import Card from '../../components/Card';
import SectionHeader from '../../components/SectionHeader';
import { IconSend } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import { CHAT_SUGGESTIONS, chatFollowUps } from './complianceReview';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  citations?: NlpQueryCitation[];
  measurements?: string[];
}

export default function ComplianceChat({ projectId, onOpenCitation }: {
  projectId: number;
  /** Opens the cited provision; omitted means citations stay plain text. */
  onOpenCitation?: (citation: NlpQueryCitation) => void;
}) {
  const { palette } = useTheme();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [failedQuestion, setFailedQuestion] = useState('');
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState<number[]>([]);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [focused, setFocused] = useState(false);
  const transcriptRef = useRef<ScrollView>(null);
  const pending = useRef(false);
  const requestId = useRef(0);
  const activeProject = useRef(projectId);
  activeProject.current = projectId;
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (active) setReduceMotion(value); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; listener.remove(); };
  }, []);

  useEffect(() => {
    requestId.current += 1;
    pending.current = false;
    setTurns([]); setInput(''); setBusy(false); setError(''); setFailedQuestion(''); setDismissed(false); setExpanded([]);
    return () => { requestId.current += 1; };
  }, [projectId]);

  useEffect(() => {
    if (!busy || reduceMotion) { pulse.setValue(1); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.35, duration: 650, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [busy, reduceMotion, pulse]);

  const send = async (preset?: string, retry = false) => {
    const query = (preset ?? input).trim();
    if (!query || pending.current) return;
    pending.current = true;
    const sentProject = projectId;
    const currentRequest = ++requestId.current;
    const priorTurns = retry ? turns.slice(0, -1) : turns;
    const history = priorTurns.slice(-4).map(({ role, content }) => ({ role, content }));
    if (!retry) setTurns((prev) => [...prev, { role: 'user', content: query }]);
    setInput(''); setBusy(true); setError(''); setFailedQuestion('');
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility('Checking the layout and rules.');
    try {
      const result = await complianceApi.nlpQuery(projectId, query, history);
      if (activeProject.current !== sentProject || requestId.current !== currentRequest) return;
      setTurns((prev) => [...prev, {
        role: 'assistant', content: result.response,
        citations: result.citations, measurements: result.checked_measurements,
      }]);
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(result.response);
    } catch (err) {
      if (activeProject.current !== sentProject || requestId.current !== currentRequest) return;
      setFailedQuestion(query);
      setError(err instanceof Error ? err.message : 'Could not answer this question. Please try again.');
      if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility('Could not answer this question. Retry is available.');
    } finally {
      if (requestId.current === currentRequest) { pending.current = false; setBusy(false); }
    }
  };

  const suggestions = turns.length ? chatFollowUps(turns.at(-2)?.content ?? '') : CHAT_SUGGESTIONS;
  return (
    <View>
      <SectionHeader title="Fire code conversation" />
      <Card className="p-4">
        <AppText tone="soft" className="mb-3 text-[12px] leading-relaxed">
          Talk through this layout’s preliminary checks. Ask about a finding, an exit, or an RA 9514 rule.
        </AppText>
        <ScrollView
          ref={transcriptRef}
          style={{ maxHeight: 340 }}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          accessibilityLabel="Compliance conversation"
          onContentSizeChange={() => transcriptRef.current?.scrollToEnd({ animated: !reduceMotion })}
        >
          {turns.map((turn, index) => (
            <View key={index} className={`mb-3 ${turn.role === 'user' ? 'max-w-[94%] self-end' : 'w-full self-start'}`}>
              <View style={turn.role === 'user' ? { backgroundColor: palette.blue } : undefined}
                className="rounded-xl bg-venflo-gray-100 px-3.5 py-3">
                <AppText tone={turn.role === 'user' ? 'white' : undefined}
                  accessibilityLiveRegion={turn.role === 'assistant' ? 'polite' : undefined}
                  className="text-[13px] leading-relaxed">{turn.content}</AppText>
              </View>
              {turn.role === 'assistant' && (
                <View className="mt-1.5">
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: expanded.includes(index) }}
                    onPress={() => setExpanded((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index])}
                    accessibilityLabel="Sources / How this was checked"
                    className="min-h-11 justify-center rounded-lg px-1">
                    <AppText variant="body-semibold" tone="blue" className="text-[12px]">
                      {expanded.includes(index) ? '▾' : '▸'} Sources / How this was checked
                    </AppText>
                  </TouchableOpacity>
                  {expanded.includes(index) && (
                    <View className="gap-2 rounded-lg border border-venflo-border p-3">
                      {turn.citations?.length ? turn.citations.map((citation, citationIndex) => {
                        const section = `${citation.title}${citation.section ? ` · ${citation.section}` : ''}`;
                        return (
                          <View key={citationIndex}>
                            {onOpenCitation ? (
                              <TouchableOpacity
                                accessibilityRole="link"
                                accessibilityLabel={`Open ${section} in Fire Code References`}
                                accessibilityHint="Shows this provision in the code library"
                                onPress={() => onOpenCitation(citation)}
                                className="min-h-11 justify-center rounded-lg"
                              >
                                <AppText variant="body-semibold" tone="blue" className="text-[11.5px] underline">
                                  {section} ↗
                                </AppText>
                              </TouchableOpacity>
                            ) : (
                              <AppText variant="body-semibold" className="text-[11.5px]">{section}</AppText>
                            )}
                            {citation.value != null && <AppText tone="soft" className="text-[11.5px]">Configured threshold: {citation.value} {citation.unit ?? ''}</AppText>}
                          </View>
                        );
                      }) : <AppText tone="soft" className="text-[11.5px]">No specific rule citation applies to this reply.</AppText>}
                      {turn.measurements?.map((measurement, i) => <AppText key={i} className="text-[11.5px]">Checked: {measurement}</AppText>)}
                      <AppText tone="soft" className="text-[11px]">Preliminary layout assessment; site details may need verification. BFP approval requires its own review.</AppText>
                    </View>
                  )}
                </View>
              )}
            </View>
          ))}
          {busy && (
            <View accessibilityRole="progressbar" accessibilityLiveRegion="polite" className="mb-3 flex-row items-center gap-2 rounded-xl bg-venflo-gray-100 p-3">
              <Animated.View style={{ opacity: pulse }} accessible={false}><AppText tone="blue">●</AppText></Animated.View>
              <AppText tone="soft" className="text-[12px]">Checking the layout and rules…</AppText>
            </View>
          )}
          {!!error && (
            <View accessibilityRole="alert" accessibilityLiveRegion="assertive" className="mb-3 rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3">
              <AppText tone="red" className="text-[12px]">{error}</AppText>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Retry your question" onPress={() => send(failedQuestion, true)} className="min-h-11 justify-center">
                <AppText tone="blue" variant="body-semibold" className="text-[12px] underline">Retry</AppText>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
        {!dismissed && !busy && !error && (
          <View className="mt-1">
            <View className="flex-row items-center justify-between">
              <AppText tone="soft" className="text-[11px]">{turns.length ? 'You could ask' : 'Try asking'}</AppText>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Dismiss suggestions" onPress={() => setDismissed(true)} className="min-h-11 justify-center px-2">
                <AppText tone="soft" className="text-[11px] underline">Dismiss suggestions</AppText>
              </TouchableOpacity>
            </View>
            <View className="flex-row flex-wrap gap-2">
              {suggestions.map((suggestion) => (
                <TouchableOpacity key={suggestion} accessibilityRole="button" onPress={() => send(suggestion)}
                  className="min-h-11 justify-center rounded-xl border border-venflo-border px-3 py-2">
                  <AppText tone="blue" className="text-[12px]">{suggestion}</AppText>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
        <View className="mt-3 flex-row items-center gap-2 border-t border-venflo-border pt-3">
          <TextInput
            accessibilityLabel="Ask about fire code or this layout"
            style={{ borderColor: focused ? palette.blue : '#E2E5EE' }}
            className="min-h-11 flex-1 rounded-xl border bg-white px-3.5 py-2.5 font-body text-[13px] text-venflo-text"
            placeholder="Ask about this layout…" placeholderTextColor="#6E7689"
            value={input} onChangeText={setInput} editable={!busy}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            returnKeyType="send" onSubmitEditing={() => send()}
          />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send question"
            accessibilityState={{ disabled: busy || !input.trim() }} disabled={busy || !input.trim()}
            onPress={() => send()} style={{ backgroundColor: palette.blue }}
            className={`h-11 w-11 items-center justify-center rounded-xl ${busy || !input.trim() ? 'opacity-40' : ''}`}>
            <IconSend size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </Card>
    </View>
  );
}
