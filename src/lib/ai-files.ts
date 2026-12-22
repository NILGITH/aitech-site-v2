import 'server-only'
import { simpleParser } from 'mailparser'
import type { AiDoc } from './ai'

/** Taille maximale d'un fichier envoyé à l'IA (la limite des actions serveur est de 4 Mo). */
export const MAX_AI_FILE = 3.8 * 1024 * 1024
export const AI_FILE_ACCEPT = '.pdf,.docx,.eml,.txt,.md,.csv,.html,.htm,.png,.jpg,.jpeg,.webp'
const IMAGE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

export type Upload = { ok: true; doc: AiDoc; label: string } | { ok: false; message: string } | { ok: true; doc: null; label: '' }

/**
 * Lit un fichier déposé dans un formulaire (champ `file`) et le prépare pour l'IA :
 * PDF et images sont transmis tels quels, Word / e-mail / texte sont convertis en texte.
 * Renvoie `doc: null` quand aucun fichier n'a été joint.
 */
export async function readUpload(fd: FormData, field = 'file'): Promise<Upload> {
  const file = fd.get(field)
  if (!(file instanceof File) || file.size === 0) return { ok: true, doc: null, label: '' }
  if (file.size > MAX_AI_FILE) return { ok: false, message: 'Fichier trop lourd (3,8 Mo maximum). Réduisez-le ou collez seulement le texte utile.' }
  const buf = Buffer.from(await file.arrayBuffer())
  const name = file.name || 'document'
  const ext = name.toLowerCase().split('.').pop() ?? ''
  const label = name.slice(0, 80)
  try {
    if (ext === 'pdf') return { ok: true, doc: { kind: 'pdf', base64: buf.toString('base64'), name }, label }
    if (IMAGE[ext]) return { ok: true, doc: { kind: 'image', base64: buf.toString('base64'), mime: IMAGE[ext], name }, label }
    if (ext === 'docx') {
      const mammoth = await import('mammoth')
      return { ok: true, doc: { kind: 'text', text: (await mammoth.extractRawText({ buffer: buf })).value.slice(0, 120000) }, label }
    }
    if (ext === 'eml') {
      const p = await simpleParser(buf)
      const head = `E-mail de ${p.from?.text ?? ''} · objet : ${p.subject ?? ''} · date : ${p.date?.toISOString().slice(0, 10) ?? ''}`
      return { ok: true, doc: { kind: 'text', text: `${head}\n${(p.text ?? '').slice(0, 100000)}` }, label }
    }
    if (/^(txt|md|csv|html?)$/.test(ext)) return { ok: true, doc: { kind: 'text', text: buf.toString('utf8').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').slice(0, 120000) }, label }
  } catch { return { ok: false, message: 'Le fichier est illisible. Collez son texte à la place.' } }
  return { ok: false, message: 'Format non pris en charge : PDF, image (PNG, JPG, WebP), Word (.docx), e-mail (.eml) ou texte.' }
}
