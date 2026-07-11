export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-aurora relative min-h-screen flex items-center justify-center p-4 overflow-hidden">
      {/* Soft brand-gradient glow, echoing the Reycord mark */}
      <div className="animate-blob absolute -top-40 -right-40 w-[32rem] h-[32rem] rounded-full bg-gradient-to-br from-amber-300/40 to-rose-400/30 blur-3xl" aria-hidden />
      <div className="animate-blob-slow absolute -bottom-40 -left-40 w-[32rem] h-[32rem] rounded-full bg-gradient-to-tr from-violet-400/30 to-rose-300/20 blur-3xl" aria-hidden />
      <div className="relative z-10 w-full flex justify-center">{children}</div>
    </div>
  )
}
