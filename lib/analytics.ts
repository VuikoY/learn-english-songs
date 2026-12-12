type AnalyticsPayload = Record<string, string | number | boolean>;

export function trackAnalyticsEvent(name: string, payload: AnalyticsPayload = {}) {
  if (typeof window === "undefined") return;

  const posthog = (window as typeof window & {
    posthog?: { capture?: (event: string, properties?: AnalyticsPayload) => void };
  }).posthog;
  posthog?.capture?.(name, payload);

  const dataLayer = (window as typeof window & {
    dataLayer?: Array<Record<string, unknown>>;
  }).dataLayer;
  if (Array.isArray(dataLayer)) {
    dataLayer.push({ event: name, ...payload });
  }

  window.dispatchEvent(new CustomEvent(name, { detail: payload }));
}
