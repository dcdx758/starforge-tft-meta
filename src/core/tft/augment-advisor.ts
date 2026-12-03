import type {
  AugmentAdvice,
  AugmentSlotMatch,
  TftAugmentTierEntry,
  TftCompGuide,
} from '../../shared/index.js'

const TIER_BASE_SCORE: Record<TftAugmentTierEntry['tier'], number> = {
  S: 95,
  A: 82,
  B: 68,
  C: 54,
  D: 40,
}

export function adviseAugments(
  choices: readonly AugmentSlotMatch[],
  tierEntries: readonly TftAugmentTierEntry[],
  activeComp: TftCompGuide | null,
): AugmentAdvice[] {
  const tierMap = new Map<string, TftAugmentTierEntry>()
  for (const entry of tierEntries) {
    tierMap.set(entry.augmentId, entry)
  }

  const recommendedSet = new Set(activeComp?.recommendedAugmentIds ?? [])
  const compTags = new Set(activeComp?.tags ?? [])

  return choices.map((choice) => {
    if (!choice.augmentId) {
      return {
        slotIndex: choice.slotIndex,
        augmentId: null,
        tier: null,
        score: 0,
        reason: '未识别到强化',
      }
    }

    const entry = tierMap.get(choice.augmentId)
    let score = entry ? TIER_BASE_SCORE[entry.tier] : 50
    const reasons: string[] = []

    if (entry) {
      reasons.push(`${entry.tier}级强化`)
    }
    if (recommendedSet.has(choice.augmentId)) {
      score += 15
      reasons.push('锁定阵容推荐')
    } else if (entry?.synergyTags?.some((tag) => compTags.has(tag))) {
      score += 8
      reasons.push('标签契合当前阵容')
    }

    return {
      slotIndex: choice.slotIndex,
      augmentId: choice.augmentId,
      tier: entry?.tier ?? null,
      avgPlacement: entry?.avgPlacement,
      score,
      reason: reasons.length > 0 ? reasons.join(' · ') : '暂无评级数据',
    }
  })
}
