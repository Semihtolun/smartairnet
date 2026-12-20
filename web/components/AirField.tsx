"use client";

import { useEffect, useRef } from "react";
import { LAT0, LAT1, LON0, LON1 } from "@/lib/geo";
import { currentTheme, onThemeChange, type Theme } from "@/lib/palette";
import { AYAR_OLAYI, hareketAzalt } from "@/lib/erisilebilirlik";

/**
 * Sayfanın zemini: Türkiye üzerindeki anlık rüzgâr.
 *
 * 81 il merkezindeki rüzgâr vektörleri (Open-Meteo) ters mesafe
 * ağırlıklı olarak bir ızgaraya yayılır; ekran Türkiye'nin sınır
 * kutusuna gerilir ve parçacıklar bu alanda akarak iz bırakır.
 * Yani zemindeki akış dekor değil, o anki gerçek rüzgârdır.
 *
 * - `haze` (0–1): havası "İyi" olmayanların oranı. Hava kötüleştikçe
 *   izler beyazdan puslu bir tona kayar.
 * - Ekran dışındayken ve sekme gizliyken durur; "hareketi azalt"
 *   açıksa akış bir kez çizilip sabit bırakılır.
 * - Zemin rengi CSS'tedir (.light arka planı); tuval yalnızca izleri çizer.
 */

export type Wind = { lon: number; lat: number; u: number; v: number };

const GX = 64;
const GY = 32;
const FRAME_MS = 1000 / 30;

/** km/s → piksel/kare. Düşük rüzgârda da akış görünsün diye taban hız var. */
const SPEED_PX = 0.09;
const MIN_SPEED = 2.5;

type RGB = [number, number, number];
const TRAIL: Record<Theme, { clean: RGB; hazy: RGB; alpha: number }> = {
  light: { clean: [255, 255, 255], hazy: [214, 206, 190], alpha: 0.85 },
  dark: { clean: [140, 210, 218], hazy: [150, 140, 120], alpha: 0.7 },
};

/** Rüzgâr verisi yoksa: hafif, kıvrımlı bir batı rüzgârı. */
function fallbackWinds(): Wind[] {
  const out: Wind[] = [];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 3; j++) {
      const lon = LON0 + ((i + 0.5) / 6) * (LON1 - LON0);
      const lat = LAT0 + ((j + 0.5) / 3) * (LAT1 - LAT0);
      out.push({ lon, lat, u: 9, v: 4 * Math.sin(i * 1.3 + j) });
    }
  }
  return out;
}

/** Ters mesafe ağırlıklı ızgara: [u, v] çiftleri, satır satır. */
function buildGrid(winds: Wind[]): Float32Array {
  const grid = new Float32Array(GX * GY * 2);
  const k = Math.cos((39 * Math.PI) / 180); // boylam derecesi kısalır
  for (let gy = 0; gy < GY; gy++) {
    const lat = LAT1 - (gy / (GY - 1)) * (LAT1 - LAT0);
    for (let gx = 0; gx < GX; gx++) {
      const lon = LON0 + (gx / (GX - 1)) * (LON1 - LON0);
      let su = 0;
      let sv = 0;
      let sw = 0;
      for (const w of winds) {
        const dx = (w.lon - lon) * k;
        const dy = w.lat - lat;
        const wgt = 1 / (dx * dx + dy * dy + 0.15);
        su += w.u * wgt;
        sv += w.v * wgt;
        sw += wgt;
      }
      const i = (gy * GX + gx) * 2;
      grid[i] = su / sw;
      grid[i + 1] = sv / sw;
    }
  }
  return grid;
}

/** Normalize konumda (0–1) çift doğrusal örnekleme; v kuzey yönü pozitif. */
function sample(grid: Float32Array, nx: number, ny: number): [number, number] {
  const x = Math.min(GX - 1.001, Math.max(0, nx * (GX - 1)));
  const y = Math.min(GY - 1.001, Math.max(0, ny * (GY - 1)));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const at = (xx: number, yy: number, c: number) => grid[(yy * GX + xx) * 2 + c];
  const lerp = (c: number) =>
    (at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx) * (1 - fy) +
    (at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx) * fy;
  return [lerp(0), lerp(1)];
}

