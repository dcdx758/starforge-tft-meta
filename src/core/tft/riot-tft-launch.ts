import type { LibraryScope, TftStaticDataset } from '../../shared/index.js'
import { parseTencentTftDataset } from './tencent-tft.js'
import { normalizeTftPatch, sameTftPatch, sameTftScope } from './tft-patch.js'

export const RIOT_TFT_LAUNCH_SCOPE = { setNumber: 19, patch: '19.1' } satisfies LibraryScope
export const RIOT_TFT_LAUNCH_FROM = Date.parse('2026-12-01T00:00:00Z')
// The launch window directly verified from Riot Match-v1 samples.
export const RIOT_TFT_LAUNCH_UNTIL = Date.parse('2026-12-04T00:00:00Z')
export const RIOT_TFT_PATCH_NOTES = 'https://teamfighttactics.leagueoflegends.com/en-us/news/tags/patch-notes/'
export const RIOT_TFT_GAME_UPDATES = 'https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/'
export const DDRAGON_VERSIONS_URL = 'https://ddragon.leagueoflegends.com/api/versions.json'
// End before the scheduled 19.2 day, even if the official listing is unavailable or stale.
// https://support.riotgames.com/en-us/tft/events/patch-schedule-teamfight-tactics/
const scheduledLaunchCutoff = Date.parse('2026-12-15T00:00:00Z')
const ROLLING_WINDOW_MS = 72 * 3_600_000

export interface PatchPlaceholderWindow {
  from: number
  until: number
  earlyTransition: boolean
  announcedPatch?: string
}

function readAttribute(attributes: string, attribute: string): string | undefined {
  const tokens = /\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+)))?/g
  for (const [, name, doubleQuoted, singleQuoted, unquoted] of attributes.matchAll(tokens)) {
    if (name.toLowerCase() !== attribute) continue
    const value = doubleQuoted ?? singleQuoted ?? unquoted ?? ''
    return value.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|sol|colon|period));/gi, (entity, decimal, hex, name) => {
      if (name) return ({ amp: '&', sol: '/', colon: ':', period: '.' } as Record<string, string>)[name.toLowerCase()]
      const code = decimal ? Number(decimal) : Number.parseInt(hex, 16)
      return code > 0 && code < 128 ? String.fromCharCode(code) : entity
    }).trim()
  }
}

function patchOrder(patch: string): number {
  const match = /^(\d{1,3})\.(\d{1,3})$/.exec(patch)
  return match ? Number(match[1]) * 1000 + Number(match[2]) : -1
}

export interface TftPatchAnnouncement {
  patch: string
  publishedAt?: number
}

