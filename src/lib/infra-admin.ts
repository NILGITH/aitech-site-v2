import 'server-only'
import { redirect } from 'next/navigation'
import { can, getAccess } from './access'

export async function requireInfra() {
  const a = await getAccess()
  if (!a) redirect('/admin/login')
  const admin = can(a, 'infogerance_admin')
  if (!admin && !can(a, 'infogerance')) redirect('/admin?refus=infogerance')
  return { a, admin }
}

export type Tech = { user_id: string; full_name: string; email: string | null; phone: string | null }
export type AdminTicket = {
  id: string; number: string; client_id: string | null; requester_name: string; requester_phone: string | null; requester_email: string | null; kind: string; option_label: string | null; suboption_label: string | null; priority: string; subject: string; description: string
  status: string; assigned_to: string | null; assigned_at: string | null; first_response_at: string | null; resolution: string | null; resolved_at: string | null; closed_at: string | null; archived_at: string | null; auto_assigned_at: string | null; source: string; created_at: string; updated_at: string
}
export type AdminEvent = { id: string; kind: string; side: string; author: string | null; body: string | null; internal: boolean; created_at: string; files?: { name: string; path: string; size: number; type: string }[] }
export const TICKET_COLS = 'id, number, client_id, requester_name, requester_phone, requester_email, kind, option_label, suboption_label, priority, subject, description, status, assigned_to, assigned_at, first_response_at, resolution, resolved_at, closed_at, archived_at, auto_assigned_at, source, created_at, updated_at'
