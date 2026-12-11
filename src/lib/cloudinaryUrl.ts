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
  const offset = trim ? trim.startSec : 1;

  const [prefix, rest] = videoUrl.split('/upload/');
  if (!rest) return undefined;

  const withoutExistingTransforms = rest.replace(
    /^(?:so_[^/]+,eo_[^/]+\/|q_[^/]+\/|f_[^/]+\/)+/,
    '',
  );
  const withThumb = `${prefix}/upload/so_${offset},w_480,f_jpg,q_auto/${withoutExistingTransforms}`;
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

/**
 * Optimizes Cloudinary audio delivery URLs into lightweight 128kbps MP3 streams
 * for feed previews/playback (~80% bandwidth reduction) while keeping Vault downloads untouched.
 */
export function optimizeAudioStreamUrl(rawUrl: string): string {
  if (
    !rawUrl ||
    !rawUrl.includes('res.cloudinary.com') ||
    !rawUrl.includes('/upload/') ||
    rawUrl.includes('/raw/upload/') ||
    rawUrl.includes('fl_attachment')
  ) {
    return rawUrl;
  }

  const [prefix, rest] = rawUrl.split('/upload/');
  if (!rest || /(^|[\/,])f_mp3\b/.test(rest)) return rawUrl;

  const trimMatch = rest.match(/^(so_[^/]+,eo_[^/]+\/)(.*)$/);
  const trimPrefix = trimMatch ? trimMatch[1] : '';
  const body = trimMatch ? trimMatch[2] : rest;

  if (!body) return rawUrl;

  const mp3Body = body.replace(
    /\.(mp3|wav|flac|m4a|aac|ogg|opus|aif|aiff)(\?.*)?$/i,
    '.mp3$2',
  );
  return `${prefix}/upload/${trimPrefix}f_mp3,br_128k/${mp3Body}`;
}

/**
 * Optimizes Cloudinary video delivery URLs using automatic quality & codec compression
 * (`q_auto,vc_auto`) while preserving any existing `so_,eo_` trim bounds.
 */
export function optimizeVideoStreamUrl(rawUrl: string): string {
  if (
    !rawUrl ||
    !rawUrl.includes('res.cloudinary.com') ||
    !rawUrl.includes('/video/upload/') ||
    rawUrl.includes('fl_attachment')
  ) {
    return rawUrl;
  }

  const [prefix, rest] = rawUrl.split('/upload/');
  if (!rest || /(^|[\/,])q_auto\b/.test(rest)) return rawUrl;

  const trimMatch = rest.match(/^(so_[^/]+,eo_[^/]+\/)(.*)$/);
  const trimPrefix = trimMatch ? trimMatch[1] : '';
  const body = trimMatch ? trimMatch[2] : rest;

  if (!body) return rawUrl;
  return `${prefix}/upload/${trimPrefix}q_auto,vc_auto/${body}`;
}
