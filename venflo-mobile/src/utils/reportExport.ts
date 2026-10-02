import * as Sharing from 'expo-sharing';
import { reportsApi } from '../api/endpoints';
import type { ReportCreate } from '../api/types';

export function reportFileName(type: string, format: string): string {
  return `venflo-${type.toLowerCase().replace(/\s+/g, '-')}.${format.toLowerCase()}`;
}

/**
 * Generates a frozen report, downloads the stored bytes, and opens the share
 * sheet. Every export in the app goes through this path so mobile-generated
 * files land in the same Generated Reports history on web and mobile.
 */
export async function generateAndShareReport(
  projectId: number,
  body: ReportCreate,
  fallbackName?: string
): Promise<'shared' | 'cached'> {
  const report = await reportsApi.generate(projectId, body);
  const uri = await reportsApi.download(
    report.Rprt_ID,
    fallbackName ?? reportFileName(report.Rprt_Type, report.Rprt_Format)
  );
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: report.Rprt_Format === 'PDF' ? 'application/pdf' : 'text/csv',
      dialogTitle: `${report.Rprt_Type} report`,
    });
    return 'shared';
  }
  return 'cached';
}
