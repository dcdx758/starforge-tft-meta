import type { AugmentSlotMatch, ShopSlotMatch, TftAugment, TftAugmentTierEntry, TftSessionState, TftStaticDataset } from '../../shared/index.js'
import { adviseAugments } from './augment-advisor.js'
import { currentComp, datasetForComp } from './hud-library.js'

export function detectedAugmentChoices(slots: readonly ShopSlotMatch[]): AugmentSlotMatch[] {
  const counts = new Map<string, number>()
  for (const { championId } of slots) if (championId) counts.set(championId, (counts.get(championId) ?? 0) + 1)
  // Only show the panel automatically once two distinct choices confirm a selection scene.
  if ([...counts.values()].filter((count) => count === 1).length < 2) return []
  return slots.map(({ slotIndex, championId, confidence }) => ({
    slotIndex, augmentId: championId && counts.get(championId) === 1 ? championId : null, confidence,
  }))
}

export function scoreAugmentChoices(
  choices: readonly AugmentSlotMatch[], tiers: readonly TftAugmentTierEntry[], session: TftSessionState, dataset: TftStaticDataset | null,
) {
  const compDataset = datasetForComp(session, dataset)
  const comp = session.libraryComp && !compDataset ? null : currentComp(session, compDataset) ?? null
  return adviseAugments(choices, tiers, comp)
}

export function searchAugments(entries: readonly TftAugment[], keyword: string): TftAugment[] {
  const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase()
  const terms = normalize(keyword).split(/\s+/).filter(Boolean)
  if (!terms.length) return []
  return entries.filter(({ name, apiName }) => terms.every((term) => normalize(name).includes(term) || normalize(apiName).includes(term)))
    .sort((a, b) => Number(normalize(b.name).startsWith(terms[0])) - Number(normalize(a.name).startsWith(terms[0])) ||
      a.name.localeCompare(b.name, 'zh-CN')).slice(0, 12)
}
