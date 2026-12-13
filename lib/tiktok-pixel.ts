// TikTok helper: fires the browser pixel event AND a matching server-side
// (Events API) copy. Both carry the same event_id so TikTok counts it once.

declare global {
  interface Window {
    ttq?: {
      track: (
        event: string,
        params?: Record<string, unknown>,
        options?: { event_id?: string },
      ) => void;
    };
  }
}

export type TikTokEvent =
  | "ViewContent"
  | "AddToCart"
  | "InitiateCheckout"
  | "CompletePayment";

type CommonParams = {
  content_ids: string[];
  value: number;
  currency: string;
  quantity?: number;
  num_items?: number;
  [key: string]: unknown;
};

export function toTikTokParams(p: CommonParams) {
  const single = p.content_ids.length === 1;
  const qty = Number(p.quantity ?? p.num_items ?? 1) || 1;
  return {
    content_type: "product",
    contents: p.content_ids.map((id) => ({
      content_id: String(id),
      content_type: "product",
      quantity: single ? qty : 1,
    })),
    value: p.value,
    currency: p.currency,
  };
}

function newEventId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getCookie(name: string): string | undefined {
  const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
  return m ? decodeURIComponent(m[1]!) : undefined;
}

function getClickId(): string | undefined {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("ttclid");
    if (fromUrl) {
      sessionStorage.setItem("ttclid", fromUrl);
      return fromUrl;
    }
    return sessionStorage.getItem("ttclid") || undefined;
  } catch {
    return undefined;
  }
}

export function trackTikTokEvent(
  event: TikTokEvent,
  params: ReturnType<typeof toTikTokParams>,
  eventId?: string,
) {
  // window.ttq only exists when a TikTok Pixel ID is configured.
  if (typeof window === "undefined" || !window.ttq) return;
  const event_id = eventId || newEventId();

  try {
    window.ttq.track(event, params, { event_id });
  } catch {}

  try {
    const body = JSON.stringify({
      event,
      event_id,
      params,
      url: window.location.href,
      ttp: getCookie("_ttp"),
      ttclid: getClickId(),
    });
    if (navigator.sendBeacon) {
      navigator.sendBeacon(
        "/api/tiktok/events",
        new Blob([body], { type: "application/json" }),
      );
    } else {
      fetch("/api/tiktok/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {}
}
