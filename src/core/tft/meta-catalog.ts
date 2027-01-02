import type { TftChampionBuildStats, TftCompGuide, TftMetaPayload, TftStaticDataset } from '../../shared/index.js'
import { deriveLineupStats } from './meta-statistics.js'

export type MetaCatalog = Pick<TftStaticDataset, 'setNumber' | 'patch' | 'champions' | 'items' | 'traits' | 'augments'>
type EntityType = 'champion' | 'item' | 'trait' | 'augment'
type EntityLookup = (id: string) => { id: string } | undefined
const explicitSetNumber = (id: string) => Number(/^(?:TFT|DA_)(\d+)_/i.exec(id)?.[1]) || undefined

function alias(id: string): string {
  return id.replace(/^(?:TFT\d*_(?:Augment_|Item_)?|DA_(?:Component_|\d+_)?)/i, '')
    .replace(/[^a-z0-9]/gi, '').toLowerCase()
}

export function catalogLookup<T extends { id: string; apiName: string }>(entries: readonly T[], setNumber: number) {
  const exact = new Map<string, T | null>()
  const aliases = new Map<string, T | null>()
  for (const entry of entries) {
    for (const id of [entry.id, entry.apiName]) {
      if (!id) continue
      const exactKey = id.toLowerCase()
      if (!exact.has(exactKey)) exact.set(exactKey, entry)
      else if (exact.get(exactKey) !== entry) exact.set(exactKey, null)
      const key = alias(id)
      if (!key) continue
      if (!aliases.has(key)) aliases.set(key, entry)
      else if (aliases.get(key) !== entry) aliases.set(key, null)
    }
  }
  return (raw: string): T | undefined => {
    if (typeof raw !== 'string') return undefined
    const id = raw.trim()
    const key = id.toLowerCase()
    if (exact.has(key)) return exact.get(key) ?? undefined
    const explicitSet = explicitSetNumber(id)
    if (explicitSet && explicitSet !== setNumber) return undefined
    return aliases.get(alias(id)) ?? undefined
  }
}

export function sanitizeMeta(payload: TftMetaPayload, catalog: MetaCatalog): TftMetaPayload {
  return cleanEntities(payload, {
    champion: catalogLookup(catalog.champions.filter(({ cost }) => cost > 0), catalog.setNumber),
    item: catalogLookup(catalog.items, catalog.setNumber),
    trait: catalogLookup(catalog.traits, catalog.setNumber),
    augment: catalogLookup(catalog.augments, catalog.setNumber),
  }, catalog)
}

export function sanitizeHistoricalMeta(payload: TftMetaPayload, current?: MetaCatalog): TftMetaPayload {
  const knownTypes = new Map<string, Set<EntityType>>()
  const nonShopChampions = new Set<string>()
  const record = (type: EntityType, entries: readonly { id: string; apiName: string }[]) => {
    for (const { id, apiName } of entries) {
      for (const key of [id.toLowerCase(), apiName.toLowerCase()]) {
        const types = knownTypes.get(key) ?? new Set<EntityType>()
        types.add(type)
        knownTypes.set(key, types)
      }
    }
  }
  if (current) {
    record('champion', current.champions)
    record('item', current.items)
    record('trait', current.traits)
    record('augment', current.augments)
    for (const entry of current.champions) {
      if (entry.cost !== 0) continue
      nonShopChampions.add(entry.id.toLowerCase())
      nonShopChampions.add(entry.apiName.toLowerCase())
    }
  }
  // A different patch gives evidence for explicit IDs, but cannot rule out previously active entities.
  const allow = (type: EntityType): EntityLookup => (id) => {
    const set = explicitSetNumber(id)
    if (set !== undefined && set !== payload.setNumber) return undefined
    const key = id.toLowerCase()
    if (type === 'champion' && nonShopChampions.has(key) && current?.setNumber === payload.setNumber) return undefined
    const known = knownTypes.get(key)
    if (known?.has(type)) return { id }
    const declared = /^(?:tft\d*_|da_(?:\d+_)?)?(augment|item|trait)_/.exec(key)?.[1] ??
      (key.startsWith('da_component_') ? 'item' : undefined)
    return known || declared && declared !== type ? undefined : { id }
  }
  return cleanEntities(payload, { champion: allow('champion'), item: allow('item'), trait: allow('trait'), augment: allow('augment') })
}

function cleanEntities(
  payload: TftMetaPayload,
  { champion, item, trait, augment }: Record<EntityType, EntityLookup>,
  catalog?: MetaCatalog,
): TftMetaPayload {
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
    const seenFlex = new Set<string>()
    const flexUnits = guide.flexUnits?.flatMap((entry) => {
      const championId = champion(entry.championId)?.id
      if (!championId || seenFlex.has(championId)) return []
      seenFlex.add(championId)
      return [{ ...entry, championId }]
    })
    return [{ ...guide, stages, coreCarryIds: ids(guide.coreCarryIds, champion),
      recommendedAugmentIds: ids(guide.recommendedAugmentIds, augment),
      ...(flexUnits !== undefined ? (flexUnits.length ? { flexUnits } : { flexUnits: undefined }) : {}),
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
  if (payload.statsOrigin === 'lineup-derived' && catalog) return { ...result, ...deriveLineupStats(comps, catalog) }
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
