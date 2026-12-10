"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/Icons";

const LINKS = [
  { href: "/", label: "Proje", match: (p: string) => p === "/" },
  { href: "/harita", label: "Harita", match: (p: string) => p.startsWith("/harita") },
  { href: "/il/61", label: "İl grafikleri", match: (p: string) => p.startsWith("/il/") },
  { href: "/hakkinda", label: "Veri ve yöntem", match: (p: string) => p.startsWith("/hakkinda") },
];

export default function TopBar() {
  const pathname = usePathname() ?? "/";
  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="SmartAirNet ana sayfa">
        <BrandMark size={26} />
        <span>SmartAirNet</span>
      </Link>
      <nav aria-label="Ana menü">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={l.match(pathname) ? "active" : ""}
            aria-current={l.match(pathname) ? "page" : undefined}
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
