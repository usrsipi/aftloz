export function applyVideoTrimTransform(
  videoUrl: string,
  startSec: number,
  endSec: number,
): string {
  const safeStart = Math.max(0, Number(startSec.toFixed(1)));
  const safeEnd = Math.max(safeStart + 1, Number(endSec.toFixed(1)));

  if (!videoUrl.includes('/upload/')) return videoUrl;

  const [prefix, rest] = videoUrl.split('/upload/');
  if (!rest) return videoUrl;

  const cleanedRest = rest.replace(/^so_[^/]+,eo_[^/]+\//, '');
  return `${prefix}/upload/so_${safeStart},eo_${safeEnd}/${cleanedRest}`;
}

export function extractVideoTrimBounds(
  videoUrl: string,
): {startSec: number; endSec: number} | null {
  const match = videoUrl.match(/\/upload\/so_([0-9.]+),eo_([0-9.]+)\//);
  if (!match) return null;
  const startSec = Number(match[1]);
  const endSec = Number(match[2]);
  if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
    return null;
  }
  return {startSec, endSec};
}

export function buildVideoPosterUrl(videoUrl: string): string | undefined {
  if (!videoUrl || !videoUrl.includes('/video/upload/')) return undefined;
  const trim = extractVideoTrimBounds(videoUrl);
  const offset = trim ? trim.startSec : 0.1;

  const [prefix, rest] = videoUrl.split('/upload/');
  if (!rest) return undefined;

  const withoutExistingTrim = rest.replace(/^so_[^/]+,eo_[^/]+\//, '');
  const withThumb = `${prefix}/upload/so_${offset},f_jpg,q_auto/${withoutExistingTrim}`;
  return withThumb.replace(/\.(mp4|mov|webm|m4v)(\?.*)?$/i, '.jpg');
}

export function buildAttachmentDownloadUrl(
  rawUrl: string,
  downloadFilename?: string,
): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.pathname.includes('/upload/')) return rawUrl;

    const cleanName = downloadFilename
      ? downloadFilename
          .trim()
          .replace(/[^a-zA-Z0-9._-]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 64)
      : '';

    const flag = cleanName ? `fl_attachment:${cleanName}` : 'fl_attachment';
    const [prefix, rest] = parsed.pathname.split('/upload/');
    const trimMatch = rest.match(/^(so_[^/]+,eo_[^/]+\/)(.*)$/);
    if (trimMatch) {
      parsed.pathname = `${prefix}/upload/${trimMatch[1]}${flag}/${trimMatch[2]}`;
    } else {
      parsed.pathname = `${prefix}/upload/${flag}/${rest}`;
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}
