// Plan limits shared by the UI and the API.
// Note: duration/size/format limits are enforced in the browser only. Media is
// processed client-side, so they are a soft paywall, not a security boundary.
export const FREE_DAILY_EXPORTS = 3;
export const FREE_MAX_SECONDS = 60;
export const FREE_MAX_FILE_MB = 100;
export const MAX_FILE_MB = 250;
export const MAX_TRIM_SECONDS = 600;
