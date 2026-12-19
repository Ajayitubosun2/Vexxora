import type { VisionFeatures } from "./scanEngine";

export async function analyseChartImage(file: File): Promise<{ features: NonNullable<VisionFeatures>; preview: string }> {
  const dataUrl = await fileToDataUrl(file);
  const img = await loadImage(dataUrl);
  const W = 320;
  const H = 220;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas unsupported");
  // cover-fit draw
  const scale = Math.max(W / img.width, H / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  const data = ctx.getImageData(0, 0, W, H).data;

  let bull = 0;
  let bear = 0;
  let total = 0;
  let brightSum = 0;
  let brightSq = 0;
  // brightest-row per column for slope
  const xs: number[] = [];
  const ys: number[] = [];
  const colBright: number[] = new Array(W).fill(0);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const bright = (r + g + b) / 3;
      brightSum += bright;
      brightSq += bright * bright;
      // ignore near-black background and near-white glare
      if (bright > 25 && bright < 245) {
        total++;
        if (g > r + 18 && g > b - 10) bull++;
        else if (r > g + 18 && r > b - 10) bear++;
      }
      if (bright > 110) {
        colBright[x] += bright;
      }
    }
  }
  // per column, find weighted bright row as price path
  const pathX: number[] = [];
  const pathY: number[] = [];
  const colData: number[][] = [];
  // second pass for rows
  const imgData2 = ctx.getImageData(0, 0, W, H).data;
  for (let x = 0; x < W; x += 2) {
    let wSum = 0;
    let wySum = 0;
    for (let y = 0; y < H; y++) {
      const idx = (y * W + x) * 4;
      const r = imgData2[idx];
      const g = imgData2[idx + 1];
      const b = imgData2[idx + 2];
      const bright = (r + g + b) / 3;
      const isLine = bright > 100 && Math.abs(r - g) + Math.abs(g - b) < 120;
      const isCandle = Math.abs(g - r) > 25 || Math.abs(r - b) > 25;
      const w = isLine ? bright : isCandle ? bright * 0.6 : 0;
      wSum += w;
      wySum += w * y;
    }
    if (wSum > 0) {
      pathX.push(x);
      pathY.push(wySum / wSum);
    }
    colData.push([wSum]);
  }
  void colBright;
  void colData;

  // linear regression slope on path
  let slope = 0;
  if (pathX.length > 8) {
    const n = pathX.length;
    const mx = pathX.reduce((a, b) => a + b, 0) / n;
    const my = pathY.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let k = 0; k < n; k++) {
      num += (pathX[k] - mx) * (pathY[k] - my);
      den += (pathX[k] - mx) * (pathX[k] - mx);
    }
    const rawSlope = den === 0 ? 0 : num / den; // pixels y per x (negative = price rising)
    slope = Math.max(-1, Math.min(1, -rawSlope * 3));
  }

  const bullishPct = total === 0 ? 50 : (bull / Math.max(1, bull + bear)) * 100 || 50;
  const bearishPct = 100 - bullishPct;
  const mean = brightSum / (W * H);
  const variance = brightSq / (W * H) - mean * mean;
  const contrast = Math.min(1, Math.sqrt(Math.max(0, variance)) / 90);
  // volatility: std of path residuals
  let vol = 0.35;
  if (pathY.length > 8) {
    const my = pathY.reduce((a, b) => a + b, 0) / pathY.length;
    const sd = Math.sqrt(pathY.reduce((a, y) => a + (y - my) * (y - my), 0) / pathY.length) / H;
    vol = Math.max(0.05, Math.min(1, sd * 5 + contrast * 0.3));
  }
  const lastY = pathY.length ? pathY[pathY.length - 1] : H / 2;
  const pricePosition = Math.max(0, Math.min(1, 1 - lastY / H));
  const greenDominance = total === 0 ? 0 : (bull - bear) / Math.max(1, bull + bear);

  // downscale preview for DB (max 480 wide jpeg)
  const pCanvas = document.createElement("canvas");
  const pw = 480;
  const ph = Math.round((480 / img.width) * img.height);
  pCanvas.width = pw;
  pCanvas.height = Math.min(ph, 360);
  const pctx = pCanvas.getContext("2d");
  if (pctx) {
    pctx.drawImage(img, 0, 0, pw, Math.min(ph, 360));
  }
  const preview = pCanvas.toDataURL("image/jpeg", 0.72);

  const features: NonNullable<VisionFeatures> = {
    bullishPct: isFinite(bullishPct) ? bullishPct : 50,
    bearishPct: isFinite(bearishPct) ? bearishPct : 50,
    slope: isFinite(slope) ? slope : 0,
    volatility: vol,
    pricePosition,
    brightness: mean / 255,
    contrast,
    greenDominance: isFinite(greenDominance) ? greenDominance : 0,
  };
  void xs;
  void ys;
  return { features, preview };
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });
}
