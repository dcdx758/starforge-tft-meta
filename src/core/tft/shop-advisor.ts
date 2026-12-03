import type {
  ShopAdvice,
  ShopSlotMatch,
  TftCompGuide,
  TftCompStage,
} from '../../shared/index.js'
import { getCompStageUnits } from './comp-planner.js'

export function adviseShopSlots(
  slots: readonly ShopSlotMatch[],
  activeComp: TftCompGuide | null,
  stage: TftCompStage,
  ownedUnitCounts: Readonly<Record<string, number>>,
): ShopAdvice[] {
  if (!activeComp) {
    return slots.map((slot) => ({
      slotIndex: slot.slotIndex,
      championId: slot.championId,
      flag: 'none',
    }))
  }

  const carrySet = new Set(activeComp.coreCarryIds)
  const stageUnits = getCompStageUnits(activeComp, stage)
  const coreSet = new Set(stageUnits.map((u) => u.championId))
  const threeStarSet = new Set(
    stageUnits.filter((u) => u.stars === 3).map((u) => u.championId),
  )

  return slots.map((slot) => {
    const champId = slot.championId
    if (!champId) {
      return { slotIndex: slot.slotIndex, championId: null, flag: 'none' }
    }

    const owned = ownedUnitCounts[champId] ?? 0
    if (threeStarSet.has(champId) && owned < 9) {
      return {
        slotIndex: slot.slotIndex,
        championId: champId,
        flag: 'upgrade3',
        reason: '追三核心牌',
      }
    }

    if (carrySet.has(champId)) {
      return {
        slotIndex: slot.slotIndex,
        championId: champId,
        flag: 'carry',
        reason: '阵容主C/主坦',
      }
    }

    if (coreSet.has(champId)) {
      return {
        slotIndex: slot.slotIndex,
        championId: champId,
        flag: 'core',
        reason: '当前阶段体系牌',
      }
    }

    return {
      slotIndex: slot.slotIndex,
      championId: champId,
      flag: 'none',
    }
  })
}
