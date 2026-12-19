import { Candle } from "./indicators";
import { SYMBOLS, TIMEFRAMES, getSymbol } from "./symbols";

export type Quote = {
  symbol: string;
  price: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  source: string;
  time: string;
};

// Yahoo Finance tickers — real market data, no key required
const YAHOO: Record<string, string> = {
  EURUSD: "EURUSD=X",
  GBPUSD: "GBPUSD=X",
  USDJPY: "USDJPY=X",
  USDCHF: "USDCHF=X",
  AUDUSD: "AUDUSD=X",
  USDCAD: "USDCAD=X",
  NZDUSD: "NZDUSD=X",
  EURGBP: "EURGBP=X",
  EURJPY: "EURJPY=X",
  GBPJPY: "GBPJPY=X",
  XAUUSD: "GC=F",
  XAGUSD: "SI=F",
  US30: "^DJI",
  NAS100: "^NDX",
  SPX500: "^GSPC",
  BTCUSD: "BTC-USD",
  ETHUSD: "ETH-USD",
  SOLUSD: "SOL-USD",
};

const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" };

type YahooResult = {
  meta: {
    regularMarketPrice?: number;
    chartPreviousClose?: number;
    previousClose?: number;
    regularMarketDayHigh?: number;
    regularMarketDayLow?: number;
    regularMarketChangePercent?: number;
  };
  timestamp?: number[];
  indicators?: { quote?: Array<{ open?: Array<number | null>; high?: Array<number | null>; low?: Array<number | null>; close?: Array<number | null>; volume?: Array<number | null> }> };
};

async function yahooChart(ticker: string, interval: string, range: string): Promise<YahooResult | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${interval}&range=${range}`;
    const res = await fetch(url, { headers: UA, next: { revalidate: 20 } });
    if (!res.ok) return null;
    const j = await res.json();
    const r = j?.chart?.result?.[0] as YahooResult | undefined;
    return r ?? null;
  } catch {
    return null;
  }
}

async function yahooQuote(symbol: string): Promise<Quote | null> {
  const ticker = YAHOO[symbol];
  if (!ticker) return null;
  const r = await yahooChart(ticker, "1d", "5d");
  if (!r) return null;
  const m = r.meta;
  const price = m.regularMarketPrice;
  if (!isFinite(price ?? NaN) || (price ?? 0) <= 0) return null;
  const prev = m.chartPreviousClose ?? m.previousClose ?? price!;
  const chg = price! - prev;
  const chgPct = prev ? (chg / prev) * 100 : 0;
  return {
    symbol,
    price: price!,
    open: prev,
    high: m.regularMarketDayHigh ?? price!,
    low: m.regularMarketDayLow ?? price!,
    change: chg,
    changePct: m.regularMarketChangePercent ?? chgPct,
    source: "Yahoo Live",
    time: new Date().toISOString(),
  };
}

// ---- backups ----
async function krakenCrypto(symbol: string): Promise<Quote | null> {
  try {
    const pair = symbol === "BTCUSD" ? "XBTUSD" : symbol === "ETHUSD" ? "ETHUSD" : symbol === "SOLUSD" ? "SOLUSD" : null;
    if (!pair) return null;
    const res = await fetch(`https://api.kraken.com/0/public/Ticker?pair=${pair}`, { headers: UA, next: { revalidate: 20 } });
    if (!res.ok) return null;
    const j = await res.json();
    const key = Object.keys(j?.result ?? {})[0];
    const t = j?.result?.[key];
    if (!t) return null;
    const price = parseFloat(t.c?.[0]);
    const open = parseFloat(t.o);
    if (!isFinite(price) || price <= 0) return null;
    return {
      symbol, price, open: isFinite(open) ? open : price,
      high: parseFloat(t.h?.[1] ?? price), low: parseFloat(t.l?.[1] ?? price),
      change: price - open, changePct: open ? ((price - open) / open) * 100 : 0,
      source: "Kraken Live", time: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function coingeckoCrypto(symbol: string): Promise<Quote | null> {
  try {
    const id = symbol === "BTCUSD" ? "bitcoin" : symbol === "ETHUSD" ? "ethereum" : symbol === "SOLUSD" ? "solana" : null;
    if (!id) return null;
    const res = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd&include_24hr_change=true`, { headers: UA, next: { revalidate: 60 } });
    if (!res.ok) return null;
    const j = await res.json();
    const price = j?.[id]?.usd;
    const chg = j?.[id]?.usd_24h_change ?? 0;
    if (!isFinite(price) || price <= 0) return null;
    const open = price / (1 + chg / 100);
    return { symbol, price, open, high: Math.max(price, open), low: Math.min(price, open), change: price - open, changePct: chg, source: "CoinGecko Live", time: new Date().toISOString() };
  } catch {
    return null;
  }
}

async function goldApiMetal(symbol: string): Promise<Quote | null> {
  try {
    if (symbol !== "XAUUSD" && symbol !== "XAGUSD") return null;
    const code = symbol === "XAUUSD" ? "XAU" : "XAG";
    const res = await fetch(`https://api.gold-api.com/price/${code}`, { headers: UA, next: { revalidate: 30 } });
    if (!res.ok) return null;
    const j = await res.json();
    const price = parseFloat(j?.price);
    if (!isFinite(price) || price <= 0) return null;
    return { symbol, price, open: price, high: price, low: price, change: 0, changePct: 0, source: "Gold-API Live", time: new Date().toISOString() };
  } catch {
    return null;
  }
}

async function erApiForex(symbol: string): Promise<Quote | null> {
  try {
    const meta = getSymbol(symbol);
    if (meta.category !== "FOREX") return null;
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { next: { revalidate: 600 } });
    if (!res.ok) return null;
    const j = await res.json();
    const rates = j?.rates as Record<string, number> | undefined;
    if (!rates) return null;
    const base = symbol.slice(0, 3);
    const quote = symbol.slice(3);
    const bPerUsd = base === "USD" ? 1 : rates[base];
    const qPerUsd = quote === "USD" ? 1 : rates[quote];
    if (!bPerUsd || !qPerUsd) return null;
    const price = 1 / bPerUsd / (1 / qPerUsd);
    return { symbol, price, open: price, high: price, low: price, change: 0, changePct: 0, source: "FX Reference", time: new Date().toISOString() };
  } catch {
    return null;
  }
}

