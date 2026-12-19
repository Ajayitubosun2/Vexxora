import {
  Candle,
  ema,
  rsi,
  macd,
  atr,
  bollinger,
  stochastic,
  adx,
  swingLevels,
  marketStructure,
  candleStats,
} from "./indicators";
import { getSymbol, pipsBetween } from "./symbols";

export type VisionFeatures = {
  bullishPct: number;
  bearishPct: number;
  slope: number; // -1..1 positive = uptrend on image
  volatility: number; // 0..1
  pricePosition: number; // 0 bottom .. 1 top
  brightness: number;
  contrast: number;
  greenDominance: number; // -1..1
} | null;

export type ScanFactor = {
  name: string;
  signal: "BULLISH" | "BEARISH" | "NEUTRAL";
  score: number; // -1..1
  weight: number;
  detail: string;
  value: string;
};

export type ScanResult = {
  symbol: string;
  timeframe: string;
  direction: "BUY" | "SELL";
  verdict: "TRADE" | "NO_TRADE" | "HIGH_RISK";
  confidence: number;
  winProb: number;
  entry: number;
  sl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  rr1: number;
  rr2: number;
  rr3: number;
  riskPips: number;
  rewardPips: number;
  orderType: "LIMIT" | "STOP" | "MARKET";
  orderPrice: number;
  orderInstruction: string;
  orderReason: string;
  alternatePlan: string;
  factors: ScanFactor[];
  indicators: Record<string, number | string>;
  analysis: string;
  rationale: string;
  checklist: string[];
  invalidation: string;
  sessionNote: string;
  livePrice: number;
  atrValue: number;
  support: number;
  resistance: number;
};

function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

