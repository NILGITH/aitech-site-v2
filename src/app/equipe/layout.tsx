import InstallApp from '@/components/InstallApp'

export const metadata = { manifest: '/api/manifest?app=equipe', appleWebApp: { capable: true, title: 'Mon espace', statusBarStyle: 'black-translucent' as const } }

export default function EquipeRoot({ children }: { children: React.ReactNode }) {
  return <>{children}<InstallApp className="install-app bo" /></>
}
