// Lightweight network-first pass-through service worker for PWA installability.
// Intentionally does NOT cache auth sessions, API routes, Supabase requests, or Stripe checkouts.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Never intercept non-GET requests (e.g. POST /api/checkout, /api/download)
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never intercept cross-origin requests (Supabase, Stripe, Google Fonts, Meta Pixel)
  if (url.origin !== self.location.origin) return;

  // Never intercept API, auth callback, or Next.js internal asset/image routes
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/") ||
    url.pathname.startsWith("/_next/")
  ) {
    return;
  }

  // Pure network pass-through (no CacheStorage) so auth state and catalog are never stale
  event.respondWith(fetch(request));
});
