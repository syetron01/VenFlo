import { useEffect, useMemo, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActivityIndicator, Alert, FlatList, Linking, Modal, ScrollView, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import * as Sharing from 'expo-sharing';
import Svg, { Path } from 'react-native-svg';
import type { RegulationsStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import {
  fetchArticles,
  fetchGuidelines,
  fetchOccupancyFactors,
  toggleArticlePin,
  toggleGuidelineItem,
} from '../../store/kbSlice';
import { kbApi } from '../../api/endpoints';
import { resolveApiUrl } from '../../api/config';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import EmptyState from '../../components/EmptyState';
import PrimaryButton from '../../components/PrimaryButton';
import type { ChipOption } from '../../components/FilterChips';
import {
  IconAlertCircle,
  IconBookmark,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconChevronUp,
  IconExport,
  IconInfo,
  IconRefresh,
  IconSearch,
  IconX,
} from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import type { FireCodeArticleOut } from '../../api/types';
import { fetchProjects } from '../../store/projectSlice';
import ProjectLive from '../../components/ProjectLive';
import { useLiveCompliance } from './useLiveCompliance';

type Props = NativeStackScreenProps<RegulationsStackParamList, 'RegulationsHome'>;

type Segment = 'references' | 'guidelines';

const SEGMENTS: ChipOption<Segment>[] = [
  { value: 'references', label: 'Fire Codes' },
  { value: 'guidelines', label: 'Guidelines' },
];

const PAGE_BG = '#F3F5FA';
const TEXT_PRIMARY = '#0F172A';
const TEXT_SECONDARY = '#475569';
const BORDER = '#E2E8F0';
const LIGHT_TEXT = '#DDE3F8';
const DIVIDER = '#EEF1F6';

const STATUS_STYLE: Record<string, { label: string; bg: string; fg: string }> = {
  complete: { label: 'Completed', bg: '#DCFCE7', fg: '#166534' },
  progress: { label: 'In progress', bg: '#FEF3C7', fg: '#92400E' },
  todo: { label: 'Not started', bg: '#E2E8F0', fg: '#334155' },
};

const OWNER_COLOR: Record<string, string> = {
  Planner: '#1A2B6D',
  'Venue engineer': '#B87A14',
  BFP: '#D33B3B',
};

/* The same four standings the web legend ("Where these figures come from")
 * explains, in the same order and wording. */
const VERIFICATION_LEGEND: { label: string; dot: string; note: string }[] = [
  { label: 'Verified', dot: '#1E8E5A', note: 'Figure confirmed against RA 9514 RIRR 2019.' },
  {
    label: 'Partly verified',
    dot: '#E0A82E',
    note: 'The legal minimum and the figure VenFlo enforces differ - read the article before relying on either.',
  },
  {
    label: 'VenFlo design rule',
    dot: '#1A2B6D',
    note: 'RA 9514 states the requirement without fixing a number. This threshold is VenFlo\'s conservative reading of it.',
  },
  {
    label: 'Pending verification',
    dot: '#D33B3B',
    note: 'Not yet confirmed against the full RIRR text. Check it with your fire station before filing.',
  },
];

type GuidelineFilter = 'all' | 'open' | 'done';

const GUIDELINE_FILTERS: { value: GuidelineFilter; label: string }[] = [
  { value: 'all', label: 'Everything' },
  { value: 'open', label: 'Outstanding' },
  { value: 'done', label: 'Done' },
];

export default function RegulationsScreen({ navigation, route }: Props) {
  const dispatch = useAppDispatch();
  const { palette } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();
  const { articles, guidelines, factors, articlesStatus, guidelinesStatus, error } = useAppSelector((state) => state.kb);
  const projects = useAppSelector(state => state.projects.projects);
  const [selectedProjectId, setSelectedProjectId] = useState<number | undefined>();
  const projectId = selectedProjectId ?? [...projects].sort((a, b) =>
    new Date(b.Proj_UpdatedAt || 0).getTime() - new Date(a.Proj_UpdatedAt || 0).getTime() || b.Proj_ID - a.Proj_ID)[0]?.Proj_ID;
  const live = useLiveCompliance(projectId);
  const verdicts = new Map(live.summary?.checks.map(check => [check.metric, check]) || []);

  const [segment, setSegment] = useState<Segment>('references');
  const [search, setSearch] = useState('');
  const [chapter, setChapter] = useState('all');
  const [guidelineSearch, setGuidelineSearch] = useState('');
  const [guidelineFilter, setGuidelineFilter] = useState<GuidelineFilter>('all');
  const [showOccupancy, setShowOccupancy] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [showProvenance, setShowProvenance] = useState(false);
  const [downloadingChecklist, setDownloadingChecklist] = useState(false);
  const [checklistBanner, setChecklistBanner] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    dispatch(fetchArticles());
    dispatch(fetchOccupancyFactors());
    dispatch(fetchProjects());
  }, [dispatch]);

  useEffect(() => {
    dispatch(fetchGuidelines(projectId ?? null));
  }, [dispatch, projectId]);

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
    // Keep the API's curated chapter order, exactly as the web tab strip does.
    const unique = Array.from(new Set(articles.map((a) => a.FrcA_Chapter)));
    return [
      { value: 'all', label: 'All chapters', count: articles.length },
      ...unique.map((name) => ({
        value: name,
        label: name,
        count: articles.filter((a) => a.FrcA_Chapter === name).length,
      })),
    ];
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
  const pinnedArticles = visibleArticles.filter((a) => a.FrcA_IsPinned);
  const restArticles = visibleArticles.filter((a) => !a.FrcA_IsPinned);

  /* ---- Compliance guidelines: search, filters, progress ---- */
  const allGuidelineItems = useMemo(
    () => guidelines.flatMap((stage) => stage.items.map((item) => ({ ...item, stage }))),
    [guidelines]
  );
  const guidelineDone = allGuidelineItems.filter((item) => item.CmpI_Done).length;
  const guidelineTotal = allGuidelineItems.length;
  const guidelineProgress = guidelineTotal === 0 ? 0 : Math.round((guidelineDone / guidelineTotal) * 100);
  const completedStages = guidelines.filter((stage) => stage.CmpG_Status === 'complete').length;

  const guidelineTabs = GUIDELINE_FILTERS.map((filter) => ({
    ...filter,
    count:
      filter.value === 'all'
        ? guidelineTotal
        : filter.value === 'open'
          ? guidelineTotal - guidelineDone
          : guidelineDone,
  }));

  const visibleGuidelines = useMemo(() => {
    const needle = guidelineSearch.trim().toLowerCase();
    return guidelines
      .map((stage) => {
        const items = stage.items.filter((item) => {
          if (guidelineFilter === 'open' && item.CmpI_Done) return false;
          if (guidelineFilter === 'done' && !item.CmpI_Done) return false;
          if (!needle) return true;
          return [item.CmpI_Text, item.CmpI_Detail, item.CmpI_Owner, stage.CmpG_Stage]
            .some((value) => value && value.toLowerCase().includes(needle));
        });
        return { ...stage, visibleItems: items };
      })
      .filter((stage) => stage.visibleItems.length > 0);
  }, [guidelines, guidelineFilter, guidelineSearch]);

  const thresholdText = (article: FireCodeArticleOut): string | null => {
    if (article.FrcA_Threshold == null) return null;
    const operator = article.FrcA_ThresholdOperator === '>=' ? '≥' : article.FrcA_ThresholdOperator === '<=' ? '≤' : '';
    return `${operator} ${article.FrcA_Threshold} ${article.FrcA_ThresholdUnit ?? ''}`.trim();
  };

  const openRa9514Pdf = async () => {
    const url = resolveApiUrl('/kb/source-documents/ra-9514');
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Could not open RA 9514 PDF', 'Check your connection to the VenFlo server and try again.');
    }
  };

  const handleDownloadChecklist = async () => {
    if (downloadingChecklist || guidelines.length === 0) return;
    setDownloadingChecklist(true);
    setChecklistBanner(null);
    try {
      const slug = selectedProject?.Proj_Name
        ? selectedProject.Proj_Name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        : 'account';
      const uri = await kbApi.downloadGuidelinesPdf(
        projectId ?? null,
        `venflo-compliance-checklist-${slug || 'project'}.pdf`
      );
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'RA 9514 BFP Compliance Checklist',
        });
        setChecklistBanner({ tone: 'success', message: 'Compliance checklist PDF exported.' });
      } else {
        setChecklistBanner({ tone: 'success', message: 'Checklist PDF saved to the app cache.' });
      }
    } catch (err) {
      setChecklistBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not download the checklist PDF.',
      });
    } finally {
      setDownloadingChecklist(false);
    }
  };

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: PAGE_BG }} edges={['top']}>
      <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="display" className="text-[28px] leading-[32px]" style={{ color: TEXT_PRIMARY }}>
              Regulations
            </AppText>
            <AppText className="mt-1 text-[14px] leading-[20px]" style={{ color: TEXT_SECONDARY }}>
              RA 9514 references the engine enforces, and the BFP filing checklist.
            </AppText>
          </View>
          <TouchableOpacity
            onPress={openRa9514Pdf}
            accessibilityRole="button"
            style={{
              marginTop: 4,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: BORDER,
              backgroundColor: '#FFFFFF',
              paddingVertical: 7,
              paddingHorizontal: 11,
            }}
          >
            <IconExport size={13} color={palette.blue} />
            <AppText variant="body-semibold" style={{ fontSize: 12, color: palette.blue }}>
              RA 9514 PDF
            </AppText>
          </TouchableOpacity>
        </View>

        <View
          style={{
            flexDirection: 'row',
            backgroundColor: '#FFFFFF',
            borderWidth: 1,
            borderColor: BORDER,
            borderRadius: 999,
            padding: 3,
          }}
        >
          {SEGMENTS.map((option) => {
            const active = option.value === segment;
            return (
              <TouchableOpacity
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSegment(option.value)}
                style={{
                  flex: 1,
                  minHeight: 40,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? palette.blue : 'transparent',
                }}
              >
                <AppText
                  variant={active ? 'body-semibold' : 'body-medium'}
                  style={{ fontSize: 14, color: active ? '#FFFFFF' : '#334155' }}
                >
                  {option.label}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* One project control shared by Fire Codes and Guidelines. */}
        {projects.length > 0 ? (
          <View>
            <TouchableOpacity
              onPress={() => setProjectMenuOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityLabel="Select a project"
              accessibilityState={{ expanded: projectMenuOpen }}
              style={{
                minHeight: 48,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: projectMenuOpen ? palette.blue : BORDER,
                backgroundColor: '#FFFFFF',
                paddingHorizontal: 14,
                paddingVertical: 8,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="mono" tone="soft" style={{ fontSize: 9.5, letterSpacing: 1.2, textTransform: 'uppercase' }}>
                  Measuring against
                </AppText>
                <AppText
                  variant="body-semibold"
                  numberOfLines={1}
                  style={{ marginTop: 1, fontSize: 14, color: TEXT_PRIMARY }}
                >
                  {selectedProject?.Proj_Name ?? 'Select a project'}
                </AppText>
              </View>
              <IconChevronDown size={16} color={TEXT_SECONDARY} />
            </TouchableOpacity>

            {projectMenuOpen ? (
              <View
                style={{
                  marginTop: 6,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: BORDER,
                  backgroundColor: '#FFFFFF',
                  overflow: 'hidden',
                  shadowColor: '#0F172A',
                  shadowOpacity: 0.08,
                  shadowRadius: 8,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 3,
                }}
              >
                <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled>
                  {projects.map((project, index) => {
                    const selected = project.Proj_ID === projectId;
                    return (
                      <TouchableOpacity
                        key={project.Proj_ID}
                        onPress={() => {
                          setSelectedProjectId(project.Proj_ID);
                          setProjectMenuOpen(false);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        style={{
                          minHeight: 44,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 14,
                          borderTopWidth: index === 0 ? 0 : 1,
                          borderTopColor: DIVIDER,
                          backgroundColor: selected ? '#EEF1FB' : undefined,
                        }}
                      >
                        <AppText
                          variant={selected ? 'body-semibold' : 'body'}
                          style={{ flex: 1, fontSize: 14, color: selected ? palette.blue : TEXT_PRIMARY }}
                          numberOfLines={1}
                        >
                          {project.Proj_Name}
                        </AppText>
                        {selected ? <IconCheck size={16} color={palette.blue} /> : null}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
          </View>
        ) : null}

        {error ? <Banner tone="error" message={error} /> : null}
      </View>

      {segment === 'references' ? (
        <>
          <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 8 }}>
            <View
              style={{
                height: 48,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: BORDER,
                backgroundColor: '#FFFFFF',
                paddingHorizontal: 14,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <IconSearch size={20} color={TEXT_SECONDARY} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search sections, titles, rule text"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel="Search fire code references"
                style={{ flex: 1, marginLeft: 10, fontFamily: 'Inter_400Regular', fontSize: 14, color: TEXT_PRIMARY }}
              />
              {search ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setSearch('')}
                  hitSlop={8}
                >
                  <IconX size={16} color={TEXT_SECONDARY} />
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity
              onPress={() => setShowProvenance(true)}
              accessibilityRole="button"
              accessibilityLabel="Where these figures come from"
              style={{
                minHeight: 40,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: BORDER,
                backgroundColor: '#FFFFFF',
                paddingHorizontal: 12,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <IconInfo size={15} color={TEXT_SECONDARY} />
              <AppText variant="body-semibold" style={{ fontSize: 12.5, color: TEXT_SECONDARY }}>
                Where these figures come from
              </AppText>
            </TouchableOpacity>

            {/* Chapter names, in the same curated order as the web tab strip. */}
            {chapters.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginHorizontal: -20 }}
                contentContainerStyle={{
                  paddingHorizontal: 20,
                  gap: 4,
                  borderBottomWidth: 1,
                  borderBottomColor: BORDER,
                }}
              >
                {chapters.map((option) => {
                  const selected = chapter === option.value;
                  return (
                    <TouchableOpacity
                      key={option.value}
                      onPress={() => setChapter(option.value)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${option.label}, ${option.count} references`}
                      style={{
                        minHeight: 40,
                        paddingHorizontal: 10,
                        paddingVertical: 9,
                        borderBottomWidth: 2,
                        borderBottomColor: selected ? palette.blue : 'transparent',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <AppText
                        variant={selected ? 'body-semibold' : 'body-medium'}
                        style={{ fontSize: 12.5, color: selected ? palette.blue : TEXT_SECONDARY }}
                      >
                        {option.label}
                      </AppText>
                      <AppText
                        variant="mono"
                        style={{ fontSize: 10.5, color: selected ? palette.blue : '#94A3B8' }}
                      >
                        {option.count}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>

          <FlatList
            data={restArticles}
            keyExtractor={(a) => String(a.FrcA_ID)}
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 14,
              paddingBottom: tabBarHeight + 16,
              gap: 14,
              backgroundColor: PAGE_BG,
            }}
            ListHeaderComponent={
              <View style={{ gap: 14 }}>
              <View style={{ backgroundColor: palette.blue, borderRadius: 18, padding: 16, gap: 12 }}>
                <AppText variant="body-semibold" style={{ fontSize: 16, color: '#FFFFFF' }}>
                  Check a project against these rules
                </AppText>

                {projects.length ? (
                  <AppText
                    style={{ fontSize: 12.5, lineHeight: 18, color: LIGHT_TEXT }}
                    numberOfLines={2}
                  >
                    Measuring against {selectedProject?.Proj_Name ?? 'the selected project'}.
                  </AppText>
                ) : (
                  <AppText style={{ fontSize: 13, color: LIGHT_TEXT }}>
                    Create a project to see its layout checks here.
                  </AppText>
                )}

                {projectId != null && (
                  <>
                    <ProjectLive
                      projectId={projectId}
                      focused={live.focused}
                      color={LIGHT_TEXT}
                      fontSize={12}
                      showDot
                      className="py-0"
                    />
                    <AppText accessibilityLiveRegion="polite" style={{ fontSize: 13, lineHeight: 20, color: LIGHT_TEXT }}>
                      {live.checking
                        ? 'Checking the latest layout…'
                        : live.summary
                          ? 'Preliminary results update when the layout changes. Rules without a measured check need site verification.'
                          : 'Check this project to see its preliminary results.'}
                    </AppText>
                    {live.error ? <Banner tone="error" message={live.error} /> : null}
                    <TouchableOpacity
                      onPress={live.refresh}
                      disabled={live.checking}
                      accessibilityRole="button"
                      accessibilityState={{ busy: live.checking, disabled: live.checking }}
                      style={{
                        height: 48,
                        borderRadius: 14,
                        backgroundColor: '#FFFFFF',
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        opacity: live.checking ? 0.7 : 1,
                      }}
                    >
                      {live.checking ? (
                        <ActivityIndicator color={palette.blue} />
                      ) : (
                        <>
                          <IconRefresh size={18} color={palette.blue} />
                          <AppText variant="body-semibold" style={{ fontSize: 15, color: palette.blue }}>
                            Recheck layout
                          </AppText>
                        </>
                      )}
                    </TouchableOpacity>
                  </>
                )}
              </View>

              {pinnedArticles.length > 0 ? (
                <View
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: 18,
                    padding: 16,
                    gap: 10,
                    borderWidth: 1,
                    borderColor: '#F0D9A8',
                    shadowColor: '#0F172A',
                    shadowOpacity: 0.06,
                    shadowRadius: 2,
                    shadowOffset: { width: 0, height: 1 },
                    elevation: 1,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <IconBookmark size={16} color={palette.blue} />
                      <AppText variant="body-semibold" style={{ fontSize: 14, color: TEXT_PRIMARY }}>
                        Pinned
                      </AppText>
                    </View>
                    <View style={{ backgroundColor: '#EEF1FB', borderRadius: 999, paddingVertical: 2, paddingHorizontal: 9 }}>
                      <AppText variant="body-semibold" style={{ fontSize: 11, color: palette.blue }}>
                        {pinnedArticles.length}
                      </AppText>
                    </View>
                  </View>
                  {pinnedArticles.map((item) => (
                    <TouchableOpacity
                      key={item.FrcA_ID}
                      onPress={() => navigation.navigate('FireCodeArticle', { articleId: item.FrcA_ID, projectId })}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Open pinned ${item.FrcA_Title}`}
                      style={{
                        minHeight: 48,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        borderTopWidth: 1,
                        borderTopColor: DIVIDER,
                        paddingTop: 10,
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <AppText variant="body-semibold" style={{ fontSize: 11, letterSpacing: 0.24, color: TEXT_SECONDARY }}>
                          {item.FrcA_Chapter} · {item.FrcA_Section}
                        </AppText>
                        <AppText variant="body-semibold" numberOfLines={1} style={{ fontSize: 14, lineHeight: 19, color: TEXT_PRIMARY }}>
                          {item.FrcA_Title}
                        </AppText>
                      </View>
                      <IconChevronRight size={16} color={TEXT_SECONDARY} />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              </View>
            }
            ListEmptyComponent={
              articlesStatus === 'loading' || pinnedArticles.length > 0 ? null : (
                <EmptyState
                  title="No references match"
                  body={articles.length === 0 ? 'Fire code references could not be loaded.' : 'Try a different search or chapter filter.'}
                />
              )
            }
            ListFooterComponent={
              factors.length > 0 ? (
                <View
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: 18,
                    overflow: 'hidden',
                    shadowColor: '#0F172A',
                    shadowOpacity: 0.06,
                    shadowRadius: 2,
                    shadowOffset: { width: 0, height: 1 },
                    elevation: 1,
                  }}
                >
                  <TouchableOpacity
                    onPress={() => setShowOccupancy((prev) => !prev)}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: showOccupancy }}
                    style={{
                      minHeight: 52,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: 16,
                      paddingVertical: 14,
                      gap: 8,
                    }}
                  >
                    <AppText variant="body-semibold" style={{ fontSize: 14, color: TEXT_PRIMARY }}>
                      Occupant load quick reference
                    </AppText>
                    {showOccupancy
                      ? <IconChevronUp size={16} color={TEXT_SECONDARY} />
                      : <IconChevronDown size={16} color={TEXT_SECONDARY} />}
                  </TouchableOpacity>
                  {showOccupancy && factors.map((factor) => (
                    <View
                      key={factor.code}
                      style={{ borderTopWidth: 1, borderTopColor: DIVIDER, paddingHorizontal: 16, paddingVertical: 12 }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <AppText variant="body-semibold" style={{ flex: 1, fontSize: 12, color: TEXT_PRIMARY }}>
                          {factor.code} · {factor.label}
                        </AppText>
                        <AppText style={{ fontSize: 11, color: TEXT_SECONDARY }}>
                          {factor.areaPerPerson} m²/person
                        </AppText>
                      </View>
                      <AppText style={{ marginTop: 2, fontSize: 11, lineHeight: 16, color: TEXT_SECONDARY }}>
                        {factor.exitWidthMm ? `Min exit width ${factor.exitWidthMm} mm. ` : ''}
                        {factor.section ? `${factor.section}. ` : ''}
                        {factor.description}
                      </AppText>
                    </View>
                  ))}
                </View>
              ) : null
            }
            renderItem={({ item }) => {
              const verdict = verdicts.get(item.FrcA_Metric || '');
              const isMandatory = (item.FrcA_Compliance || '').toLowerCase() === 'mandatory';
              const threshold = thresholdText(item);
              const status = live.checking
                ? 'checking'
                : verdict?.status === 'pass'
                  ? 'pass'
                  : verdict?.status === 'fail'
                    ? 'fail'
                    : 'neutral';
              const StatusIcon = status === 'pass' ? IconCheck : status === 'fail' ? IconAlertCircle : null;
              const statusLabel = status === 'pass'
                ? 'Passing'
                : status === 'fail'
                  ? 'Failing'
                  : live.checking
                    ? 'Checking…'
                    : live.error
                      ? 'Check unavailable'
                      : 'Needs site check';
              const statusBg = status === 'pass' ? '#DCFCE7' : status === 'fail' ? '#FEE2E2' : '#E2E8F0';
              const statusFg = status === 'pass' ? '#166534' : status === 'fail' ? '#B91C1C' : '#334155';

              return (
                <TouchableOpacity
                  onPress={() => navigation.navigate('FireCodeArticle', { articleId: item.FrcA_ID, projectId })}
                  activeOpacity={0.85}
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: 18,
                    padding: 16,
                    gap: 10,
                    shadowColor: '#0F172A',
                    shadowOpacity: 0.06,
                    shadowRadius: 2,
                    shadowOffset: { width: 0, height: 1 },
                    elevation: 1,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <AppText variant="body-semibold" style={{ fontSize: 12, letterSpacing: 0.24, color: TEXT_SECONDARY }}>
                        {item.FrcA_Chapter} · {item.FrcA_Section}
                      </AppText>
                      <AppText variant="body-semibold" style={{ marginTop: 2, fontSize: 17, lineHeight: 22, color: TEXT_PRIMARY }}>
                        {item.FrcA_Title}
                      </AppText>
                    </View>
                    <TouchableOpacity
                      onPress={() => dispatch(toggleArticlePin(item.FrcA_ID))}
                      accessibilityRole="button"
                      accessibilityLabel={item.FrcA_IsPinned ? 'Unpin article' : 'Pin article'}
                      hitSlop={8}
                      style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
                    >
                      {item.FrcA_IsPinned ? (
                        <Svg width={20} height={20} viewBox="0 0 24 24">
                          <Path d="M6 3h12v18l-6-4.5L6 21V3z" fill={palette.blue} />
                        </Svg>
                      ) : (
                        <IconBookmark size={20} color={palette.blue} />
                      )}
                    </TouchableOpacity>
                  </View>

                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <View
                      style={{
                        backgroundColor: isMandatory ? '#FEE2E2' : '#E2E8F0',
                        paddingVertical: 3,
                        paddingHorizontal: 10,
                        borderRadius: 999,
                      }}
                    >
                      <AppText
                        variant="body-bold"
                        style={{ fontSize: 11, letterSpacing: 0.55, color: isMandatory ? '#B91C1C' : '#334155' }}
                      >
                        {(item.FrcA_Compliance || 'recommended').toUpperCase()}
                      </AppText>
                    </View>
                    {threshold ? (
                      <AppText style={{ fontSize: 12, color: TEXT_SECONDARY }}>
                        Limit {threshold}
                      </AppText>
                    ) : null}
                  </View>

                  <AppText style={{ fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY }} numberOfLines={2}>
                    {item.FrcA_PlainText}
                  </AppText>

                  {projectId != null && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          backgroundColor: statusBg,
                          paddingVertical: 4,
                          paddingHorizontal: 10,
                          borderRadius: 999,
                        }}
                      >
                        {StatusIcon ? <StatusIcon size={14} color={statusFg} /> : null}
                        <AppText variant="body-semibold" style={{ fontSize: 12, color: statusFg }}>
                          {statusLabel}
                        </AppText>
                      </View>
                      {verdict?.detail ? (
                        <AppText style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY }}>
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
        <>
          <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 8 }}>
            <View
              style={{
                height: 48,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: BORDER,
                backgroundColor: '#FFFFFF',
                paddingHorizontal: 14,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              <IconSearch size={20} color={TEXT_SECONDARY} />
              <TextInput
                value={guidelineSearch}
                onChangeText={setGuidelineSearch}
                placeholder={'Search steps — “extinguisher”, “FSEC”, “assembly point”'}
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel="Search the compliance checklist"
                style={{ flex: 1, marginLeft: 10, fontFamily: 'Inter_400Regular', fontSize: 14, color: TEXT_PRIMARY }}
              />
              {guidelineSearch ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setGuidelineSearch('')}
                  hitSlop={8}
                >
                  <IconX size={16} color={TEXT_SECONDARY} />
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: BORDER }}>
              {guidelineTabs.map((tab) => {
                const selected = guidelineFilter === tab.value;
                return (
                  <TouchableOpacity
                    key={tab.value}
                    onPress={() => setGuidelineFilter(tab.value)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${tab.label}, ${tab.count} steps`}
                    style={{
                      minHeight: 40,
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      borderBottomWidth: 2,
                      borderBottomColor: selected ? palette.blue : 'transparent',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <AppText
                      variant={selected ? 'body-semibold' : 'body-medium'}
                      style={{ fontSize: 12.5, color: selected ? palette.blue : TEXT_SECONDARY }}
                    >
                      {tab.label}
                    </AppText>
                    <AppText
                      variant="mono"
                      style={{ fontSize: 10.5, color: selected ? palette.blue : '#94A3B8' }}
                    >
                      {tab.count}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <FlatList
            data={visibleGuidelines}
            keyExtractor={(s) => String(s.CmpG_ID)}
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 14,
            paddingBottom: tabBarHeight + 16,
            gap: 14,
            backgroundColor: PAGE_BG,
          }}
          ListHeaderComponent={
            <View style={{ gap: 10 }}>
              {checklistBanner ? (
                <Banner
                  tone={checklistBanner.tone}
                  message={checklistBanner.message}
                  onDismiss={() => setChecklistBanner(null)}
                />
              ) : null}

              {/* Filing progress, one segment per stage — same read as the web card. */}
              <View style={{ backgroundColor: palette.blue, borderRadius: 18, padding: 16, gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                  <AppText variant="mono" style={{ fontSize: 9.5, letterSpacing: 1.4, textTransform: 'uppercase', color: 'rgba(255,255,255,0.75)' }}>
                    Filing progress
                  </AppText>
                  <AppText variant="mono" style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)' }}>
                    <AppText variant="mono-medium" style={{ fontSize: 11, color: '#FFFFFF' }}>{guidelineDone}</AppText>
                    /{guidelineTotal} steps
                  </AppText>
                </View>

                <View
                  accessibilityRole="progressbar"
                  accessibilityLabel="Checklist progress"
                  accessibilityValue={{ min: 0, max: 100, now: guidelineProgress }}
                  style={{ flexDirection: 'row', gap: 4 }}
                >
                  {guidelines.length === 0 ? (
                    <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.2)' }} />
                  ) : (
                    guidelines.map((stage) => {
                      const stageDone = stage.items.filter((item) => item.CmpI_Done).length;
                      const pct = stage.items.length === 0 ? 0 : (stageDone / stage.items.length) * 100;
                      const color = pct === 100 ? '#4ADE80' : pct > 0 ? '#FBBF24' : 'rgba(255,255,255,0.28)';
                      return (
                        <View
                          key={stage.CmpG_ID}
                          style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}
                        >
                          <View style={{ width: `${Math.max(pct, pct > 0 ? 12 : 0)}%`, height: 8, borderRadius: 4, backgroundColor: color }} />
                        </View>
                      );
                    })
                  )}
                </View>

                <AppText style={{ fontSize: 11.5, lineHeight: 17, color: 'rgba(255,255,255,0.8)' }}>
                  {guidelineTotal === 0
                    ? 'No steps loaded yet.'
                    : guidelineDone === guidelineTotal
                      ? 'Every stage is closed out — export the audit and file it.'
                      : `${completedStages} of ${guidelines.length} stages closed out.`}
                </AppText>
              </View>

              <View
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 16,
                  padding: 14,
                  borderWidth: 1,
                  borderColor: BORDER,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="body-semibold" style={{ fontSize: 13.5, color: TEXT_PRIMARY }}>
                      {selectedProject ? `Checklist for ${selectedProject.Proj_Name}` : 'Account-level checklist'}
                    </AppText>
                    <AppText style={{ fontSize: 11.5, color: TEXT_SECONDARY, marginTop: 2 }}>
                      {selectedProject
                        ? 'Progress is tracked independently per project.'
                        : 'Create a project to track filing steps per layout.'}
                    </AppText>
                  </View>
                  <TouchableOpacity
                    onPress={handleDownloadChecklist}
                    disabled={downloadingChecklist || guidelines.length === 0}
                    accessibilityRole="button"
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      backgroundColor: palette.blue,
                      borderRadius: 999,
                      paddingVertical: 8,
                      paddingHorizontal: 13,
                      opacity: downloadingChecklist || guidelines.length === 0 ? 0.5 : 1,
                    }}
                  >
                    <IconExport size={13} color="#FFFFFF" />
                    <AppText variant="body-semibold" style={{ fontSize: 12, color: '#FFFFFF' }}>
                      {downloadingChecklist ? 'Exporting…' : 'Download PDF'}
                    </AppText>
                  </TouchableOpacity>
                </View>

              </View>
            </View>
          }
          ListEmptyComponent={
            guidelinesStatus === 'loading' ? null : (
              <EmptyState
                title={
                  guidelines.length === 0
                    ? 'No guidelines'
                    : guidelineFilter === 'open'
                      ? 'Nothing outstanding'
                      : 'Nothing matches that'
                }
                body={
                  guidelines.length === 0
                    ? 'The BFP filing checklist could not be loaded.'
                    : guidelineFilter === 'open'
                      ? 'Every step on the checklist is ticked off. Export the audit and file it.'
                      : `No step mentions “${guidelineSearch}”. Try a shorter term.`
                }
              />
            )
          }
          renderItem={({ item: stage }) => {
            const done = stage.items.filter((i) => i.CmpI_Done).length;
            const pct = stage.items.length ? (done / stage.items.length) * 100 : 0;
            const style = STATUS_STYLE[stage.CmpG_Status] || STATUS_STYLE.todo;

            return (
              <View
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 18,
                  padding: 16,
                  gap: 12,
                  shadowColor: '#0F172A',
                  shadowOpacity: 0.06,
                  shadowRadius: 2,
                  shadowOffset: { width: 0, height: 1 },
                  elevation: 1,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                  <AppText
                    variant="display"
                    style={{ flex: 1, fontSize: 20, lineHeight: 24, color: TEXT_PRIMARY }}
                  >
                    {stage.CmpG_Stage}
                  </AppText>
                  <View
                    style={{
                      flexShrink: 0,
                      backgroundColor: style.bg,
                      paddingVertical: 4,
                      paddingHorizontal: 10,
                      borderRadius: 999,
                    }}
                  >
                    <AppText
                      variant="body-bold"
                      style={{ fontSize: 11, letterSpacing: 0.55, color: style.fg }}
                    >
                      {style.label.toUpperCase()}
                    </AppText>
                  </View>
                </View>

                {stage.CmpG_Description ? (
                  <AppText style={{ fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY }}>
                    {stage.CmpG_Description}
                  </AppText>
                ) : null}

                <View style={{ gap: 6 }}>
                  <View style={{ height: 8, borderRadius: 4, backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                    <View style={{ width: `${pct}%`, height: 8, backgroundColor: palette.blue }} />
                  </View>
                  <AppText variant="body-semibold" style={{ fontSize: 12, color: '#334155' }}>
                    {done} of {stage.items.length} steps done
                  </AppText>
                </View>

                <View>
                  {stage.visibleItems.map((item) => (
                    <TouchableOpacity
                      key={item.CmpI_ID}
                      onPress={() => dispatch(toggleGuidelineItem({ stageId: stage.CmpG_ID, itemId: item.CmpI_ID, projId: projectId ?? null }))}
                      activeOpacity={0.8}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: item.CmpI_Done }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'flex-start',
                        gap: 12,
                        borderTopWidth: 1,
                        borderTopColor: DIVIDER,
                        paddingVertical: 14,
                      }}
                    >
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginTop: 1,
                          backgroundColor: item.CmpI_Done ? palette.blue : 'transparent',
                          borderWidth: item.CmpI_Done ? 0 : 2,
                          borderColor: '#94A3B8',
                        }}
                      >
                        {item.CmpI_Done ? <IconCheck size={14} color="#FFFFFF" /> : null}
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <AppText variant="body-semibold" style={{ fontSize: 15, lineHeight: 20, color: TEXT_PRIMARY }}>
                          {item.CmpI_Text}
                        </AppText>
                        {item.CmpI_Detail ? (
                          <AppText style={{ marginTop: 3, fontSize: 13, lineHeight: 20, color: TEXT_SECONDARY }}>
                            {item.CmpI_Detail}
                          </AppText>
                        ) : null}
                        {item.CmpI_Owner ? (
                          <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <View
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: 3,
                                backgroundColor: OWNER_COLOR[item.CmpI_Owner] || '#6B7280',
                              }}
                            />
                            <AppText
                              variant="mono"
                              style={{
                                fontSize: 9.5,
                                letterSpacing: 0.9,
                                textTransform: 'uppercase',
                                color: OWNER_COLOR[item.CmpI_Owner] || '#6B7280',
                              }}
                            >
                              {item.CmpI_Owner}
                            </AppText>
                          </View>
                        ) : null}
                        {item.FrcA_Title ? (
                          <View
                            style={{
                              alignSelf: 'flex-start',
                              flexShrink: 1,
                              marginTop: 6,
                              backgroundColor: '#EEF1FB',
                              borderRadius: 8,
                              paddingVertical: 4,
                              paddingHorizontal: 8,
                            }}
                          >
                            <AppText
                              variant="body-semibold"
                              style={{
                                fontSize: 11,
                                lineHeight: 15,
                                letterSpacing: 0.44,
                                color: palette.blue,
                                textTransform: 'uppercase',
                              }}
                            >
                              {item.FrcA_Title}
                            </AppText>
                          </View>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            );
          }}
        />
        </>
      )}
      <Modal
        visible={showProvenance}
        transparent
        animationType="fade"
        onRequestClose={() => setShowProvenance(false)}
      >
        <View className="flex-1 justify-center bg-black/40 px-5">
          <View className="rounded-2xl bg-white p-5">
            <View className="flex-row items-start justify-between gap-3">
              <AppText variant="display" className="flex-1 text-[15px]">
                Where these figures come from
              </AppText>
              <TouchableOpacity
                onPress={() => setShowProvenance(false)}
                accessibilityRole="button"
                accessibilityLabel="Close"
                hitSlop={8}
              >
                <IconX size={18} color={TEXT_SECONDARY} />
              </TouchableOpacity>
            </View>
            <AppText tone="soft" className="mt-2 text-[11.5px] leading-snug">
              Every rule carries one of these standings. Not all of them are statute.
            </AppText>
            <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 12, paddingTop: 12 }}>
              {VERIFICATION_LEGEND.map((entry) => (
                <View key={entry.label} style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 5, backgroundColor: entry.dot }} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="body-bold" className="text-[12px]">
                      {entry.label}
                    </AppText>
                    <AppText tone="soft" className="mt-0.5 text-[11.5px] leading-snug">
                      {entry.note}
                    </AppText>
                  </View>
                </View>
              ))}
            </ScrollView>
            <View className="mt-4">
              <PrimaryButton label="Done" onPress={() => setShowProvenance(false)} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
