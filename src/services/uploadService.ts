import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import type {MediaType} from '../types/database';
import {
  MAX_MEDIA_SIZE_BYTES,
  cloudinaryResponseSchema,
  signedUploadPayloadSchema,
  validateAudioFile,
  validateImageFile,
  validateVideoFile,
} from '../lib/validation';
import type {CloudinaryUploadResult, SignedUploadPayload} from '../types/database';

export const uploadService = {
  validateAudioFile(file: File): {valid: true} | {valid: false; error: string} {
    return validateAudioFile(file);
  },

  validateVideoFile(file: File): {valid: true} | {valid: false; error: string} {
    return validateVideoFile(file);
  },

  validateImageFile(file: File): {valid: true} | {valid: false; error: string} {
    return validateImageFile(file);
  },

  // Backward-compatible alias
  validateFile(file: File): {valid: true} | {valid: false; error: string} {
    return validateAudioFile(file);
  },

  async verifyFileReadable(file: File): Promise<void> {
    try {
      const slice = file.slice(0, Math.min(64, Math.max(1, file.size)));
      await slice.arrayBuffer();
    } catch {
      throw new Error(
        'Android could not read this file. Move it to local Downloads/Music storage or pick it again.',
      );
    }
  },

  async ensureFreshAuthToken(): Promise<void> {
    const supabase = getSupabaseClient();
    const {data, error} = await supabase.auth.getSession();
    if (error || !data.session) {
      throw new Error('Your session expired. Sign in again to upload.');
    }

    const expiresAtSec = data.session.expires_at ?? 0;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!data.session.access_token || (expiresAtSec > 0 && expiresAtSec - nowSec < 90)) {
      const refreshed = await supabase.auth.refreshSession();
      if (refreshed.error || !refreshed.data.session?.access_token) {
        throw new Error('Could not refresh authentication token. Sign in again.');
      }
    }
  },

  async extractDurationSeconds(
    file: File,
    kind: MediaType = 'audio',
  ): Promise<number | null> {
    const endTimer = apiLogger.startTimer('Upload', `extractDurationSeconds:${kind}`, {
      fileName: file.name,
      sizeBytes: file.size,
    });

    const timeoutMs = kind === 'video' ? 2500 : 2000;

    return new Promise((resolve) => {
      let objectUrl: string | null = null;
      try {
        objectUrl = URL.createObjectURL(file);
      } catch {
        endTimer();
        resolve(null);
        return;
      }

      const media = document.createElement(kind === 'video' ? 'video' : 'audio');
      media.preload = 'metadata';

      let settled = false;
      const cleanup = () => {
        media.removeEventListener('loadedmetadata', onLoaded);
        media.removeEventListener('error', onError);
        try {
          media.removeAttribute('src');
          media.load();
        } catch {
          // Ignore element reset errors
        }
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
      };

      const finish = (duration: number | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        cleanup();
        endTimer();
        resolve(duration);
      };

      const onLoaded = () => {
        const raw = media.duration;
        finish(Number.isFinite(raw) && raw > 0 ? Math.round(raw * 10) / 10 : null);
      };

      const onError = () => {
        finish(null);
      };

      const timeoutId = window.setTimeout(() => {
        finish(null);
      }, timeoutMs);

      media.addEventListener('loadedmetadata', onLoaded);
      media.addEventListener('error', onError);
      media.src = objectUrl;
    });
  },

  async fetchSignedUploadPayload(): Promise<SignedUploadPayload> {
    const endTimer = apiLogger.startTimer('Upload', 'invoke:sign-audio-upload');
    const supabase = getSupabaseClient();

    const invokePromise = supabase.functions.invoke('sign-audio-upload', {
      method: 'POST',
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      window.setTimeout(() => {
        reject(
          new Error(
            'Upload authorization timed out after 20 seconds. Check your connection and try again.',
          ),
        );
      }, 20_000);
    });

    const {data, error} = await Promise.race([invokePromise, timeoutPromise]);

    if (error) {
      let detailedMessage = error.message || 'Unable to authorize upload with the server.';
      try {
        const ctx = (
          error as {
            context?: {
              json?: () => Promise<{error?: string; message?: string}>;
              text?: () => Promise<string>;
            };
          }
        ).context;
        if (ctx && typeof ctx.json === 'function') {
          const errJson = await ctx.json();
          if (errJson?.error) detailedMessage = errJson.error;
          else if (errJson?.message) detailedMessage = errJson.message;
        } else if (ctx && typeof ctx.text === 'function') {
          const text = await ctx.text();
          if (text) detailedMessage = text.slice(0, 220);
        }
      } catch {
        // Keep default error.message
      }
      apiLogger.error('Upload', 'Failed to fetch signed upload signature', error);
      throw new Error(detailedMessage);
    }

    const parsed = signedUploadPayloadSchema.safeParse(data);
    if (!parsed.success) {
      apiLogger.error('Upload', 'Invalid payload returned from sign-audio-upload', parsed.error);
      throw new Error('Server returned an invalid upload signature payload.');
    }

    apiLogger.info('Upload', 'Received Cloudinary upload signature', {
      cloudName: parsed.data.cloudName,
      folder: parsed.data.folder,
      timestamp: parsed.data.timestamp,
    });
    endTimer();
    return parsed.data;
  },

  async uploadMediaToCloudinary(
    file: File,
    signed: SignedUploadPayload,
    onProgress?: (percent: number) => void,
  ): Promise<CloudinaryUploadResult> {
    if (file.size <= 0 || file.size > MAX_MEDIA_SIZE_BYTES) {
      throw new Error('File must be between 1 byte and 35 MB.');
    }

    const endTimer = apiLogger.startTimer('Upload', 'cloudinaryDirectUpload', {
      fileName: file.name,
      fileType: file.type,
      fileSize: file.size,
      cloudName: signed.cloudName,
      folder: signed.folder,
    });

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
      signed.cloudName,
    )}/auto/upload`;

    const formData = new FormData();
    if (file.name && file.name.trim().length > 0) {
      formData.append('file', file);
    } else {
      formData.append('file', file, 'media-upload.mp3');
    }
    formData.append('api_key', signed.apiKey);
    formData.append('timestamp', String(signed.timestamp));
    formData.append('signature', signed.signature);
    formData.append('folder', signed.folder);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let lastLoggedMilestone = 0;

      xhr.open('POST', endpoint, true);
      xhr.timeout = 120_000;

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
          onProgress?.(percent);

          if (percent >= lastLoggedMilestone + 25) {
            lastLoggedMilestone = percent;
            apiLogger.info('Upload', 'Cloudinary upload progress', {percent});
          }
        }
      };

      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          let message = `Cloudinary upload failed (HTTP ${xhr.status}).`;
          try {
            const errJson = JSON.parse(xhr.responseText);
            if (errJson?.error?.message) {
              message = `Cloudinary (${xhr.status}): ${errJson.error.message}`;
            }
          } catch {
            // Keep default HTTP status message
          }
          apiLogger.error('Upload', 'Cloudinary rejected upload', new Error(message), {
            status: xhr.status,
          });
          reject(new Error(message));
          return;
        }

        try {
          const json = JSON.parse(xhr.responseText);
          const parsed = cloudinaryResponseSchema.safeParse(json);
          if (!parsed.success) {
            const issueDetail = parsed.error.issues
              .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
              .join('; ');
            apiLogger.error('Upload', 'Unexpected Cloudinary response shape', parsed.error);
            reject(new Error(`Cloudinary response validation failed (${issueDetail}).`));
            return;
          }

          apiLogger.info('Upload', 'Cloudinary upload succeeded', {
            publicId: parsed.data.public_id,
            bytes: parsed.data.bytes,
            duration: parsed.data.duration,
          });
          endTimer();
          resolve(parsed.data);
        } catch (parseErr) {
          apiLogger.error('Upload', 'Failed to parse Cloudinary JSON response', parseErr);
          reject(new Error('Could not parse media storage response.'));
        }
      };

      xhr.ontimeout = () => {
        const timeoutErr = new Error(
          'Upload timed out after 120 seconds. Check your mobile signal and try again.',
        );
        apiLogger.error('Upload', 'XHR upload timed out', timeoutErr);
        reject(timeoutErr);
      };

      xhr.onerror = () => {
        const netErr = new Error(
          'Network error while uploading to Cloudinary (connection dropped or blocked).',
        );
        apiLogger.error('Upload', 'XHR network error during upload', netErr);
        reject(netErr);
      };

      xhr.onabort = () => {
        const abortErr = new Error('Upload was cancelled.');
        apiLogger.warn('Upload', 'XHR upload aborted');
        reject(abortErr);
      };

      xhr.send(formData);
    });
  },

  async uploadAudioToCloudinary(
    file: File,
    signed: SignedUploadPayload,
    onProgress?: (percent: number) => void,
  ): Promise<CloudinaryUploadResult> {
    return this.uploadMediaToCloudinary(file, signed, onProgress);
  },
};
