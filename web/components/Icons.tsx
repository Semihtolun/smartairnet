/**
 * Sitenin konusuna gönderme yapan küçük ikonlar. Hepsi currentColor ile
 * çizilir; renk bağlamdan gelir, veri renkleriyle karışmaz.
 */

type P = { size?: number; className?: string };

/** Logo: dairede iki rüzgâr kıvrımı ve bir ölçüm noktası. */
export function BrandMark({ size = 28, className }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="var(--accent)" />
      <g fill="none" stroke="var(--on-accent)" strokeWidth="2.2" strokeLinecap="round">
        <path d="M7 13.5h11.5a3.5 3.5 0 1 0-3.5-3.5" />
        <path d="M7 19h15a3.5 3.5 0 1 1-3.5 3.5" />
      </g>
      <circle cx="24.5" cy="13.5" r="2" fill="var(--on-accent)" />
    </svg>
  );
}

function Svg({ size = 16, className, children }: P & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const IconWind = (p: P) => (
  <Svg {...p}>
    <path d="M3 9h11a3 3 0 1 0-3-3" />
    <path d="M3 14h15a3 3 0 1 1-3 3" />
    <path d="M3 19h6" />
  </Svg>
);

/** Yol: iki kenar ve kesik orta çizgi. */
export const IconRoad = (p: P) => (
  <Svg {...p}>
    <path d="M8 3 5 21" />
    <path d="M16 3l3 18" />
    <path d="M12 4v3M12 10.5v3M12 17v3" />
  </Svg>
);

export const IconThermo = (p: P) => (
  <Svg {...p}>
    <path d="M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0Z" />
    <path d="M12 9v7" />
  </Svg>
);

export const IconSun = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </Svg>
);

export const IconMoon = (p: P) => (
  <Svg {...p}>
    <path d="M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2Z" />
  </Svg>
);

export const IconInfo = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </Svg>
);

/**
 * Rüzgâr oku: `to` rüzgârın estiği yöne doğru açı (derece, kuzey 0,
 * saat yönünde). Meteorolojik yön "nereden" olduğu için çağıran 180 ekler.
 */
export function WindArrow({ to, size = 14 }: { to: number; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${to}deg)` }}>
      <path
        d="M12 3 18 19l-6-3.5L6 19Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}