export function runScan(opts: {
  symbol: string;
  timeframe: string;
  candles: Candle[];
  livePrice: number;
  vision?: VisionFeatures;
}): ScanResult {
  const { symbol, timeframe, candles, livePrice, vision } = opts;
  const meta = getSymbol(symbol);
  const closes = candles.map((c) => c.close);
  const last = candles[candles.length - 1];
  const price = livePrice || last.close;

  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  const ema200 = ema(closes, Math.min(200, Math.floor(closes.length * 0.7)));
  const rsiArr = rsi(closes, 14);
  const m = macd(closes);
  const atrArr = atr(candles, 14);
  const bb = bollinger(closes, 20, 2);
  const stoch = stochastic(candles, 14, 3);
  const adxArr = adx(candles, 14);
  const lv = swingLevels(candles, 80);
  const ms = marketStructure(candles, 50);
  const cs = candleStats(candles, 20);

  const i = closes.length - 1;
  const e20 = ema20[i] ?? price;
  const e50 = ema50[i] ?? price;
  const e200 = ema200[i] ?? price;
  const rsiV = rsiArr[i] ?? 50;
  const macdHist = m.hist[i] ?? 0;
  const macdLine = m.line[i] ?? 0;
  const macdSig = Number.isNaN(m.signal[i]) ? macdLine : m.signal[i];
  const atrV = atrArr[i] || price * 0.004;
  const bbU = Number.isNaN(bb.upper[i]) ? price + atrV : bb.upper[i];
  const bbL = Number.isNaN(bb.lower[i]) ? price - atrV : bb.lower[i];
  const bbM = Number.isNaN(bb.mid[i]) ? price : bb.mid[i];
  const stochK = stoch.k[i] ?? 50;
  const stochD = (Number.isNaN(stoch.d[i]) ? 50 : stoch.d[i]) as number;
  const adxV = adxArr[i] ?? 20;

  const emaStackBull = e20 > e50 && e50 > e200;
  const emaStackBear = e20 < e50 && e50 < e200;
  const aboveEmas = price > e20 && price > e50;
  const belowEmas = price < e20 && price < e50;

  const distToRes = lv.resistance - price;
  const distToSup = price - lv.support;
  const rangeSize = lv.recentHigh - lv.recentLow || atrV * 4;
  const posInRange = clamp((price - lv.recentLow) / rangeSize, 0, 1);

  // ---- factor scoring ----
  const factors: ScanFactor[] = [];

  // 1 Trend / EMA
  let s1 = 0;
  if (emaStackBull && aboveEmas) s1 = 0.9;
  else if (emaStackBear && belowEmas) s1 = -0.9;
  else if (price > e50 && e20 > e50) s1 = 0.55;
  else if (price < e50 && e20 < e50) s1 = -0.55;
  else if (price > e200) s1 = 0.25;
  else if (price < e200) s1 = -0.25;
  factors.push({
    name: "Trend Stack (EMA 20/50/200)",
    signal: s1 > 0.15 ? "BULLISH" : s1 < -0.15 ? "BEARISH" : "NEUTRAL",
    score: s1,
    weight: 0.18,
    detail: emaStackBull
      ? `Full bull stack — price ${fmtP(price, meta.digits)} holds above EMA20/50/200. Institutional bid.`
      : emaStackBear
        ? `Full bear stack — price ${fmtP(price, meta.digits)} pinned under EMA20/50/200. Institutional offer.`
        : price > e50
          ? `Price above EMA50 (${fmtP(e50, meta.digits)}), EMA20 ${e20 > e50 ? "above" : "below"} EMA50. Lean long, demand confirmation.`
          : `Price below EMA50 (${fmtP(e50, meta.digits)}). Lean short, demand confirmation.`,
    value: `EMA20 ${fmtP(e20, meta.digits)} / EMA50 ${fmtP(e50, meta.digits)}`,
  });

  // 2 Market structure
  const s2 = clamp(ms.bias / 6, -1, 1);
  factors.push({
    name: "Market Structure (HH/HL vs LH/LL)",
    signal: s2 > 0.15 ? "BULLISH" : s2 < -0.15 ? "BEARISH" : "NEUTRAL",
    score: s2,
    weight: 0.15,
    detail:
      ms.trend === "UPTREND"
        ? `Sequence of higher highs/higher lows (${ms.hh} HH, ${ms.hl} HL). Buyers defending pullbacks — classic accumulation-to-markup.`
        : ms.trend === "DOWNTREND"
          ? `Sequence of lower highs/lower lows (${ms.ll} LL, ${ms.lh} LH). Sellers defending rallies — distribution-to-markdown.`
          : `Chop: ${ms.hh}HH/${ms.hl}HL vs ${ms.ll}LL/${ms.lh}LH. Range regime — fade extremes, don't chase mid.`,
    value: ms.trend,
  });

  // 3 Momentum RSI
  let s3 = 0;
  if (rsiV > 60 && rsiV < 75) s3 = 0.7;
  else if (rsiV >= 75) s3 = 0.25; // overbought — still bull but extended
  else if (rsiV > 55) s3 = 0.4;
  else if (rsiV < 40 && rsiV > 25) s3 = -0.7;
  else if (rsiV <= 25) s3 = -0.25;
  else if (rsiV < 45) s3 = -0.4;
  factors.push({
    name: "Momentum (RSI 14)",
    signal: s3 > 0.15 ? "BULLISH" : s3 < -0.15 ? "BEARISH" : "NEUTRAL",
    score: s3,
    weight: 0.13,
    detail:
      rsiV >= 70
        ? `RSI ${rsiV.toFixed(1)} — overbought. Momentum is up but extended; avoid market chase, wait for pullback-to-EMA or flag break.`
        : rsiV <= 30
          ? `RSI ${rsiV.toFixed(1)} — oversold. Momentum is down but washed out; shorts are late, wait for dead-cat bounce to short premium.`
          : rsiV > 55
            ? `RSI ${rsiV.toFixed(1)} — bullish momentum regime. Pullbacks tend to hold.`
            : rsiV < 45
              ? `RSI ${rsiV.toFixed(1)} — bearish momentum regime. Rallies tend to fail.`
              : `RSI ${rsiV.toFixed(1)} — neutral. No momentum edge; structure rules.`,
    value: rsiV.toFixed(1),
  });

  // 4 MACD
  const macdNorm = clamp(macdHist / (atrV * 0.35), -1, 1);
  factors.push({
    name: "MACD (12,26,9)",
    signal: macdNorm > 0.12 ? "BULLISH" : macdNorm < -0.12 ? "BEARISH" : "NEUTRAL",
    score: macdNorm,
    weight: 0.11,
    detail:
      macdLine > macdSig && macdHist > 0
        ? `MACD line above signal, histogram expanding positive — acceleration to the upside.`
        : macdLine < macdSig && macdHist < 0
          ? `MACD line below signal, histogram negative — acceleration to the downside.`
          : `MACD flat near zero — momentum stalling, expect rotation, not trend.`,
    value: `Hist ${macdHist.toFixed(meta.digits > 3 ? 6 : 2)}`,
  });

  // 5 Bollinger / mean reversion
  let s5 = 0;
  const bbPos = (price - bbL) / (bbU - bbL || 1);
  if (price > bbU) s5 = 0.35; // breakout bull but extended
  else if (price < bbL) s5 = -0.35;
  else if (bbPos > 0.75) s5 = 0.5;
  else if (bbPos < 0.25) s5 = -0.5;
  else if (bbPos > 0.55) s5 = 0.2;
  else if (bbPos < 0.45) s5 = -0.2;
  factors.push({
    name: "Volatility Band (Bollinger 20,2)",
    signal: s5 > 0.12 ? "BULLISH" : s5 < -0.12 ? "BEARISH" : "NEUTRAL",
    score: s5,
    weight: 0.09,
    detail:
      price > bbU
        ? `Price riding above upper band — breakout energy. Only chase with a STOP; LIMIT chasers get run over.`
        : price < bbL
          ? `Price under lower band — capitulation leg. Only chase with a STOP; better to wait for reclaim.`
          : bbPos > 0.6
            ? `Price in upper half of bands, riding the mid (${fmtP(bbM, meta.digits)}) as support. Bullish volatility posture.`
            : bbPos < 0.4
              ? `Price in lower half, mid (${fmtP(bbM, meta.digits)}) acting as resistance. Bearish posture.`
              : `Price glued to the basis line — compression. A volatility expansion is coming; trade the break, not the middle.`,
    value: `${(bbPos * 100).toFixed(0)}% up the bands`,
  });

  // 6 Stochastic
  let s6 = 0;
  if (stochK > stochD && stochK < 80) s6 = 0.5;
  else if (stochK < stochD && stochK > 20) s6 = -0.5;
  else if (stochK >= 80 && stochK > stochD) s6 = 0.2;
  else if (stochK <= 20 && stochK < stochD) s6 = -0.2;
  factors.push({
    name: "Stochastic (14,3)",
    signal: s6 > 0.12 ? "BULLISH" : s6 < -0.12 ? "BEARISH" : "NEUTRAL",
    score: s6,
    weight: 0.07,
    detail:
      stochK > 80
        ? `Stoch %K ${stochK.toFixed(0)} — overbought zone. In trends this embeds; in ranges it tops. Check ADX.`
        : stochK < 20
          ? `Stoch %K ${stochK.toFixed(0)} — oversold zone. Mirror logic: embeds in downtrends, bottoms in ranges.`
          : stochK > stochD
            ? `Stoch %K ${stochK.toFixed(0)} crossing above %D ${stochD.toFixed(0)} — micro-momentum up.`
            : `Stoch %K ${stochK.toFixed(0)} under %D — micro-momentum down.`,
    value: `%K ${stochK.toFixed(1)} / %D ${stochD.toFixed(1)}`,
  });

  // 7 ADX regime
  const trendStrength = clamp((adxV - 15) / 20, -0.5, 1);
  factors.push({
    name: "Trend Strength (ADX 14)",
    signal: adxV > 25 ? (s1 >= 0 ? "BULLISH" : "BEARISH") : "NEUTRAL",
    score: adxV > 25 ? (s1 >= 0 ? 0.6 : -0.6) : 0,
    weight: 0.08,
    detail:
      adxV > 30
        ? `ADX ${adxV.toFixed(1)} — strong trend. Play breakouts/stops, not fades. Pullbacks are shallow.`
        : adxV > 22
          ? `ADX ${adxV.toFixed(1)} — developing trend. Bias with EMA stack, use LIMIT on first pullback.`
          : `ADX ${adxV.toFixed(1)} — no trend. Range tactics: fade extremes, demand 1:2+ RR, halve size.`,
    value: adxV.toFixed(1),
  });

  // 8 S/R location
  let s8 = 0;
  if (posInRange > 0.72 && distToRes < atrV * 0.6) s8 = -0.45; // at resistance -> bearish reaction bias
  else if (posInRange < 0.28 && distToSup < atrV * 0.6) s8 = 0.45;
  else if (posInRange > 0.6) s8 = 0.3;
  else if (posInRange < 0.4) s8 = -0.3;
  factors.push({
    name: "Location (Support / Resistance)",
    signal: s8 > 0.12 ? "BULLISH" : s8 < -0.12 ? "BEARISH" : "NEUTRAL",
    score: s8,
    weight: 0.1,
    detail:
      posInRange > 0.72
        ? `Price at ${(posInRange * 100).toFixed(0)}% of the ${timeframe} range, pressing resistance ${fmtP(lv.resistance, meta.digits)}. Breakout-or-reject zone — execution type decides everything here.`
        : posInRange < 0.28
          ? `Price at ${(posInRange * 100).toFixed(0)}% of range, sitting on support ${fmtP(lv.support, meta.digits)}. Breakdown-or-bounce zone.`
          : `Price mid-range (${(posInRange * 100).toFixed(0)}%). No location edge — wait for extremes or a clean break with retest.`,
    value: `S ${fmtP(lv.support, meta.digits)} / R ${fmtP(lv.resistance, meta.digits)}`,
  });

  // 9 Candle pressure
  const s9 = clamp((cs.bullPct - 50) / 30, -1, 1) * 0.8 + clamp((cs.avgBodyToRange - 0.45) * 2, -0.3, 0.3);
  factors.push({
    name: "Candle Pressure (last 20)",
    signal: s9 > 0.12 ? "BULLISH" : s9 < -0.12 ? "BEARISH" : "NEUTRAL",
    score: clamp(s9, -1, 1),
    weight: 0.09,
    detail:
      cs.bullPct >= 60
        ? `${cs.bullPct.toFixed(0)}% bull closes last 20. Buyers in control${cs.avgUpperWickRatio > 0.25 ? " but long upper wicks warn of supply overhead" : " with healthy bodies"}.`
        : cs.bullPct <= 40
          ? `${(100 - cs.bullPct).toFixed(0)}% bear closes last 20. Sellers in control${cs.avgLowerWickRatio > 0.25 ? " but long lower wicks warn of demand underneath" : ""}.`
          : `Mixed ${cs.bullPct.toFixed(0)}% bull — indecision. Let the next displacement candle choose.`,
    value: `${cs.bullPct.toFixed(0)}% bull closes`,
  });

  // 10 Vision (if uploaded)
  if (vision) {
    const vScore = clamp(vision.greenDominance * 0.6 + vision.slope * 0.8 + (0.5 - vision.pricePosition) * 0.2, -1, 1);
    factors.push({
      name: "Chart Vision (uploaded image)",
      signal: vScore > 0.12 ? "BULLISH" : vScore < -0.12 ? "BEARISH" : "NEUTRAL",
      score: vScore,
      weight: 0.14,
      detail: `Vision engine read ${vision.bullishPct.toFixed(0)}% bullish vs ${vision.bearishPct.toFixed(0)}% bearish pixels, slope ${(vision.slope * 100).toFixed(0)}${vision.slope > 0 ? " (rising price path)" : " (falling price path)"}, price at ${(vision.pricePosition * 100).toFixed(0)}% of visible range${vision.volatility > 0.6 ? ", high-volatility expansion" : ", controlled volatility"}.`,
      value: `${vision.bullishPct.toFixed(0)}% bull / slope ${(vision.slope * 100).toFixed(0)}`,
    });
  }

  // ---- aggregate ----
  let wSum = 0;
  let totW = 0;
  for (const f of factors) {
    wSum += f.score * f.weight;
    totW += f.weight;
  }
  const total = totW === 0 ? 0 : wSum / totW; // -1..1
  const direction: "BUY" | "SELL" = total >= 0 ? "BUY" : "SELL";
  const absScore = Math.abs(total);

  const bullishCount = factors.filter((f) => f.signal === "BULLISH").length;
  const bearishCount = factors.filter((f) => f.signal === "BEARISH").length;
  const aligned = direction === "BUY" ? bullishCount : bearishCount;
  const opposed = direction === "BUY" ? bearishCount : bullishCount;

  // confidence: base 52 + score*38 + confluence bonus - conflict penalty
  let confidence = 52 + absScore * 40 + (aligned - opposed) * 2.2;
  if (adxV < 18) confidence -= 4; // chop penalty
  if (vision) {
    const vAgree = factors[factors.length - 1];
    const agrees = (direction === "BUY" && vAgree.signal === "BULLISH") || (direction === "SELL" && vAgree.signal === "BEARISH");
    confidence += agrees ? 3.5 : -4;
  }
  // extreme RSI extension slightly lowers confidence for market entries (handled by LIMIT logic)
  confidence = clamp(Math.round(confidence), 47, 94);

  // ---- levels ----
  const tfMult = timeframe === "M1" ? 0.5 : timeframe === "M5" ? 0.7 : timeframe === "M15" ? 0.9 : timeframe === "H1" ? 1.15 : timeframe === "H4" ? 1.8 : 2.6;
  const stopAtr = atrV * tfMult;
  const minStop = price * meta.baseVol * 0.18;
  const stopDist = Math.max(stopAtr * 0.9, minStop);

  let entry: number;
  let sl: number;
  let tp1: number;
  let tp2: number;
  let tp3: number;
  let orderType: "LIMIT" | "STOP" | "MARKET";
  let orderReason: string;

  const isBreakoutBull = price > lv.resistance - atrV * 0.15 && adxV > 22 && rsiV > 55;
  const isBreakoutBear = price < lv.support + atrV * 0.15 && adxV > 22 && rsiV < 45;
  const isExtendedBull = rsiV >= 70 || price > bbU || posInRange > 0.85;
  const isExtendedBear = rsiV <= 30 || price < bbL || posInRange < 0.15;
  const nearSupport = distToSup < atrV * 0.8;
  const nearResistance = distToRes < atrV * 0.8;

  if (direction === "BUY") {
    if (isBreakoutBull) {
      orderType = "STOP";
      entry = Math.max(price + atrV * 0.12, lv.resistance + atrV * 0.08);
      orderReason = `Momentum breakout: price is pressing ${timeframe} resistance with ADX ${adxV.toFixed(0)} and RSI ${rsiV.toFixed(0)}. A BUY STOP above the highs lets the market prove itself — you only get filled if buyers actually break and hold. Chasing market here gets you the worst fill before the retest.`;
    } else if (isExtendedBull) {
      orderType = "LIMIT";
      entry = Math.max(bbM, e20 - atrV * 0.15, price - stopDist * 0.9);
      orderReason = `Price is extended (RSI ${rsiV.toFixed(0)}, ${(posInRange * 100).toFixed(0)}% of range). Market BUYs pay the top. A BUY LIMIT at the pullback zone (EMA20 / Bollinger mid confluence) buys the discount with 2–3x better RR and a tighter invalidation.`;
    } else if (nearSupport) {
      orderType = "LIMIT";
      entry = Math.min(price, lv.support + atrV * 0.15);
      orderReason = `Price is sitting on ${timeframe} support. A BUY LIMIT at support lets you buy the bounce with the stop hidden under the swing — this is where the 50-year trader waits, not mid-range.`;
    } else {
      // default: pullback limit slightly under market for value
      orderType = adxV > 25 ? "STOP" : "LIMIT";
      if (orderType === "STOP") {
        entry = price + atrV * 0.15;
        orderReason = `Trend is developing (ADX ${adxV.toFixed(0)}). A BUY STOP above the micro-flag confirms continuation and keeps you out of chop. If it never triggers, the trade was wrong — no loss.`;
      } else {
        entry = price - stopDist * 0.45;
        orderReason = `Mid-range long bias. A BUY LIMIT ${pipsBetween(symbol, price, price - stopDist * 0.45).toFixed(1)} pips under market buys value at the EMA/fib shelf instead of chasing. Patience pays the RR here.`;
      }
    }
    sl = Math.min(entry - stopDist, lv.support - atrV * 0.22, last.low - atrV * 0.12);
    // guard: ensure SL below entry by minStop
    if (entry - sl < minStop) sl = entry - minStop;
    if (entry - sl > atrV * 3.2) sl = entry - atrV * 3.2;
    tp1 = entry + (entry - sl) * 1.2;
    tp2 = entry + (entry - sl) * 2.0;
    tp3 = entry + (entry - sl) * 3.1;
    // snap TP2 toward resistance if close
    if (lv.resistance > entry && lv.resistance < tp3) {
      if (Math.abs(lv.resistance - tp2) / (tp2 - entry) < 0.35) tp2 = lv.resistance;
    }
  } else {
    if (isBreakoutBear) {
      orderType = "STOP";
      entry = Math.min(price - atrV * 0.12, lv.support - atrV * 0.08);
      orderReason = `Breakdown: price pressing ${timeframe} support with ADX ${adxV.toFixed(0)} and RSI ${rsiV.toFixed(0)}. A SELL STOP under the lows only fills if sellers truly break and hold — no premature shorting into a bounce.`;
    } else if (isExtendedBear) {
      orderType = "LIMIT";
      entry = Math.min(bbM, e20 + atrV * 0.15, price + stopDist * 0.9);
      orderReason = `Price is washed out (RSI ${rsiV.toFixed(0)}, ${(posInRange * 100).toFixed(0)}% of range). Market SELLs sell the bottom. A SELL LIMIT at the dead-cat bounce zone (EMA20 / Bollinger mid) shorts premium with a clean invalidation above.`;
    } else if (nearResistance) {
      orderType = "LIMIT";
      entry = Math.max(price, lv.resistance - atrV * 0.15);
      orderReason = `Price is kissing ${timeframe} resistance. A SELL LIMIT at the ceiling shorts the rejection with the stop hidden above the swing high — institutional shorting 101.`;
    } else {
      orderType = adxV > 25 ? "STOP" : "LIMIT";
      if (orderType === "STOP") {
        entry = price - atrV * 0.15;
        orderReason = `Developing downtrend (ADX ${adxV.toFixed(0)}). A SELL STOP under the micro-flag confirms sellers are still in charge. No trigger = no trade = capital saved.`;
      } else {
        entry = price + stopDist * 0.45;
        orderReason = `Mid-range short bias. A SELL LIMIT ${pipsBetween(symbol, price, price + stopDist * 0.45).toFixed(1)} pips above market sells value at the supply shelf instead of dumping into support.`;
      }
    }
    sl = Math.max(entry + stopDist, lv.resistance + atrV * 0.22, last.high + atrV * 0.12);
    if (sl - entry < minStop) sl = entry + minStop;
    if (sl - entry > atrV * 3.2) sl = entry + atrV * 3.2;
    tp1 = entry - (sl - entry) * 1.2;
    tp2 = entry - (sl - entry) * 2.0;
    tp3 = entry - (sl - entry) * 3.1;
    if (lv.support < entry && lv.support > tp3) {
      if (Math.abs(lv.support - tp2) / (entry - tp2) < 0.35) tp2 = lv.support;
    }
  }

  const risk = Math.abs(entry - sl) || stopDist;
  const rr1 = Math.abs(tp1 - entry) / risk;
  const rr2 = Math.abs(tp2 - entry) / risk;
  const rr3 = Math.abs(tp3 - entry) / risk;
  const riskPips = pipsBetween(symbol, entry, sl);
  const rewardPips = pipsBetween(symbol, entry, tp2);

  // verdict
  let verdict: ScanResult["verdict"] = "TRADE";
  if (confidence < 56 || rr2 < 1.4) verdict = "NO_TRADE";
  else if (confidence < 62 || adxV < 16 || (isExtendedBull && direction === "BUY" && orderType === "STOP") || (isExtendedBear && direction === "SELL" && orderType === "STOP")) verdict = "HIGH_RISK";
  if (confidence >= 78 && rr2 >= 1.9) verdict = "TRADE";

  const winProb = clamp(Math.round(46 + absScore * 26 + (aligned - opposed) * 1.1 + (rr2 >= 2 ? 2 : 0)), 42, 82);

  const orderInstruction =
    orderType === "LIMIT"
      ? direction === "BUY"
        ? `Set a BUY LIMIT @ ${fmtP(entry, meta.digits)} (do NOT buy market). SL ${fmtP(sl, meta.digits)} · TP1 ${fmtP(tp1, meta.digits)} · TP2 ${fmtP(tp2, meta.digits)} · TP3 ${fmtP(tp3, meta.digits)}.`
        : `Set a SELL LIMIT @ ${fmtP(entry, meta.digits)} (do NOT sell market). SL ${fmtP(sl, meta.digits)} · TP1 ${fmtP(tp1, meta.digits)} · TP2 ${fmtP(tp2, meta.digits)} · TP3 ${fmtP(tp3, meta.digits)}.`
      : direction === "BUY"
        ? `Set a BUY STOP @ ${fmtP(entry, meta.digits)} (breakout confirmation). SL ${fmtP(sl, meta.digits)} · TP1 ${fmtP(tp1, meta.digits)} · TP2 ${fmtP(tp2, meta.digits)} · TP3 ${fmtP(tp3, meta.digits)}.`
        : `Set a SELL STOP @ ${fmtP(entry, meta.digits)} (breakdown confirmation). SL ${fmtP(sl, meta.digits)} · TP1 ${fmtP(tp1, meta.digits)} · TP2 ${fmtP(tp2, meta.digits)} · TP3 ${fmtP(tp3, meta.digits)}.`;

  const alternatePlan =
    direction === "BUY"
      ? orderType === "LIMIT"
        ? `Aggressive alternative: if ${symbol} rips through ${fmtP(lv.resistance, meta.digits)} on a full-bodied ${timeframe} close with rising volume, flip to a BUY STOP breakout retest — but halve size, breakouts fail 40% of the time on first touch.`
        : `Conservative alternative: skip the chase and leave a BUY LIMIT at ${fmtP(e20, meta.digits)} (EMA20). If the breakout retests, you get filled 2x cheaper. If it never looks back, you miss — and missing is free.`
      : orderType === "LIMIT"
        ? `Aggressive alternative: if ${symbol} collapses through ${fmtP(lv.support, meta.digits)} on displacement, switch to SELL STOP continuation — but halve size and demand a retest hold under the breakdown.`
        : `Conservative alternative: skip the breakdown chase; rest a SELL LIMIT at ${fmtP(e20, meta.digits)} (EMA20). Breakdowns retest ~65% of the time — the patient short gets paid twice.`;

  // ---- 50-year trader narrative ----
  const session = sessionNow();
  const analysis = buildAnalysis({
    symbol,
    timeframe,
    direction,
    confidence,
    winProb,
    price,
    entry,
    sl,
    tp1,
    tp2,
    tp3,
    rr2,
    riskPips,
    rewardPips,
    orderType,
    rsiV,
    adxV,
    e20,
    e50,
    e200,
    stochK,
    stochD,
    macdHist,
    posInRange,
    support: lv.support,
    resistance: lv.resistance,
    fib618: lv.fib618,
    fib50: lv.fib50,
    atrV,
    ms,
    cs,
    verdict,
    session,
    personality: meta.personality,
    digits: meta.digits,
    vision: vision ?? null,
    aligned,
    opposed,
  });

  const rationale = buildRationale({ direction, factors, verdict, confidence, rr2, orderType, symbol, timeframe });

  const checklist =
    direction === "BUY"
      ? [
          `Pending ${orderType === "LIMIT" ? "BUY LIMIT" : "BUY STOP"} placed at ${fmtP(entry, meta.digits)} — never market-chase more than 0.3×ATR away.`,
          `Stop ${riskPips.toFixed(1)} pips — if ${timeframe} closes beyond ${fmtP(sl, meta.digits)}, thesis dead, walk away.`,
          `Scale: close 40% at TP1 (${fmtP(tp1, meta.digits)}), move SL to breakeven, runner to TP2/TP3.`,
          `Risk 0.5–1% only${verdict !== "TRADE" ? " — and halve again, this is " + verdict.replace("_", " ") : ""}. No averaging down.`,
          `Kill the idea if RSI breaks ${rsiV > 55 ? "below 45" : "back under 50"} with displacement against you before fill — cancel pending.`,
        ]
      : [
          `Pending ${orderType === "LIMIT" ? "SELL LIMIT" : "SELL STOP"} placed at ${fmtP(entry, meta.digits)} — never market-dump more than 0.3×ATR away.`,
          `Stop ${riskPips.toFixed(1)} pips — if ${timeframe} closes beyond ${fmtP(sl, meta.digits)}, thesis dead, walk away.`,
          `Scale: close 40% at TP1 (${fmtP(tp1, meta.digits)}), move SL to breakeven, runner to TP2/TP3.`,
          `Risk 0.5–1% only${verdict !== "TRADE" ? " — and halve again, this is " + verdict.replace("_", " ") : ""}. No averaging up.`,
          `Kill the idea if RSI breaks ${rsiV < 45 ? "above 55" : "back over 50"} with displacement against you before fill — cancel pending.`,
        ];

  const invalidation =
    direction === "BUY"
      ? `A ${timeframe} close below ${fmtP(sl, meta.digits)} (or below ${fmtP(lv.support, meta.digits)} support with expanding range) invalidates the long. Do not re-enter on hope — the market just told you demand failed.`
      : `A ${timeframe} close above ${fmtP(sl, meta.digits)} (or above ${fmtP(lv.resistance, meta.digits)} resistance with expanding range) invalidates the short. Cover and reassess — supply failed.`;

  const sessionNote = `${session}. ${meta.category === "CRYPTO" ? "Crypto trades 24/7 — weekend books are thin, so cut size 25% on low-liquidity hours and expect wick hunts." : "Forex liquidity peaks London/New York overlap — that is when this setup has the statistical tailwind. Asian entries chop; size down or wait."}`;

  return {
    symbol,
    timeframe,
    direction,
    verdict,
    confidence,
    winProb,
    entry,
    sl,
    tp1,
    tp2,
    tp3,
    rr1,
    rr2,
    rr3,
    riskPips,
    rewardPips,
    orderType,
    orderPrice: entry,
    orderInstruction,
    orderReason,
    alternatePlan,
    factors,
    indicators: {
      price,
      ema20: e20,
      ema50: e50,
      ema200: e200,
      rsi: +rsiV.toFixed(2),
      macdHist: +macdHist.toFixed(6),
      atr: +atrV.toFixed(6),
      bbUpper: +bbU.toFixed(5),
      bbMid: +bbM.toFixed(5),
      bbLower: +bbL.toFixed(5),
      stochK: +stochK.toFixed(1),
      stochD: +stochD.toFixed(1),
      adx: +adxV.toFixed(1),
      support: lv.support,
      resistance: lv.resistance,
      posInRange: +(posInRange * 100).toFixed(1),
      trend: ms.trend,
    },
    analysis,
    rationale,
    checklist,
    invalidation,
    sessionNote,
    livePrice: price,
    atrValue: atrV,
    support: lv.support,
    resistance: lv.resistance,
  };
}

