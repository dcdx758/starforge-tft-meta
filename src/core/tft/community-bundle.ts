import { isMetaRank } from '../../shared/meta-ranks.js'
import type { CommunityCompBundleV1, LibraryScope, TftAugmentTierEntry, TftBoardUnit, TftCompGuide, TftMetaStats } from '../../shared/index.js'

export const COMMUNITY_BUNDLE_LIMIT = 2 * 1024 * 1024

type Row = Record<string, unknown>
const STAGES = ['early', 'mid', 'late'] as const
const idPattern = /^[a-z0-9_][a-z0-9_.:-]{0,127}$/i
const validId = (value: unknown): value is string => typeof value === 'string' && idPattern.test(value)
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max
const row = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value)
const keys = (value: Row, allowed: readonly string[]) => Object.keys(value).every((key) => allowed.includes(key))
const list = <T>(value: unknown, max: number, check: (entry: unknown) => entry is T): value is T[] =>
  Array.isArray(value) && value.length <= max && value.every(check)
const unique = <T>(values: readonly T[]) => new Set(values).size === values.length
const bounded = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
const optionalText = (value: unknown, max = 3000) => value === undefined || text(value, max)
const statsFields = ['statsOrigin', 'statsSample', 'championStats', 'itemStats', 'traitStats', 'earlyBoardStats'] as const

export function metaStatsFrom(data: TftMetaStats): TftMetaStats {
  if (!data.statsOrigin) return {}
  return {
    statsOrigin: data.statsOrigin,
    statsSample: data.statsSample,
    championStats: data.championStats,
    itemStats: data.itemStats,
    traitStats: data.traitStats,
    earlyBoardStats: data.earlyBoardStats,
  }
}

function validMetaStats(data: Row): data is Row & TftMetaStats {
  const realMatches = data.statsOrigin === 'riot-matches'
  if (data.statsOrigin === undefined) return statsFields.every((field) => data[field] === undefined)
  if (!realMatches && data.statsOrigin !== 'lineup-derived') return false
  const n = (count: unknown) => integer(count, 0, Number.MAX_SAFE_INTEGER)
  const placement = (value: unknown, count: unknown) => realMatches && row(value) &&
    keys(value, ['avgPlacement', 'topFourRate', 'winRate', 'distribution']) &&
    bounded(value.avgPlacement, 1, 8) && bounded(value.topFourRate, 0, 1) && bounded(value.winRate, 0, 1) &&
    Array.isArray(value.distribution) && value.distribution.length === 8 && value.distribution.every(n) &&
    value.distribution.reduce((sum: number, hits: number) => sum + hits, 0) === count
  const fields = ['count', 'rate', 'placement']
  const occurrence = (entry: unknown, extra: string[]): entry is Row =>
    row(entry) && keys(entry, [...fields, ...extra]) && n(entry.count) && bounded(entry.rate, 0, 1) &&
    (entry.placement === undefined || placement(entry.placement, entry.count))
  const tier = (value: unknown) => value === undefined || typeof value === 'string' && /^[SABCD]$/.test(value)
  const options = (value: unknown, limit: number, check: (entry: Row) => boolean) =>
    Array.isArray(value) && value.length <= limit && value.every((entry) => row(entry) && check(entry))
  const rank = (entry: Row, extra: string[] = []) =>
    occurrence(entry, ['id', 'tier', ...extra]) && validId(entry.id) && tier(entry.tier)
  const rankList = (value: unknown) => options(value, 24, (entry) => rank(entry))
  const build = (entry: Row) =>
    rankList(entry.topItems) && rankList(entry.partners) && options(entry.itemCombinations, 24, (combo) =>
      occurrence(combo, ['itemIds']) && list(combo.itemIds, 3, validId) && combo.itemIds.length === 3)
  const buildFields = ['topItems', 'partners', 'itemCombinations']
  const sample = data.statsSample
  return (sample === undefined || row(sample) && keys(sample, ['boards', 'matches']) && n(sample.boards) &&
    (sample.matches === undefined || realMatches && n(sample.matches))) &&
    (data.championStats === undefined || options(data.championStats, 600, (entry) =>
      rank(entry, [...buildFields, 'stars']) && build(entry) && options(entry.stars, 3, (star) =>
        occurrence(star, ['stars', ...buildFields]) && integer(star.stars, 1, 3) && build(star)))) &&
    (data.itemStats === undefined || options(data.itemStats, 1200, (entry) =>
      rank(entry, ['carriers', 'delta']) && rankList(entry.carriers) &&
      (entry.delta === undefined || realMatches && bounded(entry.delta, -7, 7)))) &&
    (data.traitStats === undefined || options(data.traitStats, 400, (entry) =>
      rank(entry, ['breakpoints']) && options(entry.breakpoints, 40, (step) =>
        occurrence(step, ['breakpoint']) && integer(step.breakpoint, 1, 99)))) &&
    (data.earlyBoardStats === undefined || options(data.earlyBoardStats, 150, (entry) =>
      occurrence(entry, ['stage', 'championIds', 'traitIds']) &&
      (realMatches ? [2, 3, 4, 5].some((stage) => stage === entry.stage) : entry.stage === 'early' || entry.stage === 'mid') &&
      list(entry.championIds, 28, validId) && entry.championIds.length > 0 && unique(entry.championIds) &&
      list(entry.traitIds, 28, validId)))
}

