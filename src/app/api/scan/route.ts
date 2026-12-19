import { NextResponse } from "next/server";
import { getCandles } from "@/lib/marketServer";
import { runScan, VisionFeatures } from "@/lib/scanEngine";
import { getSymbol } from "@/lib/symbols";

export const dynamic = "force-dynamic";

// SCAN & GO: nothing is persisted. Each request is computed live
// from real market data and the response is the whole result.
type Body = {
  symbol?: string;
  timeframe?: string;
  mode?: string;
  vision?: VisionFeatures;
  imageData?: string | null;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;
    const symbol = (body.symbol || "EURUSD").toUpperCase();
    const timeframe = (body.timeframe || "H1").toUpperCase();
    getSymbol(symbol); // validates

    const { candles, livePrice, source } = await getCandles(symbol, timeframe);
    const result = runScan({ symbol, timeframe, candles, livePrice, vision: body.vision ?? null });

    return NextResponse.json({
      ...result,
      id: null,
      dataSource: source,
      candles: candles.slice(-90),
    });
  } catch (e) {
    return NextResponse.json({ error: "scan failed", detail: String(e) }, { status: 500 });
  }
}
