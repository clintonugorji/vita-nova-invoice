/**
 * Animated aurora backdrop for authentication screens.
 * All animation lives in reusable CSS (globals.css) and is disabled
 * under prefers-reduced-motion.
 */
export function AuroraBackground({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden aurora-bg">
      <div className="aurora-blob aurora-blob-tr" aria-hidden="true" />
      <div className="aurora-blob aurora-blob-bl" aria-hidden="true" />
      <div className="relative z-10 min-h-screen flex items-center justify-center p-4">
        {children}
      </div>
    </div>
  )
}
