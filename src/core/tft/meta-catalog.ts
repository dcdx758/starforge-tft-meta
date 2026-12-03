import type { TftChampionBuildStats, TftCompGuide, TftMetaPayload, TftStaticDataset } from '../../shared/index.js'
import { deriveLineupStats } from './meta-statistics.js'

function alias(id: string): string {
  return id.replace(/^(?:TFT\d*_(?:Augment_|Item_)?|DA_(?:Component_|\d+_)?)/i, '')
    .replace(/[^a-z0-9]/gi, '').toLowerCase()
}

export function catalogLookup<T extends { id: string; apiName: string }>(entries: readonly T[], setNumber: number) {
  const exact = new Map<string, T>()
  const aliases = new Map<string, T | null>()
  for (const entry of entries) {
    for (const id of [entry.id, entry.apiName]) {
      exact.set(id.toLowerCase(), entry)
      const key = alias(id)
      if (!key) continue
      if (!aliases.has(key)) aliases.set(key, entry)
      else if (aliases.get(key) !== entry) aliases.set(key, null)
    }
  }
  return (raw: string): T | undefined => {
    if (typeof raw !== 'string') return undefined
    const id = raw.trim()
    const known = exact.get(id.toLowerCase())
    if (known) return known
    const explicitSet = /^(?:TFT|DA_)(\d+)_/i.exec(id)?.[1]
    if (explicitSet && Number(explicitSet) !== setNumber) return undefined
    return aliases.get(alias(id)) ?? undefined
  }
}

export function sanitizeMeta(payload: TftMetaPayload, catalog: TftStaticDataset): TftMetaPayload {
  const champion = catalogLookup(catalog.champions.filter(({ cost }) => cost > 0), catalog.setNumber)
  const item = catalogLookup(catalog.items, catalog.setNumber)
  const trait = catalogLookup(catalog.traits, catalog.setNumber)
  const augment = catalogLookup(catalog.augments, catalog.setNumber)
  const ids = (values: readonly string[], lookup: (id: string) => { id: string } | undefined) =>
    [...new Set(values.flatMap((id) => lookup(id)?.id ?? []))]
  const ranked = <T extends { id: string }>(values: readonly T[], lookup: (id: string) => { id: string } | undefined): T[] => {
    const seen = new Set<string>()
    return values.flatMap((entry) => {
      const id = lookup(entry.id)?.id
      if (!id || seen.has(id)) return []
      seen.add(id)
      return [{ ...entry, id }]
    })
  }
  const comps = payload.comps.flatMap((guide): TftCompGuide[] => {
    const board = (units: TftCompGuide['stages']['late']) => units.flatMap((unit) => {
      const championId = champion(unit.championId)?.id
      return championId ? [{ ...unit, championId, items: unit.items.flatMap((id) => item(id)?.id ?? []),
        extraTraitIds: unit.extraTraitIds && ids(unit.extraTraitIds, trait) }] : []
    })
    const stages = { early: board(guide.stages.early), mid: board(guide.stages.mid), late: board(guide.stages.late) }
    if (guide.stages.late.length && !stages.late.length) return []
    const official = guide.official
    return [{ ...guide, stages, coreCarryIds: ids(guide.coreCarryIds, champion),
      recommendedAugmentIds: ids(guide.recommendedAugmentIds, augment),
      official: official && { ...official,
        alternativeAugmentIds: official.alternativeAugmentIds && ids(official.alternativeAugmentIds, augment),
        equipment: official.equipment?.flatMap((entry) => {
          const championId = champion(entry.championId)?.id
          return championId ? [{ ...entry, championId, primary: ids(entry.primary, item), alternatives: ids(entry.alternatives, item) }] : []
        }),
      },
    }]
  })
  const build = <T extends TftChampionBuildStats>(entry: T): T => ({ ...entry,
    topItems: ranked(entry.topItems, item), partners: ranked(entry.partners, champion),
    itemCombinations: entry.itemCombinations.flatMap((combo) => {
      const parts = combo.itemIds.map((id) => item(id)?.id)
      return parts.every((id) => id !== undefined) ? [{ ...combo, itemIds: parts as typeof combo.itemIds }] : []
    }),
  })
  const result = { ...payload, comps,
    augmentTiers: ranked(payload.augmentTiers.map((entry) => ({ ...entry, id: entry.augmentId })), augment)
      .map(({ id, ...entry }) => ({ ...entry, augmentId: id })),
  }
  if (payload.statsOrigin === 'lineup-derived') return { ...result, ...deriveLineupStats(comps, catalog) }
  return { ...result,
    championStats: payload.championStats && ranked(payload.championStats, champion).map((entry) =>
      ({ ...build(entry), stars: entry.stars.map(build) })),
    itemStats: payload.itemStats && ranked(payload.itemStats, item).map((entry) => ({ ...entry, carriers: ranked(entry.carriers, champion) })),
    traitStats: payload.traitStats && ranked(payload.traitStats, trait),
    earlyBoardStats: payload.earlyBoardStats?.flatMap((entry) => {
      const championIds = ids(entry.championIds, champion)
      return championIds.length ? [{ ...entry, championIds, traitIds: ids(entry.traitIds, trait) }] : []
    }),
  }
}
