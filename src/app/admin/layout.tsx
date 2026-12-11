import InstallApp from '@/components/InstallApp'

export const metadata = { manifest: '/api/manifest?app=bo', appleWebApp: { capable: true, title: 'AITECH BO', statusBarStyle: 'black-translucent' as const } }

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return <>{children}<InstallApp className="install-app bo" /></>
}
