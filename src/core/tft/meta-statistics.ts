import type {
  TftBoardStatsStage, TftChampionBuildStats, TftChampionStats, TftCompGuide, TftEarlyBoardStats, TftGearCombination,
  TftItemStats, TftMetaStats, TftOccurrence, TftPlacementMetrics, TftRankedOccurrence, TftStaticDataset, TftTraitStats,
} from '../../shared/index.js'
import { calculateTraits } from './trait-calculator.js'
import { compTraitBonuses } from './comp-planner.js'

type Tier = NonNullable<TftRankedOccurrence['tier']>
type Stars = 1 | 2 | 3
type Unit = { id: string; items: readonly string[]; stars?: Stars; completeItems?: boolean }
type Trait = { id: string; breakpoint?: number }
type Tally = { count: number; sum: number; distribution: number[] }
type Counts<T> = Map<T, number>
type Build = { tally: Tally; items: Counts<string>; combinations: Counts<string>; partners: Counts<string> }
type Champion = { overall: Build; stars: Map<Stars, Build> }
type Item = { tally: Tally; carriers: Counts<string> }
type ActiveTrait = { tally: Tally; levels: Map<number, Tally> }
type Board = { tally: Tally; stage: TftBoardStatsStage; championIds: string[]; traits: Counts<string> }

function get<K, V>(index: Map<K, V>, id: K, create: () => V): V {
  const existing = index.get(id)
  if (existing !== undefined) return existing
  const value = create()
  index.set(id, value)
  return value
}

const tally = (): Tally => ({ count: 0, sum: 0, distribution: Array<number>(8).fill(0) })
const build = (): Build => ({ tally: tally(), items: new Map(), combinations: new Map(), partners: new Map() })
const count = <T>(index: Counts<T>, key: T) => index.set(key, (index.get(key) ?? 0) + 1)
const byCount = <T extends { count: number }>(left: T, right: T) => right.count - left.count
const frequency = (count: number, total: number): TftOccurrence => ({ count, rate: total ? count / total : 0 })

function record(target: Tally, placement?: number): void {
  target.count++
  if (placement !== undefined) {
    target.distribution[placement - 1]++
    target.sum += placement
  }
}

function applyFrequencyTiers(rows: Array<{ count: number; tier?: Tier }>): void {
  // Equal frequencies share the tier at the midpoint of their rank group.
  for (let first = 0; first < rows.length;) {
    let end = first + 1
    while (end < rows.length && rows[end].count === rows[first].count) end++
    const fraction = (first + end) / (2 * rows.length)
    const tier = fraction <= .15 ? 'S' : fraction <= .35 ? 'A' : fraction <= .65 ? 'B' : fraction <= .85 ? 'C' : 'D'
    for (let rank = first; rank < end; rank++) rows[rank].tier = tier
    first = end
  }
}

function placementMetrics(source: Tally): TftPlacementMetrics {
  const { distribution, count, sum } = source
  return {
    avgPlacement: sum / count,
    topFourRate: distribution.slice(0, 4).reduce((total, hits) => total + hits, 0) / count,
    winRate: distribution[0] / count,
    distribution,
  }
}

function placementTier({ avgPlacement }: TftPlacementMetrics): Tier {
  if (avgPlacement <= 4.10) return 'S'
  if (avgPlacement <= 4.35) return 'A'
  if (avgPlacement <= 4.55) return 'B'
  if (avgPlacement <= 4.75) return 'C'
  return 'D'
}

function ranked(index: Counts<string>, total: number, limit: number): TftRankedOccurrence[] {
  return [...index.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit).map(([id, hits]) => ({ id, ...frequency(hits, total) }))
}

function observeBuild(group: Build, units: readonly Unit[], partners: readonly string[], placement?: number) {
  record(group.tally, placement)
  for (const id of new Set(units.flatMap((unit) => [...unit.items]))) count(group.items, id)
  const combos = new Set<string>()
  for (const unit of units) {
    if (unit.items.length === 3 && unit.completeItems !== false) combos.add([...unit.items].sort().join('|'))
  }
  for (const key of combos) count(group.combinations, key)
  for (const id of partners) count(group.partners, id)
}