type Particle = { x: number; y: number; age: number; life: number };

export default function AirField({ winds, haze = 0.3 }: { winds: Wind[]; haze?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grid = buildGrid(winds.length ? winds : fallbackWinds());
    const h = Math.max(0, Math.min(1, haze));
    let theme = currentTheme();
    let dpr = 1;
    let W = 0;
    let H = 0;
    let particles: Particle[] = [];

    function trailStyle() {
      const { clean, hazy, alpha } = TRAIL[theme];
      const c = clean.map((v, i) => Math.round(v + (hazy[i] - v) * h * 0.8));
      return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
    }

    function spawn(p: Particle) {
      p.x = Math.random() * W;
      p.y = Math.random() * H;
      p.age = 0;
      p.life = 50 + Math.random() * 110;
    }

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = Math.max(1, Math.round(rect.width * dpr));
      H = Math.max(1, Math.round(rect.height * dpr));
      canvas!.width = W;
      canvas!.height = H;
      // Yoğunluk ekran alanıyla ölçeklenir
      const count = Math.round(Math.min(2200, (rect.width * rect.height) / 900));
      particles = Array.from({ length: count }, () => {
        const p = { x: 0, y: 0, age: 0, life: 0 };
        spawn(p);
        p.age = Math.random() * p.life;
        return p;
      });
    }

    function step(fade: boolean) {
      if (fade) {
        // İzleri yavaşça sil: zemin CSS'ten görünür
        ctx!.globalCompositeOperation = "destination-out";
        ctx!.fillStyle = "rgba(0,0,0,0.07)";
        ctx!.fillRect(0, 0, W, H);
        ctx!.globalCompositeOperation = "source-over";
      }
      ctx!.strokeStyle = trailStyle();
      ctx!.lineWidth = 1.15 * dpr;
      ctx!.lineCap = "round";
      ctx!.beginPath();
      for (const p of particles) {
        const [u, v] = sample(grid, p.x / W, p.y / H);
        const sp = Math.hypot(u, v);
        const s = sp < MIN_SPEED && sp > 0 ? MIN_SPEED / sp : 1;
        const nx = p.x + u * s * SPEED_PX * dpr;
        const ny = p.y - v * s * SPEED_PX * dpr; // ekranda y aşağı
        ctx!.moveTo(p.x, p.y);
        ctx!.lineTo(nx, ny);
        p.x = nx;
        p.y = ny;
        p.age++;
        if (p.age > p.life || p.x < 0 || p.x > W || p.y < 0 || p.y > H) spawn(p);
      }
      ctx!.stroke();
    }

    /** Durağan görünüm: kısa izlerle bir kez çizilmiş akış. */
    function still() {
      ctx!.clearRect(0, 0, W, H);
      for (let i = 0; i < 28; i++) step(true);
    }

    resize();

    let raf = 0;
    let running = false;
    let visible = true;
    let lastFrame = 0;

    function loop(now: number) {
      raf = requestAnimationFrame(loop);
      if (now - lastFrame < FRAME_MS) return;
      lastFrame = now;
      step(true);
    }

    function start() {
      if (running || hareketAzalt() || !visible || document.hidden) return;
      running = true;
      raf = requestAnimationFrame(loop);
    }

    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    still();
    start();

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      visible ? start() : stop();
    });
    io.observe(canvas);

    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);

    // Boyut atamak tuvali siler; hemen yeniden çiz
    const ro = new ResizeObserver(() => {
      resize();
      still();
    });
    ro.observe(canvas);

    const offTheme = onThemeChange(() => {
      theme = currentTheme();
      still();
    });

    // Erişilebilirlik panelinde "Animasyonları durdur" değişince
    const onAyar = () => (hareketAzalt() ? stop() : start());
    window.addEventListener(AYAR_OLAYI, onAyar);

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      offTheme();
      window.removeEventListener(AYAR_OLAYI, onAyar);
    };
  }, [winds, haze]);

  return <canvas ref={ref} className="light" aria-hidden="true" />;
}
