/** Pièces jointes déclarées par le navigateur (déjà déposées dans le dossier du ticket) : on ne garde que celles de ce ticket. */
export function parseFiles(v: FormDataEntryValue | null, ticket: string) {
  try {
    const a = JSON.parse(String(v ?? '[]')) as { name?: unknown; path?: unknown; size?: unknown; type?: unknown }[]
    return (Array.isArray(a) ? a : []).filter((x) => typeof x.path === 'string' && x.path.startsWith(`${ticket}/`) && !x.path.includes('..')).slice(0, 5)
      .map((x) => ({ name: String(x.name ?? 'fichier').slice(0, 160), path: String(x.path).slice(0, 290), size: Number(x.size) || 0, type: String(x.type ?? '').slice(0, 100) }))
  } catch { return [] }
}


export const PJ_BUCKET = 'infra-pj'
export const PJ_MAX = 15 * 1024 * 1024
export const PJ_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain', 'text/csv', 'application/zip', 'application/x-zip-compressed', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']
