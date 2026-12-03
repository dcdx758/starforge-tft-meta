import type { TftBoardUnit, TftCompGuide, TftCompStage, TftItem } from '../../shared/index.js'

export function getCompStageUnits(
  comp: TftCompGuide,
  stage: TftCompStage,
): TftBoardUnit[] {
  const units = comp.stages[stage]
  if (units && units.length > 0) {
    return units
  }
  return comp.stages.late
}

export function getCompUniqueChampionIds(
  comp: TftCompGuide,
  stage: TftCompStage = 'late',
): string[] {
  const seen = new Set<string>()
  for (const unit of getCompStageUnits(comp, stage)) {
    seen.add(unit.championId)
  }
  return [...seen]
}

export function compRhythm(guide: TftCompGuide): NonNullable<NonNullable<TftCompGuide['official']>['rhythm']> {
  if (guide.playstyle) return guide.playstyle
  if (guide.official?.rhythm) return guide.official.rhythm
  const tags = guide.tags.join(' ')
  if (/追三|赌狗|低费追/.test(tags)) return '赌狗追三'
  if (/高费|九五|速9/.test(tags)) return '高费九五'
  if (/速\s*8|速八/.test(tags)) return '速8'
  return '常规运营'
}

export function compTraitBonuses(units: readonly TftBoardUnit[]): Record<string, number> {
  const bonuses = new Map<string, number>()
  for (const unit of units) {
    for (const id of unit.extraTraitIds ?? []) bonuses.set(id, (bonuses.get(id) ?? 0) + 1)
  }
  return Object.fromEntries(bonuses)
}

export function carouselPriorities(guide: TftCompGuide, items: readonly TftItem[]) {
  const itemById = new Map(items.map((item) => [item.id, item]))
  const totals = new Map<string, number>()
  const units = getCompStageUnits(guide, 'late')
  const recommendations = new Map(guide.official?.equipment?.map((entry) => [entry.championId, entry.primary]))
  for (const unit of units) {
    for (const id of unit.items.length ? unit.items : recommendations.get(unit.championId) ?? []) {
      const item = itemById.get(id)
      for (const component of item?.composition ?? (item?.isComponent ? [id] : [])) {
        totals.set(component, (totals.get(component) ?? 0) + 1)
      }
    }
  }
  return [...totals].map(([id, count]) => ({ item: itemById.get(id), count }))
    .filter((entry): entry is { item: TftItem; count: number } => !!entry.item)
    .sort((a, b) => b.count - a.count || a.item.name.localeCompare(b.item.name, 'zh-CN'))
}

export function toggleCompPinned(comp: TftCompGuide): TftCompGuide {
  return {
    ...comp,
    pinned: !comp.pinned,
  }
}

export function sortCompGuides(comps: readonly TftCompGuide[]): TftCompGuide[] {
  const tierWeight: Record<TftCompGuide['tier'], number> = {
    D: 4,
    S: 0,
    A: 1,
    B: 2,
    C: 3,
  }
  return [...comps].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
    if (pinDiff !== 0) return pinDiff
    const tierDiff = tierWeight[a.tier] - tierWeight[b.tier]
    if (tierDiff !== 0) return tierDiff
    return a.name.localeCompare(b.name, 'zh-CN')
  })
}

export function toggleOwnedUnitChecklist(
  ownedUnitCounts: Readonly<Record<string, number>>,
  championId: string,
  targetCopies = 1,
): Record<string, number> {
  const current = ownedUnitCounts[championId] ?? 0
  const next = { ...ownedUnitCounts }
  if (current >= targetCopies) {
    delete next[championId]
  } else {
    next[championId] = targetCopies
  }
  return next
}
