"use client";

import { useEffect, useState } from "react";
import { getSymbol } from "@/lib/symbols";

type Quote = {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  source: string;
};

export default function TickerTape() {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string>("");
  const [live, setLive] = useState(false);

  async function load() {
    try {
      const r = await fetch("/api/prices", { cache: "no-store" });
      if (!r.ok) throw new Error("feed");
      const j = await r.json();
      setQuotes(j.quotes ?? []);
      setUpdatedAt(new Date().toLocaleTimeString());
      setLive(true);
    } catch {
      setLive(false);
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 25000);
    return () => clearInterval(t);
  }, []);

  const items = quotes.length ? [...quotes, ...quotes] : [];

  return (
    <div className="relative overflow-hidden border-b border-powder-400/20 bg-[#060c15]">
      <div className="flex items-center gap-3 border-b border-white/5 px-3 py-1 text-[10px] tracking-[0.18em] text-powder-200/70">
        <span className="flex items-center gap-1.5">
          <span className={`inline-block h-1.5 w-1.5 rounded-full ${live ? "bg-emerald-400 animate-pulse" : "bg-red-400"}`} />
          {live ? "LIVE MARKET FEED" : "CONNECTING FEED…"}
        </span>
        <span className="hidden sm:inline text-white/30">YAHOO · KRAKEN · GOLD-API · REAL SPOT — NO DEMO PRICES</span>
        <span className="ml-auto text-white/30">UPDATED {updatedAt || "—"}</span>
      </div>
      <div className="ticker-track flex w-max items-stretch gap-2 px-2 py-2">
        {items.map((q, idx) => {
          const meta = getSymbol(q.symbol);
          const up = q.changePct >= 0;
          return (
            <div
              key={`${q.symbol}-${idx}`}
              className="flex min-w-[168px] items-center justify-between gap-3 rounded-lg border border-white/8 bg-white/[0.03] px-3 py-1.5"
            >
              <div>
                <div className="text-[10px] font-bold tracking-widest text-powder-100/90">{q.symbol}</div>
                <div className="text-[11px] tabular-nums text-white/90">
                  {q.price.toLocaleString("en-US", { minimumFractionDigits: meta.digits, maximumFractionDigits: meta.digits })}
                </div>
              </div>
              <div className={`text-right text-[11px] font-semibold tabular-nums ${up ? "text-emerald-400" : "text-rose-400"}`}>
                <div>{up ? "▲" : "▼"} {Math.abs(q.changePct).toFixed(2)}%</div>
                <div className="text-[9px] font-normal text-white/35">{up ? "+" : ""}{q.change.toFixed(meta.digits > 3 ? 4 : 2)}</div>
              </div>
            </div>
          );
        })}
        {!items.length && (
          <div className="px-4 py-2 text-xs text-white/50">Connecting to live Binance + Stooq feeds…</div>
        )}
      </div>
    </div>
  );
}
