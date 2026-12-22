const e = process.env;
const loopback =
  e.NODE_ENV === "development" &&
  !e.VERCEL &&
  !e.CI &&
  /^postgres(ql)?:\/\/[^/]*@(localhost|127\.0\.0\.1):/.test(
    e.DATABASE_URL || "",
  );
export const demo = loopback && e.DEMO === "true";
export const local =
  loopback &&
  !demo &&
  e.LOCAL_WORKSPACE === "true" &&
  process.platform === "win32";
export const owner = demo
  ? "local-demo"
  : local
    ? "local-private"
    : e.OWNER_CLERK_USER_ID;
export class Problem extends Error {}
