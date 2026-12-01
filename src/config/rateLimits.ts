/**
 * Upload & Posting Cooldown Configuration
 * Triggers a 2-minute cooldown ONLY when a user posts 3 times within a 5-minute rolling window.
 */
export const UPLOAD_COOLDOWN_CONFIG = {
  /** Number of uploads within ROLLING_WINDOW_MINUTES that triggers a cooldown */
  MAX_POSTS_BEFORE_COOLDOWN: 3,
  /** Rolling window duration in minutes */
  ROLLING_WINDOW_MINUTES: 5,
  /** Cooldown wait duration in minutes (120 seconds) once triggered */
  COOLDOWN_MINUTES: 2,
} as const;
