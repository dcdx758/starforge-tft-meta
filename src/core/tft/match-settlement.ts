import type { ArchivedMatch, MatchDetails, MatchResult, MatchTrait, MatchUnit, TftStaticDataset } from '../../shared/index.js'
import { catalogLookup } from './meta-catalog.js'
import { normalizeTftPatch } from './tft-patch.js'

type Row = Record<string, unknown>
export const asMatchRow = (value: unknown): Row | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Row : undefined
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const text = (value: unknown): string | undefined => typeof value === 'string' && value.trim() && value.length <= 160 ? value.trim() : undefined
const int = (value: unknown, min: number, max: number): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : undefined

export function matchGameId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  if (typeof value !== 'string') return undefined
  const id = /^(?:[a-z0-9]+_)?(\d{1,24})$/i.exec(value.trim())?.[1]?.replace(/^0+/, '')
  return id || undefined
}

export function matchFingerprint(gameId: string): string | undefined {
  const id = matchGameId(gameId)
  return id ? `tft:${id}` : undefined
}

export const matchResult = (placement: number): MatchResult => placement === 1 ? 'win' : placement <= 4 ? 'top4' : 'eliminated'

function timestamp(value: unknown): string | undefined {
  let time: number
  if (typeof value === 'number' && value > 0) time = value < 10_000_000_000 ? value * 1000 : value
  else if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value)) time = Date.parse(value)
  else return undefined
  return Number.isFinite(time) && time >= 1_000_000_000_000 && time <= 4_200_000_000_000 ? new Date(time).toISOString() : undefined
}

function labelId(value: unknown): string | undefined {
  const entry = asMatchRow(value)
  const id = entry?.apiName ?? entry?.nameId ?? entry?.id ?? value
  const numeric = int(id, 1, 1_000_000)
  return text(id) ?? (numeric === undefined ? undefined : String(numeric))
}

const ids = (value: unknown): string[] => list(value).slice(0, 60).flatMap((entry) => labelId(entry) ?? [])

function unit(value: unknown): MatchUnit[] {
  const entry = asMatchRow(value)
  const id = labelId(entry?.character_id ?? entry?.characterId ?? entry?.apiName ?? entry?.championId ?? entry?.characterName)
  if (!entry || !id) return []
  const itemNames = ids(entry.itemNames ?? entry.item_names)
  return [{ id, name: text(entry.displayName ?? entry.name), stars: int(entry.tier ?? entry.stars ?? entry.starLevel ?? entry.level, 1, 4) ?? null,
    items: itemNames.length ? itemNames : ids(entry.items ?? entry.itemIds) }]
}

function trait(value: unknown): MatchTrait[] {
  const entry = asMatchRow(value)
  const id = text(entry?.apiName ?? entry?.nameId ?? entry?.traitId ?? entry?.name ?? value)
  return id ? [{ id, name: text(entry?.displayName), count: int(entry?.num_units ?? entry?.numUnits ?? entry?.count, 0, 100) ?? null,
    tier: int(entry?.tier_current ?? entry?.tierCurrent ?? entry?.tier, 0, 24) ?? null }] : []
}

function boardTraits(board: unknown): MatchTrait[] {
  const pieces = list(board).slice(0, 40).map(asMatchRow)
  if (!pieces.length || !pieces.every((piece) => Array.isArray(piece?.traits))) return []
  // The scoreboard provides each piece's traits; activation tiers can be missing.
  const unique = new Map<string, MatchTrait>()
  for (const piece of pieces) {
    for (const entry of list(piece?.traits).slice(0, 24).flatMap(trait)) unique.set(entry.id, entry)
  }
  return [...unique.values()]
}

function version(value: unknown): string | undefined {
  const match = /^(?:Version\s+|TFT\s+)?(\d{1,3}\.\d{1,3}[a-z]?)(?:[. +\-]|$)/i.exec(text(value) ?? '')
  return match?.[1]
}

function setNumber(info: Row): number | undefined {
  return int(info.tft_set_number ?? info.tftSetNumber ?? info.setNumber, 1, 999) ??
    (Number(/^TFTSet(\d{1,3})(?:_|$)/i.exec(text(info.tft_set_core_name ?? info.tftSetCoreName ?? info.setCoreName ?? info.setName) ?? '')?.[1]) || undefined)
}

export interface SettlementContext {
  expectedGameId?: string
  requireReportedId?: boolean
  isTft?: boolean
  puuid?: string
  summonerId?: number
  startedAt?: string
  observedAt: string
  dataset?: TftStaticDataset | null
  clientVersion?: unknown
}

