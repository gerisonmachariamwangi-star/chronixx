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

let customer: { email?: string; phone?: string } = {};

function toE164(raw: string): string | undefined {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "254" + d.slice(1);
  else if (d.length === 9) d = "254" + d;
  return d.length >= 11 && d.length <= 15 ? "+" + d : undefined;
}

// Call before firing a Purchase. The browser pixel hashes these itself;
// the server route hashes them before sending to TikTok.
export function setTikTokCustomer(c: { email?: unknown; phone?: unknown }) {
  const email = typeof c.email === "string" ? c.email.trim() : "";
  const phone = typeof c.phone === "string" ? c.phone.trim() : "";
  customer = { email: email || undefined, phone: phone || undefined };
  try {
    const w = window as unknown as {
      ttq?: { identify?: (p: Record<string, unknown>) => void };
    };
    const e164 = phone ? toE164(phone) : undefined;
    if ((email || e164) && w.ttq?.identify) {
      w.ttq.identify({
        ...(email ? { email } : {}),
        ...(e164 ? { phone_number: e164 } : {}),
      });
    }
  } catch {}
}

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
      email: customer.email,
      phone: customer.phone,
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
