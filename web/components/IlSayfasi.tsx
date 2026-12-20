"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import HistoryCharts from "@/components/HistoryCharts";
import IlimDugmesi from "@/components/IlimDugmesi";

type Il = { plate: number; name: string };

const plaka = (n: number) => String(n).padStart(2, "0");

/**
 * İl sayfasının sabit kalan kısmı: önceki/sonraki il (plaka sırasıyla), il
 * seçici ve altta grafikler. İlin özeti (`children`) sunucudan gelir.
 *
 * İl değişimi gerçek bir sayfa geçişidir (router.push): başlık, özet ve sekme
 * adı birlikte değişir, tarayıcının geri düğmesi önceki ile döner.
 */
export default function IlSayfasi({ iller, children }: { iller: Il[]; children: ReactNode }) {
  const { plate } = useParams<{ plate: string }>();
  const router = useRouter();
  const [bekliyor, gecis] = useTransition();
  const il = iller.find((p) => p.plate === Number(plate));
  const alfabetik = useMemo(() => [...iller].sort((a, b) => a.name.localeCompare(b.name, "tr")), [iller]);

  // Sunucu yanıtını beklerken seçim kutusu eski ile geri zıplamasın
  const [secim, setSecim] = useState(il?.plate);
  useEffect(() => setSecim(il?.plate), [il?.plate]);

  if (!il) return <>{children}</>; // geçersiz plaka: 404 sayfası

  const i = il.plate - 1; // liste plaka sırasında, 1–81
  const onceki = iller[(i + iller.length - 1) % iller.length];
  const sonraki = iller[(i + 1) % iller.length];

  return (
    <>
      <nav className="iu-gezinti" aria-label="İller arasında geçiş">
        <Link href={`/il/${onceki.plate}`} className="iu-komsu" aria-label={`Önceki il: ${onceki.name}, plaka ${onceki.plate}`}>
          <Ok yon="sol" />
          <small>{plaka(onceki.plate)}</small>
          <span>{onceki.name}</span>
        </Link>
        <label className="iu-secici">
          <span className="sr-only">İl seçin</span>
          <select
            value={secim}
            onChange={(e) => {
              const n = Number(e.target.value);
              setSecim(n);
              gecis(() => router.push(`/il/${n}`));
            }}
          >
            {alfabetik.map((p) => (
              <option key={p.plate} value={p.plate}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <Link href={`/il/${sonraki.plate}`} className="iu-komsu sonraki" aria-label={`Sonraki il: ${sonraki.name}, plaka ${sonraki.plate}`}>
          <small>{plaka(sonraki.plate)}</small>
          <span>{sonraki.name}</span>
          <Ok yon="sag" />
        </Link>
      </nav>

      <div className={bekliyor ? "iu-bekliyor" : undefined} aria-busy={bekliyor}>
        {children}
      </div>

      <div className="iu-eylemler">
        <Link href={`/harita?il=${il.plate}&katman=trafik`} className="button">
          Haritada gör
        </Link>
        <IlimDugmesi plate={il.plate} name={il.name} iller={iller} />
      </div>

      <HistoryCharts plate={il.plate} name={il.name} />
    </>
  );
}

function Ok({ yon }: { yon: "sol" | "sag" }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={yon === "sol" ? "m15 5-7 7 7 7" : "m9 5 7 7-7 7"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
