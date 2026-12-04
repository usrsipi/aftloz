import {
  Bug,
  ImagePlus,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatFileSize} from '../../lib/formatters';
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_MIME_TYPES,
  siteRequestSchema,
  VIDEO_EXTENSION_REGEX,
} from '../../lib/validation';

const MAX_FEEDBACK_VIDEO_SECONDS = 60;
import {siteFeedbackService} from '../../services/siteFeedbackService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  SiteRequestMediaType,
} from '../../types/database';

interface SiteFeedbackModalProps {
  isOpen: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  onClose: () => void;
  onRequireSignIn: (reason: string) => void;
}

type FeedbackKind = 'idea' | 'bug';

function detectFeedbackAttachmentType(file: File): SiteRequestMediaType | null {
  const name = (file.name ?? '').trim().toLowerCase();
  const mime = (file.type ?? '').trim().toLowerCase();

  if (
    VIDEO_EXTENSION_REGEX.test(name) ||
    mime.startsWith('video/')
  ) {
    return 'video';
  }
  if (
    ALLOWED_IMAGE_EXTENSIONS.some((ext) => name.endsWith(ext)) ||
    ALLOWED_IMAGE_MIME_TYPES.has(mime) ||
    mime.startsWith('image/')
  ) {
    return 'image';
  }
  return null;
}