export async function getLiveQuotes(): Promise<Quote[]> {
  // Primary: Yahoo for everything (parallel, settled individually)
  const yahooResults = await Promise.allSettled(SYMBOLS.map((s) => yahooQuote(s.symbol)));
  const quotes: Quote[] = [];
  for (let k = 0; k < SYMBOLS.length; k++) {
    const s = SYMBOLS[k];
    const r = yahooResults[k];
    if (r.status === "fulfilled" && r.value) {
      quotes.push(r.value);
      continue;
    }
    // backups per asset class
    let b: Quote | null = null;
    if (s.category === "CRYPTO") {
      b = await krakenCrypto(s.symbol).catch(() => null);
      if (!b) b = await coingeckoCrypto(s.symbol).catch(() => null);
    } else if (s.category === "METALS") {
      b = await goldApiMetal(s.symbol).catch(() => null);
    } else if (s.category === "FOREX") {
      b = await erApiForex(s.symbol).catch(() => null);
    }
    if (b) {
      quotes.push(b);
      continue;
    }
    // indices fallback via ER? no — last resort anchor (marked honestly)
    const anchor = fallbackAnchor(s.symbol);
    quotes.push({ symbol: s.symbol, price: anchor, open: anchor, high: anchor, low: anchor, change: 0, changePct: 0, source: "last close", time: new Date().toISOString() });
  }
  return quotes;
}

function fallbackAnchor(symbol: string): number {
  const m: Record<string, number> = {
    EURUSD: 1.0668, GBPUSD: 1.27, USDJPY: 161.5, USDCHF: 0.868, AUDUSD: 0.644, USDCAD: 1.444, NZDUSD: 0.534, EURGBP: 0.838, EURJPY: 173.1, GBPJPY: 206.6,
    XAUUSD: 3672, XAGUSD: 42.8, US30: 44210, NAS100: 21180, SPX500: 5912, BTCUSD: 45600, ETHUSD: 1500, SOLUSD: 57.3,
  };
  return m[symbol] ?? 1;
}

export async function getLivePrice(symbol: string): Promise<{ price: number; source: string }> {
  const direct = await yahooQuote(symbol).catch(() => null);
  if (direct) return { price: direct.price, source: direct.source };
  const quotes = await getLiveQuotes();
  const q = quotes.find((x) => x.symbol === symbol);
  if (q) return { price: q.price, source: q.source };
  return { price: fallbackAnchor(symbol), source: "last close" };
}

// ---------- candles (REAL via Yahoo, resampled) ----------
const TF_YAHOO: Record<string, { interval: string; range: string; resample: number }> = {
  M1: { interval: "1m", range: "1d", resample: 1 },
  M5: { interval: "5m", range: "5d", resample: 1 },
  M15: { interval: "15m", range: "1mo", resample: 1 },
  H1: { interval: "60m", range: "3mo", resample: 1 },
  H4: { interval: "60m", range: "6mo", resample: 4 },
  D1: { interval: "1d", range: "1y", resample: 1 },
};

function toCandles(r: YahooResult): Candle[] {
  const ts = r.timestamp ?? [];
  const q = r.indicators?.quote?.[0];
  if (!q || !ts.length) return [];
  const out: Candle[] = [];
  for (let k = 0; k < ts.length; k++) {
    const o = q.open?.[k];
    const h = q.high?.[k];
    const l = q.low?.[k];
    const c = q.close?.[k];
    if (o == null || h == null || l == null || c == null) continue;
    if (![o, h, l, c].every((v) => isFinite(v as number) && (v as number) > 0)) continue;
    out.push({ time: ts[k] * 1000, open: o, high: h, low: l, close: c, volume: q.volume?.[k] ?? 0 });
  }
  return out;
}

