"use client";

import { useState } from "react";
import { favoriAyarla, useFavoriIl } from "@/lib/ilim";

/**
 * "İlim olarak kaydet" (il kartı ve il grafikleri sayfası).
 *
 * Tek favori il: başka ili kaydetmek öncekinin yerine geçer, aynı ile
 * yeniden basmak kaydı kaldırır. Durum renkten bağımsız da belli: yazı
 * değişir ("kaydet" / "kayıtlı"), yıldız dolar, aria-pressed değişir ve
 * ekran okuyucuya sonuç duyurulur.
 */

const IconYildiz = ({ dolu }: { dolu: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8Z"
      fill={dolu ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  </svg>
);

export default function IlimDugmesi({
  plate,
  name,
  iller,
  className,
}: {
  plate: number;
  name: string;
  /** Önceki favorinin adını duyurmak için. */
  iller?: { plate: number; name: string }[];
  className?: string;
}) {
  const favori = useFavoriIl();
  const kayitli = favori === plate;
  const [duyuru, setDuyuru] = useState("");

  const degistir = () => {
    if (kayitli) {
      favoriAyarla(null);
      setDuyuru(`${name} artık ilim olarak kayıtlı değil.`);
    } else {
      const onceki = favori != null ? iller?.find((i) => i.plate === favori)?.name : undefined;
      favoriAyarla(plate);
      setDuyuru(`${name} ilim olarak kaydedildi${onceki ? `, ${onceki} yerine` : ""}. Kaldırmak için düğmeye yeniden basın.`);
    }
  };

  return (
    <>
      <button
        type="button"
        className={`ilim-dugme${kayitli ? " kayitli" : ""}${className ? ` ${className}` : ""}`}
        aria-pressed={kayitli}
        onClick={degistir}
      >
        <IconYildiz dolu={kayitli} />
        <span>{kayitli ? "İlim olarak kayıtlı" : "İlim olarak kaydet"}</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {duyuru}
      </span>
    </>
  );
}

/** Harita sayfasında aramanın yanında: "İlim: Trabzon". Favori yoksa görünmez. */
export function IlimKisayolu({
  iller,
  onSelect,
}: {
  iller: { plate: number; name: string }[];
  onSelect: (plate: number) => void;
}) {
  const favori = useFavoriIl();
  const il = favori != null ? iller.find((i) => i.plate === favori) : undefined;
  if (!il) return null;
  return (
    <button type="button" className="ilim-kisayol" onClick={() => onSelect(il.plate)}>
      <IconYildiz dolu />
      <span>
        İlim: <b>{il.name}</b>
      </span>
    </button>
  );
}