export function SiteFeedbackModal({
  isOpen,
  userId,
  provider,
  isOwnerActor = false,
  onClose,
  onRequireSignIn,
}: SiteFeedbackModalProps) {
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [category, setCategory] = useState<FeedbackKind>('idea');
  const [description, setDescription] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentType, setAttachmentType] = useState<SiteRequestMediaType | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const clearAttachment = () => {
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setAttachmentFile(null);
    setAttachmentType(null);
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  useEffect(() => {
    if (!isOpen) return;
    setCategory('idea');
    setDescription('');
    clearAttachment();
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const detected = detectFeedbackAttachmentType(file);
    if (!detected) {
      showError(
        'Unsupported attachment',
        'Attach an image (.jpg, .png, .webp, .gif) or short video (.mp4, .mov, .webm).',
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const validation =
      detected === 'image'
        ? uploadService.validateImageFile(file)
        : uploadService.validateVideoFile(file);
    if (!validation.valid) {
      showError('Invalid attachment', validation.error);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setAttachmentFile(file);
    setAttachmentType(detected);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!userId || !provider) {
      onRequireSignIn('Sign in to share an idea or report a bug.');
      return;
    }

    const parsed = siteRequestSchema.safeParse({category, description});
    if (!parsed.success) {
      showError(
        'Check your details',
        parsed.error.issues[0]?.message ?? 'Add a few more details.',
      );
      return;
    }

    const toastId = attachmentFile ? 'site-feedback-media' : null;
    setSubmitting(true);
    try {
      let mediaUrl: string | null = null;
      let mediaType: SiteRequestMediaType | null = null;

      if (attachmentFile && attachmentType) {
        await uploadService.verifyFileReadable(attachmentFile);
        if (attachmentType === 'video') {
          const localDur = await uploadService.extractDurationSeconds(
            attachmentFile,
            'video',
          );
          if (localDur !== null && localDur > MAX_FEEDBACK_VIDEO_SECONDS + 0.5) {
            throw new Error('Screen recordings must be 1:00 or shorter.');
          }
        }

        setUploadProgress(5);
        upsertProgressToast(toastId, 'Uploading attachment...', 'Signing upload', 5);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          attachmentFile,
          signed,
          (pct) => {
            setUploadProgress(pct);
            upsertProgressToast(toastId, 'Uploading attachment...', `${pct}%`, pct);
          },
        );
        if (
          attachmentType === 'video' &&
          typeof uploaded.duration === 'number' &&
          uploaded.duration > MAX_FEEDBACK_VIDEO_SECONDS + 0.5
        ) {
          throw new Error('Screen recording exceeds the 1:00 maximum duration.');
        }

        mediaUrl = uploaded.secure_url;
        mediaType = attachmentType;
        if (toastId) dismissToast(toastId);
      }

      await siteFeedbackService.submitSiteRequest({
        userId,
        provider,
        category: parsed.data.category,
        description: parsed.data.description,
        mediaUrl,
        mediaType,
        isOwnerActor,
      });

      showSuccess(
        category === 'bug' ? 'Bug report sent!' : 'Idea sent to Owner!',
        'Thanks for helping improve AFTLOZ.',
      );
      onClose();
    } catch (err) {
      if (toastId) dismissToast(toastId);
      showError('Could not send feedback', err);
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-feedback-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6 dark:border-[#1f2432] dark:bg-[#11141c]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 text-cyan-700 dark:text-[#00F0FF]">
              <MessageSquarePlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="site-feedback-title"
                className="font-display text-base font-extrabold text-zinc-900 dark:text-white"
              >
                Idea or Bug Report
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Goes straight to the AFTLOZ Owner Hub.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close feedback modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setCategory('idea')}
              className={`flex min-h-[58px] items-center gap-2.5 rounded-2xl border p-3 text-left transition-all ${
                category === 'idea'
                  ? 'border-[#00F0FF] bg-[#00F0FF]/12 text-cyan-800 shadow-[0_0_20px_-8px_rgba(0,240,255,0.6)] dark:text-[#00F0FF]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Lightbulb className="h-5 w-5 shrink-0" />
              <div>
                <p className="text-xs font-extrabold">Share an Idea</p>
                <p className="text-[11px] opacity-75">Feature or tweak</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setCategory('bug')}
              className={`flex min-h-[58px] items-center gap-2.5 rounded-2xl border p-3 text-left transition-all ${
                category === 'bug'
                  ? 'border-[#FF4D5A] bg-[#FF4D5A]/12 text-rose-700 shadow-[0_0_20px_-8px_rgba(255,77,90,0.6)] dark:text-[#FF4D5A]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Bug className="h-5 w-5 shrink-0" />
              <div>
                <p className="text-xs font-extrabold">Report a Bug</p>
                <p className="text-[11px] opacity-75">Broken or glitchy</p>
              </div>
            </button>
          </div>

          <div>
            <label
              htmlFor="site-feedback-desc"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              {category === 'bug' ? 'What happened?' : 'Your Idea'}
            </label>
            <textarea
              id="site-feedback-desc"
              rows={4}
              maxLength={800}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                category === 'bug'
                  ? 'Describe the issue and what phone/browser you were using...'
                  : 'Tell us what feature or change would make AFTLOZ better...'
              }
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
            />
          </div>

          {/* Optional Screenshot / Screen Recording Attachment */}
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Screenshot or Video{' '}
                <span className="font-normal text-zinc-400">(optional)</span>
              </span>
              {attachmentFile ? (
                <button
                  type="button"
                  onClick={clearAttachment}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#FF4D5A] hover:underline"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Remove</span>
                </button>
              ) : null}
            </div>

            <input
              ref={fileInputRef}
              id="site-feedback-attachment"
              type="file"
              accept="image/*,video/*,.jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm,.m4v"
              onChange={handleFileChange}
              disabled={submitting}
              className="sr-only"
            />

            {attachmentFile && previewUrl ? (
              <div className="mt-1.5 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-[#090a0f]">
                {attachmentType === 'video' ? (
                  <video
                    src={previewUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="max-h-44 w-full rounded-lg bg-black"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Feedback attachment preview"
                    className="mx-auto max-h-44 w-auto rounded-lg object-contain"
                  />
                )}
                <p className="mt-2 truncate font-mono text-[11px] text-zinc-500">
                  {attachmentFile.name} · {formatFileSize(attachmentFile.size)}
                </p>
              </div>
            ) : (
              <label
                htmlFor="site-feedback-attachment"
                className="mt-1.5 flex min-h-[70px] cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-3 text-center transition-colors hover:border-[#00F0FF] dark:border-zinc-700 dark:bg-[#090a0f]"
              >
                <ImagePlus className="h-5 w-5 shrink-0 text-[#00F0FF]" />
                <div className="text-left">
                  <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    Attach screenshot or screen recording
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Images up to 8 MB · Videos up to 1:00 / 35 MB
                  </p>
                </div>
              </label>
            )}

            {uploadProgress !== null ? (
              <div className="mt-2 rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 p-2.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-cyan-800 dark:text-[#00F0FF]">
                  <span>Uploading attachment...</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full bg-[#00F0FF] transition-[width] duration-150"
                    style={{width: `${uploadProgress}%`}}
                  />
                </div>
              </div>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold hover:brightness-110 disabled:opacity-50 ${
              category === 'bug'
                ? 'bg-[#FF4D5A] text-white'
                : 'bg-[#00F0FF] text-[#05080d]'
            }`}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {submitting
                ? 'Sending...'
                : category === 'bug'
                  ? 'Submit Bug Report'
                  : 'Send Idea'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
