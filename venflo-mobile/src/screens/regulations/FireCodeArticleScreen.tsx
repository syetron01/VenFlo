import { useEffect } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Linking, ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { RegulationsStackParamList } from '../../navigation/types';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchArticles, toggleArticlePin } from '../../store/kbSlice';
import AppText from '../../components/AppText';
import Card from '../../components/Card';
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
  const article = useAppSelector((state) => state.kb.articles.find((a) => a.FrcA_ID === articleId));

  useEffect(() => {
    if (!article) dispatch(fetchArticles());
  }, [article, dispatch]);

  if (!article) {
    return (
      <SafeAreaView className="flex-1 bg-venflo-bg" edges={['bottom']}>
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
    <SafeAreaView className="flex-1 bg-venflo-bg" edges={['bottom']}>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <AppText variant="mono" tone="soft" className="text-[10.5px] uppercase tracking-[0.1em]">
          {article.FrcA_Chapter} · {article.FrcA_Section}
        </AppText>
        <AppText variant="display" className="mt-1 text-[19px] leading-snug">
          {article.FrcA_Title}
        </AppText>
        {projectId != null && <View className="mt-4 gap-2">
          <AppText variant="body-semibold">This project's layout check</AppText>
          <ProjectLive projectId={projectId} focused={live.focused} />
          <AppText accessibilityLiveRegion="polite">{live.checking ? 'Checking the latest layout…'
            : live.error ? 'Check unavailable'
            : live.summary?.checks.find(check => check.metric === article.FrcA_Metric)?.detail || 'This rule needs site verification.'}</AppText>
          {live.error ? <Banner tone="error" message={live.error} /> : null}
          <PrimaryButton label="Recheck layout" variant="secondary" busy={live.checking} onPress={live.refresh} />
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
          <Card className="mt-4 p-4">
            <AppText variant="mono" tone="soft" className="text-[10px] uppercase tracking-[0.1em]">
              Enforced threshold
            </AppText>
            <AppText variant="display" className="mt-1 text-[20px]">
              {threshold}
            </AppText>
            {article.FrcA_Metric ? (
              <AppText variant="mono" tone="soft" className="mt-0.5 text-[10px]">
                {article.FrcA_Metric}
              </AppText>
            ) : null}
          </Card>
        ) : null}

        <SectionHeader title="Requirement" />
        <Card className="p-4">
          <AppText className="text-[13px] leading-relaxed">{article.FrcA_PlainText}</AppText>
        </Card>

        {article.FrcA_Why ? (
          <>
            <SectionHeader title="Why it matters" />
            <Card className="p-4">
              <AppText className="text-[12.5px] leading-relaxed">{article.FrcA_Why}</AppText>
            </Card>
          </>
        ) : null}

        {article.FrcA_HowChecked ? (
          <>
            <SectionHeader title="How VenFlo checks it" />
            <Card className="p-4">
              <AppText className="text-[12.5px] leading-relaxed">{article.FrcA_HowChecked}</AppText>
            </Card>
          </>
        ) : null}

        <SectionHeader title="Verification" />
        <Card className="flex-row items-center justify-between p-4">
          <AppText variant="body-semibold" className="text-[12.5px] capitalize">
            {article.FrcA_Verification.replace(/_/g, ' ')}
          </AppText>
          {article.FrcA_SourceUrl ? (
            <TouchableOpacity
              onPress={() => Linking.openURL(article.FrcA_SourceUrl as string)}
              className="flex-row items-center gap-1.5"
            >
              <IconExport size={13} color={palette.blue} />
              <AppText variant="body-semibold" tone="blue" className="text-[11.5px]">
                Official source
              </AppText>
            </TouchableOpacity>
          ) : null}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
