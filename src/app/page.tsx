import TickerTape from "@/components/TickerTape";
import ScannerUI from "@/components/ScannerUI";
import { SYMBOLS } from "@/lib/symbols";

export const dynamic = "force-dynamic";

export default async function HomePage() {

  return (
    <main className="min-h-screen bg-[#05090f]">
      <TickerTape />

      {/* header */}
      <header className="border-b border-white/5 bg-gradient-to-b from-[#0a1424] to-[#05090f]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-5 sm:px-6">
          <img
            src="/images/vexora-mark.png"
            alt="Vexora logo"
            className="h-12 w-12 rounded-2xl object-cover shadow-[0_0_35px_rgba(176,224,230,0.45)]"
          />
          <div className="min-w-[220px] flex-1">
            <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
              VEXORA <span className="bg-gradient-to-r from-powder-200 to-powder-500 bg-clip-text text-transparent">AI CHART SCANNER</span>
            </h1>
            <p className="text-[11px] tracking-[0.22em] text-white/45">INNOVATION &amp; TECHNOLOGY — REAL PRICES · STATISTICAL EDGE</p>
          </div>
          <div className="flex gap-2 text-center">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2">
              <div className="text-lg font-black text-powder-300">{SYMBOLS.length}</div>
              <div className="text-[9px] tracking-[0.18em] text-white/40">LIVE MARKETS</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2">
              <div className="text-lg font-black text-emerald-300">10</div>
              <div className="text-[9px] tracking-[0.18em] text-white/40">CONFLUENCE FACTORS</div>
            </div>
            <div className="hidden rounded-xl border border-emerald-300/25 bg-emerald-400/10 px-4 py-2 sm:block">
              <div className="text-lg font-black text-emerald-200">SCAN &amp; GO</div>
              <div className="text-[9px] tracking-[0.18em] text-white/40">NOTHING STORED</div>
            </div>
          </div>
        </div>
      </header>

      {/* how it works strip */}
      <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6">
        <div className="grid gap-2 rounded-2xl border border-white/8 bg-[#0a1424]/70 p-3 text-[11.5px] leading-relaxed text-white/60 sm:grid-cols-3">
          <div className="rounded-xl bg-white/[0.03] p-3"><span className="font-black text-powder-300">① VISION SCAN</span> — upload any MT4/MT5/TradingView chart → press <b className="text-white">SCAN MY CHART</b> → BUY/SELL + Entry/SL/TP + confidence + broker LIMIT/STOP plan.</div>
          <div className="rounded-xl bg-white/[0.03] p-3"><span className="font-black text-powder-300">② INSTANT SCAN</span> — no upload needed. Tap a symbol → <b className="text-white">RADAR researches all 6 timeframes</b> and pre-arms the best one → press <b className="text-white">SCAN</b>.</div>
          <div className="rounded-xl bg-white/[0.03] p-3"><span className="font-black text-sky-300">③ BROKER PLAN</span> — every scan tells you <b className="text-white">LIMIT or STOP</b>, exact pending price, good-RR targets (1.2R/2R/3.1R) and lot sizing.</div>
        </div>
      </div>

      {/* main */}
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        <ScannerUI />
      </div>

      <footer className="border-t border-white/5 px-4 py-6 text-center">
        <p className="mx-auto max-w-3xl text-[11px] leading-relaxed text-white/35">
          VEXORA — Innovation &amp; Technology. Vexora AI Chart Scanner fuses chart-vision pixels with real live spot prices (Yahoo Finance, Kraken, Gold-API) and a 10-factor statistical engine (EMA stack, structure, RSI, MACD, Bollinger, Stochastic, ADX, location, candle pressure, vision).
          Confidence is a probability estimate, not a promise. Forex, gold and crypto carry substantial risk — never risk more than 1% per trade and always honour the stop. Not financial advice.
        </p>
      </footer>
    </main>
  );
}
