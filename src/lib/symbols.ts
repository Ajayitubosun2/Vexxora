export type SymbolMeta = {
  symbol: string;
  label: string;
  category: "FOREX" | "METALS" | "INDICES" | "CRYPTO";
  digits: number;
  pipSize: number;
  stooq: string;
  binance?: string;
  baseVol: number; // daily ATR % approx
  personality: string;
};

export const SYMBOLS: SymbolMeta[] = [
  { symbol: "EURUSD", label: "Euro / US Dollar", category: "FOREX", digits: 5, pipSize: 0.0001, stooq: "eurusd", baseVol: 0.006, personality: "Slow, liquid, respects EMA stacks and London liquidity sweeps." },
  { symbol: "GBPUSD", label: "Pound / US Dollar", category: "FOREX", digits: 5, pipSize: 0.0001, stooq: "gbpusd", baseVol: 0.008, personality: "Cable — fast, stop-hunts both sides before the real move." },
  { symbol: "USDJPY", label: "US Dollar / Yen", category: "FOREX", digits: 3, pipSize: 0.01, stooq: "usdjpy", baseVol: 0.007, personality: "Trend-persistent, driven by yields. Breakouts stick." },
  { symbol: "USDCHF", label: "US Dollar / Franc", category: "FOREX", digits: 5, pipSize: 0.0001, stooq: "usdchf", baseVol: 0.006, personality: "Safe-haven mirror of EURUSD. Clean ranges." },
  { symbol: "AUDUSD", label: "Aussie / US Dollar", category: "FOREX", digits: 5, pipSize: 0.0001, stooq: "audusd", baseVol: 0.007, personality: "Risk-on proxy. Respects commodity flows and Asian range." },
  { symbol: "USDCAD", label: "US Dollar / CAD", category: "FOREX", digits: 5, pipSize: 0.0001, stooq: "usdcad", baseVol: 0.007, personality: "Oil-correlated, choppy in overlap. Needs confirmation." },
  { symbol: "NZDUSD", label: "Kiwi / US Dollar", category: "FOREX", digits: 5, pipSize: 0.0001, stooq: "nzdusd", baseVol: 0.007, personality: "Thin, spiky. Only A+ structures." },
  { symbol: "EURGBP", label: "Euro / Pound", category: "FOREX", digits: 5, pipSize: 0.0001, stooq: "eurgbp", baseVol: 0.005, personality: "Grindy cross. Mean-reverts hard." },
  { symbol: "EURJPY", label: "Euro / Yen", category: "FOREX", digits: 3, pipSize: 0.01, stooq: "eurjpy", baseVol: 0.009, personality: "Carry-trend beast. Big daily ranges." },
  { symbol: "GBPJPY", label: "Pound / Yen", category: "FOREX", digits: 3, pipSize: 0.01, stooq: "gbpjpy", baseVol: 0.011, personality: "The Dragon — widest forex ranges, violent wicks. Wide stops mandatory." },
  { symbol: "XAUUSD", label: "Gold / US Dollar", category: "METALS", digits: 2, pipSize: 0.1, stooq: "xauusd", baseVol: 0.014, personality: "Gold — liquidity magnet, hunts Asia highs/lows then trends in London/New York." },
  { symbol: "XAGUSD", label: "Silver / US Dollar", category: "METALS", digits: 3, pipSize: 0.01, stooq: "xagusd", baseVol: 0.02, personality: "Silver — gold on leverage, 1.5x the range." },
  { symbol: "US30", label: "Dow Jones 30", category: "INDICES", digits: 1, pipSize: 1, stooq: "^dji", baseVol: 0.012, personality: "Index — trends on risk sentiment, deep pullbacks." },
  { symbol: "NAS100", label: "Nasdaq 100", category: "INDICES", digits: 1, pipSize: 1, stooq: "^ndq", baseVol: 0.015, personality: "Tech index — momentum-driven, gaps matter." },
  { symbol: "SPX500", label: "S&P 500", category: "INDICES", digits: 1, pipSize: 0.1, stooq: "^spx", baseVol: 0.01, personality: "Benchmark index — slow grind, sharp selloffs." },
  { symbol: "BTCUSD", label: "Bitcoin / USD", category: "CRYPTO", digits: 1, pipSize: 1, stooq: "btcusd", binance: "BTCUSDT", baseVol: 0.035, personality: "Bitcoin — 24/7, weekend traps, funding-driven squeezes." },
  { symbol: "ETHUSD", label: "Ethereum / USD", category: "CRYPTO", digits: 2, pipSize: 0.1, stooq: "ethusd", binance: "ETHUSDT", baseVol: 0.04, personality: "Ethereum — higher beta than BTC, follows BTC lead." },
  { symbol: "SOLUSD", label: "Solana / USD", category: "CRYPTO", digits: 2, pipSize: 0.01, stooq: "solusd", binance: "SOLUSDT", baseVol: 0.055, personality: "Solana — extreme range, only trade breakouts with volume." },
];

export const TIMEFRAMES = [
  { value: "M1", label: "M1 · Scalp", minutes: 1, atrMult: 0.14, desc: "1-minute scalps, 5–15 pip targets" },
  { value: "M5", label: "M5 · Scalp", minutes: 5, atrMult: 0.22, desc: "5-min momentum bursts" },
  { value: "M15", label: "M15 · Intraday", minutes: 15, atrMult: 0.35, desc: "15-min intraday structure" },
  { value: "H1", label: "H1 · Intraday", minutes: 60, atrMult: 0.55, desc: "1-hour swing-intraday, most reliable" },
  { value: "H4", label: "H4 · Swing", minutes: 240, atrMult: 1.0, desc: "4-hour swing backbone" },
  { value: "D1", label: "D1 · Position", minutes: 1440, atrMult: 1.0, desc: "Daily institutional flow" },
] as const;

export type TimeframeValue = (typeof TIMEFRAMES)[number]["value"];

export function getSymbol(symbol: string): SymbolMeta {
  return SYMBOLS.find((s) => s.symbol === symbol) ?? SYMBOLS[0];
}

export function formatPrice(symbol: string, price: number): string {
  const meta = getSymbol(symbol);
  return price.toLocaleString("en-US", {
    minimumFractionDigits: meta.digits,
    maximumFractionDigits: meta.digits,
  });
}

export function pipsBetween(symbol: string, a: number, b: number): number {
  const meta = getSymbol(symbol);
  return Math.abs(a - b) / meta.pipSize;
}
