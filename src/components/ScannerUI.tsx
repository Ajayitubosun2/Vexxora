"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SYMBOLS, TIMEFRAMES, formatPrice } from "@/lib/symbols";
import { analyseChartImage } from "@/lib/vision";
import type { VisionFeatures } from "@/lib/scanEngine";

type ScanResult = {
  id?: number | null;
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
  factors: Array<{ name: string; signal: string; score: number; weight: number; detail: string; value: string }>;
  indicators: Record<string, number | string>;
  analysis: string;
  rationale: string;
  checklist: string[];
  invalidation: string;
  sessionNote: string;
  livePrice: number;
  support: number;
  resistance: number;
  dataSource?: string;
  candles?: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>;
};

const STEPS = ["Reading chart pixels", "Pulling live spot price", "Building 200-candle model", "Computing RSI · MACD · EMA · ATR · ADX", "Scoring 10-factor confluence", "Writing 50-year trader playbook"];

export default function ScannerUI() {
  const [tab, setTab] = useState<"vision" | "live">("vision");
  const [symbol, setSymbol] = useState("XAUUSD");
  const [symbol2, setSymbol2] = useState("EURUSD");
  const [tf, setTf] = useState("H1");
  const [tf2, setTf2] = useState("H1");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [vision, setVision] = useState<NonNullable<VisionFeatures> | null>(null);
  const [scanning, setScanning] = useState(false);
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedWhat, setCopiedWhat] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // ---- timeframe radar: researches every timeframe for the live symbol ----
  type RadarRow = {
    tf: string;
    desc: string;
    direction: "BUY" | "SELL";
    verdict: string;
    confidence: number;
    rr2: number;
    adx: number;
    orderType: string;
    score: number;
  };
  type Radar = {
    symbol: string;
    pick: string;
    agreement: { direction: string; count: number; total: number };
    timeframes: RadarRow[];
    reasoning: string;
    scannedAt: string;
  };
  const [radar, setRadar] = useState<Radar | null>(null);
  const [radarLoading, setRadarLoading] = useState(false);
  const [radarError, setRadarError] = useState<string | null>(null);
  const radarReq = useRef(0);

  async function researchTimeframes(sym: string, reqId: number) {
    try {
      const r = await fetch(`/api/best-timeframe?symbol=${encodeURIComponent(sym)}`, { cache: "no-store" });
      if (!r.ok) throw new Error("radar offline");
      const j = (await r.json()) as Radar;
      if (radarReq.current !== reqId) return; // stale — user already moved on
      setRadar(j);
      // Auto-arm the winner so SCAN NOW fires the best timeframe immediately.
      // Tapping any timeframe afterwards overrides it.
      setTf2(j.pick);
    } catch {
      if (radarReq.current === reqId) setRadarError("Radar offline — pick a timeframe manually.");
    } finally {
      if (radarReq.current === reqId) setRadarLoading(false);
    }
  }

  useEffect(() => {
    if (tab !== "live") return;
    const id = ++radarReq.current;
    setRadarLoading(true);
    setRadarError(null);
    const t = setTimeout(() => researchTimeframes(symbol2, id), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol2, tab]);

  useEffect(() => {
    if (!scanning) return;
    const t = setInterval(() => setStep((s) => (s + 1) % STEPS.length), 900);
    return () => clearInterval(t);
  }, [scanning]);

  async function handleFile(f: File) {
    if (!f.type.startsWith("image/")) {
      setError("Please upload a chart screenshot (PNG/JPG).");
      return;
    }
    setError(null);
    setFile(f);
    setResult(null);
    const url = URL.createObjectURL(f);
    setPreview(url);
    try {
      const { features } = await analyseChartImage(f);
      setVision(features);
    } catch {
      setVision(null);
    }
  }

  async function scanVision() {
    if (!file) {
      setError("Upload your Forex/Crypto chart first — then press SCAN.");
      return;
    }
    setScanning(true);
    setStep(0);
    setError(null);
    try {
      let v = vision;
      if (!v && file) {
        const out = await analyseChartImage(file);
        v = out.features;
        setVision(v);
      }
      // NOTE: only anonymous numeric vision features are sent — the chart
      // image itself never leaves the device and nothing is stored.
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, timeframe: tf, mode: "vision", vision: v, imageData: null }),
      });
      if (!res.ok) throw new Error("Scanner engine busy — try again.");
      const j = (await res.json()) as ScanResult;
      setResult(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed");
    } finally {
      setScanning(false);
    }
  }

  async function scanLive() {
    setScanning(true);
    setStep(1);
    setError(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: symbol2, timeframe: tf2, mode: "live", vision: null, imageData: null }),
      });
      if (!res.ok) throw new Error("Live engine busy — try again.");
      const j = (await res.json()) as ScanResult;
      setResult(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed");
    } finally {
      setScanning(false);
    }
  }

  const grouped = useMemo(() => {
    const cats = ["FOREX", "METALS", "INDICES", "CRYPTO"] as const;
    return cats.map((c) => ({ cat: c, items: SYMBOLS.filter((s) => s.category === c) }));
  }, []);

  function flashCopied(key: string) {
    setCopiedWhat(key);
    setTimeout(() => setCopiedWhat((c) => (c === key ? null : c)), 2200);
  }

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // fallback for non-secure contexts / older browsers
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch { /* ignore */ }
      document.body.removeChild(ta);
    }
    flashCopied(key);
  }

  function buildSetupText(r: ScanResult): string {
    const f = (n: number) => formatPrice(r.symbol, n);
    const side = r.direction === "BUY" ? "BUY" : "SELL";
    const lines = [
      `VEXORA AI CHART SCANNER — TRADE SETUP`,
      `${r.symbol} · ${r.timeframe} · ${side} ${r.orderType}`,
      `Verdict: ${r.verdict.replace("_", " ")} | Confidence: ${r.confidence}% | Win prob: ~${r.winProb}%`,
      ``,
      `ENTRY: ${f(r.entry)} (${side} ${r.orderType} — do not ${side === "BUY" ? "buy" : "sell"} market)`,
      `STOP LOSS: ${f(r.sl)} (${r.riskPips.toFixed(1)} pips risk)`,
      `TP1: ${f(r.tp1)} (${r.rr1.toFixed(1)}R — bank 40%, move SL to breakeven)`,
      `TP2: ${f(r.tp2)} (${r.rr2.toFixed(2)}R — main target, ${r.rewardPips.toFixed(1)} pips)`,
      `TP3: ${f(r.tp3)} (${r.rr3.toFixed(2)}R — runner)`,
      ``,
      `BROKER: ${r.orderInstruction}`,
      `WHY ${r.orderType}: ${r.orderReason}`,
      `INVALIDATION: ${r.invalidation}`,
      ``,
      `Scanned ${new Date().toLocaleString()} · Live ${f(r.livePrice)} via ${r.dataSource ?? "live feed"}`,
      `Risk 1% max. Not financial advice.`,
    ];
    return lines.join("\n");
  }

  function copyFullSetup() {
    if (!result) return;
    copyText(buildSetupText(result), "full");
  }

  function copyBrokerLine() {
    if (!result) return;
    copyText(
      `VEXORA SCAN ${result.symbol} ${result.timeframe}: ${result.orderInstruction} Reason: ${result.orderReason}`,
      "broker"
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[400px_1fr]">
      {/* LEFT: scanners */}
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl border border-powder-300/20 bg-[#0a1424]/90 p-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => { setTab("vision"); setResult(null); setError(null); }}
              className={`rounded-xl px-3 py-2.5 text-[12px] font-extrabold tracking-wide transition ${tab === "vision" ? "bg-gradient-to-r from-powder-400 to-powder-500 text-black shadow-[0_0_24px_rgba(176,224,230,0.35)]" : "bg-white/5 text-white/60 hover:text-white"}`}
            >
              ◉ VISION SCAN
              <span className="block text-[9px] font-medium tracking-[0.14em] opacity-70">UPLOAD CHART + SCAN</span>
            </button>
            <button
              onClick={() => { setTab("live"); setResult(null); setError(null); }}
              className={`rounded-xl px-3 py-2.5 text-[12px] font-extrabold tracking-wide transition ${tab === "live" ? "bg-gradient-to-r from-emerald-400 to-teal-400 text-black shadow-[0_0_24px_rgba(52,211,153,0.35)]" : "bg-white/5 text-white/60 hover:text-white"}`}
            >
              ⚡ INSTANT SCAN
              <span className="block text-[9px] font-medium tracking-[0.14em] opacity-70">NO UPLOAD — PICK + SCAN</span>
            </button>
          </div>
        </div>

        {tab === "vision" ? (
          <div className="rounded-2xl border border-white/10 bg-[#0a1424]/90 p-5">
            <h3 className="text-sm font-extrabold tracking-[0.14em] text-powder-200">1 · UPLOAD YOUR CHART</h3>
            <p className="mt-1 text-[12px] text-white/50">Screenshot from MT4 / MT5 / TradingView / cTrader. Any pair, any timeframe.</p>
            <div
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) handleFile(f); }}
              className={`mt-3 cursor-pointer overflow-hidden rounded-xl border-2 border-dashed transition ${dragOver ? "border-powder-300 bg-powder-300/10" : "border-white/15 bg-black/40 hover:border-powder-300/50"}`}
            >
              {preview ? (
                <img src={preview} alt="uploaded chart" className="max-h-52 w-full object-contain bg-black" />
              ) : (
                <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                  <div className="text-3xl">📊</div>
                  <div className="text-[13px] font-bold text-white/80">Drop chart here or tap to browse</div>
                  <div className="text-[11px] text-white/40">PNG · JPG · WEBP — analysed on-device in seconds</div>
                </div>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
            </div>
            {file && (
              <div className="mt-2 flex items-center justify-between text-[11px] text-white/60">
                <span className="truncate">📎 {file.name}</span>
                <button onClick={() => { setFile(null); setPreview(null); setVision(null); }} className="text-rose-300 hover:text-rose-200">remove</button>
              </div>
            )}
            {vision && (
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-white/5 p-2"><div className="text-[9px] tracking-widest text-white/40">BULL PIXELS</div><div className="text-sm font-bold text-emerald-300">{vision.bullishPct.toFixed(0)}%</div></div>
                <div className="rounded-lg bg-white/5 p-2"><div className="text-[9px] tracking-widest text-white/40">SLOPE</div><div className={`text-sm font-bold ${vision.slope >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{vision.slope >= 0 ? "↗" : "↘"} {(Math.abs(vision.slope) * 100).toFixed(0)}</div></div>
                <div className="rounded-lg bg-white/5 p-2"><div className="text-[9px] tracking-widest text-white/40">VOLATILITY</div><div className="text-sm font-bold text-powder-200">{(vision.volatility * 100).toFixed(0)}%</div></div>
              </div>
            )}
            <h3 className="mt-5 text-sm font-extrabold tracking-[0.14em] text-powder-200">2 · CONFIRM PAIR + TIMEFRAME</h3>
            <label className="mt-2 block text-[11px] tracking-widest text-white/40">SYMBOL (live price auto-attached)</label>
            <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2.5 text-sm text-white outline-none focus:border-powder-300/60">
              {grouped.map((g) => (
                <optgroup key={g.cat} label={g.cat}>
                  {g.items.map((s) => <option key={s.symbol} value={s.symbol}>{s.symbol} — {s.label}</option>)}
                </optgroup>
              ))}
            </select>
            <label className="mt-3 block text-[11px] tracking-widest text-white/40">CHART TIMEFRAME</label>
            <div className="mt-1 grid grid-cols-6 gap-1">
              {TIMEFRAMES.map((t) => (
                <button key={t.value} onClick={() => setTf(t.value)} className={`rounded-lg px-1 py-2 text-[11px] font-bold ${tf === t.value ? "bg-powder-400 text-black" : "bg-white/5 text-white/60 hover:bg-white/10"}`}>{t.value}</button>
              ))}
            </div>
            <button onClick={scanVision} disabled={scanning} className="mt-4 w-full rounded-xl bg-gradient-to-r from-powder-400 via-powder-400 to-powder-500 py-3.5 text-sm font-black tracking-[0.2em] text-black transition hover:brightness-110 disabled:opacity-60">
              {scanning ? "◌ SCANNING…" : "◎ SCAN MY CHART"}
            </button>
            <p className="mt-2 text-center text-[10px] text-white/35">Vision pixels + live spot + 10-factor quant engine</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-emerald-300/20 bg-[#0a1424]/90 p-5">
            <h3 className="text-sm font-extrabold tracking-[0.14em] text-emerald-200">⚡ INSTANT MARKET SCAN — NO UPLOAD</h3>
            <p className="mt-1 text-[12px] text-white/50">Just press timeframe + SCAN. Live spot price + 200 real candles do the rest.</p>
            <label className="mt-3 block text-[11px] tracking-widest text-white/40">SYMBOL</label>
            <div className="mt-1 grid max-h-56 grid-cols-2 gap-1 overflow-y-auto pr-1">
              {SYMBOLS.map((s) => (
                <button key={s.symbol} onClick={() => setSymbol2(s.symbol)} className={`rounded-lg border px-2 py-2 text-left ${symbol2 === s.symbol ? "border-emerald-300 bg-emerald-400/15" : "border-white/8 bg-white/[0.03] hover:bg-white/8"}`}>
                  <div className={`text-[12px] font-extrabold ${symbol2 === s.symbol ? "text-emerald-200" : "text-white/80"}`}>{s.symbol}</div>
                  <div className="text-[9px] text-white/35">{s.category}</div>
                </button>
              ))}
            </div>
            <label className="mt-3 block text-[11px] tracking-widest text-white/40">TIMEFRAME — RADAR PRE-PICKS, TAP TO OVERRIDE</label>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              {TIMEFRAMES.map((t) => {
                const rRow = radar?.timeframes.find((x) => x.tf === t.value);
                const isPick = radar?.pick === t.value;
                return (
                  <button key={t.value} onClick={() => setTf2(t.value)} className={`relative rounded-xl border px-2 py-2.5 ${tf2 === t.value ? "border-emerald-300 bg-emerald-400 text-black" : "border-white/10 bg-white/[0.03] hover:bg-white/8"}`}>
                    {isPick && !radarLoading && <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-powder-400 px-2 py-px text-[8px] font-black tracking-widest text-black">★ RADAR PICK</span>}
                    <div className="text-[13px] font-black">{t.value}</div>
                    <div className={`text-[9px] ${tf2 === t.value ? "text-black/70" : "text-white/40"}`}>{t.desc}</div>
                    {rRow && !radarLoading && (
                      <div className={`mt-0.5 text-[9px] font-bold ${tf2 === t.value ? "text-black/70" : rRow.direction === "BUY" ? "text-emerald-300" : "text-rose-300"}`}>
                        {rRow.direction} · {rRow.confidence}%
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Vexora radar — researched best timeframe */}
            <div className="mt-3 rounded-xl border border-powder-300/25 bg-black/50 p-3">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black tracking-[0.2em] text-powder-200">🔭 VEXORA RADAR</span>
                {radar && !radarLoading && (
                  <span className="text-[10px] text-white/40">
                    {radar.agreement.count}/{radar.agreement.total} agree {radar.agreement.direction}
                  </span>
                )}
                <button
                  onClick={() => { const id = ++radarReq.current; setRadarLoading(true); setRadarError(null); researchTimeframes(symbol2, id); }}
                  className="ml-auto text-[11px] font-bold text-powder-300 hover:text-powder-200"
                >
                  ↻ re-research
                </button>
              </div>
              {radarLoading && !radar && (
                <div className="mt-2 flex items-center gap-2 text-[12px] font-bold text-white/70">
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-powder-300 border-t-transparent" />
                  Researching {symbol2} across M1 → D1…
                </div>
              )}
              {radarLoading && radar && (
                <div className="mt-2 text-[11px] text-white/40">Re-checking all timeframes… showing last research.</div>
              )}
              {radarError && <div className="mt-2 text-[11px] text-white/45">{radarError}</div>}
              {radar && !radarLoading && (
                <div className="mt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-gradient-to-r from-powder-400 to-powder-500 px-2.5 py-1 text-[13px] font-black text-black">
                      ★ SCAN {radar.pick} NOW
                    </span>
                    <span className="text-[11px] text-white/55">auto-armed below — or tap any timeframe to override</span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/65">{radar.reasoning}</p>
                  <div className="mt-2 grid grid-cols-6 gap-1">
                    {radar.timeframes.map((r) => {
                      const pct = Math.max(6, Math.min(100, ((r.score - 30) / 70) * 100));
                      return (
                        <button key={r.tf} onClick={() => setTf2(r.tf)} title={`${r.tf}: ${r.direction} ${r.confidence}% — tap to scan this instead`} className={`rounded-lg border p-1.5 text-center ${tf2 === r.tf ? "border-emerald-300/70 bg-emerald-400/10" : "border-white/8 bg-white/[0.02] hover:bg-white/8"}`}>
                          <div className="text-[10px] font-black text-white/85">{r.tf}</div>
                          <div className={`text-[10px] font-bold ${r.direction === "BUY" ? "text-emerald-300" : "text-rose-300"}`}>{r.direction === "BUY" ? "▲" : "▼"}{r.confidence}</div>
                          <div className="mx-auto mt-1 h-1 w-full overflow-hidden rounded-full bg-white/10">
                            <div className="h-full rounded-full bg-gradient-to-r from-powder-400 to-emerald-400" style={{ width: `${pct}%` }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button onClick={scanLive} disabled={scanning} className="mt-4 w-full rounded-xl bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 py-3.5 text-sm font-black tracking-[0.2em] text-black transition hover:brightness-110 disabled:opacity-60">
              {scanning ? "◌ SCANNING…" : `⚡ SCAN ${tf2} NOW`}
            </button>
            <p className="mt-2 text-center text-[10px] text-white/35">Real Yahoo + Kraken spot · statistical direction · LIMIT/STOP broker plan</p>
          </div>
        )}

        {scanning && (
          <div className="rounded-2xl border border-powder-300/25 bg-black/60 p-4">
            <div className="flex items-center gap-2 text-[12px] font-bold text-powder-200">
              <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-powder-300 border-t-transparent" />
              {STEPS[step]}…
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full animate-pulse rounded-full bg-gradient-to-r from-powder-400 to-emerald-400" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
            </div>
          </div>
        )}
        {error && <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-[12px] text-rose-200">{error}</div>}

        {/* scan & go — nothing is stored */}
        <div className="rounded-2xl border border-white/10 bg-[#0a1424]/90 p-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-powder-300/15 text-base">🕶️</span>
            <div>
              <h4 className="text-[11px] font-extrabold tracking-[0.18em] text-white/70">SCAN &amp; GO — NOTHING SAVED</h4>
              <p className="mt-0.5 text-[11px] leading-relaxed text-white/40">
                No accounts, no history, no stored charts. Each scan is computed live and vanishes when you leave.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: results */}
      <div>
        {!result ? (
          <div className="grid h-full min-h-[540px] place-items-center rounded-2xl border border-white/10 bg-[#0a1424]/60 p-10 text-center">
            <div>
              <img src="/images/vexora-mark.png" alt="Vexora logo" className="mx-auto mb-4 h-16 w-16 rounded-2xl object-cover shadow-[0_0_40px_rgba(176,224,230,0.4)]" />
              <h2 className="text-xl font-black text-white">Vexora is ready. Feed it a chart.</h2>
              <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-white/50">
                Upload a chart on the left <span className="text-powder-200 font-bold">or</span> hit <span className="text-powder-300 font-bold">INSTANT SCAN</span> with just a symbol + timeframe.
                You get BUY/SELL, Entry, SL, 3 TPs, LIMIT vs STOP broker instruction, RR math and a 50-year-trader breakdown.
              </p>
              <div className="mx-auto mt-4 grid max-w-md grid-cols-3 gap-2 text-[11px]">
                <div className="rounded-lg bg-white/5 p-2.5 text-white/60">✓ Real live prices<br /><span className="text-white/30">Yahoo + Kraken</span></div>
                <div className="rounded-lg bg-white/5 p-2.5 text-white/60">✓ Confidence score<br /><span className="text-white/30">10-factor model</span></div>
                <div className="rounded-lg bg-white/5 p-2.5 text-white/60">✓ LIMIT / STOP plan<br /><span className="text-white/30">broker-ready</span></div>
              </div>
            </div>
          </div>
        ) : (
          <ResultsPanel result={result} onCopyFull={copyFullSetup} onCopyBroker={copyBrokerLine} copiedWhat={copiedWhat} />
        )}
      </div>
    </div>
  );
}

function ResultsPanel({ result, onCopyFull, onCopyBroker, copiedWhat }: { result: ScanResult; onCopyFull: () => void; onCopyBroker: () => void; copiedWhat: string | null }) {
  const isBuy = result.direction === "BUY";
  const paras = result.analysis.split("\n\n");
  const conf = result.confidence;
  const circ = 2 * Math.PI * 54;
  const off = circ - (circ * conf) / 100;

  return (
    <div className="flex flex-col gap-4">
      {/* verdict banner */}
      <div className={`overflow-hidden rounded-2xl border ${isBuy ? "border-emerald-300/30" : "border-rose-400/30"} bg-[#0a1424]`}>
        <div className={`flex flex-wrap items-center gap-4 px-5 py-4 ${isBuy ? "bg-gradient-to-r from-emerald-500/25 via-emerald-400/10 to-transparent" : "bg-gradient-to-r from-rose-500/25 via-rose-400/10 to-transparent"}`}>
          <div className={`grid h-16 w-16 place-items-center rounded-2xl text-2xl font-black ${isBuy ? "bg-emerald-400 text-black shadow-[0_0_30px_rgba(52,211,153,0.5)]" : "bg-rose-500 text-white shadow-[0_0_30px_rgba(244,63,94,0.5)]"}`}>
            {isBuy ? "▲" : "▼"}
          </div>
          <div className="min-w-[200px] flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-lg px-3 py-1 text-lg font-black tracking-widest ${isBuy ? "bg-emerald-400 text-black" : "bg-rose-500 text-white"}`}>{result.direction}</span>
              <span className="text-lg font-black text-white">{result.symbol} <span className="text-white/40 text-sm">{result.timeframe}</span></span>
              <VerdictBadge v={result.verdict} />
            </div>
            <div className="mt-1 text-[11px] text-white/50">Live {formatPrice(result.symbol, result.livePrice)} · {result.dataSource ?? "live feed"} · Win prob ~{result.winProb}% · RR {result.rr2.toFixed(2)}</div>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative h-24 w-24">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                <circle cx="60" cy="60" r="54" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
                <circle cx="60" cy="60" r="54" fill="none" stroke={isBuy ? "#34d399" : "#fb7185"} strokeWidth="10" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={off} />
              </svg>
              <div className="absolute inset-0 grid place-items-center text-center">
                <div><div className="text-xl font-black text-white">{conf}%</div><div className="text-[8px] tracking-[0.2em] text-white/45">CONFIDENCE</div></div>
              </div>
            </div>
          </div>
        </div>

        {/* broker instruction */}
        <div className="border-t border-white/8 bg-black/40 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-black tracking-[0.2em] text-powder-200">BROKER INSTRUCTION — COPY & PASTE</span>
            <span className={`rounded px-2 py-0.5 text-[10px] font-black ${result.orderType === "LIMIT" ? "bg-sky-400/20 text-sky-300" : "bg-orange-400/20 text-orange-300"}`}>{result.orderType} ORDER</span>
            <div className="ml-auto flex gap-1.5">
              <button onClick={onCopyBroker} className="rounded-lg bg-white/8 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/15">{copiedWhat === "broker" ? "✓ Copied!" : "⧉ Broker line"}</button>
              <button onClick={onCopyFull} className="rounded-lg bg-gradient-to-r from-powder-400 to-powder-500 px-3 py-1.5 text-[11px] font-black text-black shadow-[0_0_16px_rgba(176,224,230,0.35)] hover:brightness-110">{copiedWhat === "full" ? "✓ Setup copied!" : "⧉ COPY FULL SETUP"}</button>
            </div>
          </div>
          <p className="mt-2 rounded-xl border border-powder-300/20 bg-powder-300/[0.06] px-4 py-3 text-[13px] font-semibold leading-relaxed text-powder-100">{result.orderInstruction}</p>
          <p className="mt-2 text-[12.5px] leading-relaxed text-white/65"><span className="font-bold text-white">Why {result.orderType} and not market?</span> {result.orderReason}</p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-white/45"><span className="font-bold text-white/70">Plan B:</span> {result.alternatePlan}</p>
        </div>
      </div>

      {/* levels */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <LevelCard label="ENTRY" value={formatPrice(result.symbol, result.entry)} sub={`${result.orderType}`} hot />
        <LevelCard label="STOP LOSS" value={formatPrice(result.symbol, result.sl)} sub={`${result.riskPips.toFixed(1)} pips risk`} danger />
        <LevelCard label="TP1 · 1.2R" value={formatPrice(result.symbol, result.tp1)} sub="bank 40%" />
        <LevelCard label={`TP2 · ${result.rr2.toFixed(1)}R`} value={formatPrice(result.symbol, result.tp2)} sub={`${result.rewardPips.toFixed(1)} pips`} good />
        <LevelCard label={`TP3 · ${result.rr3.toFixed(1)}R`} value={formatPrice(result.symbol, result.tp3)} sub="runner" />
      </div>

      <CandleChart result={result} />

      {/* RR + risk */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#0a1424] p-5">
          <h4 className="text-[11px] font-black tracking-[0.2em] text-white/55">REWARD : RISK LADDER</h4>
          <RRBar label="TP1 safe" rr={result.rr1} max={3.2} />
          <RRBar label="TP2 target" rr={result.rr2} max={3.2} highlight />
          <RRBar label="TP3 runner" rr={result.rr3} max={3.2} />
          <p className="mt-2 text-[11.5px] text-white/50">Vexora rule: only Good RR trades — TP2 must clear <span className="text-emerald-300 font-bold">1.5R</span>. This one pays <span className="text-white font-bold">{result.rr2.toFixed(2)}R</span>.</p>
          <div className="mt-3 rounded-xl bg-white/[0.04] p-3 text-[11.5px] leading-relaxed text-white/60">
            <span className="font-bold text-white">Position size (1% risk):</span>
            <RiskTable riskPips={result.riskPips} symbol={result.symbol} />
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#0a1424] p-5">
          <h4 className="text-[11px] font-black tracking-[0.2em] text-white/55">CONFLUENCE — WHY {result.direction} ({result.factors.length} FACTORS)</h4>
          <div className="mt-2 flex flex-col gap-2">
            {result.factors.map((f) => (
              <div key={f.name}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-white/80">{f.name}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[9px] font-black ${f.signal === "BULLISH" ? "bg-emerald-400/15 text-emerald-300" : f.signal === "BEARISH" ? "bg-rose-400/15 text-rose-300" : "bg-white/10 text-white/50"}`}>{f.signal}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/8">
                  <div className={`h-full rounded-full ${f.score >= 0 ? "bg-emerald-400" : "bg-rose-400"}`} style={{ width: `${Math.min(100, Math.abs(f.score) * 100)}%`, marginLeft: f.score >= 0 ? "50%" : `${50 - Math.abs(f.score) * 50}%`, maxWidth: "50%" }} />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 rounded-xl bg-white/[0.04] p-3 text-[11.5px] leading-relaxed text-white/60">{result.rationale}</p>
        </div>
      </div>

      {/* deep analysis */}
      <div className="rounded-2xl border border-powder-300/20 bg-[#0a1424] p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <img src="/images/vexora-mark.png" alt="Vexora logo" className="h-10 w-10 rounded-xl object-cover" />
          <div>
            <h4 className="text-sm font-black tracking-wide text-powder-100">VEXORA DESKA DESK — 50-YEAR TRADER BREAKDOWN</h4>
            <p className="text-[11px] text-white/40">{result.sessionNote}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-3">
          {paras.map((p, k) => (
            <p key={k} className="text-[13px] leading-[1.75] text-white/75 first:border-l-2 first:border-powder-300/60 first:pl-3">{p}</p>
          ))}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-300/20 bg-emerald-400/[0.05] p-4">
            <h5 className="text-[11px] font-black tracking-[0.16em] text-emerald-200">✓ EXECUTION CHECKLIST</h5>
            <ul className="mt-2 flex flex-col gap-1.5 text-[12px] leading-relaxed text-white/70">
              {result.checklist.map((c, k) => <li key={k}>· {c}</li>)}
            </ul>
          </div>
          <div className="rounded-xl border border-rose-300/20 bg-rose-400/[0.05] p-4">
            <h5 className="text-[11px] font-black tracking-[0.16em] text-rose-200">✕ INVALIDATION — KILL SWITCH</h5>
            <p className="mt-2 text-[12px] leading-relaxed text-white/70">{result.invalidation}</p>
            <h5 className="mt-3 text-[11px] font-black tracking-[0.16em] text-white/50">LIVE INDICATORS</h5>
            <div className="mt-1.5 grid grid-cols-2 gap-1 text-[11px] text-white/60">
              {Object.entries(result.indicators).slice(0, 12).map(([k, v]) => (
                <div key={k} className="flex justify-between rounded bg-black/40 px-2 py-1"><span className="uppercase text-white/35">{k}</span><span className="font-bold text-white/85">{String(v)}</span></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function VerdictBadge({ v }: { v: string }) {
  const map: Record<string, string> = {
    TRADE: "bg-emerald-400 text-black",
    HIGH_RISK: "bg-powder-400 text-black",
    NO_TRADE: "bg-rose-500 text-white",
  };
  const label: Record<string, string> = { TRADE: "✓ TRADE", HIGH_RISK: "! HIGH RISK", NO_TRADE: "✕ NO TRADE" };
  return <span className={`rounded-lg px-2.5 py-1 text-[11px] font-black tracking-widest ${map[v] ?? map.TRADE}`}>{label[v] ?? v}</span>;
}

function LevelCard({ label, value, sub, hot, danger, good }: { label: string; value: string; sub: string; hot?: boolean; danger?: boolean; good?: boolean }) {
  const [tapped, setTapped] = useState(false);
  async function copyValue() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch { /* ignore */ }
      document.body.removeChild(ta);
    }
    setTapped(true);
    setTimeout(() => setTapped(false), 1500);
  }
  return (
    <button
      onClick={copyValue}
      title={`Tap to copy ${label} price`}
      className={`group rounded-xl border p-3 text-center transition hover:brightness-125 active:scale-[0.97] ${hot ? "border-powder-300/40 bg-powder-300/10" : danger ? "border-rose-400/30 bg-rose-500/10" : good ? "border-emerald-300/30 bg-emerald-400/10" : "border-white/10 bg-[#0a1424]"}`}
    >
      <div className={`text-[9px] font-black tracking-[0.18em] ${hot ? "text-powder-200" : danger ? "text-rose-300" : good ? "text-emerald-300" : "text-white/45"}`}>{label}</div>
      <div className="mt-1 truncate text-[15px] font-black tabular-nums text-white">{tapped ? "✓ Copied!" : value}</div>
      <div className="text-[10px] text-white/40">{sub} <span className="opacity-0 transition group-hover:opacity-60">⧉</span></div>
    </button>
  );
}

function RRBar({ label, rr, max, highlight }: { label: string; rr: number; max: number; highlight?: boolean }) {
  return (
    <div className="mt-2">
      <div className="flex justify-between text-[11px]"><span className="text-white/60">{label}</span><span className={`font-black ${rr >= 1.5 ? "text-emerald-300" : "text-rose-300"}`}>{rr.toFixed(2)}R</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/8">
        <div className={`h-full rounded-full ${highlight ? "bg-gradient-to-r from-powder-300 to-powder-600" : "bg-white/25"}`} style={{ width: `${Math.min(100, (rr / max) * 100)}%` }} />
      </div>
    </div>
  );
}

function RiskTable({ riskPips, symbol }: { riskPips: number; symbol: string }) {
  const rows = [500, 1000, 5000, 10000].map((acct) => {
    const riskUsd = acct * 0.01;
    const isJpy = symbol.includes("JPY");
    const isGold = symbol.includes("XAU");
    const pipValPerMicro = isGold ? 0.1 * riskPips : isJpy ? 0.9 : 1; // approx $ per micro lot for full stop
    void pipValPerMicro;
    // standard estimate: micro lot ≈ $0.10/pip forex, $1/point gold per oz... keep honest estimate
    const perPipMicro = isGold ? 1 : 0.1; // USD per pip per micro lot (0.01 lots)
    const micros = riskPips > 0 ? riskUsd / (riskPips * perPipMicro) : 0;
    const lots = micros / 100;
    return { acct, riskUsd, lots: Math.max(0.01, Math.floor(lots * 100) / 100) };
  });
  return (
    <div className="mt-2 grid grid-cols-4 gap-1 text-center">
      {rows.map((r) => (
        <div key={r.acct} className="rounded-lg bg-black/40 p-1.5">
          <div className="text-[9px] text-white/35">${r.acct}</div>
          <div className="text-[12px] font-black text-white">{r.lots.toFixed(2)}</div>
          <div className="text-[8px] text-white/35">LOTS · ${r.riskUsd} risk</div>
        </div>
      ))}
    </div>
  );
}

function CandleChart({ result }: { result: ScanResult }) {
  const candles = (result.candles ?? []).slice(-60);
  const fmt = (n: number) => formatPrice(result.symbol, n);
  const svg = useMemo(() => {
    if (!candles.length) return null;
    const W = 720;
    const H = 240;
    const pad = 8;
    const all = [...candles.flatMap((c) => [c.high, c.low]), result.entry, result.sl, result.tp1, result.tp2, result.support, result.resistance];
    const mn = Math.min(...all);
    const mx = Math.max(...all);
    const padR = (mx - mn) * 0.12 || 1;
    const lo = mn - padR;
    const hi = mx + padR;
    const y = (p: number) => pad + (1 - (p - lo) / (hi - lo)) * (H - pad * 2);
    const cw = W / candles.length;
    const bw = Math.max(2, cw * 0.62);
    const isBuy = result.direction === "BUY";
    return { W, H, y, cw, bw, isBuy };
  }, [candles, result]);

  if (!svg || !candles.length) return null;
  const { W, H, y, cw, bw, isBuy } = svg;
  const line = (p: number, color: string, dash: string, label: string) => (
    <g key={label}>
      <line x1="0" x2={W} y1={y(p)} y2={y(p)} stroke={color} strokeWidth="1.2" strokeDasharray={dash} opacity="0.9" />
      <rect x={W - 118} y={y(p) - 10} width="118" height="18" rx="4" fill={color} opacity="0.92" />
      <text x={W - 112} y={y(p) + 3.5} fontSize="10" fontWeight="800" fill="#000">{label} {fmt(p)}</text>
    </g>
  );

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0a1424] p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-white/50">
        <span className="font-black tracking-[0.18em] text-white/60">TRADE MAP — LAST 60 {result.timeframe} CANDLES</span>
        <span className="ml-auto">S <span className="text-sky-300 font-bold">{fmt(result.support)}</span> · R <span className="text-orange-300 font-bold">{fmt(result.resistance)}</span></span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-black/50">
        {candles.map((c, k) => {
          const up = c.close >= c.open;
          const x = k * cw + cw / 2;
          return (
            <g key={k}>
              <line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} stroke={up ? "#34d399" : "#fb7185"} strokeWidth="1.2" opacity="0.9" />
              <rect x={x - bw / 2} y={Math.min(y(c.open), y(c.close))} width={bw} height={Math.max(1.5, Math.abs(y(c.open) - y(c.close)))} rx="1" fill={up ? "#34d399" : "#fb7185"} opacity={k > candles.length - 6 ? 1 : 0.75} />
            </g>
          );
        })}
        {line(result.support, "#38bdf8", "4 3", "SUP")}
        {line(result.resistance, "#fb923c", "4 3", "RES")}
        {line(result.sl, "#f43f5e", "6 3", "SL")}
        {line(result.tp2, "#34d399", "6 3", "TP2")}
        {line(result.tp1, "#a7f3d0", "3 3", "TP1")}
        {line(result.entry, isBuy ? "#fbbf24" : "#e879f9", "0", result.orderType)}
      </svg>
      <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-white/45">
        <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-powder-400" />Entry ({result.orderType})</span>
        <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-500" />Stop</span>
        <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-400" />Targets</span>
        <span className="ml-auto">Chart: live-modelled candles anchored to real spot {fmt(result.livePrice)}</span>
      </div>
    </div>
  );
}
