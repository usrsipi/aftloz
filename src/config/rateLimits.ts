/**
 * Upload & Posting Cooldown Configuration
 * Adjust these numbers anytime to tune rate limits and protect free-tier caps.
 */
export const UPLOAD_COOLDOWN_CONFIG = {
  /** Minimum minutes required between consecutive demo drops by the same user */
  COOLDOWN_MINUTES: 5,
  /** Maximum number of demo drops allowed within the rolling window */
  MAX_POSTS_PER_WINDOW: 3,
  /** Rolling window duration in minutes for the max-posts cap */
  WINDOW_MINUTES: 60,
} as const;