export class MetaStatistics {
  private readonly champions = new Map<string, Champion>()
  private readonly items = new Map<string, Item>()
  private readonly traits = new Map<string, ActiveTrait>()
  private readonly earlyBoards = new Map<string, Board>()
  private readonly phaseCounts = new Map<TftBoardStatsStage, number>()
  private readonly matchIds = new Set<string>()
  private readonly boards = tally()

  constructor(private readonly origin: NonNullable<TftMetaStats['statsOrigin']>) {}

  observeBoard(units: readonly Unit[], traits: readonly Trait[], result: { placement?: number; matchId?: string }): void {
    const { placement, matchId } = result
    record(this.boards, placement)
    if (matchId) this.matchIds.add(matchId)

    const copies = new Map<string, Unit[]>()
    const itemsPresent = new Set<string>()
    for (const unit of units) {
      get(copies, unit.id, () => []).push(unit)
      for (const item of unit.items) itemsPresent.add(item)
    }
    for (const [id, copiesOfUnit] of copies) {
      const champion = get(this.champions, id, () => ({ overall: build(), stars: new Map() }))
      const partners = [...copies.keys()].filter((partner) => partner !== id)
      observeBuild(champion.overall, copiesOfUnit, partners, placement)
      const stars = Math.max(...copiesOfUnit.map((unit) => unit.stars ?? 0)) as Stars | 0
      if (stars) observeBuild(get(champion.stars, stars, build),
        copiesOfUnit.filter((unit) => unit.stars === stars), partners, placement)
      for (const item of new Set(copiesOfUnit.flatMap((unit) => [...unit.items]))) {
        count(get(this.items, item, () => ({ tally: tally(), carriers: new Map() })).carriers, id)
      }
    }
    for (const id of itemsPresent) record(get(this.items, id, () => ({ tally: tally(), carriers: new Map() })).tally, placement)

    const active = new Map<string, number>()
    for (const trait of traits) active.set(trait.id, Math.max(active.get(trait.id) ?? 0, trait.breakpoint ?? 0))
    for (const [id, breakpoint] of active) {
      const trait = get(this.traits, id, () => ({ tally: tally(), levels: new Map() }))
      record(trait.tally, placement)
      if (breakpoint > 0) record(get(trait.levels, breakpoint, tally), placement)
    }
  }

  observeStage(stage: TftBoardStatsStage, units: readonly string[], traits: readonly string[], placement?: number): void {
    const championIds = [...new Set(units)].sort()
    if (!championIds.length) return
    count(this.phaseCounts, stage)
    const board = get(this.earlyBoards, stage + '/' + championIds.join('|'), () =>
      ({ tally: tally(), stage, championIds, traits: new Map() }))
    record(board.tally, placement)
    for (const id of new Set(traits)) count(board.traits, id)
  }

