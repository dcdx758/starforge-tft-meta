import type {
  CommunityCompBundleV1,
  LibraryScope,
  MetaRank,
  TftBoardUnit,
  TftBoardStatsStage,
  TftCompGuide,
  TftStaticDataset,
} from '../../shared/index.js'
import { parseCommunityBundle } from './community-bundle.js'
import { MetaStatistics } from './meta-statistics.js'
import { calculateTraits } from './trait-calculator.js'
import { RIOT_TFT_LAUNCH_FROM, RIOT_TFT_LAUNCH_SCOPE, RIOT_TFT_LAUNCH_UNTIL } from './riot-tft-launch.js'
import { normalizeTftPatch } from './tft-patch.js'

export interface RiotMatchUnit {
  character_id: string
  itemNames?: string[]
  tier?: number
}

export interface RiotMatchTrait {
  name: string
  num_units?: number
  style?: number
  tier_current?: number
}

export interface RiotMatchParticipant {
  placement: number
  units: RiotMatchUnit[]
  traits: RiotMatchTrait[]
  augments?: string[]
  /** Observed stage snapshots from an enriched archive, when supplied alongside the final board. */
  observedStageBoards?: Array<{ stage: 2 | 3 | 4 | 5; units: RiotMatchUnit[]; traits?: RiotMatchTrait[] }>
}

export const RIOT_RANKS = ['emerald', 'diamond', 'master', 'grandmaster', 'challenger'] as const
export type RiotRankTier = (typeof RIOT_RANKS)[number]
const rankMinimum: Record<MetaRank, RiotRankTier> = { emerald_plus: 'emerald', diamond_plus: 'diamond', master_plus: 'master' }

export function matchesForRank(matches: readonly RiotMatchRecord[], rank: MetaRank): RiotMatchRecord[] {
  return matches.filter((match) => match.rankTier !== undefined &&
    RIOT_RANKS.indexOf(match.rankTier) >= RIOT_RANKS.indexOf(rankMinimum[rank]))
}

export interface RiotMatchRecord {
  rankTier?: RiotRankTier
  metadata: {
    match_id: string
  }
  info: {
    game_datetime?: number
    game_version?: string
    tft_set_number?: number
    queue_id?: number
    participants: RiotMatchParticipant[]
  }
}

export interface AggregateOptions {
  dataset: TftStaticDataset
  rank?: MetaRank
  targetSetNumber?: number
  targetPatch?: string
  /** Exclusive upper timestamp, when the official patch notes have confirmed the launch patch. */
  launchPatchConfirmedUntil?: number
  /** Active patch window used when Riot Match-v1 reports an Unreal placeholder version. */
  placeholderWindow?: { from: number; until: number; announcedPatch?: string }
  minCompSamples?: number
  maxComps?: number
  /** Rolling lookback window in hours when `info.game_datetime` is present (default 72). */
  windowHours?: number
  /** Exponential time-decay half-life in hours (default 24). */
  halfLifeHours?: number
  /** Diversity cap on how many comps share the same primary trait (default 8). */
  maxPerPrimaryTrait?: number
  /** Minimum pick rate (0..1) relative to valid boards; auto-applied when >= 5000 boards unless explicitly set. */
  minPickRate?: number
  /** Empirical Bayes prior sample weight pulling sparse comp averages toward 4.5 (auto-scaled for >= 5000 boards). */
  compPriorWeight?: number
  source?: string
  nowIso?: string
}

export type CompRhythmTag = '赌狗追三' | '速8' | '高费九五' | '常规运营'

function stripSetAndPrefix(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:TFT\d*_Augment_|TFT\d*_Item_|TFT\d+_|TFT_|DA_Component_|DA_\d+_|DA_)/i, '')
    .replace(/^(?:Augment_|Item_)/i, '')
    .replace(/\d+$/g, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()
}

function buildLookup<T extends { id: string; apiName: string; name: string }>(entries: readonly T[], setNumber: number) {
  const exact = new Map<string, T | null>()
  const normalized = new Map<string, T | null>()
  const localized = new Map<string, T | null>()
  const register = (map: Map<string, T | null>, key: string, entry: T) => {
    if (!key) return
    if (!map.has(key)) map.set(key, entry)
    else if (map.get(key) !== entry) map.set(key, null)
  }
  const nameKey = (name: string) => name.trim().normalize('NFKC').toLowerCase()
  for (const entry of entries) {
    for (const id of [entry.id, entry.apiName]) {
      register(exact, id.toLowerCase(), entry)
      register(normalized, stripSetAndPrefix(id), entry)
    }
    register(localized, nameKey(entry.name), entry)
  }
  return (rawId: string): T | undefined => {
    const clean = typeof rawId === 'string' ? rawId.trim() : ''
    if (!clean) return undefined
    const exactKey = clean.toLowerCase()
    if (exact.has(exactKey)) return exact.get(exactKey) ?? undefined
    const explicitSet = /^(?:TFT|DA_)(\d+)_/i.exec(clean)?.[1]
    if (explicitSet && Number(explicitSet) !== setNumber) return undefined
    const local = localized.get(nameKey(clean))
    const alias = normalized.get(stripSetAndPrefix(clean))
    if (local === null || alias === null || local && alias && local !== alias) return undefined
    return local ?? alias
  }
}

export function extractPatchFromGameVersion(version?: string): string | null {
  if (!version) return null
  const m = /(\d{1,3}\.\d{1,3}(?:[a-z]\b)?)/i.exec(version)
  return m ? m[1] : null
}

export type PatchMatchWindow = {
  from: number
  until: number
  announcedPatch?: string
}

