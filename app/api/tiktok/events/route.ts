import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { getStoreSettings } from "lib/storefront/settings";

export const dynamic = "force-dynamic";

const API_URL = "https://business-api.tiktok.com/open_api/v1.3/event/track/";
const ALLOWED = new Set(["ViewContent", "AddToCart", "InitiateCheckout", "CompletePayment"]);

function str(v: unknown, max: number): string | undefined {
  return typeof v === "string" && v.length > 0 && v.length <= max ? v : undefined;
}

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

function hashEmail(v: unknown): string | undefined {
  const e = str(v, 200)?.trim().toLowerCase();
  return e && e.includes("@") ? sha256(e) : undefined;
}

function hashPhone(v: unknown): string | undefined {
  const raw = str(v, 40);
  if (!raw) return undefined;
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "254" + d.slice(1);
  else if (d.length === 9) d = "254" + d;
  if (d.length < 11 || d.length > 15) return undefined;
  return sha256("+" + d);
}

export async function POST(req: NextRequest) {
  const token = process.env.TIKTOK_ACCESS_TOKEN;
  if (!token) return NextResponse.json({ skipped: "no token" });

  // Same-site requests only (browsers always send Origin on POST).
  const origin = req.headers.get("origin");
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.crown-dial.store";
  if (process.env.NODE_ENV === "production" && origin) {
    let ok = false;
    try {
      ok = new URL(origin).hostname === new URL(siteUrl).hostname;
    } catch {}
    if (!ok) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const raw = await req.text();
  if (raw.length > 10_000) return NextResponse.json({ error: "too large" }, { status: 413 });

  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const event = str(body?.event, 40);
  const eventId = str(body?.event_id, 100);
  if (!event || !ALLOWED.has(event) || !eventId) {
    return NextResponse.json({ error: "bad event" }, { status: 400 });
  }

  const p = body.params || {};
  const value = Number(p.value);
  const currency = (str(p.currency, 3) || "KES").toUpperCase();
  const contents = Array.isArray(p.contents)
    ? p.contents
        .slice(0, 50)
        .map((c: any) => ({
          content_id: String(c?.content_id ?? "").slice(0, 100),
          content_type: "product",
          quantity: Math.min(Math.max(parseInt(c?.quantity) || 1, 1), 1000),
        }))
        .filter((c: { content_id: string }) => c.content_id)
    : [];

  const settings = (await getStoreSettings()) as { tiktokPixelId?: string };
  const pixelId = String(settings.tiktokPixelId || "").replace(/[^A-Za-z0-9]/g, "");
  if (!pixelId) return NextResponse.json({ skipped: "no pixel" });

  const ip =
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    undefined;

  const payload: Record<string, unknown> = {
    event_source: "web",
    event_source_id: pixelId,
    data: [
      {
        event,
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId,
        user: {
          ip,
          user_agent: req.headers.get("user-agent") || undefined,
          ttp: str(body.ttp, 200),
          ttclid: str(body.ttclid, 300),
          email: hashEmail(body.email),
          phone: hashPhone(body.phone),
        },
        page: { url: str(body.url, 2000) },
        properties: {
          contents,
          content_type: "product",
          currency,
          value: Number.isFinite(value) ? value : 0,
        },
      },
    ],
  };
  if (process.env.TIKTOK_TEST_EVENT_CODE) {
    payload.test_event_code = process.env.TIKTOK_TEST_EVENT_CODE;
  }

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Access-Token": token },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    const json: any = await res.json().catch(() => null);
    if (!res.ok || (json && json.code !== 0)) {
      console.error("[tiktok-events] rejected", res.status, json?.code, json?.message);
    }
  } catch (e) {
    console.error("[tiktok-events] failed", e);
  }
  return NextResponse.json({ ok: true });
}