  summarize(): TftMetaStats {
    const total = this.boards.count
    const riot = this.origin === 'riot-matches'
    const occurrence = (entry: Tally, denominator: number): TftOccurrence => ({
      ...frequency(entry.count, denominator),
      ...(riot ? { placement: placementMetrics(entry) } : {}),
    })
    const grade = (entry: Tally) => riot ? placementTier(placementMetrics(entry)) : undefined
    const buildStats = (entry: Build, denominator: number, limit: number): TftChampionBuildStats => ({
      ...occurrence(entry.tally, denominator),
      topItems: ranked(entry.items, entry.tally.count, 6),
      itemCombinations: [...entry.combinations.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, limit).map(([key, hits]) => ({ itemIds: key.split('|') as TftGearCombination['itemIds'], ...frequency(hits, entry.tally.count) })),
      partners: ranked(entry.partners, entry.tally.count, 6),
    })
    const championStats: TftChampionStats[] = [...this.champions].map(([id, entry]) => ({
      id,
      ...buildStats(entry.overall, total, 10),
      tier: grade(entry.overall.tally),
      stars: [...entry.stars].sort(([a], [b]) => a - b).map(([stars, atLevel]) => ({
        stars, ...buildStats(atLevel, entry.overall.tally.count, 5),
      })),
    })).sort(byCount)
    const itemStats: TftItemStats[] = [...this.items].map(([id, entry]) => {
      const complement = total - entry.tally.count
      const delta = riot && complement > 0 ? entry.tally.sum / entry.tally.count - (this.boards.sum - entry.tally.sum) / complement : undefined
      return { id, ...occurrence(entry.tally, total), tier: grade(entry.tally), delta, carriers: ranked(entry.carriers, entry.tally.count, 6) }
    }).sort(byCount)
    const traitStats: TftTraitStats[] = [...this.traits].map(([id, entry]) => ({
      id, ...occurrence(entry.tally, total), tier: grade(entry.tally),
      breakpoints: [...entry.levels].sort(([left], [right]) => left - right)
        .map(([breakpoint, level]) => ({ breakpoint, ...occurrence(level, entry.tally.count) })),
    })).sort(byCount)
    if (!riot) {
      applyFrequencyTiers(championStats)
      applyFrequencyTiers(itemStats)
      applyFrequencyTiers(traitStats)
    }
    const earlyBoardStats: TftEarlyBoardStats[] = [...this.phaseCounts].flatMap(([stage, denominator]) =>
      [...this.earlyBoards.values()].filter((board) => board.stage === stage)
        .sort((a, b) => byCount(a.tally, b.tally)).slice(0, 30).map((board) => ({
          ...occurrence(board.tally, denominator), stage, championIds: board.championIds,
          traitIds: ranked(board.traits, board.tally.count, 6).map((trait) => trait.id),
        })))
    return {
      statsOrigin: this.origin,
      statsSample: { boards: total, ...(riot ? { matches: this.matchIds.size } : {}) },
      championStats, itemStats, traitStats, earlyBoardStats,
    }
  }
}

export function deriveLineupStats(
  guides: readonly TftCompGuide[],
  catalog?: Partial<Pick<TftStaticDataset, 'champions' | 'traits' | 'items'>>,
): TftMetaStats {
  const stats = new MetaStatistics('lineup-derived')
  const known = catalog?.champions?.length ? new Set(catalog.champions.map((unit) => unit.id)) : undefined
  const components = new Set(catalog?.items?.filter((item) => item.isComponent).map((item) => item.id))
  const traitsFor = (units: TftCompGuide['stages']['late']) =>
    calculateTraits(units.map((unit) => unit.championId), compTraitBonuses(units), catalog?.champions ?? [], catalog?.traits ?? [])
      .filter((trait) => trait.activeBreakpoint !== null)
  for (const guide of guides) {
    const equipment = new Map(guide.official?.equipment?.map((entry) => [entry.championId, entry.primary]))
    const board = guide.stages.late.filter((unit) => !known || known.has(unit.championId))
    const units = board.map((unit) => {
      const items = unit.items.length ? unit.items : equipment.get(unit.championId) ?? []
      return { id: unit.championId, items, stars: unit.stars, completeItems: items.every((id) => !components.has(id)) }
    })
    if (!units.length) continue
    stats.observeBoard(units, traitsFor(board).map((trait) =>
      ({ id: trait.traitId, breakpoint: trait.activeBreakpoint ?? undefined })), {})
    for (const phase of guide.official?.observedStages ?? []) {
      if (phase === 'late') continue
      const units = guide.stages[phase].filter((unit) => !known || known.has(unit.championId))
      stats.observeStage(phase, units.map((unit) => unit.championId), traitsFor(units).map((trait) => trait.traitId))
    }
  }
  return stats.summarize()
}