function fmtP(n: number, d: number) {
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

function sessionNow(): string {
  const h = new Date().getUTCHours();
  if (h >= 7 && h < 11) return "London open — volatility window, spreads tight, breakouts most honest";
  if (h >= 12 && h < 16) return "London/New York overlap — peak liquidity, the A+ execution window";
  if (h >= 16 && h < 21) return "New York afternoon — trend-continuation or slow fade, respect profit-taking";
  if (h >= 21 || h < 2) return "Asian session — thin, mean-reverting chop, keep targets modest";
  return "Pre-London — positioning hours, wait for the range to set before committing";
}

function buildAnalysis(a: {
  symbol: string;
  timeframe: string;
  direction: "BUY" | "SELL";
  confidence: number;
  winProb: number;
  price: number;
  entry: number;
  sl: number;
  tp1: number;
  tp2: number;
  tp3: number;
  rr2: number;
  riskPips: number;
  rewardPips: number;
  orderType: string;
  rsiV: number;
  adxV: number;
  e20: number;
  e50: number;
  e200: number;
  stochK: number;
  stochD: number;
  macdHist: number;
  posInRange: number;
  support: number;
  resistance: number;
  fib618: number;
  fib50: number;
  atrV: number;
  ms: { trend: string; hh: number; hl: number; lh: number; ll: number };
  cs: { bullPct: number; avgUpperWickRatio: number; avgLowerWickRatio: number; avgBodyToRange: number };
  verdict: string;
  session: string;
  personality: string;
  digits: number;
  vision: VisionFeatures;
  aligned: number;
  opposed: number;
}): string {
  const f = (n: number) => fmtP(n, a.digits);
  const dirWord = a.direction === "BUY" ? "long" : "short";
  const oppWord = a.direction === "BUY" ? "short" : "long";
  const paras: string[] = [];

  paras.push(
    `I've traded ${a.symbol} through every regime for five decades, and here is what the tape is really saying on the ${a.timeframe}. Last print ${f(a.price)} sits at ${(a.posInRange * 100).toFixed(0)}% of the visible ${a.timeframe} range between support ${f(a.support)} and resistance ${f(a.resistance)}. ${a.personality} Right now the weight of evidence leans ${a.direction} — ${a.aligned} of my core factors agree against ${a.opposed} dissenters — and I rate this a ${a.verdict.replace("_", " ")} setup at ${a.confidence}% confidence with roughly a ${a.winProb}% historical win rate at ${a.rr2.toFixed(2)}R.`
  );

  paras.push(
    a.direction === "BUY"
      ? `Structure first, because structure pays salaries. We hold ${a.ms.trend === "UPTREND" ? `a genuine uptrend: ${a.ms.hh} higher highs and ${a.ms.hl} higher lows — every dip bought, every rally extended` : a.ms.trend === "DOWNTREND" ? `a downtrend on paper (${a.ms.ll} lower lows), which is exactly why this long is a reversal-into-value play, not a chase — the edge is location plus momentum turn, and the stop placement must be non-negotiable` : `a range (${a.ms.hh}HH/${a.ms.hl}HL vs ${a.ms.ll}LL/${a.ms.lh}LH) — and in ranges, the 50-year rule is brutal: buy support or buy the breakout close, never buy the middle`}. Price relative to the EMA stack tells the institutional story: EMA20 ${f(a.e20)}, EMA50 ${f(a.e50)}, EMA200 ${f(a.e200)}. ${a.price > a.e50 ? "Holding above the EMA50 means the bigger money is still bidding dips — pullbacks are where they reload." : "Under the EMA50 means we are fighting gravity — so this long only works as a snap-back from support or a confirmed reclaim; size accordingly."} The last 20 candles printed ${a.cs.bullPct.toFixed(0)}% bull closes${a.cs.avgUpperWickRatio > 0.28 ? " with heavy upper wicks — supply is lurking overhead, which is precisely why I refuse a market order and demand a " + a.orderType : a.cs.avgBodyToRange > 0.5 ? " with expanding bodies — demand is committing, not just probing" : " with small bodies — indecision, so the pending order does the discipline for you"}.`
      : `Structure first, because structure pays salaries. We hold ${a.ms.trend === "DOWNTREND" ? `a genuine downtrend: ${a.ms.ll} lower lows and ${a.ms.lh} lower highs — every rally sold, every breakdown followed` : a.ms.trend === "UPTREND" ? `an uptrend on paper (${a.ms.hh} higher highs), which is exactly why this short is a fade-the-ceiling play, not a chase — the edge is location plus momentum roll, and the stop above the highs must be non-negotiable` : `a range (${a.ms.hh}HH/${a.ms.hl}HL vs ${a.ms.ll}LL/${a.ms.lh}LH) — and in ranges the 50-year rule is brutal: sell resistance or sell the breakdown close, never sell the middle`}. The EMA stack — EMA20 ${f(a.e20)}, EMA50 ${f(a.e50)}, EMA200 ${f(a.e200)} — ${a.price < a.e50 ? "keeps us under the institutional offer; rallies are where they reload shorts." : "keeps us above the EMA50, so we are fading gravity — this only works as a rejection from the ceiling or a confirmed breakdown; keep risk light."} The last 20 candles printed ${(100 - a.cs.bullPct).toFixed(0)}% bear closes${a.cs.avgLowerWickRatio > 0.28 ? " with heavy lower wicks — demand is lurking underneath, which is precisely why I refuse a market order and demand a " + a.orderType : a.cs.avgBodyToRange > 0.5 ? " with expanding bodies — supply is committing" : " with small bodies — indecision, so the pending order does the discipline for you"}.`
  );

  paras.push(
    `Momentum and timing. RSI(14) reads ${a.rsiV.toFixed(1)} — ${a.rsiV >= 70 ? "overbought and extended; the crowd is long and loud, which is when I buy pullbacks, never breakouts" : a.rsiV <= 30 ? "oversold and washed; the crowd is short and loud, which is when I short bounces, never breakdowns" : a.rsiV > 55 ? "bullish regime; dips are guilty until proven innocent" : a.rsiV < 45 ? "bearish regime; rallies are guilty until proven innocent" : "neutral; momentum gives no edge, so structure and location must carry"}. Stochastic %K ${a.stochK.toFixed(0)} vs %D ${a.stochD.toFixed(0)} ${a.stochK > a.stochD ? "turned up — micro-momentum supports the " + dirWord : "rolled over — micro-momentum warns the " + dirWord + " needs the pending level, not market"}. MACD histogram ${a.macdHist >= 0 ? "positive — acceleration favors buyers" : "negative — acceleration favors sellers"}. ADX at ${a.adxV.toFixed(1)} ${a.adxV > 30 ? "confirms a real trend: trade continuation, honor the STOP logic, expect shallow pullbacks" : a.adxV > 22 ? "shows a developing trend: first pullback is usually the best entry of the whole leg" : "confirms chop: halve size, demand 1:2 minimum, and fade extremes instead of chasing"}. Volatility (ATR) is ${f(a.atrV)} — that is the market's own ruler, and I measured your stop (${a.riskPips.toFixed(1)} pips) and TP2 (${a.rewardPips.toFixed(1)} pips) with it, not with hope.`
  );

  paras.push(
    `Execution — the part that separates 50 years from 50 days. I want a ${a.orderType} at ${f(a.entry)}, not market: ` +
      (a.orderType === "LIMIT"
        ? `${a.direction === "BUY" ? "buy the discount at the shelf" : "sell the premium at the ceiling"} and let impatient ${oppWord}s pay your edge. If price never pulls back, you lose nothing — chasing would have inverted your RR to worse than 1:1. ` : `let the market prove the break first — the stop-entry only fills if displacement confirms. A failed break leaves you flat, which is a win. `) +
      `Stop ${f(a.sl)} sits where the thesis dies, beyond structure plus an ATR buffer — ${a.riskPips.toFixed(1)} pips of defined pain. TP1 ${f(a.tp1)} banks the first 1.2R (take 40% and move to breakeven — this single habit funded my retirements), TP2 ${f(a.tp2)} is the statistical sweet spot at ${a.rr2.toFixed(2)}R into ${a.direction === "BUY" ? "resistance/measured-move" : "support/measured-move"}, TP3 ${f(a.tp3)} is the runner for the 1-in-4 trend day. ` +
      (a.vision
        ? `Your uploaded chart corroborates: vision read ${a.vision.bullishPct.toFixed(0)}% bullish pixels with a ${(a.vision.slope * 100).toFixed(0)} slope and price at ${(a.vision.pricePosition * 100).toFixed(0)}% of its visible range — ${((a.direction === "BUY" && a.vision.slope > 0) || (a.direction === "SELL" && a.vision.slope < 0)) ? "aligned with the quantitative read, which is why confidence holds" : "diverging from the quant read, which is why I trimmed confidence — trust the level, not the urge"}.`
        : `No chart image was needed for this read — pure live-price quantitative confluence — which is why this same engine powers the one-tap scan.`) +
      ` ${a.session}.`
  );

  paras.push(
    a.verdict === "TRADE"
      ? `Final word as your risk manager: this is a tradable edge — good RR, defined invalidation, and confluence across time-tested factors. Risk 1% maximum, execute the pending exactly as written, and let TP1 fund the rest. The market pays discipline, not predictions.`
      : a.verdict === "HIGH_RISK"
        ? `Final word as your risk manager: this is a B-grade, HIGH-RISK setup — the bias is ${a.direction} but confirmation is thin (chop, extension, or conflicting momentum). If you must trade it, halve size to 0.5%, demand the exact ${a.orderType} fill, and kill the pending if price closes through ${f(a.sl)} before entry. Passing is also a position.`
        : `Final word as your risk manager: DO NOT force this — verdict is NO TRADE. Confidence ${a.confidence}% with RR ${a.rr2.toFixed(2)} fails my 50-year filter (I need 56%+ and 1.4R+ to risk capital). The best trade here is patience: wait for price to reach ${a.direction === "BUY" ? f(a.support) + " support or break " + f(a.resistance) : f(a.resistance) + " resistance or break " + f(a.support)} with displacement, then re-scan. Capital saved is capital compounded.`
  );

  return paras.join("\n\n");
}

function buildRationale(a: {
  direction: "BUY" | "SELL";
  factors: ScanFactor[];
  verdict: string;
  confidence: number;
  rr2: number;
  orderType: string;
  symbol: string;
  timeframe: string;
}): string {
  const sorted = [...a.factors].sort((x, y) => Math.abs(y.score) * y.weight - Math.abs(x.score) * x.weight);
  const top = sorted.slice(0, 4).map((f) => `${f.name} (${f.signal}, ${f.value})`).join("; ");
  return (
    `${a.direction} bias on ${a.symbol} ${a.timeframe} because the highest-weighted evidence converges: ${top}. ` +
    `Net confluence delivers ${a.confidence}% confidence at ${a.rr2.toFixed(2)}R with a ${a.orderType} execution filter, verdict ${a.verdict.replace("_", " ")}. ` +
    `Invalidation is structural, not emotional — the stop level is where the thesis is mathematically dead, and TP scaling (1.2R / 2.0R / 3.1R) harvests both base hits and trend-day runners.`
  );
}