export function matchesRiotPatch(
  info: RiotMatchRecord['info'],
  scope: LibraryScope,
  placeholderWindow: number | PatchMatchWindow = RIOT_TFT_LAUNCH_UNTIL,
): boolean {
  if (info.tft_set_number !== scope.setNumber) return false
  const patch = extractPatchFromGameVersion(info.game_version)
  const target = normalizeTftPatch(scope.setNumber, scope.patch)
  if (patch !== null) {
    const normalized = normalizeTftPatch(scope.setNumber, patch)
    if (normalized === target) return true
    return typeof placeholderWindow === 'object' && !!placeholderWindow.announcedPatch &&
      normalized === normalizeTftPatch(scope.setNumber, placeholderWindow.announcedPatch)
  }
  if (info.game_version?.trim() !== 'TFT Unreal Version ?.?.?.?' || typeof info.game_datetime !== 'number') return false
  if (typeof placeholderWindow === 'object') {
    return scope.setNumber >= RIOT_TFT_LAUNCH_SCOPE.setNumber &&
      info.game_datetime >= placeholderWindow.from && info.game_datetime < placeholderWindow.until
  }
  return scope.setNumber === RIOT_TFT_LAUNCH_SCOPE.setNumber && target === RIOT_TFT_LAUNCH_SCOPE.patch &&
    info.game_datetime >= RIOT_TFT_LAUNCH_FROM && info.game_datetime < placeholderWindow
}

function safeId(raw: string): string {
  const clean = raw.replace(/[^a-z0-9_.:-]/gi, '-').replace(/^-+/, '')
  return (clean || 'comp').slice(0, 120)
}

function tierForComp(avgPlacement: number): TftCompGuide['tier'] {
  if (avgPlacement <= 3.85) return 'S'
  if (avgPlacement <= 4.20) return 'A'
  if (avgPlacement <= 4.55) return 'B'
  if (avgPlacement <= 4.85) return 'C'
  return 'D'
}

interface NormalizedEntry {
  placement: number
  timeWeight: number
  primaryTraitId: string
  primaryCarryId: string
  coreAnchorSet: Set<string>
  unitDetails: Array<{ id: string; stars: 1 | 2 | 3; items: string[]; cost: number }>
  activeTraits: Array<{ id: string; weight: number; breakpoint?: number }>
}

interface CompCluster {
  entries: NormalizedEntry[]
  weightSum: number
  unitWeights: Map<string, number>
  traitWeights: Map<string, number>
  carryWeights: Map<string, number>
  centroidAnchors: Set<string>
  primaryTraitId: string
  primaryCarryId: string
}

interface ChampAggregate {
  count: number
  weightSum: number
  placementWeightedSum: number
  starWeightedSum: number
  itemUnitWeightedSum: number
  itemScores: Map<string, number>
}

function clusterRhythmKind(cluster: CompCluster, champCosts: ReadonlyMap<string, number>): 'reroll' | 'standard' {
  const carryId = cluster.primaryCarryId
  if (!carryId) return 'standard'
  const cost = champCosts.get(carryId) ?? 4
  if (cost > 3) return 'standard'
  let count = 0
  let stars = 0
  for (const entry of cluster.entries) {
    const unit = entry.unitDetails.find((u) => u.id === carryId)
    if (unit) {
      count++
      stars += unit.stars
    }
  }
  return count > 0 && stars / count >= 2.5 ? 'reroll' : 'standard'
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

function topKeys(weights: ReadonlyMap<string, number>, limit: number): string[] {
  return [...weights.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key]) => key)
}

function updateClusterStats(cluster: CompCluster, entry: NormalizedEntry): void {
  cluster.entries.push(entry)
  cluster.weightSum += entry.timeWeight
  const seenUnits = new Set<string>()
  for (const unit of entry.unitDetails) {
    if (seenUnits.has(unit.id)) continue
    seenUnits.add(unit.id)
    const unitWeight = entry.timeWeight * (entry.coreAnchorSet.has(unit.id) ? 1.5 : 1)
    cluster.unitWeights.set(unit.id, (cluster.unitWeights.get(unit.id) ?? 0) + unitWeight)
  }
  if (entry.primaryTraitId !== 'flex') {
    cluster.traitWeights.set(entry.primaryTraitId, (cluster.traitWeights.get(entry.primaryTraitId) ?? 0) + entry.timeWeight)
    for (const tr of entry.activeTraits) {
      if (tr.id !== entry.primaryTraitId) {
        cluster.traitWeights.set(tr.id, (cluster.traitWeights.get(tr.id) ?? 0) + entry.timeWeight * 0.35)
      }
    }
  }
  if (entry.primaryCarryId) {
    cluster.carryWeights.set(entry.primaryCarryId, (cluster.carryWeights.get(entry.primaryCarryId) ?? 0) + entry.timeWeight)
  }
  if (cluster.entries.length <= 24 || cluster.entries.length % 8 === 0) {
    refreshClusterCentroid(cluster)
  }
}

function refreshClusterCentroid(cluster: CompCluster): void {
  cluster.centroidAnchors = new Set(topKeys(cluster.unitWeights, 6))
  cluster.primaryTraitId = topKeys(cluster.traitWeights, 1)[0] ?? 'flex'
  cluster.primaryCarryId = topKeys(cluster.carryWeights, 1)[0] ?? ''
}

function mergeIntoCluster(target: CompCluster, source: CompCluster): void {
  for (const entry of source.entries) target.entries.push(entry)
  target.weightSum += source.weightSum
  for (const [id, w] of source.unitWeights) {
    target.unitWeights.set(id, (target.unitWeights.get(id) ?? 0) + w)
  }
  for (const [id, w] of source.traitWeights) {
    target.traitWeights.set(id, (target.traitWeights.get(id) ?? 0) + w)
  }
  for (const [id, w] of source.carryWeights) {
    target.carryWeights.set(id, (target.carryWeights.get(id) ?? 0) + w)
  }
  refreshClusterCentroid(target)
}

