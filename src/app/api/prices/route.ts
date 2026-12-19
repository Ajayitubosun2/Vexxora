import { NextResponse } from "next/server";
import { getLiveQuotes } from "@/lib/marketServer";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const quotes = await getLiveQuotes();
    return NextResponse.json(
      { quotes, timestamp: new Date().toISOString(), count: quotes.length },
      { headers: { "Cache-Control": "public, max-age=15, s-maxage=20" } }
    );
  } catch (e) {
    return NextResponse.json({ error: "price feed unavailable", detail: String(e) }, { status: 502 });
  }
}
