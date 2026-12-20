"use client";

import { useEffect, useRef, useState } from "react";
import type { KarisimNokta } from "@/lib/snapshot";

/**
 * Havanın karıştığı yükseklik, son 24 saat (illerin ortancası). Tek seri,
 * tek eksen; en alçak ve en yüksek an doğrudan etiketli. Üzerine gelince
 * ya da ok tuşlarıyla saat saat okunur. Tablo hâli ekran okuyucular için.
 */

const H = 320;
const M = { top: 40, right: 20, bottom: 34, left: 56 };

const saat = (ts: string | number) =>
  new Date(ts).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
const metre = (m: number) => `${m.toLocaleString("tr-TR")} m`;

export default function HavaGunu({ data }: { data: KarisimNokta[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const t = data.map((d) => new Date(d.ts).getTime());
  const t0 = t[0];
  const t1 = t[t.length - 1];
  const max = Math.max(...data.map((d) => d.m));
  const step = max <= 300 ? 100 : max <= 800 ? 200 : max <= 1600 ? 400 : 800;
  const top = Math.ceil((max * 1.08) / step) * step;
  const x = (v: number) => M.left + ((v - t0) / Math.max(1, t1 - t0)) * (w - M.left - M.right);
  const y = (m: number) => H - M.bottom - (m / top) * (H - M.top - M.bottom);

  const line = data.map((d, i) => `${i ? "L" : "M"}${x(t[i]).toFixed(1)} ${y(d.m).toFixed(1)}`).join("");
  const area = `${line}L${x(t1).toFixed(1)} ${y(0)}L${x(t0).toFixed(1)} ${y(0)}Z`;

  // Eksen saatleri: İstanbul saatiyle 00, 06, 12, 18 (UTC+3)
  const six = 6 * 3600_000;
  const off = 3 * 3600_000;
  const xTicks: number[] = [];
  for (let v = Math.ceil((t0 + off) / six) * six - off; v <= t1; v += six) xTicks.push(v);
  const yTicks = Array.from({ length: top / step + 1 }, (_, i) => i * step);

  const iMax = data.findIndex((d) => d.m === max);
  const min = Math.min(...data.map((d) => d.m));
  const iMin = data.findIndex((d) => d.m === min);

  function nearest(clientX: number) {
    const r = box.current!.getBoundingClientRect();
    const v = t0 + ((clientX - r.left - M.left) / (w - M.left - M.right)) * (t1 - t0);
    setAt(t.reduce((b, c, i) => (Math.abs(c - v) < Math.abs(t[b] - v) ? i : b), 0));
  }

  const anchor = (i: number) => (x(t[i]) > w - 110 ? "end" : x(t[i]) < M.left + 90 ? "start" : "middle");

  return (
    <div className="hava-gunu" ref={box}>
      <svg
        width={w}
        height={H}
        role="img"
        tabIndex={0}
        aria-label={`Havanın karıştığı yükseklik son 24 saatte ${saat(t[iMin])} sularında ${metre(min)} ile en alçak, ${saat(t[iMax])} sularında ${metre(max)} ile en yüksek.`}
        onPointerMove={(e) => nearest(e.clientX)}
        onPointerDown={(e) => nearest(e.clientX)}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setAt((a) => Math.min(data.length - 1, Math.max(0, (a ?? data.length - 1) + (e.key === "ArrowRight" ? 1 : -1))));
        }}
      >
        {yTicks.map((m) => (
          <g key={m}>
            <line className="hg-izgara" x1={M.left} x2={w - M.right} y1={y(m)} y2={y(m)} />
            <text className="hg-eksen" x={M.left - 10} y={y(m) + 4} textAnchor="end">
              {metre(m)}
            </text>
          </g>
        ))}
        {xTicks.map((v) => (
          <text key={v} className="hg-eksen" x={x(v)} y={H - 10} textAnchor="middle">
            {saat(v)}
          </text>
        ))}
        <path className="hg-alan" d={area} />
        <path className="hg-cizgi" d={line} />
        {at === null &&
          [iMax, iMin].map((i) => (
            <g key={i}>
              <circle className="hg-nokta" cx={x(t[i])} cy={y(data[i].m)} r={5} />
              <text className="hg-etiket" x={x(t[i])} y={y(data[i].m) - 14} textAnchor={anchor(i)}>
                {`${saat(t[i])}, ${metre(data[i].m)}`}
              </text>
            </g>
          ))}
        {at !== null && (
          <g>
            <line className="hg-imlec" x1={x(t[at])} x2={x(t[at])} y1={M.top - 8} y2={y(0)} />
            <circle className="hg-nokta" cx={x(t[at])} cy={y(data[at].m)} r={5} />
            <text className="hg-etiket" x={x(t[at])} y={M.top - 16} textAnchor={anchor(at)}>
              {`${saat(t[at])}, ${metre(data[at].m)}`}
            </text>
          </g>
        )}
      </svg>
      {/* sr-only tabloya değil kaba verilir: tablo 1 piksele inmez, telefonda sayfayı taşırır */}
      <div className="sr-only">
        <table>
          <caption>Havanın karıştığı yükseklik, son 24 saat, illerin ortancası</caption>
          <thead>
            <tr>
              <th scope="col">Saat</th>
              <th scope="col">Metre</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.ts}>
                <td>{saat(d.ts)}</td>
                <td>{d.m}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