export function parseTftSettlement(input: unknown, context: SettlementContext): ArchivedMatch | null {
  const root = asMatchRow(input)
  if (!root || root.errorCode) return null
  const inner = asMatchRow(root.json)
  const info = asMatchRow(root.info) ?? asMatchRow(inner?.info) ?? inner ?? root
  const metadata = asMatchRow(root.metadata) ?? asMatchRow(inner?.metadata)
  const expected = matchGameId(context.expectedGameId)
  const reportedValue = metadata?.match_id ?? metadata?.matchId ?? info.gameId ?? info.game_id ?? root.gameId
  const reported = matchGameId(reportedValue)
  if (reportedValue !== undefined && !reported) return null
  if (reported && expected && reported !== expected) return null
  const gameId = reported ?? (context.requireReportedId ? undefined : expected)
  if (!gameId) return null
  const mode = text(info.gameMode ?? info.game_mode ?? root.gameMode)
  const explicitSet = setNumber(info)
  if (mode && !mode.toUpperCase().startsWith('TFT') || !mode && !explicitSet && context.isTft !== true) return null
  const players = list(info.participants ?? info.players ?? root.players).slice(0, 32)
    .map(asMatchRow).filter((entry): entry is Row => entry !== undefined)
  const local = players.find((entry) => !!context.puuid && entry.puuid === context.puuid) ??
    players.find((entry) => context.summonerId !== undefined && entry.summonerId === context.summonerId)
  const marked = asMatchRow(info.localPlayer ?? info.currentPlayer)
  const player = local ?? marked ?? players.find((entry) => entry.isLocalPlayer === true)
  if (!player) return null
  if (context.puuid && typeof player.puuid === 'string' && player.puuid !== context.puuid) return null
  if (context.summonerId !== undefined && typeof player.summonerId === 'number' &&
      player.summonerId !== context.summonerId && !(context.puuid && player.puuid === context.puuid)) return null
  const stats = asMatchRow(player.stats)
  const placement = int(player.placement ?? player.rank ?? player.place ?? player.ffaStanding ?? stats?.placement, 1, 8)
  if (!placement) return null

  const rawUnits = player.units ?? player.boardPieces ?? player.characters ?? stats?.units
  const rawTraits = player.traits ?? player.synergies ?? stats?.traits
  const rawAugments = player.augments ?? player.augmentIds ?? stats?.augments
  const units = list(rawUnits).slice(0, 40).flatMap(unit)
  const traits = Array.isArray(rawTraits) ? rawTraits.slice(0, 60).flatMap(trait) : boardTraits(player.boardPieces)
  const augments = ids(rawAugments)
  const patch = version(info.patch ?? info.game_version ?? info.gameVersion ?? root.gameVersion) ?? version(context.clientVersion) ?? ''
  const catalog = context.dataset
  const matchingCatalog = catalog && patch &&
    normalizeTftPatch(catalog.setNumber, catalog.patch) === normalizeTftPatch(catalog.setNumber, patch) ? catalog : undefined
  const champion = matchingCatalog && catalogLookup(matchingCatalog.champions, matchingCatalog.setNumber)
  const inferredSet = matchingCatalog && champion && units.length > 0 && units.every((entry) => champion(entry.id))
    ? matchingCatalog.setNumber : 0
  const set = explicitSet ?? setNumber(player) ?? inferredSet
  const startedAt = timestamp(info.game_datetime ?? info.gameDatetime ?? info.gameStartTimestamp ?? info.gameCreation ?? context.startedAt) ?? ''
  const duration = typeof (info.game_length ?? info.gameLength) === 'number' ? Number(info.game_length ?? info.gameLength) : 0
  const calculatedEnd = startedAt && duration > 0 && duration < 86_400 ? new Date(Date.parse(startedAt) + duration * 1000).toISOString() : undefined
  const endedAt = timestamp(info.gameEndTimestamp ?? info.endedAt) ?? calculatedEnd ?? context.observedAt
  const missing: MatchDetails['missing'] = []
  if (!units.length || !Array.isArray(rawUnits) || units.length < rawUnits.length) missing.push('units')
  if (!Array.isArray(rawTraits) || traits.length < rawTraits.length) missing.push('traits')
  if (!Array.isArray(rawAugments) || augments.length < rawAugments.length) missing.push('augments')
  if (!set || !patch) missing.push('scope')
  if (!startedAt) missing.push('start')
  const names: Record<string, string> = Object.create(null)
  for (const value of [...list(rawAugments).slice(0, 60), ...list(rawUnits).slice(0, 40)
    .flatMap((entry) => list(asMatchRow(entry)?.items).slice(0, 60))]) {
    const id = labelId(value)
    const name = text(asMatchRow(value)?.name)
    if (id && name) names[id] = name
  }
  if (matchingCatalog && champion && set === matchingCatalog.setNumber) {
    const addNames = (values: string[], find: (id: string) => { name: string } | undefined) => {
      for (const id of values) {
        const entry = find(id)
        if (entry) names[id] = entry.name
      }
    }
    addNames(units.map((entry) => entry.id), champion)
    addNames(units.flatMap((entry) => entry.items), catalogLookup(matchingCatalog.items, set))
    addNames(traits.map((entry) => entry.id), catalogLookup(matchingCatalog.traits, set))
    addNames(augments, catalogLookup(matchingCatalog.augments, set))
  }
  return {
    mode: 'tft', setNumber: set, patch, startedAt, endedAt, placement, result: matchResult(placement),
    fingerprint: matchFingerprint(gameId)!, details: { gameId, units, traits, augments, missing,
      ...(Object.keys(names).length ? { names } : {}) },
  }
}

export function parseRecentTftSettlement(value: unknown, context: SettlementContext): ArchivedMatch | null {
  const id = matchGameId(context.expectedGameId)
  if (!id) return null
  const root = asMatchRow(value)
  const matches = list(asMatchRow(root?.games)?.games ?? root?.games ?? root?.matches ?? value)
  for (const candidate of matches.slice(0, 10)) {
    const parsed = parseTftSettlement(candidate, { ...context, isTft: true, requireReportedId: true })
    if (parsed) return parsed
  }
  return null
}