function officialDetails(value: unknown) {
  if (!row(value) || !keys(value, ['grade', 'level', 'heat', 'rhythm', 'stageNotes', 'stageRounds', 'observedStages',
    'equipmentNotes', 'equipment', 'augmentNotes', 'alternativeAugmentIds'])) return false
  const { grade, level, heat, rhythm, stageNotes, stageRounds, observedStages, equipmentNotes, equipment, augmentNotes, alternativeAugmentIds } = value
  return optionalText(grade, 8) && (level === undefined || integer(level, 1, 28)) &&
    (heat === undefined || bounded(heat, 0, Number.MAX_SAFE_INTEGER)) &&
    (rhythm === undefined || ['赌狗追三', '速8', '高费九五', '常规运营'].some((entry) => entry === rhythm)) &&
    (stageNotes === undefined || row(stageNotes) && keys(stageNotes, STAGES) && Object.values(stageNotes).every((entry) => optionalText(entry))) &&
    (stageRounds === undefined || row(stageRounds) && keys(stageRounds, STAGES) && Object.values(stageRounds).every((entry) =>
      entry === undefined || typeof entry === 'string' && /^\d{1,2}-\d{1,2}$/.test(entry))) &&
    (observedStages === undefined || Array.isArray(observedStages) && observedStages.length <= 3 && unique(observedStages) &&
      observedStages.every((entry) => STAGES.includes(entry))) &&
    optionalText(equipmentNotes) && optionalText(augmentNotes) &&
    (equipment === undefined || Array.isArray(equipment) && equipment.length <= 28 && equipment.every((entry) =>
      row(entry) && keys(entry, ['championId', 'primary', 'alternatives']) && validId(entry.championId) &&
      list(entry.primary, 3, validId) && list(entry.alternatives, 24, validId))) &&
    (alternativeAugmentIds === undefined || list(alternativeAugmentIds, 50, validId))
}

export function validScope(value: unknown): value is LibraryScope {
  return row(value) && integer(value.setNumber, 1, 999) &&
    (value.rank === undefined || isMetaRank(value.rank)) && typeof value.patch === 'string' && /^\d{1,3}\.\d{1,3}(?:\.\d{1,8}|[a-z])?$/i.test(value.patch)
}

function utcTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
      !Number.isFinite(Date.parse(value))) return false
  const local = value.slice(0, 19)
  const calendar = new Date(`${local}Z`)
  return Number.isFinite(calendar.getTime()) && calendar.toISOString().slice(0, 19) === local
}

function boardUnit(value: unknown): value is TftBoardUnit {
  return row(value) && keys(value, ['row', 'col', 'championId', 'items', 'stars', 'extraTraitIds']) &&
    integer(value.row, 0, 3) && integer(value.col, 0, 6) &&
    validId(value.championId) && list(value.items, 3, validId) &&
    (value.stars === undefined || integer(value.stars, 1, 3)) &&
    (value.extraTraitIds === undefined || list(value.extraTraitIds, 8, validId) && unique(value.extraTraitIds))
}

