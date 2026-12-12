// The self-contained Pages bundle uses localStorage only. Requests to /api/... there
// would go to the account's root site, not this project or a Next.js server.
export const staticPages = process.env.NEXT_PUBLIC_STATIC_PAGES === "true";

export async function requestApi(path: string, init: RequestInit) {
  if (staticPages) return null;
  return fetch(path, init).catch(() => null);
}
