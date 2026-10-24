/**
 * The pg adapter sends timestamps as text without a zone, so the session must
 * be UTC: on a server in another zone (the local Homebrew PostgreSQL runs in
 * Europe/Istanbul) every stored instant would be shifted, and SQL `now()`
 * would disagree with the application's clock.
 */
export const PG_SESSION_OPTIONS = '-c TimeZone=UTC';
