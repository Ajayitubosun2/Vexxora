import { NextResponse } from "next/server";
import { getCandles } from "@/lib/marketServer";
import { getSymbol } from "@/lib/symbols";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const symbol = (searchParams.get("symbol") || "EURUSD").toUpperCase();
    const timeframe = (searchParams.get("timeframe") || "H1").toUpperCase();
    const meta = getSymbol(symbol);
    const { candles, livePrice, source } = await getCandles(symbol, timeframe);
    return NextResponse.json(
      {
        symbol,
        timeframe,
        livePrice,
        source,
        digits: meta.digits,
        pipSize: meta.pipSize,
        candles: candles.slice(-200),
      },
      { headers: { "Cache-Control": "public, max-age=15, s-maxage=20" } }
    );
  } catch (e) {
    return NextResponse.json({ error: "candle feed unavailable", detail: String(e) }, { status: 502 });
  }
}
