import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export interface QrSvgRef {
  toDataURL: (callback: (data: string) => void) => void;
}

export function qrFileName(projectId: number | string): string {
  const safeId = String(projectId).replace(/[^\w\-]+/g, '_') || 'project';
  return `venflo-share-layout-qr-${safeId}.png`;
}

export function decodeBase64Png(raw: string): Uint8Array {
  const cleaned = raw.replace(/^data:image\/\w+;base64,/, '').replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function readQrBase64(qrRef: QrSvgRef | null): Promise<string> {
  if (!qrRef || typeof qrRef.toDataURL !== 'function') {
    return Promise.reject(new Error('QR code is still rendering. Please try again.'));
  }
  return new Promise((resolve, reject) => {
    try {
      qrRef.toDataURL((data) => {
        if (!data) {
          reject(new Error('Could not encode the QR code image.'));
          return;
        }
        resolve(data);
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Could not encode the QR code image.'));
    }
  });
}

/**
 * Exports the rendered Share Layout QR SVG to a cached PNG and opens the OS
 * share/save sheet so planners can save it to Photos/Files or send it.
 */
export async function exportQrPng(
  qrRef: QrSvgRef | null,
  projectId: number | string
): Promise<'shared' | 'cached'> {
  const base64 = await readQrBase64(qrRef);
  const bytes = decodeBase64Png(base64);
  const file = new File(Paths.cache, qrFileName(projectId));
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'image/png',
      dialogTitle: 'Share Layout QR Code',
      UTI: 'public.png',
    });
    return 'shared';
  }
  return 'cached';
}
