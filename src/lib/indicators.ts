export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0] ?? 0;
  for (let i = 0; i < values.length; i++) {
    const v = i === 0 ? values[0] : values[i] * k + prev * (1 - k);
    out.push(v);
    prev = v;
  }
  return out;
}

export function sma(values: number[], period: number): number[] {
  const out: number[] = new Array(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function rsi(closes: number[], period = 14): number[] {
  const out: number[] = new Array(closes.length).fill(50);
  if (closes.length < period + 1) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = d > 0 ? d : 0;
    const l = d < 0 ? -d : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function macd(closes: number[], fast = 12, slow = 26, signal = 9) {
  const ef = ema(closes, fast);
  const es = ema(closes, slow);
  const line = closes.map((_, i) => ef[i] - es[i]);
  const sig = ema(line.slice(slow), signal);
  const sigFull = new Array(closes.length).fill(NaN);
  for (let i = 0; i < sig.length; i++) sigFull[slow + i] = sig[i];
  const hist = line.map((v, i) => (Number.isNaN(sigFull[i]) ? 0 : v - sigFull[i]));
  return { line, signal: sigFull, hist };
}

export function atr(candles: Candle[], period = 14): number[] {
  const out: number[] = new Array(candles.length).fill(0);
  if (candles.length === 0) return out;
  const trs: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i === 0) trs.push(c.high - c.low);
    else {
      const pc = candles[i - 1].close;
      trs.push(Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc)));
    }
  }
  let prev = trs.slice(0, period).reduce((a, b) => a + b, 0) / Math.min(period, trs.length);
  for (let i = 0; i < candles.length; i++) {
    if (i < period) {
      out[i] = prev;
    } else {
      prev = (prev * (period - 1) + trs[i]) / period;
      out[i] = prev;
    }
  }
  return out;
}

export function bollinger(closes: number[], period = 20, mult = 2) {
  const mid = sma(closes, period);
  const upper: number[] = new Array(closes.length).fill(NaN);
  const lower: number[] = new Array(closes.length).fill(NaN);
  for (let i = period - 1; i < closes.length; i++) {
    const slice = closes.slice(i - period + 1, i + 1);
    const m = mid[i];
    const variance = slice.reduce((a, v) => a + (v - m) * (v - m), 0) / period;
    const sd = Math.sqrt(variance);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { mid, upper, lower };
}

export function stochastic(candles: Candle[], kPeriod = 14, dPeriod = 3) {
  const k: number[] = new Array(candles.length).fill(50);
  for (let i = kPeriod - 1; i < candles.length; i++) {
    const slice = candles.slice(i - kPeriod + 1, i + 1);
    const hh = Math.max(...slice.map((c) => c.high));
    const ll = Math.min(...slice.map((c) => c.low));
    const range = hh - ll;
    k[i] = range === 0 ? 50 : ((candles[i].close - ll) / range) * 100;
  }
  const d = sma(k.map((v) => (Number.isNaN(v) ? 50 : v)), dPeriod);
  return { k, d };
}

export function adx(candles: Candle[], period = 14): number[] {
  const out = new Array(candles.length).fill(20);
  if (candles.length < period + 1) return out;
  let plusDM = 0;
  let minusDM = 0;
  let trSum = 0;
  const dxs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    const pDM = up > down && up > 0 ? up : 0;
    const mDM = down > up && down > 0 ? down : 0;
    const pc = candles[i - 1].close;
    const tr = Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - pc), Math.abs(candles[i].low - pc));
    if (i <= period) {
      plusDM += pDM;
      minusDM += mDM;
      trSum += tr;
      if (i === period) {
        const pDI = trSum === 0 ? 0 : (plusDM / trSum) * 100;
        const mDI = trSum === 0 ? 0 : (minusDM / trSum) * 100;
        const dx = pDI + mDI === 0 ? 0 : (Math.abs(pDI - mDI) / (pDI + mDI)) * 100;
        dxs.push(dx);
        out[i] = dx;
      }
    } else {
      const tr1 = Math.max(candles[i].high - candles[i].low, Math.abs(candles[i].high - candles[i - 1].close), Math.abs(candles[i].low - candles[i - 1].close));
      plusDM = plusDM - plusDM / period + pDM;
      minusDM = minusDM - minusDM / period + mDM;
      trSum = trSum - trSum / period + tr1;
      const pDI = trSum === 0 ? 0 : (plusDM / trSum) * 100;
      const mDI = trSum === 0 ? 0 : (minusDM / trSum) * 100;
      const dx = pDI + mDI === 0 ? 0 : (Math.abs(pDI - mDI) / (pDI + mDI)) * 100;
      dxs.push(dx);
      const start = Math.max(0, dxs.length - period);
      const slice = dxs.slice(start);
      out[i] = slice.reduce((a, b) => a + b, 0) / slice.length;
    }
  }
  return out;
}

