import LoginForm from './LoginForm'

export const metadata = { title: 'Mon espace équipe', robots: { index: false } }

export default function Page() {
  return (
    <main className="section">
      <div className="wrap" style={{ maxWidth: 480 }}>
        <LoginForm />
      </div>
    </main>
  )
}
