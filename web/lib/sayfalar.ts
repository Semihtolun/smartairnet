"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { grafikIli, ilimDegisince, VARSAYILAN_IL } from "@/lib/ilim";

/**
 * Sitenin sayfaları: üst menü (TopBar) ve alt bilgi (AltBilgi) aynı listeyi
 * kullanır. `kisa`: dar telefonda menü tek satıra sığsın (globals.css, .ad-kisa).
 */
const SAYFALAR: { href: string; label: string; kisa?: string; match: (p: string) => boolean }[] = [
  { href: "/", label: "Proje", match: (p) => p === "/" },
  { href: "/harita", label: "Harita", match: (p) => p.startsWith("/harita") },
  { href: "/il", label: "İl grafikleri", kisa: "Grafikler", match: (p) => p.startsWith("/il/") },
  { href: "/hakkinda", label: "Veri ve yöntem", kisa: "Yöntem", match: (p) => p.startsWith("/hakkinda") },
];

export function useSayfalar(): { href: string; label: string; kisa?: string; aktif: boolean }[] {
  const pathname = usePathname() ?? "/";
  // "İl grafikleri": kayıtlı il → son bakılan il → 61 (lib/ilim.ts). İlk çizimde
  // sunucuyla aynı olsun diye 61; kayıt useEffect içinde okunur (hydration).
  const [ilPlaka, setIlPlaka] = useState(VARSAYILAN_IL);
  useEffect(() => {
    const guncelle = () => setIlPlaka(grafikIli());
    guncelle();
    return ilimDegisince(guncelle);
  }, [pathname]);

  return SAYFALAR.map(({ href, label, kisa, match }) => ({
    href: href === "/il" ? `/il/${ilPlaka}` : href,
    label,
    kisa,
    aktif: match(pathname),
  }));
}