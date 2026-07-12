import { AuroraBackground } from '@/components/ui/Aurora'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuroraBackground>{children}</AuroraBackground>
}
