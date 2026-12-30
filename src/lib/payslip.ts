export type Rubrique = { label: string; kind: 'gain' | 'retenue'; amount: number }

/** Lit les rubriques libres d'un bulletin (jsonb) en écartant tout ce qui est mal formé. */
export function parseRubriques(raw: unknown): Rubrique[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((r) => {
    const o = r as Partial<Rubrique> | null
    const amount = Number(o?.amount)
    const label = String(o?.label ?? '').trim().slice(0, 120)
    if (!label || !Number.isFinite(amount) || amount < 0) return []
    return [{ label, kind: o?.kind === 'retenue' ? 'retenue' as const : 'gain' as const, amount }]
  }).slice(0, 40)
}

export type SlipAmounts = { base: number; bonus: number; deductions: number; lines: Rubrique[] }
export const slipGains = (s: SlipAmounts) => s.base + s.bonus + s.lines.filter((l) => l.kind === 'gain').reduce((n, l) => n + l.amount, 0)
export const slipRetenues = (s: SlipAmounts) => s.deductions + s.lines.filter((l) => l.kind === 'retenue').reduce((n, l) => n + l.amount, 0)
export const slipNet = (s: SlipAmounts) => slipGains(s) - slipRetenues(s)
