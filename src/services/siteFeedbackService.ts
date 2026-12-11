import {apiLogger} from '../lib/logger';
import {siteRequestSchema} from '../lib/validation';
import type {AuthProviderType} from '../types/database';

export const AFTLOZ_SUPPORT_EMAIL = 'aftloz-support@googlegroups.com';
export const AFTLOZ_DISCORD_URL = 'https://discord.gg/3djsa4egSN';

export interface DirectFeedbackResult {
  deliveredVia: 'web3forms' | 'fallback';
  fallbackEmail: string;
  mailtoUrl: string;
  subject: string;
  formattedMessage: string;
}

function readWeb3FormsKey(): string {
  return typeof import.meta.env.VITE_WEB3FORMS_KEY === 'string'
    ? import.meta.env.VITE_WEB3FORMS_KEY.trim()
    : '';
}

export function buildSupportMailtoUrl(subject: string, body: string): string {
  return `mailto:${AFTLOZ_SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export const siteFeedbackService = {
  isWeb3FormsConfigured(): boolean {
    return readWeb3FormsKey().length > 0;
  },

  async sendFeedback(params: {
    userId: string;
    provider: AuthProviderType;
    username?: string | null;
    category: 'idea' | 'bug';
    description: string;
  }): Promise<DirectFeedbackResult> {
    const validated = siteRequestSchema.parse({
      category: params.category,
      description: params.description,
    });

    const cleanHandle = (params.username ?? '').trim().replace(/^@+/, '') || 'member';
    const categoryLabel = validated.category === 'bug' ? 'Bug Report' : 'Suggestion';
    const subject = `[Aftloz Request] ${categoryLabel} from @${cleanHandle}`;
    const formattedMessage = [
      `Category: ${categoryLabel}`,
      `User: @${cleanHandle} (${params.provider})`,
      '',
      'Message:',
      validated.description,
    ].join('\n');

    const mailtoUrl = buildSupportMailtoUrl(subject, formattedMessage);
    const accessKey = readWeb3FormsKey();

    if (!accessKey) {
      return {
        deliveredVia: 'fallback',
        fallbackEmail: AFTLOZ_SUPPORT_EMAIL,
        mailtoUrl,
        subject,
        formattedMessage,
      };
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller
      ? window.setTimeout(() => controller.abort(), 10000)
      : null;

    try {
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          access_key: accessKey,
          subject,
          from_name: `Aftloz (@${cleanHandle})`,
          category: categoryLabel,
          handle: `@${cleanHandle}`,
          provider: params.provider,
          message: formattedMessage,
        }),
        signal: controller?.signal,
      });

      const payload = (await response.json().catch(() => null)) as
        | {success?: boolean; message?: string}
        | null;

      if (!response.ok || payload?.success === false) {
        apiLogger.warn('SiteFeedback', 'Web3Forms email delivery failed', {
          status: response.status,
          message: payload?.message,
        });
        throw new Error(
          `Could not send via form right now. Please email ${AFTLOZ_SUPPORT_EMAIL}.`,
        );
      }

      return {
        deliveredVia: 'web3forms',
        fallbackEmail: AFTLOZ_SUPPORT_EMAIL,
        mailtoUrl,
        subject,
        formattedMessage,
      };
    } catch (err) {
      if (err instanceof Error && err.message.includes(AFTLOZ_SUPPORT_EMAIL)) {
        throw err;
      }
      apiLogger.warn('SiteFeedback', 'Web3Forms request error', {
        reason: err instanceof Error ? err.message : String(err),
      });
      throw new Error(
        `Network error sending form. Please email ${AFTLOZ_SUPPORT_EMAIL}.`,
      );
    } finally {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    }
  },
};
