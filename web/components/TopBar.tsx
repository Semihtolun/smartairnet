"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Harita", match: (p: string) => p === "/" },
  { href: "/il/61", label: "İl grafikleri", match: (p: string) => p.startsWith("/il/") },
  { href: "/hakkinda", label: "Veri ve yöntem", match: (p: string) => p.startsWith("/hakkinda") },
];

export default function TopBar() {
  const pathname = usePathname() ?? "/";
  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="SmartAirNet ana sayfa">
        <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
          <circle cx="11" cy="11" r="10" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M5 9h8.5a2 2 0 1 0-2-2M5 13h11a2 2 0 1 1-2 2" fill="none" stroke="currentColor"
            strokeWidth="1.6" strokeLinecap="round" />
        </svg>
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
