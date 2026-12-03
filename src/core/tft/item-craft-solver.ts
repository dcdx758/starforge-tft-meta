import type { TftItem } from '../../shared/index.js'

export interface CraftableItemCandidate {
  item: TftItem
  ingredients: [string, string]
  isDesiredByComp: boolean
  desiredPriority: number
}

export function solveCraftableItems(
  ownedComponentIds: readonly string[],
  items: readonly TftItem[],
  desiredItemIds: readonly string[],
): CraftableItemCandidate[] {
  const compCounts = new Map<string, number>()
  for (const id of ownedComponentIds) {
    compCounts.set(id, (compCounts.get(id) ?? 0) + 1)
  }

  const desiredRank = new Map<string, number>()
  desiredItemIds.forEach((id, idx) => {
    if (!desiredRank.has(id)) {
      desiredRank.set(id, idx)
    }
  })

  const craftable: CraftableItemCandidate[] = []
  for (const item of items) {
    if (item.isComponent || !item.composition) continue
    const [a, b] = item.composition
    const canCraft =
      a === b
        ? (compCounts.get(a) ?? 0) >= 2
        : (compCounts.get(a) ?? 0) >= 1 && (compCounts.get(b) ?? 0) >= 1

    if (!canCraft) continue
    const rank = desiredRank.get(item.id)
    craftable.push({
      item,
      ingredients: [a, b],
      isDesiredByComp: rank !== undefined,
      desiredPriority: rank ?? Number.MAX_SAFE_INTEGER,
    })
  }

  return craftable.sort((x, y) => {
    if (x.isDesiredByComp !== y.isDesiredByComp) {
      return x.isDesiredByComp ? -1 : 1
    }
    if (x.desiredPriority !== y.desiredPriority) {
      return x.desiredPriority - y.desiredPriority
    }
    return x.item.name.localeCompare(y.item.name, 'zh-CN')
  })
}