export type SwingLevels = {
  support: number;
  resistance: number;
  recentHigh: number;
  recentLow: number;
  fib618: number;
  fib50: number;
  fib382: number;
};

export function swingLevels(candles: Candle[], lookback = 60): SwingLevels {
  const slice = candles.slice(-lookback);
  const recentHigh = Math.max(...slice.map((c) => c.high));
  const recentLow = Math.min(...slice.map((c) => c.low));
  const range = recentHigh - recentLow || 1;
  // fractal-ish: find swing highs/lows with window 3
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = 3; i < slice.length - 3; i++) {
    const h = slice[i].high;
    if (h >= slice[i - 1].high && h >= slice[i - 2].high && h >= slice[i - 3].high && h >= slice[i + 1].high && h >= slice[i + 2].high && h >= slice[i + 3].high) highs.push(h);
    const l = slice[i].low;
    if (l <= slice[i - 1].low && l <= slice[i - 2].low && l <= slice[i - 3].low && l <= slice[i + 1].low && l <= slice[i + 2].low && l <= slice[i + 3].low) lows.push(l);
  }
  const close = candles[candles.length - 1].close;
  const resCandidates = highs.filter((h) => h > close).sort((a, b) => a - b);
  const supCandidates = lows.filter((l) => l < close).sort((a, b) => b - a);
  const resistance = resCandidates[0] ?? recentHigh;
  const support = supCandidates[0] ?? recentLow;
  return {
    support,
    resistance,
    recentHigh,
    recentLow,
    fib618: recentHigh - range * 0.618,
    fib50: recentHigh - range * 0.5,
    fib382: recentHigh - range * 0.382,
  };
}

export function marketStructure(candles: Candle[], lookback = 40) {
  const slice = candles.slice(-lookback);
  const closes = slice.map((c) => c.close);
  let hh = 0;
  let hl = 0;
  let lh = 0;
  let ll = 0;
  for (let i = 5; i < closes.length - 5; i += 5) {
    const a = closes[i - 5];
    const b = closes[i];
    if (b > a) {
      if (b > Math.max(...closes.slice(0, i))) hh++;
      else hl++;
    } else {
      if (b < Math.min(...closes.slice(0, i))) ll++;
      else lh++;
    }
  }
  const bullPoints = hh * 2 + hl;
  const bearPoints = ll * 2 + lh;
  const bias = bullPoints - bearPoints;
  return {
    hh,
    hl,
    lh,
    ll,
    bias,
    trend: bias > 1 ? "UPTREND" : bias < -1 ? "DOWNTREND" : "RANGE" as string,
  };
}

export function candleStats(candles: Candle[], n = 20) {
  const slice = candles.slice(-n);
  let bull = 0;
  let bear = 0;
  let bodies = 0;
  let ranges = 0;
  let upperWicks = 0;
  let lowerWicks = 0;
  for (const c of slice) {
    const body = Math.abs(c.close - c.open);
    const range = c.high - c.low || 1e-9;
    bodies += body;
    ranges += range;
    upperWicks += c.high - Math.max(c.open, c.close);
    lowerWicks += Math.min(c.open, c.close) - c.low;
    if (c.close >= c.open) bull++;
    else bear++;
  }
  return {
    bullCount: bull,
    bearCount: bear,
    bullPct: (bull / slice.length) * 100,
    avgBodyToRange: bodies / (ranges || 1),
    avgUpperWickRatio: upperWicks / (ranges || 1),
    avgLowerWickRatio: lowerWicks / (ranges || 1),
  };
}
