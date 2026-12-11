export const metadata = { manifest: '/api/manifest?app=assistance', appleWebApp: { capable: true, title: 'Assistance AITECH', statusBarStyle: 'default' as const } }

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
