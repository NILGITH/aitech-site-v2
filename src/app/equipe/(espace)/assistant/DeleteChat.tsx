'use client'
import { useRouter } from 'next/navigation'
import { deleteConversation } from '@/app/tasks-actions'

export default function DeleteChat({ id, current }: { id: string; current: boolean }) {
  const router = useRouter()
  return <button type="button" className="chat-del" aria-label="Supprimer cette discussion" title="Supprimer" onClick={async () => {
    if (!window.confirm('Supprimer définitivement cette discussion ?')) return
    await deleteConversation(id); if (current) router.push('/equipe/assistant'); else router.refresh()
  }}>×</button>
}
