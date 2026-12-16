import type { TeamPlannerChampionMap, TftChampion, TftStaticDataset } from '../../shared/index.js'

type Row = Record<string, unknown>

function row(value: unknown): Row | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Row : undefined
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.map(row).filter((entry): entry is Row => entry !== undefined) : []
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function readCommunityDragonPatch(metadata: unknown): string {
  const patch = /^(\d{1,3}\.\d{1,3})\./.exec(text(row(metadata)?.version))?.[1]
  if (!patch) throw new Error('CommunityDragon 补丁版本格式无效')
  return patch
}

export function isStaticIconPath(path: string): boolean {
  const cdragon = /^game\/assets\/(?:[a-z0-9_.()+ -]+\/)*[a-z0-9_.()+ -]+\.png$/.test(path)
  const gtimg = /^gtimg\/(?:champions|equip|hex|origins|classes|original-image)\/[a-z0-9_.()-]+\.png$/.test(path)
  const gtimgArt = /^gtimg-art\/s\d{1,3}\/624x318\/[A-Za-z0-9_.()-]+\.png$/.test(path)
  const riot = /^ddragon\/\d{1,3}\.\d{1,3}\.\d{1,5}\/img\/tft-[a-z-]+\/[A-Za-z0-9_.-]+\.png$/i.test(path)
  return (cdragon || gtimg || gtimgArt || riot) && !path.split('/').some((part) => part === '..' || part === '.')
}

export const isCommunityDragonIconPath = isStaticIconPath

function iconPath(value: unknown): string | undefined {
  const path = 'game/' + text(value).toLowerCase().replace(/\.(tex|dds)$/u, '.png')
  if (isCommunityDragonIconPath(path)) return path
}

function augmentTier(tags: string[]): 1 | 2 | 3 | undefined {
  if (tags.includes('{d11fd6d5}')) return 1
  if (tags.includes('{ce1fd21c}')) return 2
  if (tags.includes('{cf1fd3af}')) return 3
}

const statText = (value: unknown): string | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? String(Math.round(value * 100) / 100) : text(value) || undefined

export function parseOfficialTeamPlannerMap(
  planner: unknown,
  setNumber: number,
  champions: ReadonlyArray<Pick<TftChampion, 'id' | 'cost'>>,
  requireKnownChampions = false,
): TeamPlannerChampionMap {
  const setName = `TFTSet${setNumber}`
  const official = row(planner)?.[setName]
  if (!Array.isArray(official) || official.length === 0) {
    throw new Error('静态赛季与小队规划器赛季不一致')
  }
  const byId = new Map(champions.map((champion) => [champion.id.toLowerCase(), champion]))
  const codes = new Set<number>()
  const listed = new Set<string>()
  const entries = rows(official).flatMap((entry) => {
    const code = entry.team_planner_code
    if (code === 0) return []
    const id = text(entry.character_id).toLowerCase()
    const champion = byId.get(id)
    if (!id || (requireKnownChampions && !champion) || typeof code !== 'number' || !Number.isSafeInteger(code) ||
        code < 1 || code > 0xfff || codes.has(code) || listed.has(id)) throw new Error('小队规划器棋子映射无效')
    codes.add(code)
    listed.add(id)
    return champion && champion.cost > 0 ? [{ championId: champion.id, teamPlannerCode: code }] : []
  })
  return { setName, entries }
}