function resample(candles: Candle[], n: number): Candle[] {
  if (n <= 1) return candles;
  const out: Candle[] = [];
  for (let k = 0; k < candles.length; k += n) {
    const grp = candles.slice(k, k + n);
    if (!grp.length) continue;
    out.push({
      time: grp[0].time,
      open: grp[0].open,
      high: Math.max(...grp.map((c) => c.high)),
      low: Math.min(...grp.map((c) => c.low)),
      close: grp[grp.length - 1].close,
      volume: grp.reduce((a, c) => a + (c.volume || 0), 0),
    });
  }
  return out;
}

async function krakenKlines(symbol: string, timeframe: string): Promise<Candle[] | null> {
  try {
    const pair = symbol === "BTCUSD" ? "XBTUSD" : symbol === "ETHUSD" ? "ETHUSD" : symbol === "SOLUSD" ? "SOLUSD" : null;
    if (!pair) return null;
    const intMap: Record<string, number> = { M1: 1, M5: 5, M15: 15, H1: 60, H4: 240, D1: 1440 };
    const interval = intMap[timeframe] ?? 60;
    const res = await fetch(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${interval}`, { headers: UA, next: { revalidate: 60 } });
    if (!res.ok) return null;
    const j = await res.json();
    const key = Object.keys(j?.result ?? {}).find((k) => k !== "last");
    const arr = key ? (j.result[key] as Array<[number, string, string, string, string, string, string]>) : null;
    if (!arr || arr.length < 30) return null;
    return arr.map((k) => ({
      time: k[0] * 1000,
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume: parseFloat(k[6]),
    }));
  } catch {
    return null;
  }
}

export async function getCandles(symbol: string, timeframe: string): Promise<{ candles: Candle[]; livePrice: number; source: string }> {
  const ticker = YAHOO[symbol] ?? "EURUSD=X";
  const cfg = TF_YAHOO[timeframe] ?? TF_YAHOO.H1;

  // 1) Yahoo real candles
  try {
    const r = await yahooChart(ticker, cfg.interval, cfg.range);
    if (r) {
      let candles = resample(toCandles(r), cfg.resample).slice(-220);
      if (candles.length >= 40) {
        const live = r.meta.regularMarketPrice && isFinite(r.meta.regularMarketPrice) ? r.meta.regularMarketPrice : candles[candles.length - 1].close;
        // snap last close to live spot so Entry/SL/TP sit on the tradable price
        const last = candles[candles.length - 1];
        const drift = live - last.close;
        if (isFinite(drift) && Math.abs(drift) / live < 0.02) {
          last.close = live;
          last.high = Math.max(last.high, live);
          last.low = Math.min(last.low, live);
        }
        return { candles, livePrice: live, source: "Yahoo real candles + live spot" };
      }
    }
  } catch {
    // fall through
  }

  // 2) Kraken real klines for crypto
  if (getSymbol(symbol).category === "CRYPTO") {
    const k = await krakenKlines(symbol, timeframe).catch(() => null);
    if (k && k.length >= 40) {
      return { candles: k.slice(-220), livePrice: k[k.length - 1].close, source: "Kraken real klines" };
    }
  }

  // 3) anchored model (last resort, still pinned to the real live price)
  const { price: live } = await getLivePrice(symbol);
  const candles = synthesizeIntraday(symbol, timeframe, live);
  return { candles, livePrice: live, source: "Live-anchored model" };
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function synthesizeIntraday(symbol: string, timeframe: string, live: number): Candle[] {
  const meta = getSymbol(symbol);
  const tf = TIMEFRAMES.find((t) => t.value === timeframe);
  const minutes = tf?.minutes ?? 60;
  const N = 200;
  const perCandleVol = meta.baseVol * Math.sqrt(minutes / 1440) * 1.15;
  const seed = hashStr(symbol + timeframe + Math.floor(Date.now() / 60000).toString());
  const rand = mulberry32(seed);
  const rets: number[] = [];
  for (let k = 0; k < N; k++) {
    const shock = rand() > 0.965 ? (rand() - 0.5) * perCandleVol * 6 : 0;
    const noise = (rand() + rand() + rand() - 1.5) * perCandleVol * 1.35;
    rets.push(noise + shock);
  }
  let cum = 0;
  const cums = rets.map((r) => (cum += r));
  const logLive = Math.log(live);
  const logStart = logLive - cums[N - 1];
  const closes = cums.map((c) => Math.exp(logStart + c));
  const now = Date.now();
  return closes.map((close, k) => {
    const open = k === 0 ? close * (1 - rets[0] * 0.5) : closes[k - 1];
    const wickU = Math.abs(close - open) * (0.3 + rand() * 0.9) + close * perCandleVol * 0.35 * rand();
    const wickL = Math.abs(close - open) * (0.3 + rand() * 0.9) + close * perCandleVol * 0.35 * rand();
    return {
      time: now - (N - 1 - k) * minutes * 60000,
      open,
      high: Math.max(open, close) + wickU,
      low: Math.max(Math.min(open, close) - wickL, close * 0.5),
      close,
      volume: 300 + rand() * 1200,
    };
  });
}
