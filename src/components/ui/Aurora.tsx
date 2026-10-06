/**
 * Animated aurora backdrop with a financial "market motion" layer for
 * authentication screens. All animation lives in reusable CSS
 * (globals.css) and is disabled under prefers-reduced-motion.
 * Locked to the viewport height — auth pages never scroll.
 */

// One seamless tile of the market scene: grid, candlesticks and a rising
// price line. Starts and ends at the same y so two copies loop invisibly.
function MarketTile() {
  return (
    <svg viewBox="0 0 1200 400" preserveAspectRatio="none" aria-hidden="true">
      {/* grid */}
      <g className="fin-grid">
        {[80, 160, 240, 320].map(y => <line key={`h${y}`} x1="0" y1={y} x2="1200" y2={y} />)}
        {[150, 300, 450, 600, 750, 900, 1050].map(x => <line key={`v${x}`} x1={x} y1="0" x2={x} y2="400" />)}
      </g>
      {/* candlesticks */}
      <g className="fin-candles">
        {[
          [40, 250, 90], [130, 220, 120], [220, 270, 70], [310, 190, 140],
          [400, 230, 100], [490, 160, 170], [580, 210, 120], [670, 140, 190],
          [760, 200, 130], [850, 120, 210], [940, 180, 150], [1030, 100, 230], [1120, 150, 180],
        ].map(([x, y, h], i) => (
          <g key={i}>
            <line x1={x + 14} y1={y - 24} x2={x + 14} y2={y + h + 24} />
            <rect x={x} y={y} width="28" height={h} rx="3" />
          </g>
        ))}
      </g>
      {/* area under the price line */}
      <path
        className="fin-area"
        d="M0,300 L100,260 L200,285 L300,215 L400,245 L500,170 L600,205 L700,140 L800,180 L900,110 L1000,160 L1100,230 L1200,300 L1200,400 L0,400 Z"
      />
      {/* price line */}
      <path
        className="fin-line"
        d="M0,300 L100,260 L200,285 L300,215 L400,245 L500,170 L600,205 L700,140 L800,180 L900,110 L1000,160 L1100,230 L1200,300"
      />
    </svg>
  )
}

export function AuroraBackground({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative h-dvh overflow-hidden aurora-bg">
      <div className="aurora-blob aurora-blob-tr" aria-hidden="true" />
      <div className="aurora-blob aurora-blob-bl" aria-hidden="true" />
      <div className="fin-motion" aria-hidden="true">
        <div className="fin-track">
          <MarketTile />
          <MarketTile />
        </div>
      </div>
      <div className="relative z-10 h-full flex items-center justify-center p-4 overflow-hidden">
        {children}
      </div>
    </div>
  )
}
