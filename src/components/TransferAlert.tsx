'use client'
import { useTransition } from 'react'
import { ackTransfers } from '@/app/tasks-actions'
import { shortDate } from '@/lib/tasks'

/** Bandeau visible : tâches qu'un collègue vient de vous transférer. */
export default function TransferAlert({ items }: { items: { id: string; title: string; by: string; note: string; day: string }[] }) {
  const [pending, start] = useTransition()
  return (
    <div className="tk-alert" role="alert">
      <strong>{items.length > 1 ? `${items.length} tâches vous ont été transférées` : 'Une tâche vous a été transférée'}</strong>
      <ul>
        {items.map((i) => <li key={i.id}><b>{i.title}</b> · par {i.by || 'un collègue'} · pour le {shortDate(i.day)}{i.note ? <> · « {i.note} »</> : null}</li>)}
      </ul>
      <button type="button" className="btn small" disabled={pending} onClick={() => start(() => ackTransfers())}>{pending ? '…' : "J'ai vu"}</button>
    </div>
  )
}
