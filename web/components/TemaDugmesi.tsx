"use client";

import { useSyncExternalStore } from "react";
import { IconMoon, IconSun } from "@/components/Icons";
import { temaSec } from "@/lib/erisilebilirlik";
import { currentTheme, onThemeChange, type Theme } from "@/lib/palette";

/**
 * Üst menüdeki açık/koyu tema düğmesi. Ayrı bir kaydı yoktur: erişilebilirlik
 * panelindeki "Tema" ayarını değiştirir (lib/erisilebilirlik.ts, temaSec).
 *
 * Simge, basınca geçilecek temadır: açıkken ay, koyuyken güneş. Sunucu temayı
 * bilmediği için ikisi de çizilir, hangisinin görüneceğini CSS seçer; sayfa
 * açılırken yanlış simge görünmez.
 */
export default function TemaDugmesi() {
  const tema = useSyncExternalStore<Theme | null>(onThemeChange, currentTheme, () => null);
  const ad = tema === null ? "Açık ya da koyu temaya geç" : tema === "dark" ? "Açık temaya geç" : "Koyu temaya geç";
  return (
    <button
      type="button"
      className="tema-dugme"
      aria-label={ad}
      title={ad}
      onClick={() => temaSec(currentTheme() === "dark" ? "light" : "dark")}
    >
      <IconMoon size={21} className="tema-ay" />
      <IconSun size={21} className="tema-gunes" />
    </button>
  );
}