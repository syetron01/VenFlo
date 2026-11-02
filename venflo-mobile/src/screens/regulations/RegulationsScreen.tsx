import { useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlatList, ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { RegulationsStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  fetchArticles,
  fetchGuidelines,
  fetchOccupancyFactors,
  toggleArticlePin,
  toggleGuidelineItem,
} from '../../store/kbSlice';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import EmptyState from '../../components/EmptyState';
import type { ChipOption } from '../../components/FilterChips';
import ProgressBar from '../../components/ProgressBar';
import SearchField from '../../components/SearchField';
import SegmentedControl from '../../components/SegmentedControl';
import { IconBookmark, IconCheck, IconChevronDown, IconChevronUp, IconFilter } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import type { FireCodeArticleOut } from '../../api/types';
import { fetchProjects } from '../../store/projectSlice';
import ProjectLive from '../../components/ProjectLive';
import PrimaryButton from '../../components/PrimaryButton';
import { useLiveCompliance } from './useLiveCompliance';

type Props = NativeStackScreenProps<RegulationsStackParamList, 'RegulationsHome'>;

type Segment = 'references' | 'guidelines';

const SEGMENTS: ChipOption<Segment>[] = [
  { value: 'references', label: 'Fire Codes' },
  { value: 'guidelines', label: 'Guidelines' },
];

const STATUS_STYLE: Record<string, { label: string; bg: string; fg: string }> = {
  complete: { label: 'Complete', bg: '#E7F5EE', fg: '#1E8E5A' },
  progress: { label: 'In progress', bg: '#FBF2E1', fg: '#8A6413' },
  todo: { label: 'To do', bg: '#EEF0F4', fg: '#6B7280' },
};

export default function RegulationsScreen({ navigation, route }: Props) {
  const dispatch = useAppDispatch();
  const { palette } = useTheme();
  const { articles, guidelines, factors, articlesStatus, error } = useAppSelector((state) => state.kb);
  const projects = useAppSelector(state => state.projects.projects);
  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>();
  const projectId = selectedProjectId ?? [...projects].sort((a, b) =>
    new Date(b.Proj_UpdatedAt || 0).getTime() - new Date(a.Proj_UpdatedAt || 0).getTime() || b.Proj_ID - a.Proj_ID)[0]?.Proj_ID;
  const live = useLiveCompliance(projectId);
  const verdicts = new Map(live.summary?.checks.map(check => [check.metric, check]) || []);

  const [segment, setSegment] = useState<Segment>('references');
  const [search, setSearch] = useState('');
  const [chapter, setChapter] = useState('all');
  const [chapterMenuOpen, setChapterMenuOpen] = useState(false);
  const [showOccupancy, setShowOccupancy] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);

  useEffect(() => {
    dispatch(fetchArticles());
    dispatch(fetchGuidelines());
    dispatch(fetchOccupancyFactors());
    dispatch(fetchProjects());
  }, [dispatch]);

  // "See Rule" from a violation opens the matching reference article once the
  // list has loaded; clearing the param lets the same rule be opened again.
  const focusRuleId = route.params?.focusRuleId;
  useEffect(() => {
    if (focusRuleId == null) return;
    const article = articles.find((a) => a.Frcode_ID === focusRuleId);
    if (!article) return;
    navigation.setParams({ focusRuleId: undefined });
    navigation.navigate('FireCodeArticle', { articleId: article.FrcA_ID, projectId });
  }, [focusRuleId, articles, navigation, projectId]);

  const chapters = useMemo(() => {
    const unique = Array.from(new Set(articles.map((a) => a.FrcA_Chapter))).sort();
    return [{ value: 'all', label: 'All chapters' }, ...unique.map((c) => ({ value: c, label: c }))] as ChipOption<string>[];
  }, [articles]);

  const visibleArticles = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return articles
      .filter((a) => (chapter === 'all' ? true : a.FrcA_Chapter === chapter))
      .filter((a) =>
        needle
          ? `${a.FrcA_Section} ${a.FrcA_Title} ${a.FrcA_PlainText} ${a.FrcA_RuleTag ?? ''}`.toLowerCase().includes(needle)
          : true
      )
      .sort((a, b) => a.FrcA_Order - b.FrcA_Order);
  }, [articles, search, chapter]);

  const selectedProject = projects.find((p) => p.Proj_ID === projectId);

  const thresholdText = (article: FireCodeArticleOut): string | null => {
    if (article.FrcA_Threshold == null) return null;
    const operator = article.FrcA_ThresholdOperator === '>=' ? '≥' : article.FrcA_ThresholdOperator === '<=' ? '≤' : '';
    return `${operator} ${article.FrcA_Threshold} ${article.FrcA_ThresholdUnit ?? ''}`.trim();
  };

  return (
    <SafeAreaView className="flex-1 bg-white" edges={['top', 'bottom']}>
      <View className="px-5 pt-4">
        <AppText variant="display" className="text-[22px] leading-[27px] text-venflo-blue-dark">
          Regulations
        </AppText>
        <AppText tone="soft" className="mt-1 text-[13px] leading-relaxed">
          RA 9514 references the engine enforces, and the BFP filing checklist.
        </AppText>
        <View className="mt-3">
          <SegmentedControl options={SEGMENTS} value={segment} onChange={setSegment} variant="pill" />
        </View>
      </View>

      {error ? (
        <View className="px-5 pt-3">
          <Banner tone="error" message={error} />
        </View>
      ) : null}

      {segment === 'references' ? (
        <>
          <View className="gap-2 px-5 pb-1 pt-3">
            <View className="flex-row items-center gap-2">
              <View className="flex-1">
                <SearchField value={search} onChangeText={setSearch} placeholder="Search sections, titles, rule text" pill />
              </View>
              <TouchableOpacity
                onPress={() => setChapterMenuOpen((open) => !open)}
                accessibilityRole="button"
                accessibilityLabel="Filter by chapter"
                accessibilityState={{ expanded: chapterMenuOpen }}
                style={chapter !== 'all' || chapterMenuOpen ? {
                  backgroundColor: palette.blue,
                  borderColor: palette.blue,
                  shadowColor: '#0F285F',
                  shadowOpacity: 0.16,
                  shadowRadius: 8,
                  shadowOffset: { width: 0, height: 3 },
                  elevation: 2,
                } : { borderColor: '#E2E5EE', backgroundColor: '#FFFFFF' }}
                className="h-11 w-11 items-center justify-center rounded-full border"
              >
                <IconFilter size={17} color={chapter !== 'all' || chapterMenuOpen ? '#FFFFFF' : '#4B5160'} />
              </TouchableOpacity>
            </View>

            {chapterMenuOpen && (
              <View
                className="overflow-hidden rounded-2xl border border-venflo-border bg-white"
                style={{
                  shadowColor: '#0F285F',
                  shadowOpacity: 0.08,
                  shadowRadius: 16,
                  shadowOffset: { width: 0, height: 8 },
                  elevation: 4,
                }}
              >
                <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled>
                  {chapters.map((option, index) => {
                    const selected = chapter === option.value;
                    return (
                      <TouchableOpacity
                        key={option.value}
                        onPress={() => {
                          setChapter(option.value);
                          setChapterMenuOpen(false);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        className={`flex-row items-center justify-between px-4 py-3 ${
                          index === chapters.length - 1 ? '' : 'border-b border-venflo-border'
                        }`}
                        style={selected ? { backgroundColor: palette.blueTint } : undefined}
                      >
                        <AppText
                          variant={selected ? 'body-semibold' : 'body'}
                          className="flex-1 text-[12.5px]"
                          style={selected ? { color: palette.blue } : undefined}
                          numberOfLines={1}
                        >
                          {option.label}
                        </AppText>
                        {selected ? <IconCheck size={14} color={palette.blue} /> : null}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}
          </View>

          <FlatList
            data={visibleArticles}
            ListHeaderComponent={<View
              className="mb-4 gap-3 rounded-[20px] border border-venflo-border bg-white p-4"
              style={{
                shadowColor: '#0F285F',
                shadowOpacity: 0.05,
                shadowRadius: 16,
                shadowOffset: { width: 0, height: 8 },
                elevation: 2,
              }}
            >
              <AppText variant="body-bold" className="text-[13px] text-venflo-blue-dark">
                Check a project against these rules
              </AppText>
              {projects.length ? (
                <View>
                  <TouchableOpacity
                    onPress={() => setProjectMenuOpen((open) => !open)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: projectMenuOpen }}
                    accessibilityLabel="Select a project to check"
                    className="flex-row items-center justify-between gap-2 rounded-full border border-venflo-border bg-white px-4 py-3"
                  >
                    <AppText className="flex-1 text-[12.5px] text-venflo-text" numberOfLines={1}>
                      {selectedProject?.Proj_Name ?? 'Select a project'}
                    </AppText>
                    <IconChevronDown size={14} color="#6B7280" />
                  </TouchableOpacity>

                  {projectMenuOpen && (
                    <View
                      className="mt-1 overflow-hidden rounded-2xl border border-venflo-border bg-white"
                      style={{
                        shadowColor: '#0F285F',
                        shadowOpacity: 0.08,
                        shadowRadius: 16,
                        shadowOffset: { width: 0, height: 8 },
                        elevation: 4,
                      }}
                    >
                      <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
                        {projects.map((project, index) => {
                          const selected = String(project.Proj_ID) === String(projectId ?? '');
                          return (
                            <TouchableOpacity
                              key={project.Proj_ID}
                              onPress={() => {
                                setSelectedProjectId(project.Proj_ID);
                                setProjectMenuOpen(false);
                              }}
                              accessibilityRole="button"
                              accessibilityState={{ selected }}
                              className={`flex-row items-center justify-between px-4 py-3 ${
                                index === projects.length - 1 ? '' : 'border-b border-venflo-border'
                              }`}
                              style={selected ? { backgroundColor: palette.blueTint } : undefined}
                            >
                              <AppText
                                variant={selected ? 'body-semibold' : 'body'}
                                className="flex-1 text-[12.5px]"
                                style={selected ? { color: palette.blue } : undefined}
                                numberOfLines={1}
                              >
                                {project.Proj_Name}
                              </AppText>
                              {selected ? <IconCheck size={14} color={palette.blue} /> : null}
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </View>
                  )}
                </View>
              ) : (
                <AppText tone="soft" className="text-[12px]">Create a project to see its layout checks here.</AppText>
              )}
              {projectId != null && <>
                <ProjectLive projectId={projectId} focused={live.focused} />
                <AppText tone="soft" accessibilityLiveRegion="polite" className="text-[11.5px] leading-relaxed">{live.checking ? 'Checking the latest layout…'
                  : live.summary ? 'Preliminary results update when the layout changes. Rules without a measured check need site verification.'
                  : 'Check this project to see its preliminary results.'}</AppText>
                {live.error ? <Banner tone="error" message={live.error} /> : null}
                <PrimaryButton label="Recheck layout" busy={live.checking} onPress={live.refresh} />
              </>}
            </View>}
            keyExtractor={(a) => String(a.FrcA_ID)}
            contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 10, backgroundColor: '#FFFFFF' }}
            ListEmptyComponent={
              articlesStatus === 'loading' ? null : (
                <EmptyState
                  title="No references match"
                  body={articles.length === 0 ? 'Fire code references could not be loaded.' : 'Try a different search or chapter filter.'}
                />
              )
            }
            ListFooterComponent={
              factors.length > 0 ? (
                <View className="mt-4">
                  <TouchableOpacity
                    onPress={() => setShowOccupancy((prev) => !prev)}
                    className="flex-row items-center justify-between rounded-[20px] border border-venflo-border bg-white px-4 py-3"
                    style={{
                      shadowColor: '#0F285F',
                      shadowOpacity: 0.05,
                      shadowRadius: 16,
                      shadowOffset: { width: 0, height: 8 },
                      elevation: 2,
                    }}
                  >
                    <AppText variant="body-semibold" className="text-[13px]">
                      Occupant load quick reference
                    </AppText>
                    {showOccupancy ? <IconChevronUp size={14} color="#6B7280" /> : <IconChevronDown size={14} color="#6B7280" />}
                  </TouchableOpacity>
                  {showOccupancy ? (
                    <View className="mt-2 overflow-hidden rounded-[20px] border border-venflo-border bg-white">
                      {factors.map((factor, index) => (
                        <View
                          key={factor.code}
                          className={`px-4 py-3 ${index === factors.length - 1 ? '' : 'border-b border-venflo-border'}`}
                        >
                          <View className="flex-row items-center justify-between">
                            <AppText variant="body-semibold" className="text-[12.5px]">
                              {factor.code} · {factor.label}
                            </AppText>
                            <AppText variant="mono" tone="soft" className="text-[10.5px]">
                              {factor.areaPerPerson} m²/person
                            </AppText>
                          </View>
                          <AppText tone="soft" className="mt-0.5 text-[11px] leading-snug">
                            {factor.exitWidthMm ? `Min exit width ${factor.exitWidthMm} mm. ` : ''}
                            {factor.section ? `${factor.section}. ` : ''}
                            {factor.description}
                          </AppText>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null
            }
            renderItem={({ item }) => {
              const verdict = verdicts.get(item.FrcA_Metric || '');
              const verdictBg = verdict?.status === 'pass' ? '#E7F5EE'
                : verdict?.status === 'fail' ? '#FCEBEB'
                  : verdict?.status === 'warn' ? '#FBF2E1' : '#F5F6FA';
              const verdictFg = verdict?.status === 'pass' ? '#0F6B43'
                : verdict?.status === 'fail' ? '#B42318'
                  : verdict?.status === 'warn' ? '#B45309' : '#6B7280';
              const verdictText = live.checking ? 'Checking…' : verdict?.status === 'pass' ? 'Passing'
                : verdict?.status === 'fail' ? 'Failing'
                  : verdict?.status === 'warn' ? 'Needs verification'
                    : live.error ? 'Check unavailable' : item.FrcA_Metric && !live.summary ? 'Not checked' : 'Site verification required';
              return (
                <TouchableOpacity
                  onPress={() => navigation.navigate('FireCodeArticle', { articleId: item.FrcA_ID, projectId })}
                  activeOpacity={0.85}
                  className="rounded-[20px] border border-venflo-border bg-white p-4"
                  style={{
                    shadowColor: '#0F285F',
                    shadowOpacity: 0.05,
                    shadowRadius: 16,
                    shadowOffset: { width: 0, height: 8 },
                    elevation: 2,
                  }}
                >
                  <View className="flex-row items-start justify-between gap-2">
                    <View className="flex-1">
                      <AppText variant="mono" tone="soft" className="text-[9.5px] uppercase tracking-[0.1em]">
                        {item.FrcA_Section}
                      </AppText>
                      <AppText variant="body-bold" className="mt-1 text-[14px] leading-snug text-venflo-blue-dark">
                        {item.FrcA_Title}
                      </AppText>
                    </View>
                    <TouchableOpacity
                      accessibilityLabel={item.FrcA_IsPinned ? 'Unpin article' : 'Pin article'}
                      hitSlop={8}
                      onPress={() => dispatch(toggleArticlePin(item.FrcA_ID))}
                    >
                      <IconBookmark size={16} color={item.FrcA_IsPinned ? palette.blue : '#CDD1DC'} />
                    </TouchableOpacity>
                  </View>
                  <View className="mt-2.5 flex-row flex-wrap items-center gap-2">
                    <View
                      style={{ backgroundColor: item.FrcA_Compliance === 'mandatory' ? '#FCEBEB' : '#EEF0F4' }}
                      className="rounded-full px-2.5 py-1"
                    >
                      <AppText
                        variant="body-bold"
                        className={`text-[9.5px] uppercase tracking-wide ${
                          item.FrcA_Compliance === 'mandatory' ? 'text-venflo-red' : 'text-venflo-text-soft'
                        }`}
                      >
                        {item.FrcA_Compliance}
                      </AppText>
                    </View>
                    {thresholdText(item) ? (
                      <AppText variant="mono" tone="soft" className="text-[10.5px]">
                        limit {thresholdText(item)}
                      </AppText>
                    ) : null}
                  </View>
                  <AppText tone="soft" className="mt-2 text-[11.5px] leading-relaxed" numberOfLines={2}>
                    {item.FrcA_PlainText}
                  </AppText>
                  {projectId != null && (
                    <View className="mt-2.5">
                      <View style={{ backgroundColor: verdictBg }} className="self-start rounded-full px-2.5 py-1">
                        <AppText variant="body-semibold" className="text-[10.5px]" style={{ color: verdictFg }}>
                          {verdictText}
                        </AppText>
                      </View>
                      {verdict?.detail ? (
                        <AppText tone="soft" className="mt-1.5 text-[11px] leading-relaxed">
                          {verdict.detail}
                        </AppText>
                      ) : null}
                    </View>
                  )}
                </TouchableOpacity>
              );
            }}
          />
        </>
      ) : (
        <FlatList
          data={guidelines}
          keyExtractor={(s) => String(s.CmpG_ID)}
          contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 12, backgroundColor: '#FFFFFF' }}
          ListEmptyComponent={<EmptyState title="No guidelines" body="The BFP filing checklist could not be loaded." />}
          renderItem={({ item: stage }) => {
            const done = stage.items.filter((i) => i.CmpI_Done).length;
            const pct = stage.items.length ? (done / stage.items.length) * 100 : 0;
            const style = STATUS_STYLE[stage.CmpG_Status] || STATUS_STYLE.todo;
            return (
              <View
                className="rounded-[20px] border border-venflo-border bg-white p-4"
                style={{
                  shadowColor: '#0F285F',
                  shadowOpacity: 0.05,
                  shadowRadius: 16,
                  shadowOffset: { width: 0, height: 8 },
                  elevation: 2,
                }}
              >
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1">
                    <AppText variant="body-bold" className="text-[14.5px] leading-snug text-venflo-blue-dark">
                      {stage.CmpG_Stage}
                    </AppText>
                    {stage.CmpG_Description ? (
                      <AppText tone="soft" className="mt-1 text-[11.5px] leading-snug">
                        {stage.CmpG_Description}
                      </AppText>
                    ) : null}
                  </View>
                  <View style={{ backgroundColor: style.bg }} className="rounded-full px-2.5 py-1">
                    <AppText variant="body-bold" className="text-[9.5px] uppercase tracking-wide" style={{ color: style.fg }}>
                      {style.label}
                    </AppText>
                  </View>
                </View>

                <View className="mt-3">
                  <ProgressBar value={pct} tone={pct === 100 ? 'green' : 'blue'} />
                  <AppText tone="soft" className="mt-1 text-[10.5px]">
                    {done} of {stage.items.length} steps done
                  </AppText>
                </View>

                <View className="mt-3">
                  {stage.items.map((item) => (
                    <TouchableOpacity
                      key={item.CmpI_ID}
                      onPress={() => dispatch(toggleGuidelineItem({ stageId: stage.CmpG_ID, itemId: item.CmpI_ID }))}
                      activeOpacity={0.8}
                      className="flex-row items-start gap-2.5 border-t border-venflo-border py-2.5"
                    >
                      <View
                        style={item.CmpI_Done ? { backgroundColor: palette.blue, borderColor: palette.blue } : undefined}
                        className={`mt-0.5 h-5 w-5 items-center justify-center rounded-full border ${
                          item.CmpI_Done ? '' : 'border-venflo-gray-300 bg-white'
                        }`}
                      >
                        {item.CmpI_Done ? <IconCheck size={13} color="#FFFFFF" /> : null}
                      </View>
                      <View className="flex-1">
                        <AppText
                          variant={item.CmpI_Done ? 'body' : 'body-medium'}
                          tone={item.CmpI_Done ? 'soft' : 'default'}
                          className="text-[12.5px] leading-snug"
                        >
                          {item.CmpI_Text}
                        </AppText>
                        {item.CmpI_Detail ? (
                          <AppText tone="soft" className="mt-0.5 text-[10.5px] leading-snug">
                            {item.CmpI_Detail}
                          </AppText>
                        ) : null}
                        {item.FrcA_Title ? (
                          <AppText variant="mono" tone="blue" className="mt-1 text-[9.5px] uppercase tracking-[0.08em]">
                            {item.FrcA_Title}
                          </AppText>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
