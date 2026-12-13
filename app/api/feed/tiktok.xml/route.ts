import { NextResponse } from "next/server";
import { getFeedProducts, formatTikTokXml } from "@/lib/feed";

export const dynamic = "force-dynamic";

export async function GET() {
  const products = await getFeedProducts();
  const xml = formatTikTokXml(products);
  return new NextResponse(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
}