export function publishedTftPatchAnnouncements(html: string): TftPatchAnnouncement[] {
  const tags = /<!--[\s\S]*?-->|<(script|style|template|textarea)(?=\s|>)[^>]*>[\s\S]*?<\/\1\s*>|<(\/?)([a-z][\w:-]*)(?=\s|\/?>)((?:[^"'<>]|"[^"]*"|'[^']*')*)>/gi
  const announcement = /^(?:(?:https:)?\/\/teamfighttactics\.leagueoflegends\.com)?\/(?:[a-z]{2,3}(?:-[a-z]{2,4})?\/)?news\/game-updates\/teamfight-tactics-patch-([1-9]\d{0,2})[.-](0|[1-9]\d{0,2})\/?(?:[?#]\S*)?$/i
  const byPatch = new Map<string, TftPatchAnnouncement>()
  let article: TftPatchAnnouncement | undefined
  for (const [, , closing, name, attributes] of html.matchAll(tags)) {
    if (name?.toLowerCase() === 'a') {
      article = undefined
      const match = !closing && announcement.exec(readAttribute(attributes, 'href') ?? '')
      if (match) {
        const patch = `${match[1]}.${match[2]}`
        article = byPatch.get(patch) ?? { patch }
        byPatch.set(patch, article)
      }
    } else if (article && !closing && name?.toLowerCase() === 'time') {
      const time = readAttribute(attributes, 'datetime')
      if (!time || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(time)) continue
      const publishedAt = Date.parse(time)
      if (Number.isFinite(publishedAt)) article.publishedAt = Math.min(article.publishedAt ?? Infinity, publishedAt)
    }
  }
  return [...byPatch.values()].sort((left, right) => patchOrder(right.patch) - patchOrder(left.patch))
}

export function latestPublishedTftPatch(html: string): string | null {
  return publishedTftPatchAnnouncements(html)[0]?.patch ?? null
}

export function launchPlaceholderWindow(scope: LibraryScope, nowMs: number, announcements: readonly TftPatchAnnouncement[],
  priorEarlyTransition = false): { until: number; earlyTransition: boolean } | undefined {
  if (!sameTftScope(scope, RIOT_TFT_LAUNCH_SCOPE)) return undefined
  const launchOrder = patchOrder(RIOT_TFT_LAUNCH_SCOPE.patch)
  const newer = announcements.filter(({ patch }) => patchOrder(patch) > launchOrder)
  const earlyTransition = priorEarlyTransition || newer.some(({ publishedAt }) => (publishedAt ?? nowMs) < scheduledLaunchCutoff)
  return { until: Math.min(nowMs, earlyTransition ? RIOT_TFT_LAUNCH_UNTIL : scheduledLaunchCutoff), earlyTransition }
}

export function patchPlaceholderWindow(
  scope: LibraryScope,
  nowMs: number,
  announcements: readonly TftPatchAnnouncement[],
  priorEarlyTransition = false,
): PatchPlaceholderWindow | undefined {
  if (sameTftScope(scope, RIOT_TFT_LAUNCH_SCOPE)) {
    const launch = launchPlaceholderWindow(scope, nowMs, announcements, priorEarlyTransition)
    return launch ? { from: RIOT_TFT_LAUNCH_FROM, ...launch, announcedPatch: RIOT_TFT_LAUNCH_SCOPE.patch } : undefined
  }
  if (scope.setNumber < RIOT_TFT_LAUNCH_SCOPE.setNumber) return undefined

  const setPrefix = `${scope.setNumber}.`
  const setAnnouncements = announcements
    .filter((entry) => entry.patch.startsWith(setPrefix))
    .sort((left, right) => patchOrder(right.patch) - patchOrder(left.patch))
  const exactIndex = setAnnouncements.findIndex((entry) => sameTftPatch(scope.setNumber, entry.patch, scope.patch))
  if (exactIndex >= 0) {
    const current = setAnnouncements[exactIndex]
    const next = exactIndex > 0 ? setAnnouncements[exactIndex - 1] : undefined
    const from = current.publishedAt ?? (nowMs - ROLLING_WINDOW_MS)
    const until = next ? Math.min(nowMs + 1, next.publishedAt ?? nowMs) : nowMs + 1
    return { from, until, earlyTransition: false, announcedPatch: current.patch }
  }

  const latest = setAnnouncements.find((entry) => entry.publishedAt === undefined || entry.publishedAt <= nowMs)
  if (latest) {
    return {
      from: latest.publishedAt ?? (nowMs - ROLLING_WINDOW_MS),
      until: nowMs + 1,
      earlyTransition: false,
      announcedPatch: latest.patch,
    }
  }
  return { from: nowMs - ROLLING_WINDOW_MS, until: nowMs + 1, earlyTransition: false }
}

interface RiotEntry {
  id: string
  name: string
  cost?: number
  tier?: number
  description?: string
  image?: { icon?: string; full?: string; group?: string }
}

function catalogRows(raw: unknown, setNumber: number, patch: string): RiotEntry[] {
  const file = raw as { version?: string; data?: Record<string, RiotEntry> } | null
  if (typeof file?.version !== 'string' || !sameTftPatch(setNumber, file.version, patch)) return []
  return Object.values(file.data ?? {}).filter((entry) =>
    typeof entry?.name === 'string' && typeof entry.id === 'string' && /^[\w.-]{1,128}$/.test(entry.id))
}

function detectCatalogSetNumber(rawChampions: unknown): number {
  const file = rawChampions as { data?: Record<string, RiotEntry> } | null
  const counts = new Map<number, number>()
  for (const entry of Object.values(file?.data ?? {})) {
    const id = typeof entry?.id === 'string' ? entry.id : ''
    const match = /^(?:DA_|TFT)(\d{2})_/i.exec(id) ?? /(\d{2})$/.exec(id)
    const num = match ? Number(match[1]) : NaN
    if (Number.isInteger(num) && num >= RIOT_TFT_LAUNCH_SCOPE.setNumber && num <= 99) {
      counts.set(num, (counts.get(num) ?? 0) + 1)
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? RIOT_TFT_LAUNCH_SCOPE.setNumber
}

function readLatestDataDragonVersion(rawVersions: unknown): string {
  if (!Array.isArray(rawVersions)) throw new Error('Data Dragon 版本列表格式无效')
  const latest = rawVersions.find((entry): entry is string =>
    typeof entry === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,5}$/.test(entry.trim()))
  if (!latest) throw new Error('Data Dragon 未返回有效版本号')
  return latest.trim()
}

function imagePath(entry: RiotEntry, name: string | undefined, catalogVersion: string): string | undefined {
  const group = entry.image?.group ?? ''
  return name && /^tft-[a-z-]+$/.test(group) && /^[\w.-]+\.png$/i.test(name) ?
    ['ddragon', catalogVersion, 'img', group, name].join('/') : undefined
}

export async function loadRiotTftLaunchCatalog(
  downloadRiot: (url: string) => Promise<unknown>,
  downloadStatic: (path: string) => Promise<unknown>,
): Promise<TftStaticDataset> {
  const catalogVersion = readLatestDataDragonVersion(await downloadRiot(DDRAGON_VERSIONS_URL))
  const catalogRoot = `https://ddragon.leagueoflegends.com/cdn/${catalogVersion}/data/zh_CN/`
  const [official, extras] = await Promise.all([
    Promise.all(['champion', 'trait', 'item', 'augments'].map((name) =>
      downloadRiot(catalogRoot + 'tft-' + name + '.json'))),
    Promise.all(['chess', 'race', 'job', 'equip', 'hex'].map((name) =>
      downloadStatic('js/' + name + '.js').catch(() => null))),
  ])
  const [rawChampions, rawTraits, rawItems, rawAugments] = official
  const setNumber = detectCatalogSetNumber(rawChampions)
  const patch = normalizeTftPatch(setNumber, catalogVersion)
  const champions = catalogRows(rawChampions, setNumber, patch)
  const traits = catalogRows(rawTraits, setNumber, patch)
  const items = catalogRows(rawItems, setNumber, patch)
  const augments = catalogRows(rawAugments, setNumber, patch)
  if (!champions.length || !traits.length || !items.length || !augments.length ||
      (setNumber === 19 && (!champions.some(({ id }) => id === 'DA_19_Ahri') || !traits.some(({ id }) => id === 'DA_Arcanist19')))) {
    throw new Error(`S${setNumber} Riot 官方静态资源不完整`)
  }
  const [chess, race, job, equip, hex] = extras
  const supplemental = (() => {
    try {
      const staticData = parseTencentTftDataset(chess, race, job, equip, hex ?? { data: augments.map((entry) => ({
        augments: entry.id, name: entry.name, description: entry.description,
      })) })
      return staticData.setNumber === setNumber &&
        sameTftPatch(staticData.setNumber, staticData.patch, patch) ? staticData : null
    } catch {
      return null
    }
  })()
  const byId = <T extends { id: string }>(entries: T[] = []) => new Map(entries.map((entry) => [entry.id, entry]))
  const extraChampions = byId(supplemental?.champions)
  const extraTraits = byId(supplemental?.traits)
  const extraItems = byId(supplemental?.items)
  const extraAugments = byId(supplemental?.augments)
  return {
    setNumber, patch, locale: 'zh_cn',
    champions: champions.flatMap((entry) => {
      const cost = entry.cost ?? entry.tier ?? 0
      if (!Number.isInteger(cost) || cost < 1 || cost > 10) return []
      const extra = extraChampions.get(entry.id)
      return [extra ?? { id: entry.id, apiName: entry.id, name: entry.name, cost, traits: [],
        iconPath: imagePath(entry, entry.image?.icon, catalogVersion),
        artPath: imagePath(entry, entry.image?.full, catalogVersion) }]
    }),
    traits: traits.map((entry) => extraTraits.get(entry.id) ?? { id: entry.id, apiName: entry.id,
      name: entry.name, breakpoints: [], iconPath: imagePath(entry, entry.image?.full, catalogVersion) }),
    items: items.map((entry) => extraItems.get(entry.id) ?? { id: entry.id, apiName: entry.id,
      name: entry.name, isComponent: entry.id.startsWith('DA_Component_'),
      iconPath: imagePath(entry, entry.image?.full, catalogVersion) }),
    augments: augments.map((entry) => {
      const extra = extraAugments.get(entry.id)
      return { ...extra, id: entry.id, apiName: entry.id, name: extra?.name ?? entry.name,
        description: extra?.description ?? entry.description,
        iconPath: extra?.iconPath ?? imagePath(entry, entry.image?.full, catalogVersion) }
    }),
    teamPlannerMap: { setName: `TFTSet${setNumber}`, entries: [] },
  }
}

