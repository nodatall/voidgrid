export const SESSION_COOKIE_NAME = "voidgrid_session";
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;

export function shouldUseSecureCookies() {
  if (process.env.SESSION_COOKIE_SECURE === "true") {
    return true;
  }

  if (process.env.SESSION_COOKIE_SECURE === "false") {
    return false;
  }

  return process.env.NODE_ENV === "production";
}
