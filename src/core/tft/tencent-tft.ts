import type {
  TftAugment,
  TftChampion,
  TftItem,
  TftStaticDataset,
  TftTrait,
} from '../../shared/index.js'
import { isStaticIconPath } from './community-dragon.js'

type Row = Record<string, unknown>

function row(value: unknown): Row | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : undefined
}

function listOfRows(value: unknown): Row[] {
  if (Array.isArray(value)) {
    return value.map(row).filter((entry): entry is Row => entry !== undefined)
  }
  const dict = row(value)
  if (!dict) return []
  return Object.values(dict)
    .map(row)
    .filter((entry): entry is Row => entry !== undefined)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function cleanRichText(raw: unknown): string | undefined {
  const s = text(raw)
  if (!s) return undefined
  const normalized = s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:row|p|div|li|span|font|b|strong|i)[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/%i:scaleAP%/gi, '法强')
    .replace(/%i:scaleAD%/gi, '攻击力')
    .replace(/%i:scaleAS%/gi, '攻速')
    .replace(/%i:scaleHealth%/gi, '生命值')
    .replace(/%i:scaleArmor%/gi, '护甲')
    .replace(/%i:scaleMR%/gi, '魔抗')
    .replace(/%i:scaleMana%/gi, '法力值')
    .replace(/%i:scaleCrit%/gi, '暴击率')
    .replace(/%i:[^%]+%/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return normalized || undefined
}

function parseSetNumber(seasonRaw: unknown): number {
  const match = /\bS(\d{1,3})\b/i.exec(text(seasonRaw))
  const num = match ? Number(match[1]) : NaN
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new Error('腾讯云顶赛季号无效')
  }
  return num
}

function parsePatch(versionRaw: unknown): string {
  const match = /^(\d{1,3}\.\d{1,3})/.exec(text(versionRaw))
  if (!match) {
    throw new Error('腾讯云顶补丁号无效')
  }
  return match[1]
}

function gtimgIconPath(
  folder: 'champions' | 'equip' | 'hex' | 'origins' | 'classes' | 'original-image',
  rawUrlOrFile: unknown,
): string | undefined {
  const raw = text(rawUrlOrFile)
  if (!raw) return undefined
  const clean = raw.split('?')[0].split('#')[0]
  const fileName = clean.split('/').pop()?.toLowerCase() ?? ''
  if (!fileName.endsWith('.png')) return undefined
  const path = `gtimg/${folder}/${fileName}`
  return isStaticIconPath(path) ? path : undefined
}

function gtimgArtPath(setNumber: number, champId: string): string | undefined {
  const clean = champId.trim()
  if (!clean) return undefined
  const path = `gtimg-art/s${setNumber}/624x318/${clean}.png`
  return isStaticIconPath(path) ? path : undefined
}

function parseBreakpoints(levelRaw: unknown): number[] {
  const level = row(levelRaw)
  if (!level) return []
  const values = Object.keys(level)
    .map((key) => Number(key))
    .filter((n) => Number.isInteger(n) && n > 0)
  return [...new Set(values)].sort((a, b) => a - b)
}

function parseLevelDescriptions(levelRaw: unknown): Array<{ count: number; text: string }> | undefined {
  const level = row(levelRaw)
  if (!level) return undefined
  const items = Object.entries(level)
    .map(([key, val]) => {
      const count = Number(key)
      const cleaned = cleanRichText(val)
      return Number.isInteger(count) && count > 0 && cleaned ? { count, text: cleaned } : null
    })
    .filter((entry): entry is { count: number; text: string } => entry !== null)
    .sort((a, b) => a.count - b.count)
  return items.length ? items : undefined
}

function parseTraitRows(rows: readonly Row[], folder: 'origins' | 'classes'): TftTrait[] {
  const out: TftTrait[] = []
  const kind: 'origin' | 'class' = folder === 'origins' ? 'origin' : 'class'
  for (const entry of rows) {
    const id = text(entry.characterid)
    const name = text(entry.name)
    if (!id || !name) continue
    const description = cleanRichText(entry.introduce)
    const levelDescriptions = parseLevelDescriptions(entry.level)
    out.push({
      id,
      apiName: id,
      name,
      breakpoints: parseBreakpoints(entry.level),
      iconPath: gtimgIconPath(folder, entry.imagePath) ?? gtimgIconPath(folder, entry.alias),
      kind,
      ...(description ? { description } : {}),
      ...(levelDescriptions ? { levelDescriptions } : {}),
    })
  }
  return out
}

function parseAugmentTier(typeRaw: unknown): 1 | 2 | 3 | undefined {
  const s = text(typeRaw)
  if (s === '1') return 1
  if (s === '2') return 2
  if (s === '3') return 3
  return undefined
}

function parseItemCategory(
  typeRaw: unknown,
  isComponent: boolean,
): TftItem['category'] {
  if (isComponent) return 'component'
  const t = text(typeRaw)
  if (t === '2') return 'completed'
  if (t === '3') return 'radiant'
  if (t === '4') return 'artifact'
  if (t === '5') return 'emblem'
  if (t === '6' || t === '9') return 'support'
  return 'completed'
}