function buildBoardStages(
  cluster: CompCluster,
  dataset: TftStaticDataset,
  champCosts: ReadonlyMap<string, number>,
  componentItemIds: ReadonlySet<string>,
  transitionBoards: ReadonlyMap<string, ReadonlyArray<{ ids: string[]; weight: number }>>,
): {
  stages: TftCompGuide['stages']
  coreCarryIds: string[]
  flexUnits: NonNullable<TftCompGuide['flexUnits']>
  primaryTraitId: string
  topTraitNames: string[]
  mainCarryName: string
  primaryBreakpoint?: number
  rhythmTag: CompRhythmTag
} {
  const n = cluster.entries.length
  const champStats = new Map<string, ChampAggregate>()
  const traitCounts = new Map<string, number>()
  const traitBreakpoints = new Map<string, Map<number, number>>()

  for (const entry of cluster.entries) {
    const seenChamp = new Set<string>()
    const placementWeight = entry.placement === 1 ? 3.0 : entry.placement <= 4 ? 2.0 : 0.3
    const itemWeight = entry.timeWeight * placementWeight

    for (const u of entry.unitDetails) {
      let st = champStats.get(u.id)
      if (!st) {
        st = { count: 0, weightSum: 0, placementWeightedSum: 0, starWeightedSum: 0, itemUnitWeightedSum: 0, itemScores: new Map() }
        champStats.set(u.id, st)
      }
      if (!seenChamp.has(u.id)) {
        st.count++
        seenChamp.add(u.id)
      }
      st.weightSum += entry.timeWeight
      st.placementWeightedSum += entry.placement * entry.timeWeight
      st.starWeightedSum += u.stars * entry.timeWeight
      if (u.items.length > 0) st.itemUnitWeightedSum += u.items.length * entry.timeWeight
      for (const itemId of u.items) {
        st.itemScores.set(itemId, (st.itemScores.get(itemId) ?? 0) + itemWeight)
      }
    }
    for (const tr of entry.activeTraits) {
      traitCounts.set(tr.id, (traitCounts.get(tr.id) ?? 0) + entry.timeWeight * tr.weight)
      if (tr.breakpoint) {
        const steps = traitBreakpoints.get(tr.id) ?? new Map<number, number>()
        steps.set(tr.breakpoint, (steps.get(tr.breakpoint) ?? 0) + entry.timeWeight)
        traitBreakpoints.set(tr.id, steps)
      }
    }
  }

  const rankedChamps = [...champStats.entries()]
    .map(([id, st]) => {
      const denom = Math.max(1e-9, st.weightSum)
      const exactAvgStar = st.starWeightedSum / denom
      // Prefer completed items from Top-4 boards; fall back to components only if zero completed items exist.
      const completedItems = [...st.itemScores.entries()].filter(([itemId]) => !componentItemIds.has(itemId))
      const itemPool = completedItems.length > 0 ? completedItems : [...st.itemScores.entries()]
      const topItems = itemPool
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 3)
        .map(([itemId]) => itemId)

      return {
        id,
        freq: st.count / n,
        count: st.count,
        weightSum: st.weightSum,
        avgPlacement: st.placementWeightedSum / denom,
        exactAvgStar,
        avgStar: Math.max(1, Math.min(3, Math.round(exactAvgStar))) as 1 | 2 | 3,
        cost: champCosts.get(id) ?? 1,
        itemLoad: st.itemUnitWeightedSum / denom,
        topItems,
      }
    })
    .sort((a, b) => b.weightSum - a.weightSum || b.cost - a.cost || a.id.localeCompare(b.id))

  const boardSizes = cluster.entries.map((entry) => new Set(entry.unitDetails.map((unit) => unit.id)).size)
    .sort((a, b) => a - b)
  const typicalSize = Math.min(10, boardSizes[Math.floor(boardSizes.length / 2)])
  const coreTargetSize = typicalSize >= 8 ? 8 : typicalSize
  let lateRoster = rankedChamps.slice(0, coreTargetSize)
  const carryCandidatesInitial = [...lateRoster].sort(
    (a, b) => b.itemLoad * b.cost - a.itemLoad * a.cost || b.cost - a.cost,
  )
  const initialCarryIds = new Set(carryCandidatesInitial.slice(0, 2).map((c) => c.id))

  // Keep core board trait-coherent: swap a low-frequency filler unit for a runner-up if it raises active trait tiers.
  if (coreTargetSize >= 6 && rankedChamps.length > coreTargetSize) {
    const scoreTraits = (roster: typeof rankedChamps) => {
      const states = calculateTraits(roster.map((u) => u.id), {}, dataset.champions, dataset.traits)
      const tierSum = states.reduce((sum, s) => sum + s.activeTier, 0)
      const activeCount = states.filter((s) => s.activeTier > 0).length
      return { tierSum, activeCount, byId: new Map(states.map((s) => [s.traitId, s.activeTier])) }
    }
    const baseScore = scoreTraits(lateRoster)
    const swappableIndex = [...lateRoster]
      .map((u, idx) => ({ u, idx }))
      .filter(({ u }) => !initialCarryIds.has(u.id) && u.freq < 0.55)
      .sort((a, b) => a.u.freq - b.u.freq || a.u.weightSum - b.u.weightSum)[0]?.idx
    if (swappableIndex !== undefined) {
      let bestSwap: { candidate: (typeof rankedChamps)[number]; gain: number } | undefined
      for (const candidate of rankedChamps.slice(coreTargetSize, coreTargetSize + 8)) {
        if (candidate.freq < 0.2) continue
        const trial = [...lateRoster]
        trial[swappableIndex] = candidate
        const trialScore = scoreTraits(trial)
        const breaksBreakpoint = [...baseScore.byId].some(([tid, tier]) => tier > 0 && (trialScore.byId.get(tid) ?? 0) < tier)
        if (breaksBreakpoint) continue
        const gain = (trialScore.tierSum - baseScore.tierSum) * 2 + (trialScore.activeCount - baseScore.activeCount)
        if (gain > 0 && (!bestSwap || gain > bestSwap.gain || (gain === bestSwap.gain && candidate.freq > bestSwap.candidate.freq))) {
          bestSwap = { candidate, gain }
        }
      }
      if (bestSwap) {
        lateRoster = [...lateRoster]
        lateRoster[swappableIndex] = bestSwap.candidate
      }
    }
  }

  const lateRosterIds = new Set(lateRoster.map((u) => u.id))
  const flexUnits: NonNullable<TftCompGuide['flexUnits']> = rankedChamps
    .filter((u) => !lateRosterIds.has(u.id) && u.freq >= 0.12)
    .slice(0, 6)
    .map((u) => ({
      championId: u.id,
      rate: round3(u.freq),
      avgPlacement: round2(u.avgPlacement),
    }))

  const carryCandidates = [...lateRoster].sort(
    (a, b) => b.itemLoad * b.cost - a.itemLoad * a.cost || b.cost - a.cost,
  )
  const coreCarryIds = carryCandidates.slice(0, 2).map((c) => c.id)

  const mainCarry = carryCandidates[0]
  const topCarryWindow = carryCandidates.slice(0, 4)
  const avgTopCarryCost =
    topCarryWindow.length > 0
      ? topCarryWindow.reduce((sum, u) => sum + u.cost, 0) / topCarryWindow.length
      : 0
  const rhythmTag: CompRhythmTag =
    mainCarry && mainCarry.cost <= 3 && mainCarry.exactAvgStar >= 2.6
      ? '赌狗追三'
      : avgTopCarryCost >= 4.1
        ? '高费九五'
        : mainCarry?.cost === 4 && typicalSize >= 8 ? '速8' : '常规运营'

  const championById = new Map(dataset.champions.map((champion) => [champion.id, champion]))
  const traitById = new Map(dataset.traits.map((trait) => [trait.id, trait.name]))
  const sortedTraits = [...traitCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const primaryTraitId = sortedTraits[0]?.[0] ?? 'flex'
  const topTraitNames = sortedTraits.slice(0, 2).map(([id]) => traitById.get(id) ?? id)
  const primaryBreakpoint = [...(traitBreakpoints.get(primaryTraitId) ?? [])]
    .sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0]
  const carryNames = coreCarryIds.map((id) => championById.get(id)?.name ?? id).join(' ')
  const mainCarryName = carryNames || '运营阵容'
  const stageBoard = (roster: typeof rankedChamps, reserveCorners: boolean): TftBoardUnit[] => {
    const occupied = new Set<number>()
    const result: TftBoardUnit[] = []
    const place = (unit: (typeof rankedChamps)[number], rows: readonly number[], cols: readonly number[]) => {
      for (const row of rows) {
        for (const col of cols) {
          if (occupied.has(row * 7 + col)) continue
          occupied.add(row * 7 + col)
          result.push({ row, col, championId: unit.id, stars: unit.avgStar, items: unit.topItems })
          return true
        }
      }
      return false
    }

    const isTankRole = (u: (typeof rankedChamps)[number]) => /坦克|tank/i.test(championById.get(u.id)?.role ?? '')
    const rangeOf = (u: (typeof rankedChamps)[number]) => Number.parseFloat(championById.get(u.id)?.stats?.range ?? '')
    const isMelee = (u: (typeof rankedChamps)[number]) => {
      const role = championById.get(u.id)?.role ?? ''
      return rangeOf(u) === 1 || /战士|斗士|刺客|fighter|duelist|assassin/i.test(role)
    }

    const placedIds = new Set<string>()
    const rangedCarries = roster.filter((u) => coreCarryIds.includes(u.id) && !isTankRole(u) && rangeOf(u) !== 1)
    const frontlinerPool = roster.filter((u) => !rangedCarries.includes(u) && (isTankRole(u) || isMelee(u)))
    const mainTank = [...frontlinerPool].sort(
      (a, b) => (b.itemLoad * 2 + b.cost * 0.4 + b.exactAvgStar * 0.3) - (a.itemLoad * 2 + a.cost * 0.4 + a.exactAvgStar * 0.3),
    )[0]

    // 1. Main tank front-center
    if (mainTank && place(mainTank, [0, 1, 2, 3], [3, 2, 4, 1, 5, 0, 6])) {
      placedIds.add(mainTank.id)
    }

    // 2. Primary & secondary ranged carries in back corners
    const cornerCols = [0, 6]
    const guardCols: number[] = []
    rangedCarries.slice(0, 2).forEach((carry, idx) => {
      const col = cornerCols[idx]
      if (place(carry, [3, 2, 1, 0], [col, 2, 4, 3, 1, 5, 0, 6])) {
        placedIds.add(carry.id)
        guardCols.push(idx === 0 ? 1 : 5)
      }
    })

    // 3. Corner guards (lowest-cost non-carry ranged/utility units)
    if (reserveCorners && guardCols.length) {
      const guards = [...roster]
        .filter((u) => !placedIds.has(u.id) && !coreCarryIds.includes(u.id) && rangeOf(u) !== 1 && !isTankRole(u))
        .sort((a, b) => a.cost - b.cost || a.itemLoad - b.itemLoad)
        .slice(0, guardCols.length)
      guards.forEach((guard, idx) => {
        if (place(guard, [3, 2, 1, 0], [guardCols[idx], 2, 4, 3, 1, 5, 0, 6])) {
          placedIds.add(guard.id)
        }
      })
    }

    // 4. Remaining tanks front-inner
    for (const unit of roster) {
      if (placedIds.has(unit.id) || !isTankRole(unit)) continue
      if (place(unit, [0, 1, 2, 3], [2, 4, 3, 1, 5, 0, 6])) placedIds.add(unit.id)
    }

    // 5. Melee fighters on front flanks
    for (const unit of roster) {
      if (placedIds.has(unit.id) || !isMelee(unit)) continue
      if (place(unit, [0, 1, 2, 3], [1, 5, 0, 6, 2, 4, 3])) placedIds.add(unit.id)
    }

    // 6. Remaining ranged/support units back-center
    for (const unit of roster) {
      if (placedIds.has(unit.id)) continue
      if (place(unit, [3, 2, 1, 0], [3, 2, 4, 1, 5, 0, 6])) placedIds.add(unit.id)
    }
    return result
  }
  const lateIds = new Set(lateRoster.map((unit) => unit.id))
  const candidates = transitionBoards.get(primaryTraitId) ?? []
  const transition = (size: number): TftBoardUnit[] => {
    const observed = [...candidates].sort((a, b) => score(b) - score(a))[0]
    function score(board: (typeof candidates)[number]): number {
      return Math.log1p(board.weight) + 1.2 * board.ids.filter((id) => lateIds.has(id)).length -
        1.5 * Math.abs(board.ids.length - size)
    }
    const fromSamples = new Set(observed?.ids ?? [])
    const candidatesById = new Map(rankedChamps.map((unit) => [unit.id, unit]))
    for (const champion of dataset.champions) {
      if (champion.cost < 1 || champion.cost > 3 || candidatesById.has(champion.id) ||
          (!champion.traits.includes(primaryTraitId) && !fromSamples.has(champion.id))) continue
      candidatesById.set(champion.id, { id: champion.id, cost: champion.cost, freq: 0, count: 0, weightSum: 0,
        avgPlacement: 4.5, exactAvgStar: 1, avgStar: 1, itemLoad: 0, topItems: [] })
    }
    const preference = (unit: (typeof rankedChamps)[number]) => Number(fromSamples.has(unit.id)) * 4 +
      Number(championById.get(unit.id)?.traits.includes(primaryTraitId)) * 2 + unit.freq - unit.cost * 0.5
    const roster = [...candidatesById.values()].filter((unit) => unit.cost <= (size <= 3 ? 3 : 4))
      .sort((a, b) => preference(b) - preference(a) || a.id.localeCompare(b.id)).slice(0, size)
    return stageBoard(roster.map((unit) => ({ ...unit, avgStar: 1, topItems: [] })), false)
  }

  const late = stageBoard(lateRoster, true)
  const early = transition(3)
  const mid = transition(5)

  return {
    stages: {
      early,
      mid,
      late,
    },
    coreCarryIds,
    flexUnits,
    primaryTraitId,
    topTraitNames,
    mainCarryName,
    primaryBreakpoint,
    rhythmTag,
  }
}

