import { NextResponse } from "next/server";
import { getCandles } from "@/lib/marketServer";
import { runScan } from "@/lib/scanEngine";
import { TIMEFRAMES } from "@/lib/symbols";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Short cache so rapid symbol-hopping doesn't hammer the feeds.
const cache = new Map<string, { ts: number; data: unknown }>();
const TTL_MS = 45_000;

const NOISE_PENALTY: Record<string, number> = {
  M1: 5,
  M5: 3,
  M15: 1.5,
  H1: 0,
  H4: 0,
  D1: 0,
};

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const symbol = (searchParams.get("symbol") || "EURUSD").toUpperCase();

    const hit = cache.get(symbol);
    if (hit && Date.now() - hit.ts < TTL_MS) {
      return NextResponse.json(hit.data, {
        headers: { "Cache-Control": "public, max-age=20, s-maxage=30" },
      });
    }

    const settled = await Promise.allSettled(
      TIMEFRAMES.map(async (t) => {
        const { candles, livePrice } = await getCandles(symbol, t.value);
        const r = runScan({ symbol, timeframe: t.value, candles, livePrice, vision: null });
        return { tf: t.value as string, desc: t.desc, result: r };
      })
    );

    const rows: Array<{
      tf: string;
      desc: string;
      direction: "BUY" | "SELL";
      verdict: string;
      confidence: number;
      winProb: number;
      rr2: number;
      adx: number;
      orderType: string;
      score: number;
    }> = [];

    for (const s of settled) {
      if (s.status !== "fulfilled") continue;
      const { tf, desc, result: r } = s.value;
      const adxRaw = Number(r.indicators.adx ?? 20);
      const adx = isFinite(adxRaw) ? adxRaw : 20;
      const wantBull = r.direction === "BUY";
      const aligned = r.factors.filter((f) =>
        wantBull ? f.signal === "BULLISH" : f.signal === "BEARISH"
      ).length;
      const opposed = r.factors.filter((f) =>
        wantBull ? f.signal === "BEARISH" : f.signal === "BULLISH"
      ).length;
      const verdictBonus = r.verdict === "TRADE" ? 12 : r.verdict === "HIGH_RISK" ? 4 : -30;
      const score =
        r.confidence +
        verdictBonus +
        Math.min(adx, 40) * 0.35 +
        Math.min(r.rr2, 3) * 3 +
        (aligned - opposed) * 1.2 -
        (NOISE_PENALTY[tf] ?? 0);
      rows.push({
        tf,
        desc,
        direction: r.direction,
        verdict: r.verdict,
        confidence: r.confidence,
        winProb: r.winProb,
        rr2: +r.rr2.toFixed(2),
        adx: +adx.toFixed(1),
        orderType: r.orderType,
        score: +score.toFixed(1),
      });
    }

    if (!rows.length) {
      return NextResponse.json({ error: "research failed" }, { status: 502 });
    }

    // Multi-timeframe agreement: trade WITH the higher-timeframe flow.
    const buys = rows.filter((x) => x.direction === "BUY").length;
    const majority = buys >= rows.length / 2 ? "BUY" : "SELL";
    const agreeCount = rows.filter((x) => x.direction === majority).length;
    for (const row of rows) {
      if (row.direction === majority) row.score = +(row.score + 3).toFixed(1);
    }
    rows.sort((a, b) => b.score - a.score);
    const pick = rows[0];

    const reasoning =
      `${pick.tf} is the cleanest trigger on ${symbol} right now: ${pick.confidence}% confidence ${pick.direction} ` +
      `(${pick.verdict.replace("_", " ")}), ADX ${pick.adx}` +
      `${pick.adx >= 25 ? " — a real trend, not chop" : pick.adx >= 20 ? " — trend developing" : " — choppy, so size down"}` +
      `, ${pick.rr2.toFixed(2)}R to TP2 with a ${pick.orderType} entry. ` +
      `${agreeCount >= 4 ? `${agreeCount} of ${rows.length} timeframes agree ${majority} — you're firing WITH the higher-timeframe flow.` : `Only ${agreeCount} of ${rows.length} agree ${majority} — timeframes are split, so honour the ${pick.tf} stop strictly and keep size light.`}`;

    const data = {
      symbol,
      scannedAt: new Date().toISOString(),
      pick: pick.tf,
      agreement: { direction: majority, count: agreeCount, total: rows.length },
      timeframes: rows,
      reasoning,
    };
    cache.set(symbol, { ts: Date.now(), data });
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, max-age=20, s-maxage=30" },
    });
  } catch (e) {
    return NextResponse.json({ error: "research failed", detail: String(e) }, { status: 502 });
  }
}
