import type { LibraryScope, TftStaticDataset } from '../../shared/index.js'
import { parseTencentTftDataset } from './tencent-tft.js'

export const RIOT_TFT_LAUNCH_SCOPE = { setNumber: 19, patch: '19.1' } satisfies LibraryScope
export const RIOT_TFT_LAUNCH_FROM = Date.parse('2026-12-01T00:00:00Z')
// Riot's placeholder only identifies the initial patch within its release window.
export const RIOT_TFT_LAUNCH_UNTIL = Date.parse('2026-12-04T00:00:00Z')
export const RIOT_TFT_PATCH_NOTES = 'https://teamfighttactics.leagueoflegends.com/en-us/news/tags/patch-notes/'
const catalogVersion = '16.23.1'
const catalogRoot = 'https://ddragon.leagueoflegends.com/cdn/' + catalogVersion + '/data/zh_CN/'

export function latestPublishedTftPatch(html: string): string | null {
  let latest: [number, number] | undefined
  for (const [, , majorText, minorText] of html.matchAll(/href=(["'])(?:https:\/\/teamfighttactics\.leagueoflegends\.com)?\/en-us\/news\/game-updates\/teamfight-tactics-patch-(\d+)-(\d+)\/?\1/gi)) {
    const major = Number(majorText)
    const minor = Number(minorText)
    if (!latest || major > latest[0] || (major === latest[0] && minor > latest[1])) latest = [major, minor]
  }
  return latest?.join('.') ?? null
}

interface RiotEntry {
  id: string
  name: string
  cost?: number
  tier?: number
  description?: string
  image?: { icon?: string; full?: string; group?: string }
}

function catalogRows(raw: unknown): RiotEntry[] {
  const file = raw as { version?: string; data?: Record<string, RiotEntry> } | null
  return file?.version === catalogVersion ? Object.values(file.data ?? {}).filter((entry) =>
    typeof entry?.name === 'string' && typeof entry.id === 'string' && /^[\w.-]{1,128}$/.test(entry.id)) : []
}

function imagePath(entry: RiotEntry, name: string | undefined): string | undefined {
  const group = entry.image?.group ?? ''
  return name && /^tft-[a-z-]+$/.test(group) && /^[\w.-]+\.png$/i.test(name) ?
    ['ddragon', catalogVersion, 'img', group, name].join('/') : undefined
}

export async function loadRiotTftLaunchCatalog(
  downloadRiot: (url: string) => Promise<unknown>,
  downloadStatic: (path: string) => Promise<unknown>,
): Promise<TftStaticDataset> {
  const [official, extras] = await Promise.all([
    Promise.all(['champion', 'trait', 'item', 'augments'].map(async (name) =>
      catalogRows(await downloadRiot(catalogRoot + 'tft-' + name + '.json')))),
    Promise.all(['chess', 'race', 'job', 'equip', 'hex'].map((name) =>
      downloadStatic('js/' + name + '.js').catch(() => null))),
  ])
  const [champions, traits, items, augments] = official
  if (!champions.some(({ id }) => id === 'DA_19_Ahri') || !traits.some(({ id }) => id === 'DA_Arcanist19') ||
      !items.length || !augments.length) throw new Error('S19.1 Riot 官方静态资源不完整')
  const [chess, race, job, equip, hex] = extras
  const supplemental = (() => {
    try {
      const staticData = parseTencentTftDataset(chess, race, job, equip, hex ?? { data: augments.map((entry) => ({
        augments: entry.id, name: entry.name, description: entry.description,
      })) })
      return staticData.setNumber === RIOT_TFT_LAUNCH_SCOPE.setNumber && staticData.patch === '16.23' ? staticData : null
    } catch {
      return null
    }
  })()
  const byId = <T extends { id: string }>(entries: T[] = []) => new Map(entries.map((entry) => [entry.id, entry]))
  const extraChampions = byId(supplemental?.champions)
  const extraTraits = byId(supplemental?.traits)
  const extraItems = byId(supplemental?.items)
  const extraAugments = byId(supplemental?.augments)
  const activeChampions = new Set(champions.map(({ id }) => id))
  return {
    ...RIOT_TFT_LAUNCH_SCOPE, locale: 'zh_cn',
    champions: champions.flatMap((entry) => {
      const cost = entry.cost ?? entry.tier ?? 0
      if (!Number.isInteger(cost) || cost < 1 || cost > 10) return []
      const extra = extraChampions.get(entry.id)
      return [extra ?? { id: entry.id, apiName: entry.id, name: entry.name, cost, traits: [],
        iconPath: imagePath(entry, entry.image?.icon), artPath: imagePath(entry, entry.image?.full) }]
    }),
    traits: traits.map((entry) => extraTraits.get(entry.id) ?? { id: entry.id, apiName: entry.id,
      name: entry.name, breakpoints: [], iconPath: imagePath(entry, entry.image?.full) }),
    items: items.map((entry) => extraItems.get(entry.id) ?? { id: entry.id, apiName: entry.id,
      name: entry.name, isComponent: entry.id.startsWith('DA_Component_'), iconPath: imagePath(entry, entry.image?.full) }),
    augments: augments.map((entry) => {
      const extra = extraAugments.get(entry.id)
      return { ...extra, id: entry.id, apiName: entry.id, name: extra?.name ?? entry.name,
        description: extra?.description ?? entry.description, iconPath: extra?.iconPath ?? imagePath(entry, entry.image?.full) }
    }),
    teamPlannerMap: { setName: 'TFTSet19',
      entries: supplemental?.teamPlannerMap.entries.filter(({ championId }) => activeChampions.has(championId)) ?? [] },
  }
}