export function aggregateRiotMatches(
  rawMatches: readonly RiotMatchRecord[],
  options: AggregateOptions,
): CommunityCompBundleV1 {
  const {
    dataset,
    targetSetNumber = dataset.setNumber,
    targetPatch,
    launchPatchConfirmedUntil,
    placeholderWindow,
    minCompSamples = 3,
    maxComps = 64,
    rank,
    windowHours = 72,
    halfLifeHours = 24,
    maxPerPrimaryTrait = 8,
    minPickRate,
    compPriorWeight,
    source = 'Riot Ranked TFT',
    nowIso = new Date().toISOString(),
  } = options

  const parsedNowMs = Date.parse(nowIso)
  const nowMs = Number.isFinite(parsedNowMs) ? parsedNowMs : Date.now()

  const findChamp = buildLookup(dataset.champions.filter((champion) => champion.cost > 0), targetSetNumber)
  const findTrait = buildLookup(dataset.traits, targetSetNumber)
  const findItem = buildLookup(dataset.items, targetSetNumber)
  const champCosts = new Map(dataset.champions.map((c) => [c.id, c.cost]))
  const componentItemIds = new Set(dataset.items.filter((i) => i.isComponent).map((i) => i.id))

  // Deduplicate by match_id and keep ranked TFT matches within the rolling window for the target set.
  const seenMatches = new Set<string>()
  const validMatches: Array<{ match: RiotMatchRecord; timeWeight: number }> = []
  const patchCounts = new Map<string, number>()

  for (const match of rawMatches) {
    const id = match?.metadata?.match_id
    if (!id || seenMatches.has(id)) continue
    const info = match.info
    if (!info || info.tft_set_number !== targetSetNumber) continue
    if (info.queue_id !== undefined && info.queue_id !== 1100) continue

    let timeWeight = 1
    if (typeof info.game_datetime === 'number' && Number.isFinite(info.game_datetime)) {
      const ageHours = Math.max(0, (nowMs - info.game_datetime) / 3_600_000)
      if (windowHours > 0 && ageHours > windowHours) continue
      timeWeight = halfLifeHours > 0 ? Math.pow(0.5, ageHours / halfLifeHours) : 1
    }

    seenMatches.add(id)
    validMatches.push({ match, timeWeight })
    const patch = extractPatchFromGameVersion(info.game_version)
    if (patch) {
      const normalized = normalizeTftPatch(targetSetNumber, patch)
      patchCounts.set(normalized, (patchCounts.get(normalized) ?? 0) + timeWeight)
    }
  }

  const dominantPatch =
    targetPatch ??
    [...patchCounts.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0], undefined, { numeric: true }))[0]?.[0] ??
    dataset.patch

  const filteredMatches = validMatches.filter(({ match }) => {
    if (targetPatch) return matchesRiotPatch(match.info, { setNumber: targetSetNumber, patch: targetPatch }, placeholderWindow ?? launchPatchConfirmedUntil)
    const p = extractPatchFromGameVersion(match.info?.game_version)
    return !p || normalizeTftPatch(targetSetNumber, p) === normalizeTftPatch(targetSetNumber, dominantPatch)
  })

  const entries: NormalizedEntry[] = []
  const transitions = new Map<string, Map<string, { ids: string[]; weight: number }>>()
  const statistics = new MetaStatistics('riot-matches')

  for (const { match, timeWeight } of filteredMatches) {
    for (const part of match.info?.participants ?? []) {
      if (!Number.isInteger(part.placement) || part.placement < 1 || part.placement > 8) continue

      const unitDetails: NormalizedEntry['unitDetails'] = []
      const observedUnits: Parameters<MetaStatistics['observeBoard']>[0][number][] = []
      const uniqueChampSet = new Set<string>()

      for (const rawUnit of part.units ?? []) {
        const champ = findChamp(rawUnit.character_id)
        if (!champ) continue
        uniqueChampSet.add(champ.id)
        const stars = Math.max(1, Math.min(3, Math.round(rawUnit.tier ?? 1))) as 1 | 2 | 3
        const mappedItems = (rawUnit.itemNames ?? [])
          .map((it) => findItem(it)?.id)
          .filter((id): id is string => !!id)
          .slice(0, 3)

        unitDetails.push({ id: champ.id, stars, items: mappedItems, cost: champ.cost })
        observedUnits.push({
          id: champ.id,
          stars: rawUnit.tier === 1 || rawUnit.tier === 2 || rawUnit.tier === 3 ? rawUnit.tier : undefined,
          items: mappedItems,
          completeItems: rawUnit.itemNames?.length === 3 && mappedItems.length === 3 &&
            mappedItems.every((item) => !componentItemIds.has(item)),
        })
      }

      const activeTraits: Array<{ id: string; weight: number; breakpoint?: number }> = []
      const observedTraits: Parameters<MetaStatistics['observeBoard']>[1][number][] = []
      for (const rawTrait of part.traits ?? []) {
        if ((rawTrait.tier_current ?? 0) <= 0 && (rawTrait.style ?? 0) <= 0) continue
        const trait = findTrait(rawTrait.name)
        if (trait) {
          const unitWeight = Math.max(1, rawTrait.num_units ?? 1)
          const thresholds = [...trait.breakpoints].sort((a, b) => a - b)
          const breakpoint = thresholds[(rawTrait.tier_current ?? 0) - 1] ??
            thresholds.filter((threshold) => threshold <= (rawTrait.num_units ?? 0)).at(-1)
          activeTraits.push({ id: trait.id, weight: unitWeight, breakpoint })
          observedTraits.push({ id: trait.id, breakpoint })
        }
      }

      if (observedUnits.length) statistics.observeBoard(observedUnits, observedTraits, {
        placement: part.placement, matchId: match.metadata.match_id,
      })
      const observedStages = new Map<TftBoardStatsStage, NonNullable<RiotMatchParticipant['observedStageBoards']>[number]>()
      for (const board of part.observedStageBoards ?? []) {
        if (board && [2, 3, 4, 5].includes(board.stage) && Array.isArray(board.units)) observedStages.set(board.stage, board)
      }
      for (const [stage, board] of observedStages) {
        const units = board.units.map((unit) => findChamp(unit.character_id)?.id).filter((id): id is string => !!id)
        const traits = board.traits
          ? board.traits.filter((trait) => (trait.tier_current ?? 0) > 0 || (trait.style ?? 0) > 0)
            .map((trait) => findTrait(trait.name)?.id).filter((id): id is string => !!id)
          : calculateTraits(units, {}, dataset.champions, dataset.traits).filter((trait) => trait.activeTier > 0).map((trait) => trait.traitId)
        statistics.observeStage(stage, units, traits, part.placement)
      }

      if (uniqueChampSet.size >= 5 && uniqueChampSet.size <= 7) {
        const ids = [...uniqueChampSet].sort()
        for (const trait of activeTraits) {
          const bucket = transitions.get(trait.id) ?? new Map<string, { ids: string[]; weight: number }>()
          transitions.set(trait.id, bucket)
          const signature = ids.join('|')
          const candidate = bucket.get(signature) ?? { ids, weight: 0 }
          candidate.weight += timeWeight
          bucket.set(signature, candidate)
        }
      }

      if (uniqueChampSet.size < 4 || (part.placement > 4 && uniqueChampSet.size < 5)) continue

      // Stage 1 compact core anchor: itemized units (2+), 3-stars, then highest-cost/itemized fillers up to 5.
      const anchorUnits = [...unitDetails].sort((a, b) =>
        Number(b.items.length >= 2 || b.stars >= 3) - Number(a.items.length >= 2 || a.stars >= 3) ||
        Number(b.items.length > 0) - Number(a.items.length > 0) ||
        b.cost - a.cost ||
        b.stars - a.stars ||
        a.id.localeCompare(b.id))
      const compactAnchors = new Set<string>()
      for (const u of anchorUnits) {
        if (u.items.length >= 2 || u.stars >= 3 || compactAnchors.size < Math.min(5, unitDetails.length)) {
          compactAnchors.add(u.id)
        }
        if (compactAnchors.size >= 6) break
      }
      if (compactAnchors.size < 2) {
        for (const id of uniqueChampSet) compactAnchors.add(id)
      }

      const sortedActiveTraits = [...activeTraits].sort((a, b) =>
        b.weight - a.weight || (b.breakpoint ?? 0) - (a.breakpoint ?? 0) || a.id.localeCompare(b.id))
      const primaryTraitId = sortedActiveTraits[0]?.id ?? 'flex'
      const primaryCarryId = [...unitDetails].sort((a, b) =>
        (b.items.length * b.cost + (b.stars >= 3 ? 2 : 0)) - (a.items.length * a.cost + (a.stars >= 3 ? 2 : 0)) ||
        b.cost - a.cost || a.id.localeCompare(b.id))[0]?.id ?? ''

      entries.push({
        placement: part.placement,
        timeWeight,
        primaryTraitId,
        primaryCarryId,
        coreAnchorSet: compactAnchors,
        unitDetails,
        activeTraits,
      })
    }
  }

  // Stage 1: Dynamic centroid clustering over compact core anchors.
  const rawClusters: CompCluster[] = []
  const byAnchor = new Map<string, CompCluster[]>()
  const bySignature = new Map<string, CompCluster>()
  for (const entry of entries) {
    const signature = entry.primaryTraitId + '#' + [...entry.coreAnchorSet].sort().join('|')
    let bestCluster = bySignature.get(signature)
    if (!bestCluster) {
      const intersections = new Map<CompCluster, number>()
      for (const anchor of entry.coreAnchorSet) {
        for (const cluster of byAnchor.get(anchor) ?? []) {
          intersections.set(cluster, (intersections.get(cluster) ?? 0) + 1)
        }
      }
      let bestSim = 0
      for (const [cluster, shared] of intersections) {
        const unionSize = entry.coreAnchorSet.size + cluster.centroidAnchors.size - shared
        const sim = unionSize > 0 ? shared / unionSize : 0
        const sameArchetype = cluster.primaryTraitId === entry.primaryTraitId &&
          cluster.primaryCarryId !== '' && cluster.primaryCarryId === entry.primaryCarryId
        const threshold = sameArchetype ? 0.45 : 0.50
        if (sim >= threshold && sim > bestSim) {
          bestSim = sim
          bestCluster = cluster
        }
      }
      if (!bestCluster) {
        bestCluster = {
          entries: [],
          weightSum: 0,
          unitWeights: new Map(),
          traitWeights: new Map(),
          carryWeights: new Map(),
          centroidAnchors: new Set(entry.coreAnchorSet),
          primaryTraitId: entry.primaryTraitId,
          primaryCarryId: entry.primaryCarryId,
        }
        rawClusters.push(bestCluster)
        for (const anchor of entry.coreAnchorSet) {
          const index = byAnchor.get(anchor)
          if (index) index.push(bestCluster)
          else byAnchor.set(anchor, [bestCluster])
        }
      }
      bySignature.set(signature, bestCluster)
    }
    updateClusterStats(bestCluster, entry)
  }

  // Stage 2: Post-clustering variant merge pass collapsing same-archetype flex variants.
  for (const cluster of rawClusters) refreshClusterCentroid(cluster)
  rawClusters.sort((a, b) => b.weightSum - a.weightSum || b.entries.length - a.entries.length)
  const clusters: CompCluster[] = []
  for (const candidate of rawClusters) {
    const candTop5 = topKeys(candidate.unitWeights, 5)
    const candTop2Carries = topKeys(candidate.carryWeights, 2)
    let target: CompCluster | undefined
    for (const accepted of clusters) {
      const accTop5 = topKeys(accepted.unitWeights, 5)
      const accSet = new Set(accTop5)
      const overlap = candTop5.filter((id) => accSet.has(id)).length
      const minLen = Math.max(1, Math.min(candTop5.length, accTop5.length))
      const sameTrait = accepted.primaryTraitId !== 'flex' && accepted.primaryTraitId === candidate.primaryTraitId
      const sameMainCarry = accepted.primaryCarryId !== '' && accepted.primaryCarryId === candidate.primaryCarryId
      const accTop2Carries = new Set(topKeys(accepted.carryWeights, 2))
      const sameTwoCarries = candTop2Carries.length === 2 && candTop2Carries.every((id) => accTop2Carries.has(id))
      const sameCarryCostTier = accepted.primaryCarryId !== '' && candidate.primaryCarryId !== '' &&
        clusterRhythmKind(accepted, champCosts) === clusterRhythmKind(candidate, champCosts)
      const accTopHigh = topKeys(accepted.unitWeights, 5).filter((id) => (champCosts.get(id) ?? 1) >= 3)
      const candTopHighSet = new Set(candTop5.filter((id) => (champCosts.get(id) ?? 1) >= 3))
      const highCostOverlap = accTopHigh.filter((id) => candTopHighSet.has(id)).length
      const mergeByTrait = sameTrait && (sameMainCarry || (sameCarryCostTier && (highCostOverlap >= 2 || overlap >= Math.min(4, minLen))))
      const mergeByCarries = sameTwoCarries && overlap >= Math.min(3, minLen)
      if (mergeByTrait || mergeByCarries) {
        target = accepted
        break
      }
    }
    if (target) mergeIntoCluster(target, candidate)
    else clusters.push(candidate)
  }

  const totalObservedBoards = entries.length
  const effectiveMinPickRate = minPickRate !== undefined ? minPickRate : totalObservedBoards >= 5000 ? 0.003 : 0
  const effectiveMinSamples = Math.max(minCompSamples, effectiveMinPickRate > 0 ? Math.ceil(totalObservedBoards * effectiveMinPickRate) : 0)
  const effectivePriorWeight = compPriorWeight !== undefined
    ? compPriorWeight
    : totalObservedBoards >= 5000 ? Math.max(8, Math.min(140, Math.round(totalObservedBoards * 0.0012))) : 8

  const transitionBoards = new Map([...transitions].map(([trait, boards]) =>
    [trait, [...boards.values()].sort((a, b) => b.weight - a.weight).slice(0, 40)]))
  const evaluatedClusters = clusters
    .filter((c) => c.entries.length >= effectiveMinSamples)
    .map((cluster) => {
      const count = cluster.entries.length
      let weightSum = 0
      let weightedPlacementSum = 0
      let rawPlacementSum = 0
      let top4Count = 0
      let winCount = 0
      for (const e of cluster.entries) {
        weightSum += e.timeWeight
        weightedPlacementSum += e.placement * e.timeWeight
        rawPlacementSum += e.placement
        if (e.placement <= 4) top4Count++
        if (e.placement === 1) winCount++
      }
      const rawAvg = rawPlacementSum / count
      const smoothedAvg = (weightedPlacementSum + effectivePriorWeight * 4.5) / (weightSum + effectivePriorWeight)
      const top4 = top4Count / count
      const win = winCount / count
      const built = buildBoardStages(cluster, dataset, champCosts, componentItemIds, transitionBoards)
      return { cluster, count, weightSum, rawAvg, smoothedAvg, top4, win, built }
    })
    .sort((a, b) => a.smoothedAvg - b.smoothedAvg || b.weightSum - a.weightSum || b.count - a.count)

  const selectedClusters = new Set<(typeof evaluatedClusters)[number]>()
  const primaryTraitCounts = new Map<string, number>()
  function select(item: (typeof evaluatedClusters)[number], cap: number): void {
    if (selectedClusters.size >= maxComps || selectedClusters.has(item)) return
    const traitId = item.built.primaryTraitId
    const used = primaryTraitCounts.get(traitId) ?? 0
    if (traitId !== 'flex' && cap > 0 && used >= cap) return
    selectedClusters.add(item)
    primaryTraitCounts.set(traitId, used + 1)
  }
  if (maxComps >= 40 && maxPerPrimaryTrait >= 4) {
    for (const key of ['S', 'A', 'B', 'C', 'D', '赌狗追三', '速8', '高费九五', '常规运营']) {
      const candidate = evaluatedClusters.find((item) => tierForComp(item.smoothedAvg) === key || item.built.rhythmTag === key)
      if (candidate) select(candidate, maxPerPrimaryTrait)
    }
  }
  for (const item of evaluatedClusters) select(item, maxPerPrimaryTrait)
  if (selectedClusters.size < 40 && maxComps >= 40 && maxPerPrimaryTrait >= 4) {
    for (const item of evaluatedClusters) {
      if (selectedClusters.size >= 40) break
      select(item, maxPerPrimaryTrait * 2)
    }
  }

  const stats = statistics.summarize()
  const boardCount = stats.statsSample?.boards ?? 0
  const comps: TftCompGuide[] = []
  const usedIds = new Set<string>()

  evaluatedClusters.filter((item) => selectedClusters.has(item)).forEach(({ count, rawAvg, smoothedAvg, top4, win, built }, idx) => {
    const baseId = safeId(`meta-s${targetSetNumber}-${rank ? rank + '-' : ''}${built.coreCarryIds[0] ?? idx + 1}`)
    let id = baseId
    for (let suffix = 2; usedIds.has(id); suffix++) {
      const ending = '-' + suffix
      id = baseId.slice(0, 120 - ending.length) + ending
    }
    usedIds.add(id)

    const trait = built.topTraitNames[0]
    const traitTitle = trait && (built.primaryBreakpoint ? built.primaryBreakpoint + ' ' + trait : trait)
    const name = `${traitTitle ? `${traitTitle} · ` : ''}${built.mainCarryName}`.slice(0, 96)
    const tier = tierForComp(smoothedAvg)
    const tags = [
      built.rhythmTag,
      ...built.topTraitNames.slice(0, 2),
      `均名${smoothedAvg.toFixed(2)}`,
      `前四${Math.round(top4 * 100)}%`,
    ]
      .filter((t) => t.trim().length > 0 && t.length <= 40)
      .slice(0, 5)

    comps.push({
      id,
      name,
      tier,
      pinned: idx === 0,
      tags,
      coreCarryIds: built.coreCarryIds,
      recommendedAugmentIds: [],
      stages: built.stages,
      matchStats: { sampleSize: count, avgPlacement: rawAvg, topFourRate: top4, winRate: win, pickRate: count / boardCount },
      ...(built.flexUnits.length ? { flexUnits: built.flexUnits } : {}),
      playstyle: built.rhythmTag,
      notes: `[${built.rhythmTag}] 样本 ${count} 张棋盘 · 实测均名 ${rawAvg.toFixed(2)}（置信均名 ${smoothedAvg.toFixed(2)}）· 前四率 ${(top4 * 100).toFixed(1)}% · 登顶率 ${(win * 100).toFixed(1)}%`,
    })
  })

  return parseCommunityBundle({
    schemaVersion: 1,
    rank,
    setNumber: targetSetNumber,
    patch: dataset.patch,
    source,
    version: nowIso.slice(0, 10),
    updatedAt: nowIso,
    data: {
      setNumber: targetSetNumber,
      patch: dataset.patch,
      comps,
      augmentTiers: [],
      ...stats,
    },
  })
}
