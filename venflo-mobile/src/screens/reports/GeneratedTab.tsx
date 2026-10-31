import { useState } from 'react';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { fetchReports } from '../../store/reportsSlice';
import { reportsApi } from '../../api/endpoints';
import { reportFileName } from '../../utils/reportExport';
import { formatDateTime } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import { useTheme } from '../../theme/ThemeProvider';
import type { ReportOut } from '../../api/types';
import AppText from '../../components/AppText';
import Banner from '../../components/Banner';
import Card from '../../components/Card';
import EmptyState from '../../components/EmptyState';
import SectionHeader from '../../components/SectionHeader';
import { IconDownload } from '../../components/icons/Icons';

interface GeneratedTabProps {
  projectId: number;
}

type TabBanner = { tone: 'error' | 'success' | 'info'; message: string };

function sourceLabel(report: ReportOut): string {
  const meta = report.Rprt_Meta as { phase?: string } | null | undefined;
  if (report.Rprt_Type === 'Flow Analytics') {
    return `${meta?.phase ?? 'Run'}${report.Rprt_SourceRun != null ? ` · #${report.Rprt_SourceRun}` : ''}`;
  }
  if (report.Rprt_Type === 'Compliance Audit') {
    return report.Rprt_SourceVersion != null ? `Evaluated at v${report.Rprt_SourceVersion}` : 'Version not recorded';
  }
  return report.Rprt_SourceVersion != null ? `v${report.Rprt_SourceVersion}` : 'All versions';
}

export default function GeneratedTab({ projectId }: GeneratedTabProps) {
  const dispatch = useAppDispatch();
  const prefs = useDateTimePrefs();
  const { palette } = useTheme();
  const reports = useAppSelector((state) => state.reports.reportsByProject[projectId]);
  const status = useAppSelector((state) => state.reports.status);
  const error = useAppSelector((state) => state.reports.error);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [banner, setBanner] = useState<TabBanner | null>(null);

  const handleDownload = async (report: ReportOut) => {
    setBusyId(report.Rprt_ID);
    setBanner(null);
    try {
      const uri = await reportsApi.download(report.Rprt_ID, reportFileName(report.Rprt_Type, report.Rprt_Format));
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: report.Rprt_Format === 'PDF' ? 'application/pdf' : 'text/csv',
          dialogTitle: `${report.Rprt_Type === 'Flow Analytics' ? 'Heat Map' : report.Rprt_Type} report`,
        });
      } else {
        setBanner({ tone: 'success', message: 'Report saved to the app cache.' });
      }
    } catch (err) {
      setBanner({ tone: 'error', message: err instanceof Error ? err.message : 'Could not download the report.' });
    } finally {
      setBusyId(null);
    }
  };

  if (reports === undefined) {
    return (
      <View>
        {status === 'failed' ? (
          <Card className="p-5">
            <AppText variant="body-bold" className="text-[13px]">
              Could not load generated reports
            </AppText>
            <AppText tone="soft" className="mt-1 text-[11.5px] leading-snug">
              {error || 'The server did not answer. Check your connection and try again.'}
            </AppText>
            <TouchableOpacity
              onPress={() => dispatch(fetchReports(projectId))}
              className="mt-3 items-center rounded-xl border border-venflo-border bg-white px-4 py-3"
            >
              <AppText variant="body-bold" className="text-[13px]">
                Try again
              </AppText>
            </TouchableOpacity>
          </Card>
        ) : (
          <Card className="items-center p-5">
            <ActivityIndicator color={palette.blue} />
          </Card>
        )}
      </View>
    );
  }

  return (
    <View>
      {banner ? <Banner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} /> : null}

      <SectionHeader title={`Generated reports (${reports.length})`} />
      <AppText tone="soft" className="mb-3 text-[11px] leading-snug">
        Frozen snapshots — later layout edits, rule changes, or simulation runs never alter
        a generated report.
      </AppText>

      {reports.length === 0 ? (
        <EmptyState
          title="No reports generated yet"
          body="Generate a Statistics, Compliance Audit, or Heat Map report above and it will appear here with its source version or simulation run."
        />
      ) : (
        <Card>
          {reports.map((report, index) => (
            <View
              key={report.Rprt_ID}
              className={`flex-row items-center gap-3 px-4 py-3 ${
                index === reports.length - 1 ? '' : 'border-b border-venflo-border'
              }`}
            >
              <View className="flex-1">
                <AppText variant="body-semibold" className="text-[12.5px]">
                  {report.Rprt_Type === 'Flow Analytics' ? 'Heat Map' : report.Rprt_Type} · {report.Rprt_Format}
                </AppText>
                <AppText variant="mono" tone="soft" className="mt-0.5 text-[10.5px]">
                  {report.Rprt_GeneratedAt ? formatDateTime(report.Rprt_GeneratedAt, prefs) : 'Not recorded'}
                </AppText>
                <AppText tone="soft" className="mt-0.5 text-[10.5px]">
                  Source: {sourceLabel(report)}
                </AppText>
              </View>
              <TouchableOpacity
                accessibilityLabel={`Download ${report.Rprt_Type === 'Flow Analytics' ? 'Heat Map' : report.Rprt_Type} report`}
                disabled={busyId != null}
                onPress={() => handleDownload(report)}
                className={`flex-row items-center gap-1.5 rounded-lg border border-venflo-border px-3 py-2 ${
                  busyId != null ? 'opacity-50' : ''
                }`}
              >
                {busyId === report.Rprt_ID ? (
                  <ActivityIndicator size="small" color={palette.blue} />
                ) : (
                  <IconDownload size={13} color={palette.blue} />
                )}
                <AppText variant="body-bold" tone="blue" className="text-[11.5px]">
                  Download
                </AppText>
              </TouchableOpacity>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}
