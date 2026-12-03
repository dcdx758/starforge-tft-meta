import type { TftChampion, TftTrait } from '../../shared/index.js'

export interface ActiveTraitStatus {
  traitId: string
  name: string
  count: number
  activeTier: number
  activeBreakpoint: number | null
  nextBreakpoint: number | null
  neededForNext: number | null
}

export function calculateTraits(
  championIds: readonly string[],
  extraTraitCounts: Readonly<Record<string, number>>,
  champions: readonly TftChampion[],
  traits: readonly TftTrait[],
): ActiveTraitStatus[] {
  const championById = new Map<string, TftChampion>()
  for (const champ of champions) {
    championById.set(champ.id, champ)
  }

  const traitById = new Map<string, TftTrait>()
  for (const trait of traits) {
    traitById.set(trait.id, trait)
  }

  const counts = new Map<string, number>()
  const uniqueChampIds = new Set(championIds)
  for (const champId of uniqueChampIds) {
    const champ = championById.get(champId)
    if (!champ) continue
    for (const traitId of champ.traits) {
      counts.set(traitId, (counts.get(traitId) ?? 0) + 1)
    }
  }

  for (const [traitId, extra] of Object.entries(extraTraitCounts)) {
    if (extra > 0) {
      counts.set(traitId, (counts.get(traitId) ?? 0) + extra)
    }
  }

  const result: ActiveTraitStatus[] = []
  for (const [traitId, count] of counts.entries()) {
    const trait = traitById.get(traitId)
    const breakpoints = trait ? [...trait.breakpoints].sort((a, b) => a - b) : []

    let activeTier = 0
    let activeBreakpoint: number | null = null
    let nextBreakpoint: number | null = null

    for (let i = 0; i < breakpoints.length; i++) {
      const bp = breakpoints[i]
      if (count >= bp) {
        activeTier = i + 1
        activeBreakpoint = bp
      } else {
        nextBreakpoint = bp
        break
      }
    }

    result.push({
      traitId,
      name: trait?.name ?? traitId,
      count,
      activeTier,
      activeBreakpoint,
      nextBreakpoint,
      neededForNext: nextBreakpoint !== null ? nextBreakpoint - count : null,
    })
  }

  return result.sort((a, b) => {
    if (b.activeTier !== a.activeTier) return b.activeTier - a.activeTier
    if (b.count !== a.count) return b.count - a.count
    return a.name.localeCompare(b.name, 'zh-CN')
  })
}