export function parseTencentTftDataset(
  chessRaw: unknown,
  raceRaw: unknown,
  jobRaw: unknown,
  equipRaw: unknown,
  hexRaw: unknown,
): TftStaticDataset {
  const chessDoc = row(chessRaw)
  const raceDoc = row(raceRaw)
  const jobDoc = row(jobRaw)
  const equipDoc = row(equipRaw)
  const hexDoc = row(hexRaw)

  if (!chessDoc || !raceDoc || !jobDoc || !equipDoc || !hexDoc) {
    throw new Error('腾讯云顶静态数据格式无效')
  }

  const setNumber = parseSetNumber(chessDoc.season)
  const patch = parsePatch(chessDoc.version)

  const traitMap = new Map<string, TftTrait>()
  for (const trait of [
    ...parseTraitRows(listOfRows(raceDoc.data), 'origins'),
    ...parseTraitRows(listOfRows(jobDoc.data), 'classes'),
  ]) {
    if (!traitMap.has(trait.id)) traitMap.set(trait.id, trait)
  }
  const traits = [...traitMap.values()]

  const champMap = new Map<string, TftChampion>()
  for (const entry of listOfRows(chessDoc.data)) {
    const id = text(entry.hero_EN_name)
    const name = text(entry.displayName)
    const cost = Number(text(entry.price) || entry.price)
    if (!id || !name || !Number.isInteger(cost) || cost < 1 || cost > 10) continue

    const traitIds = [
      ...text(entry.raceIds).split(','),
      ...text(entry.jobIds).split(','),
    ]
      .map((item) => item.trim())
      .filter((item) => item.length > 0 && traitMap.has(item))

    if (!champMap.has(id)) {
      const rawRole = text(entry.chessRole)
      const role = rawRole === 'HybridTank' ? '混伤坦克' : rawRole || undefined
      const skillName = text(entry.skillName) || undefined
      const skillIconPath = gtimgIconPath('original-image', entry.skillImage)
      const skillDescription = cleanRichText(entry.skillDetail || entry.skillIntroduce)
      const life = text(entry.lifeData) || text(entry.life) || undefined
      const magic = text(entry.magic)
      const startMagic = text(entry.startMagic)
      const mana = magic ? `${startMagic || '0'}/${magic}` : undefined
      const attack = text(entry.attackData) || text(entry.attack) || undefined
      const attackSpeed = text(entry.attackSpeed) || undefined
      const armor = text(entry.armor) || undefined
      const magicResist = text(entry.spellBlock) || undefined
      const range = text(entry.attackRange) || undefined
      const hasStats = !!(life || mana || attack || attackSpeed || armor || magicResist || range)

      champMap.set(id, {
        id,
        apiName: id,
        name,
        cost,
        traits: [...new Set(traitIds)],
        iconPath: gtimgIconPath('champions', entry.name) ?? gtimgIconPath('champions', entry.originalImage),
        artPath: gtimgArtPath(setNumber, id),
        ...(role ? { role } : {}),
        ...(skillName ? { skillName } : {}),
        ...(skillIconPath ? { skillIconPath } : {}),
        ...(skillDescription ? { skillDescription } : {}),
        ...(hasStats ? { stats: { life, mana, attack, attackSpeed, armor, magicResist, range } } : {}),
      })
    }
  }
  const champions = [...champMap.values()]

  const rawItems = listOfRows(equipDoc.data)
  const componentIds = new Set<string>()
  for (const entry of rawItems) {
    const id = text(entry.englishName)
    if (!id) continue
    if (text(entry.type) === '1' || id.startsWith('DA_Component_')) {
      componentIds.add(id)
    }
  }

  const itemMap = new Map<string, TftItem>()
  for (const entry of rawItems) {
    const id = text(entry.englishName)
    const name = text(entry.name)
    if (!id || !name) continue
    const isComponent = componentIds.has(id)
    const formulaParts = text(entry.formula)
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
    const composition =
      !isComponent &&
      formulaParts.length === 2 &&
      componentIds.has(formulaParts[0]) &&
      componentIds.has(formulaParts[1])
        ? ([formulaParts[0], formulaParts[1]] as [string, string])
        : undefined
    const description = cleanRichText(entry.effect)

    if (!itemMap.has(id)) {
      itemMap.set(id, {
        id,
        apiName: id,
        name,
        isComponent,
        composition,
        iconPath: gtimgIconPath('equip', entry.imagePath),
        category: parseItemCategory(entry.type, isComponent),
        ...(description ? { description } : {}),
      })
    }
  }
  const items = [...itemMap.values()]

  const augmentMap = new Map<string, TftAugment>()
  for (const entry of listOfRows(hexDoc.data)) {
    const id = text(entry.augments)
    const name = text(entry.name)
    if (!id || !name) continue
    const description = cleanRichText(entry.description)
    if (!augmentMap.has(id)) {
      augmentMap.set(id, {
        id,
        apiName: id,
        name,
        tier: parseAugmentTier(entry.type),
        iconPath: gtimgIconPath('hex', entry.imgUrl),
        ...(description ? { description } : {}),
      })
    }
  }
  const augments = [...augmentMap.values()]

  const plannerCandidates = champions
    .filter((champ) => champ.cost >= 1 && champ.cost <= 5)
    .sort((a, b) => a.id.localeCompare(b.id))
  const entries = (plannerCandidates.length ? plannerCandidates : champions).map((champ, idx) => ({
    championId: champ.id,
    teamPlannerCode: idx + 1,
  }))

  if (![champions, traits, items, augments, entries].every((list) => list.length > 0)) {
    throw new Error('腾讯云顶静态赛季数据不完整')
  }

  return {
    setNumber,
    patch,
    locale: 'zh_cn',
    champions,
    traits,
    items,
    augments,
    teamPlannerMap: {
      setName: `TFTSet${setNumber}`,
      entries,
    },
  }
}
