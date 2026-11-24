import { useEffect } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Alert, Linking, ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import type { RegulationsStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchArticles, toggleArticlePin } from '../../store/kbSlice';
import { resolveApiUrl } from '../../api/config';
import AppText from '../../components/AppText';
import EmptyState from '../../components/EmptyState';
import SectionHeader from '../../components/SectionHeader';
import { IconBookmark, IconExport } from '../../components/icons/Icons';
import { useTheme } from '../../theme/ThemeProvider';
import { useLiveCompliance } from './useLiveCompliance';
import ProjectLive from '../../components/ProjectLive';
import PrimaryButton from '../../components/PrimaryButton';
import Banner from '../../components/Banner';

type Props = NativeStackScreenProps<RegulationsStackParamList, 'FireCodeArticle'>;

export default function FireCodeArticleScreen({ route }: Props) {
  const { articleId, projectId } = route.params;
  const live = useLiveCompliance(projectId);
  const dispatch = useAppDispatch();
  const { palette } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();
  const article = useAppSelector((state) => state.kb.articles.find((a) => a.FrcA_ID === articleId));

  useEffect(() => {
    if (!article) dispatch(fetchArticles());
  }, [article, dispatch]);

  if (!article) {
    return (
      <SafeAreaView className="flex-1 bg-white" edges={[]}>
        <View className="p-4">
          <EmptyState title="Loading reference…" body="If this persists, go back and reopen the article." />
        </View>
      </SafeAreaView>
    );
  }

  const threshold =
    article.FrcA_Threshold != null
      ? `${article.FrcA_ThresholdOperator === '>=' ? '≥' : article.FrcA_ThresholdOperator === '<=' ? '≤' : ''} ${
          article.FrcA_Threshold
        } ${article.FrcA_ThresholdUnit ?? ''}`.trim()
      : null;

  return (
    <SafeAreaView className="flex-1 bg-white" edges={[]}>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 20, paddingBottom: tabBarHeight + 16, backgroundColor: '#FFFFFF' }}>
        <AppText variant="mono" tone="soft" className="text-[10px] uppercase tracking-[0.12em]">
          {article.FrcA_Chapter} · {article.FrcA_Section}
        </AppText>
        <AppText variant="display" className="mt-1 text-[21px] leading-[26px] text-venflo-blue-dark">
          {article.FrcA_Title}
        </AppText>
        {projectId != null && <View
          className="mt-4 gap-2 rounded-[20px] border border-venflo-border bg-white p-4"
          style={{
            shadowColor: '#0F285F',
            shadowOpacity: 0.05,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
            elevation: 2,
          }}
        >
          <AppText variant="body-bold" className="text-[13px] text-venflo-blue-dark">
            This project's layout check
          </AppText>
          <ProjectLive projectId={projectId} focused={live.focused} />
          <AppText accessibilityLiveRegion="polite" className="text-[11.5px] leading-relaxed text-venflo-text-soft">{live.checking ? 'Checking the latest layout…'
            : live.error ? 'Check unavailable'
            : live.summary?.checks.find(check => check.metric === article.FrcA_Metric)?.detail || 'This rule needs site verification.'}</AppText>
          {live.error ? <Banner tone="error" message={live.error} /> : null}
          <PrimaryButton label="Recheck layout" busy={live.checking} onPress={live.refresh} />
        </View>}

        <View className="mt-3 flex-row items-center gap-2">
          <View
            style={{ backgroundColor: article.FrcA_Compliance === 'mandatory' ? '#FCEBEB' : '#EEF0F4' }}
            className="rounded-full px-2.5 py-1"
          >
            <AppText
              variant="body-bold"
              className={`text-[10px] uppercase tracking-wide ${
                article.FrcA_Compliance === 'mandatory' ? 'text-venflo-red' : 'text-venflo-text-soft'
              }`}
            >
              {article.FrcA_Compliance}
            </AppText>
          </View>
          {article.FrcA_RuleVersion != null ? (
            <AppText variant="mono" tone="soft" className="text-[10.5px]">
              rule v{article.FrcA_RuleVersion}
            </AppText>
          ) : null}
          <View className="flex-1" />
          <TouchableOpacity
            accessibilityLabel={article.FrcA_IsPinned ? 'Unpin article' : 'Pin article'}
            onPress={() => dispatch(toggleArticlePin(article.FrcA_ID))}
            className="flex-row items-center gap-1.5 rounded-full border border-venflo-border bg-white px-3 py-1.5"
          >
            <IconBookmark size={13} color={article.FrcA_IsPinned ? palette.blue : '#6B7280'} />
            <AppText variant="body-semibold" tone={article.FrcA_IsPinned ? 'blue' : 'soft'} className="text-[11px]">
              {article.FrcA_IsPinned ? 'Pinned' : 'Pin'}
            </AppText>
          </TouchableOpacity>
        </View>

        {threshold ? (
          <View
            className="mt-4 rounded-[20px] border border-venflo-border bg-white p-4"
            style={{ shadowColor: '#0F285F', shadowOpacity: 0.05, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 2 }}
          >
            <AppText variant="mono" tone="soft" className="text-[10px] uppercase tracking-[0.1em]">
              Enforced threshold
            </AppText>
            <AppText variant="display" className="mt-1 text-[22px] text-venflo-blue-dark">
              {threshold}
            </AppText>
            {article.FrcA_Metric ? (
              <AppText variant="mono" tone="soft" className="mt-0.5 text-[10px]">
                {article.FrcA_Metric}
              </AppText>
            ) : null}
          </View>
        ) : null}

        <SectionHeader title="Requirement" />
        <View
          className="rounded-[20px] border border-venflo-border bg-white p-4"
          style={{ shadowColor: '#0F285F', shadowOpacity: 0.05, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 2 }}
        >
          <AppText className="text-[13px] leading-relaxed text-venflo-text">{article.FrcA_PlainText}</AppText>
        </View>

        {article.FrcA_Why ? (
          <>
            <SectionHeader title="Why it matters" />
            <View
              className="rounded-[20px] border border-venflo-border bg-white p-4"
              style={{ shadowColor: '#0F285F', shadowOpacity: 0.05, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 2 }}
            >
              <AppText className="text-[12.5px] leading-relaxed text-venflo-text">{article.FrcA_Why}</AppText>
            </View>
          </>
        ) : null}

        {article.FrcA_HowChecked ? (
          <>
            <SectionHeader title="How VenFlo checks it" />
            <View
              className="rounded-[20px] border border-venflo-border bg-white p-4"
              style={{ shadowColor: '#0F285F', shadowOpacity: 0.05, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 2 }}
            >
              <AppText className="text-[12.5px] leading-relaxed text-venflo-text">{article.FrcA_HowChecked}</AppText>
            </View>
          </>
        ) : null}

        <SectionHeader title="Verification" />
        <View
          className="flex-row items-center justify-between rounded-[20px] border border-venflo-border bg-white p-4"
          style={{ shadowColor: '#0F285F', shadowOpacity: 0.05, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 2 }}
        >
          <AppText variant="body-semibold" className="text-[12.5px] capitalize">
            {article.FrcA_Verification.replace(/_/g, ' ')}
          </AppText>
          {article.FrcA_SourceUrl ? (
            <TouchableOpacity
              onPress={async () => {
                const url = resolveApiUrl(article.FrcA_SourceUrl);
                if (!url) return;
                try {
                  await Linking.openURL(url);
                } catch {
                  Alert.alert('Could not open source document', 'Check your connection to the VenFlo server and try again.');
                }
              }}
              className="flex-row items-center gap-1.5"
            >
              <IconExport size={13} color={palette.blue} />
              <AppText variant="body-semibold" tone="blue" className="text-[11.5px]">
                Official source
              </AppText>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
