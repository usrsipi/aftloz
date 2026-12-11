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
import {motion} from 'motion/react';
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
import {siteFeedbackService} from '../../services/siteFeedbackService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  SiteRequestMediaType,
} from '../../types/database';

const MAX_FEEDBACK_VIDEO_SECONDS = 60;

interface SiteFeedbackModalProps {
  isOpen: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  username?: string | null;
  isOwnerActor?: boolean;
  onClose: () => void;
  onRequireSignIn: (reason: string) => void;
}

type FeedbackKind = 'idea' | 'bug';

function detectFeedbackAttachmentType(file: File): SiteRequestMediaType | null {
  const name = (file.name ?? '').trim().toLowerCase();
  const mime = (file.type ?? '').trim().toLowerCase();

  if (VIDEO_EXTENSION_REGEX.test(name) || mime.startsWith('video/')) {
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
  username = null,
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
        'Unsupported file',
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
      showError('Invalid file', validation.error);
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
        'Check details',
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
            throw new Error('Clips must be 1:00 or shorter.');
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
          throw new Error('Clip exceeds the 1:00 maximum duration.');
        }

        mediaUrl = uploaded.secure_url;
        mediaType = attachmentType;
        if (toastId) dismissToast(toastId);
      }

      await siteFeedbackService.submitSiteRequest({
        userId,
        provider,
        username,
        category: parsed.data.category,
        description: parsed.data.description,
        mediaUrl,
        mediaType,
        isOwnerActor,
      });

      showSuccess(
        category === 'bug' ? 'Report sent' : 'Feedback sent',
        'Thank you for helping improve Aftloz.',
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-feedback-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <motion.div
        initial={{opacity: 0, y: 16, scale: 0.98}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
        className="aftloz-card max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200/80 p-5 shadow-2xl sm:max-w-md sm:rounded-2xl sm:p-6 dark:border-white/[0.08]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="aftloz-accent-soft flex h-9 w-9 items-center justify-center rounded-xl border">
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="site-feedback-title"
                className="font-display text-base font-bold tracking-tight text-zinc-900 dark:text-white"
              >
                Suggest or Report
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Direct to the Aftloz team
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close feedback modal"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-200/80 bg-zinc-100 p-1 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
            <button
              type="button"
              onClick={() => setCategory('idea')}
              className={`relative flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                category === 'idea'
                  ? 'text-zinc-900 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {category === 'idea' ? (
                <motion.span
                  layoutId="feedback-kind-pill"
                  transition={{type: 'spring', stiffness: 440, damping: 32}}
                  className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
                />
              ) : null}
              <Lightbulb className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">Suggestion</span>
            </button>

            <button
              type="button"
              onClick={() => setCategory('bug')}
              className={`relative flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                category === 'bug'
                  ? 'text-zinc-900 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {category === 'bug' ? (
                <motion.span
                  layoutId="feedback-kind-pill"
                  transition={{type: 'spring', stiffness: 440, damping: 32}}
                  className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
                />
              ) : null}
              <Bug className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">Bug Report</span>
            </button>
          </div>

          <div>
            <label
              htmlFor="site-feedback-desc"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              {category === 'bug' ? 'What happened?' : 'Your suggestion'}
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
                  ? 'Describe the issue and your device...'
                  : 'Share a feature idea or improvement...'
              }
              className="mt-1.5 w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Attachment (optional)
              </span>
              {attachmentFile ? (
                <button
                  type="button"
                  onClick={clearAttachment}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500 hover:underline"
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
              <div className="mt-1.5 overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                {attachmentType === 'video' ? (
                  <video
                    src={previewUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="max-h-40 w-full rounded-lg bg-black"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Feedback attachment preview"
                    className="mx-auto max-h-40 w-auto rounded-lg object-contain"
                  />
                )}
                <p className="mt-2 truncate font-mono text-[11px] text-zinc-500">
                  {attachmentFile.name} · {formatFileSize(attachmentFile.size)}
                </p>
              </div>
            ) : (
              <label
                htmlFor="site-feedback-attachment"
                className="mt-1.5 flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 transition-colors hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]"
              >
                <ImagePlus className="aftloz-accent-text h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1 text-left">
                  <p className="truncate text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Attach screenshot or clip
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Image ≤8 MB · Video ≤1:00
                  </p>
                </div>
              </label>
            )}

            {uploadProgress !== null ? (
              <div className="aftloz-accent-soft mt-2 rounded-xl border p-2.5">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span>Uploading...</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="aftloz-accent-bg h-full transition-[width] duration-150"
                    style={{width: `${uploadProgress}%`}}
                  />
                </div>
              </div>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition-all hover:brightness-105 disabled:opacity-50 ${
              category === 'bug'
                ? 'bg-rose-600 text-white'
                : 'aftloz-accent-bg'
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
                  ? 'Submit Report'
                  : 'Send Suggestion'}
            </span>
          </button>
        </form>
      </motion.div>
    </div>
  );
}