export function validCompGuide(value: unknown): value is TftCompGuide {
  if (!row(value) || !keys(value, ['id', 'name', 'tier', 'stages', 'coreCarryIds', 'recommendedAugmentIds',
    'teamPlannerCode', 'pinned', 'tags', 'notes', 'playstyle', 'matchStats', 'flexUnits', 'official']) || !validId(value.id) || !text(value.name, 100) ||
    typeof value.tier !== 'string' || !/^[SABCD]$/.test(value.tier)) return false
  const stages = value.stages
  if (!row(stages) || !keys(stages, STAGES) || !STAGES.every((stage) => {
    const units = stages[stage]
    return list(units, 28, boardUnit) && unique(units.map((unit) => unit.row * 7 + unit.col))
  })) return false
  return list(value.coreCarryIds, 28, validId) && unique(value.coreCarryIds) &&
    list(value.recommendedAugmentIds, 50, validId) && unique(value.recommendedAugmentIds) &&
    list(value.tags, 20, (entry): entry is string => text(entry, 40)) &&
    (value.pinned === undefined || typeof value.pinned === 'boolean') &&
    (value.playstyle === undefined || ['赌狗追三', '速8', '高费九五', '常规运营'].some((style) => style === value.playstyle)) &&
    (value.official === undefined || officialDetails(value.official)) &&
    (value.matchStats === undefined || row(value.matchStats) &&
      keys(value.matchStats, ['sampleSize', 'avgPlacement', 'topFourRate', 'winRate', 'pickRate']) &&
      integer(value.matchStats.sampleSize, 1, Number.MAX_SAFE_INTEGER) && bounded(value.matchStats.avgPlacement, 1, 8) &&
      bounded(value.matchStats.topFourRate, 0, 1) && bounded(value.matchStats.winRate, 0, 1) &&
      (value.matchStats.pickRate === undefined || bounded(value.matchStats.pickRate, 0, 1))) &&
    (value.flexUnits === undefined || Array.isArray(value.flexUnits) && value.flexUnits.length <= 10 &&
      unique(value.flexUnits.map((entry) => row(entry) ? entry.championId : undefined)) &&
      value.flexUnits.every((entry) => row(entry) && keys(entry, ['championId', 'rate', 'avgPlacement']) &&
        validId(entry.championId) && bounded(entry.rate, 0, 1) &&
        (entry.avgPlacement === undefined || bounded(entry.avgPlacement, 1, 8)))) &&
    (value.notes === undefined || typeof value.notes === 'string' && value.notes.length <= 3000) &&
    (value.teamPlannerCode === undefined || typeof value.teamPlannerCode === 'string' &&
      /^(?:02[0-9a-f]{30}|01[0-9a-f]{20})TFTSet\d+(?:_[a-z0-9]+)?$/i.test(value.teamPlannerCode))
}

function augment(value: unknown): value is TftAugmentTierEntry {
  return row(value) && keys(value, ['augmentId', 'tier', 'avgPlacement', 'recommendations', 'stageHint', 'synergyTags']) &&
    validId(value.augmentId) && typeof value.tier === 'string' && /^[SABCD]$/.test(value.tier) &&
    (value.avgPlacement === undefined || typeof value.avgPlacement === 'number' && value.avgPlacement >= 1 && value.avgPlacement <= 8) &&
    (value.recommendations === undefined || integer(value.recommendations, 1, Number.MAX_SAFE_INTEGER)) &&
    (value.stageHint === undefined || ['2-1', '3-2', '4-2', 'all'].some((stage) => stage === value.stageHint)) &&
    (value.synergyTags === undefined || list(value.synergyTags, 20, (entry): entry is string => text(entry, 40)))
}

export function parseCommunityBundle(input: unknown): CommunityCompBundleV1 {
  if (!row(input) || !keys(input, ['schemaVersion', 'rank', 'setNumber', 'patch', 'source', 'version', 'updatedAt', 'data']) ||
    input.schemaVersion !== 1 || !validScope(input) || !text(input.source, 120) || !text(input.version, 100) ||
    !utcTimestamp(input.updatedAt)) throw new Error('社区包版本、赛季或时间戳无效')
  const data = input.data
  if (!row(data) || !keys(data, ['setNumber', 'patch', 'comps', 'augmentTiers', ...statsFields]) ||
    data.setNumber !== input.setNumber || data.patch !== input.patch) throw new Error('社区包内外赛季或补丁不一致')
  if (!list(data.comps, 200, validCompGuide) || !unique(data.comps.map((guide) => guide.id)) ||
    !list(data.augmentTiers, 1000, augment) || !unique(data.augmentTiers.map((entry) => entry.augmentId))) {
    throw new Error('阵容、站位、装备或强化数据无效')
  }
  if (!validMetaStats(data)) throw new Error('榜单来源、统计或阶段棋盘数据无效')
  return { schemaVersion: 1, ...(isMetaRank(input.rank) ? { rank: input.rank } : {}), setNumber: input.setNumber, patch: input.patch, source: input.source,
    version: input.version, updatedAt: input.updatedAt,
    data: { setNumber: input.setNumber, patch: input.patch, comps: data.comps, augmentTiers: data.augmentTiers, ...metaStatsFrom(data) } }
}
