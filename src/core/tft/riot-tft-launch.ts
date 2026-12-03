import type { LibraryScope, TftStaticDataset } from '../../shared/index.js'
import { parseTencentTftDataset } from './tencent-tft.js'

export const RIOT_TFT_LAUNCH_SCOPE = { setNumber: 19, patch: '19.1' } satisfies LibraryScope
export const RIOT_TFT_LAUNCH_FROM = Date.parse('2026-12-01T00:00:00Z')
// Match-v1 returned a placeholder during the Unreal launch. Only this release
// window can be attributed to 19.1 without a version number in the match.
export const RIOT_TFT_LAUNCH_UNTIL = Date.parse('2026-12-04T00:00:00Z')
const catalogVersion = '16.23.1'
const catalogRoot = `https://ddragon.leagueoflegends.com/cdn/${catalogVersion}/data/zh_CN/`

function catalogIds(raw: unknown): Set<string> {
  const file = raw as { version?: string; data?: Record<string, { id?: unknown }> } | null
  return new Set(file?.version === catalogVersion ? Object.values(file.data ?? {}).flatMap(({ id }) =>
    typeof id === 'string' ? id : []) : [])
}

export async function loadRiotTftLaunchCatalog(
  downloadRiot: (url: string) => Promise<unknown>,
  downloadStatic: (path: string) => Promise<unknown>,
): Promise<TftStaticDataset> {
  const [champions, traits, chess, race, job, equip, hex] = await Promise.all([
    downloadRiot(catalogRoot + 'tft-champion.json'), downloadRiot(catalogRoot + 'tft-trait.json'),
    ...['chess', 'race', 'job', 'equip', 'hex'].map((name) => downloadStatic(`js/${name}.js`)),
  ])
  const staticData = parseTencentTftDataset(chess, race, job, equip, hex)
  const activeChampions = catalogIds(champions)
  const activeTraits = catalogIds(traits)
  if (!activeChampions.has('DA_19_Ahri') || !activeTraits.has('DA_Arcanist19') ||
      staticData.setNumber !== RIOT_TFT_LAUNCH_SCOPE.setNumber || staticData.patch !== '16.23') {
    throw new Error('S19.1 官方静态资源与已知首发补丁不一致')
  }
  const roster = staticData.champions.filter(({ id }) => activeChampions.has(id))
  const synergies = staticData.traits.filter(({ id }) => activeTraits.has(id))
  if (roster.length < activeChampions.size * 0.8 || synergies.length < activeTraits.size * 0.8) {
    throw new Error('S19.1 静态赛季库未能匹配足够多的 Riot 原生 ID')
  }
  const rosterIds = new Set(roster.map(({ id }) => id))
  return { ...staticData, ...RIOT_TFT_LAUNCH_SCOPE, champions: roster, traits: synergies,
    teamPlannerMap: { ...staticData.teamPlannerMap,
      entries: staticData.teamPlannerMap.entries.filter(({ championId }) => rosterIds.has(championId)) },
  }
}
