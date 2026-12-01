import {apiLogger} from '../lib/logger';
import {getSupabaseClient} from '../lib/supabase';
import {
  cloudinaryResponseSchema,
  signedUploadPayloadSchema,
  validateAudioFile,
} from '../lib/validation';
import type {CloudinaryUploadResult, SignedUploadPayload} from '../types/database';

export const uploadService = {
  validateFile(file: File): {valid: true} | {valid: false; error: string} {
    return validateAudioFile(file);
  },

  async extractDurationSeconds(file: File): Promise<number | null> {
    const endTimer = apiLogger.startTimer('Upload', 'extractDurationSeconds', {
      fileName: file.name,
      sizeBytes: file.size,
    });

    return new Promise((resolve) => {
      const objectUrl = URL.createObjectURL(file);
      const audio = document.createElement('audio');
      audio.preload = 'metadata';

      let settled = false;
      const cleanup = () => {
        audio.removeEventListener('loadedmetadata', onLoaded);
        audio.removeEventListener('error', onError);
        URL.revokeObjectURL(objectUrl);
      };

      const finish = (duration: number | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        cleanup();
        apiLogger.info('Upload', 'Extracted audio metadata duration', {
          durationSeconds: duration,
        });
        endTimer();
        resolve(duration);
      };

      const onLoaded = () => {
        const raw = audio.duration;
        finish(Number.isFinite(raw) && raw > 0 ? Math.round(raw * 10) / 10 : null);
      };

      const onError = () => {
        apiLogger.warn('Upload', 'Could not read audio duration locally before upload.');
        finish(null);
      };

      const timeoutId = window.setTimeout(() => {
        finish(null);
      }, 5000);

      audio.addEventListener('loadedmetadata', onLoaded);
      audio.addEventListener('error', onError);
      audio.src = objectUrl;
    });
  },

  async fetchSignedUploadPayload(): Promise<SignedUploadPayload> {
    const endTimer = apiLogger.startTimer('Upload', 'invoke:sign-audio-upload');
    const supabase = getSupabaseClient();

    const {data, error} = await supabase.functions.invoke('sign-audio-upload', {
      method: 'POST',
    });

    if (error) {
      apiLogger.error('Upload', 'Failed to fetch signed upload signature', error);
      throw new Error(
        error.message || 'Unable to authorize audio upload with the server.',
      );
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

  async uploadAudioToCloudinary(
    file: File,
    signed: SignedUploadPayload,
    onProgress?: (percent: number) => void,
  ): Promise<CloudinaryUploadResult> {
    const endTimer = apiLogger.startTimer('Upload', 'cloudinaryDirectUpload', {
      fileName: file.name,
      fileSize: file.size,
      cloudName: signed.cloudName,
      folder: signed.folder,
    });

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
      signed.cloudName,
    )}/auto/upload`;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', signed.apiKey);
    formData.append('timestamp', String(signed.timestamp));
    formData.append('signature', signed.signature);
    formData.append('folder', signed.folder);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      let lastLoggedMilestone = 0;

      xhr.open('POST', endpoint, true);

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
          let message = `Cloudinary upload failed (${xhr.status}).`;
          try {
            const errJson = JSON.parse(xhr.responseText);
            if (errJson?.error?.message) {
              message = errJson.error.message;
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
            apiLogger.error('Upload', 'Unexpected Cloudinary response shape', parsed.error);
            reject(new Error('Audio uploaded, but response metadata was invalid.'));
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
          reject(new Error('Could not parse audio storage response.'));
        }
      };

      xhr.onerror = () => {
        const netErr = new Error('Network error while uploading audio to Cloudinary.');
        apiLogger.error('Upload', 'XHR network error during upload', netErr);
        reject(netErr);
      };

      xhr.onabort = () => {
        const abortErr = new Error('Audio upload was cancelled.');
        apiLogger.warn('Upload', 'XHR upload aborted');
        reject(abortErr);
      };

      xhr.send(formData);
    });
  },
};