export function parseCommunityDragonDataset(data: unknown, planner: unknown, patch: string): TftStaticDataset {
  const source = row(data)
  if (!source || !row(planner)) throw new Error('CommunityDragon 数据格式无效')

  // A patch may publish revived sets and alternate modes. Require the newest
  // standard set to have its own planner mapping before replacing the cache.
  const set = rows(source.setData).filter((entry) =>
    typeof entry.number === 'number' && Number.isSafeInteger(entry.number) && entry.number > 0 &&
    entry.mutator === `TFTSet${entry.number}`,
  ).sort((a, b) => Number(b.number) - Number(a.number))[0]
  if (!set) throw new Error('静态赛季与小队规划器赛季不一致')
  const setNumber = Number(set.number)

  const traits = rows(set.traits).flatMap((entry) => {
    const id = text(entry.apiName)
    const name = text(entry.name)
    if (!id || !name) return []
    const breakpoints = rows(entry.effects).flatMap(({ minUnits }) =>
      typeof minUnits === 'number' && Number.isInteger(minUnits) && minUnits > 0 ? [minUnits] : [],
    )
    return [{ id, apiName: id, name, breakpoints: [...new Set(breakpoints)].sort((a, b) => a - b), iconPath: iconPath(entry.icon) }]
  })
  const traitsByName = new Map(traits.map((trait) => [trait.name, trait.id]))
  const roster = rows(set.champions).flatMap((entry) => {
    const id = text(entry.apiName)
    const name = text(entry.name)
    const cost = entry.cost
    if (!id || !name || typeof cost !== 'number' || !Number.isInteger(cost) || cost < 0) return []
    const portrait = iconPath(entry.tileIcon) ?? iconPath(entry.squareIcon) ?? iconPath(entry.icon)
    const shopArtPaths = [...new Set([iconPath(entry.squareIcon), iconPath(entry.icon)]
      .filter((path): path is string => !!path && path !== portrait))]
    const rawStats = row(entry.stats)
    const ability = row(entry.ability)
    const mana = statText(rawStats?.mana)
    const stats = {
      life: statText(rawStats?.hp), mana: mana ? (statText(rawStats?.initialMana) ?? '0') + '/' + mana : undefined,
      attack: statText(rawStats?.damage), attackSpeed: statText(rawStats?.attackSpeed),
      armor: statText(rawStats?.armor), magicResist: statText(rawStats?.magicResist), range: statText(rawStats?.range),
    }
    return [{
      id, apiName: id, name, cost,
      traits: strings(entry.traits).flatMap((name) => traitsByName.get(name) ?? []),
      role: text(entry.role) || text(entry.characterRole) || undefined,
      skillName: text(ability?.name) || undefined,
      skillIconPath: iconPath(ability?.icon),
      skillDescription: (text(ability?.desc) || text(ability?.description)).replace(/<[^>]*>/g, ' ').replace(/@[^@]{1,80}@/g, '—').trim() || undefined,
      stats: Object.values(stats).some(Boolean) ? stats : undefined,
      iconPath: portrait,
      ...(shopArtPaths.length ? { shopArtPaths } : {}),
    }]
  })
  const teamPlannerMap = parseOfficialTeamPlannerMap(planner, setNumber, roster, true)
  const champions = roster.filter(({ cost }) => cost > 0)

  const byId = new Map(rows(source.items).map((entry) => [text(entry.apiName), entry]))
  const itemIds = new Set(strings(set.items))
  const items = [...itemIds].flatMap((id) => {
    const entry = byId.get(id)
    const name = text(entry?.name)
    if (!entry || !name || entry.isAugment) return []
    const ingredients = strings(entry.composition)
    const composition = ingredients.length === 2 && ingredients.every((part) => itemIds.has(part))
      ? [ingredients[0], ingredients[1]] as [string, string] : undefined
    const tags = strings(entry.tags).map((tag) => tag.toLowerCase())
    const isComponent = tags.includes('component')
    const category = isComponent ? 'component' : /emblem/i.test(id) || tags.includes('emblem') ? 'emblem' :
      /radiant|^TFT5_Item_.*Radiant$/i.test(id) || tags.includes('radiant') ? 'radiant' :
      /artifact|ornn/i.test(id) || tags.includes('artifact') ? 'artifact' :
      /support/i.test(id) || tags.includes('support') ? 'support' : 'completed'
    return [{ id, apiName: id, name, isComponent, composition, category, iconPath: iconPath(entry.icon),
      description: text(entry.desc).replace(/<[^>]*>/g, ' ').trim() || undefined }] as TftStaticDataset['items']
  })
  const augments = [...new Set(strings(set.augments))].flatMap((id) => {
    const entry = byId.get(id)
    const name = text(entry?.name)
    if (!entry || !name || !entry.isAugment) return []
    return [{ id, apiName: id, name, tier: augmentTier(strings(entry.tags)), iconPath: iconPath(entry.icon),
      description: text(entry.desc).replace(/<[^>]*>/g, ' ').trim() || undefined }]
  })
  if (![champions, traits, items, augments, teamPlannerMap.entries].every((list) => list.length > 0)) {
    throw new Error('CommunityDragon 静态赛季数据不完整')
  }
  return { setNumber, patch, locale: 'zh_cn', champions, traits, items, augments, teamPlannerMap }
}
