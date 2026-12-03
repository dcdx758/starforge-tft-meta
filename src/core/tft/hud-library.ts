import type { TftCompGuide, TftItem, TftSessionState, TftStaticDataset } from '../../shared/index.js'

export const IMPORTED_COMP_ID = 'team-planner-import'
export const SAMPLE_COMP_IDS = ['sample-frontline', 'sample-backline', 's19-heartsteel', 's19-ion-spark'] as const

export const FALLBACK_CHAMPIONS: Readonly<Record<string, string>> = {
  DA_19_Ahri: '阿狸',
  DA_AkaliKDA19: '阿卡丽',
  DA_Leona19: '蕾欧娜',
  DA_Kaisa19: '卡莎',
  DA_Evelynn19: '伊芙琳',
  DA_Gragas19: '古拉加斯',
  DA_Lillia19: '莉莉娅',
  DA_Neeko19: '妮蔻',
  DA_Kayle19: '凯尔',
  DA_Mordekaiser19: '莫德凯撒',
  DA_Yorick19: '约里克',
  DA_Viego19: '佛耶戈',
  DA_Karthus19: '卡尔萨斯',
  DA_Gnar19: '纳尔',
  DA_Olaf19: '奥拉夫',
  DA_Yone19: '永恩',
  DA_Aphelios19: '厄斐琉斯',
  DA_Alune19: '拉露恩',
  DA_KSante19: '奎桑提',
  DA_Ezreal19: '伊泽瑞尔',
  DA_Sett19: '瑟提',
  DA_Kayn19: '凯隐',
  DA_Jinx19: '金克丝',
  DA_Gwen19: '格温',
  DA_Aurora19: '阿萝拉',
  DA_Shyvana19: '希瓦娜',
  DA_Briar19: '贝蕾亚',
  DA_Annie19: '安妮',
  DA_Lux19: '拉克丝',
  DA_Elise19: '伊莉丝',
}

const COMPONENTS = [
  ['BFSword', '暴风大剑'], ['RecurveBow', '反曲之弓'], ['NeedlesslyLargeRod', '无用大棒'],
  ['TearOfTheGoddess', '女神之泪'], ['ChainVest', '锁子甲'], ['NegatronCloak', '负极斗篷'],
  ['GiantsBelt', '巨人腰带'], ['SparringGloves', '拳套'],
] as const

const BUILTIN_RECIPES = [
  ['Deathblade', '死亡之刃', 0, 0], ['GiantSlayer', '巨人杀手', 0, 1], ['HextechGunblade', '海克斯科技枪刃', 0, 2],
  ['SpearOfShojin', '朔极之矛', 0, 3], ['EdgeOfNight', '夜之锋刃', 0, 4], ['Bloodthirster', '饮血剑', 0, 5],
  ['SteraksGage', '斯特拉克的挑战护手', 0, 6], ['InfinityEdge', '无尽之刃', 0, 7],
  ['RedBuff', '红霸符', 1, 1], ['GuinsoosRageblade', '鬼索的狂暴之刃', 1, 2], ['VoidStaff', '虚空之杖', 1, 3],
  ['TitansResolve', '泰坦的坚决', 1, 4], ['KrakensFury', '海妖之怒', 1, 5], ['NashorsTooth', '纳什之牙', 1, 6],
  ['LastWhisper', '最后的轻语', 1, 7],
  ['RabadonsDeathcap', '灭世者的死亡之帽', 2, 2], ['ArchangelsStaff', '大天使之杖', 2, 3], ['Crownguard', '冕卫', 2, 4],
  ['IonicSpark', '离子火花', 2, 5], ['Morellonomicon', '莫雷洛秘典', 2, 6], ['JeweledGauntlet', '珠光护手', 2, 7],
  ['BlueBuff', '蓝霸符', 3, 3], ['ProtectorsVow', '圣盾使的誓约', 3, 4], ['AdaptiveHelm', '适应性头盔', 3, 5],
  ['SpiritVisage', '振奋盔甲', 3, 6], ['HandOfJustice', '正义之手', 3, 7],
  ['BrambleVest', '棘刺背心', 4, 4], ['GargoyleStoneplate', '石像鬼石板甲', 4, 5],
  ['SunfireCape', '日炎斗篷', 4, 6], ['SteadfastHeart', '坚定之心', 4, 7],
  ['DragonsClaw', '巨龙之爪', 5, 5], ['Evenshroud', '薄暮法袍', 5, 6], ['Quicksilver', '水银', 5, 7],
  ['WarmogsArmor', '狂徒铠甲', 6, 6], ['StrikersFlail', '强袭者的链枷', 6, 7], ['ThiefsGloves', '窃贼手套', 7, 7],
] as const

export const S19_STARTER_COMPS: readonly TftCompGuide[] = [
  {
    id: 'sample-frontline',
    name: 'K/DA 编舞阿狸（S19）',
    tier: 'S',
    pinned: true,
    tags: ['S19首发', 'K/DA', '法系运营'],
    coreCarryIds: ['DA_19_Ahri', 'DA_Leona19'],
    recommendedAugmentIds: ['DA_AdaptiveHelm', 'DA_AdvancedLoan'],
    stages: {
      early: [
        { row: 0, col: 2, championId: 'DA_Lillia19', items: ['DA_SunfireCape'], stars: 2 },
        { row: 0, col: 4, championId: 'DA_Neeko19', items: [], stars: 2 },
        { row: 3, col: 0, championId: 'DA_Annie19', items: ['DA_BlueBuff'], stars: 2 },
      ],
      mid: [
        { row: 0, col: 2, championId: 'DA_Lillia19', items: [], stars: 2 },
        { row: 0, col: 3, championId: 'DA_Gragas19', items: [], stars: 2 },
        { row: 0, col: 4, championId: 'DA_Neeko19', items: ['DA_GargoyleStoneplate'], stars: 2 },
        { row: 3, col: 0, championId: 'DA_19_Ahri', items: ['DA_BlueBuff', 'DA_JeweledGauntlet'], stars: 1 },
        { row: 3, col: 6, championId: 'DA_Kaisa19', items: [], stars: 2 },
      ],
      late: [
        { row: 0, col: 1, championId: 'DA_Lillia19', items: [], stars: 2 },
        { row: 0, col: 2, championId: 'DA_Gragas19', items: [], stars: 2 },
        { row: 0, col: 3, championId: 'DA_Leona19', items: ['DA_WarmogsArmor', 'DA_GargoyleStoneplate', 'DA_DragonsClaw'], stars: 2 },
        { row: 0, col: 4, championId: 'DA_Neeko19', items: [], stars: 2 },
        { row: 1, col: 5, championId: 'DA_AkaliKDA19', items: ['DA_HandOfJustice', 'DA_EdgeOfNight'], stars: 2 },
        { row: 3, col: 0, championId: 'DA_19_Ahri', items: ['DA_BlueBuff', 'DA_JeweledGauntlet', 'DA_HextechGunblade'], stars: 2 },
        { row: 3, col: 6, championId: 'DA_Kaisa19', items: [], stars: 2 },
      ],
    },
    notes: '前期安妮带蓝霸符过渡，4-1/4-2 拉8搜出二星阿狸与蕾欧娜锁血。',
  },
  {
    id: 'sample-backline',
    name: '五杀乐队凯尔铁男（S19）',
    tier: 'S',
    tags: ['S19首发', '五杀乐队', '连胜运营'],
    coreCarryIds: ['DA_Kayle19', 'DA_Mordekaiser19'],
    recommendedAugmentIds: [],
    stages: {
      early: [
        { row: 0, col: 2, championId: 'DA_Olaf19', items: ['DA_TitansResolve'], stars: 2 },
        { row: 0, col: 4, championId: 'DA_Gnar19', items: [], stars: 2 },
        { row: 3, col: 1, championId: 'DA_Karthus19', items: [], stars: 1 },
      ],
      mid: [
        { row: 0, col: 2, championId: 'DA_Olaf19', items: [], stars: 2 },
        { row: 0, col: 3, championId: 'DA_Viego19', items: ['DA_Bloodthirster', 'DA_TitansResolve'], stars: 2 },
        { row: 0, col: 4, championId: 'DA_Gnar19', items: [], stars: 2 },
        { row: 3, col: 0, championId: 'DA_Karthus19', items: ['DA_SpearOfShojin'], stars: 2 },
        { row: 3, col: 6, championId: 'DA_Kayle19', items: ['DA_GuinsoosRageblade'], stars: 1 },
      ],
      late: [
        { row: 0, col: 1, championId: 'DA_Olaf19', items: [], stars: 2 },
        { row: 0, col: 2, championId: 'DA_Yorick19', items: ['DA_Bloodthirster'], stars: 2 },
        { row: 0, col: 3, championId: 'DA_Mordekaiser19', items: ['DA_WarmogsArmor', 'DA_Crownguard', 'DA_DragonsClaw'], stars: 2 },
        { row: 0, col: 4, championId: 'DA_Viego19', items: ['DA_TitansResolve'], stars: 2 },
        { row: 0, col: 5, championId: 'DA_Gnar19', items: [], stars: 2 },
        { row: 3, col: 0, championId: 'DA_Karthus19', items: ['DA_SpearOfShojin', 'DA_ArchangelsStaff'], stars: 2 },
        { row: 3, col: 6, championId: 'DA_Kayle19', items: ['DA_GuinsoosRageblade', 'DA_GiantSlayer', 'DA_RedBuff'], stars: 2 },
      ],
    },
    notes: '攻速装优先做羊刀配凯尔，肉装与冕卫给莫德凯撒站中前排抗伤。',
  },
  {
    id: 's19-heartsteel',
    name: '心之钢永恩厄斐琉斯（S19）',
    tier: 'A',
    tags: ['S19首发', '心之钢', '物理/收菜'],
    coreCarryIds: ['DA_Aphelios19', 'DA_Yone19'],
    recommendedAugmentIds: [],
    stages: {
      early: [
        { row: 0, col: 2, championId: 'DA_Sett19', items: ['DA_WarmogsArmor'], stars: 2 },
        { row: 0, col: 4, championId: 'DA_Kayn19', items: [], stars: 2 },
        { row: 3, col: 5, championId: 'DA_Ezreal19', items: ['DA_InfinityEdge'], stars: 2 },
      ],
      mid: [
        { row: 0, col: 2, championId: 'DA_Sett19', items: ['DA_WarmogsArmor'], stars: 2 },
        { row: 0, col: 3, championId: 'DA_KSante19', items: ['DA_GargoyleStoneplate'], stars: 2 },
        { row: 1, col: 4, championId: 'DA_Yone19', items: ['DA_Bloodthirster', 'DA_TitansResolve'], stars: 2 },
        { row: 3, col: 1, championId: 'DA_Alune19', items: [], stars: 1 },
        { row: 3, col: 6, championId: 'DA_Ezreal19', items: ['DA_InfinityEdge'], stars: 2 },
      ],
      late: [
        { row: 0, col: 1, championId: 'DA_Sett19', items: [], stars: 2 },
        { row: 0, col: 3, championId: 'DA_KSante19', items: ['DA_WarmogsArmor', 'DA_GargoyleStoneplate', 'DA_SunfireCape'], stars: 2 },
        { row: 0, col: 5, championId: 'DA_Kayn19', items: [], stars: 2 },
        { row: 1, col: 4, championId: 'DA_Yone19', items: ['DA_Bloodthirster', 'DA_TitansResolve', 'DA_SteraksGage'], stars: 2 },
        { row: 3, col: 0, championId: 'DA_Alune19', items: ['DA_Morellonomicon'], stars: 2 },
        { row: 3, col: 5, championId: 'DA_Ezreal19', items: [], stars: 2 },
        { row: 3, col: 6, championId: 'DA_Aphelios19', items: ['DA_GuinsoosRageblade', 'DA_InfinityEdge', 'DA_LastWhisper'], stars: 2 },
      ],
    },
    notes: '前期优先开3心之钢吃层数，8级稳血换厄斐琉斯主C补齐物理输出。',
  },
  {
    id: 's19-ion-spark',
    name: '离子火花金克丝格温（S19）',
    tier: 'A',
    tags: ['S19首发', '离子火花', '双C'],
    coreCarryIds: ['DA_Jinx19', 'DA_Gwen19'],
    recommendedAugmentIds: [],
    stages: {
      early: [
        { row: 0, col: 3, championId: 'DA_Elise19', items: ['DA_IonicSpark'], stars: 2 },
        { row: 3, col: 1, championId: 'DA_Lux19', items: [], stars: 2 },
        { row: 3, col: 5, championId: 'DA_Annie19', items: ['DA_SpearOfShojin'], stars: 2 },
      ],
      mid: [
        { row: 0, col: 2, championId: 'DA_Elise19', items: ['DA_IonicSpark'], stars: 2 },
        { row: 0, col: 4, championId: 'DA_Briar19', items: [], stars: 2 },
        { row: 3, col: 1, championId: 'DA_Lux19', items: [], stars: 2 },
        { row: 3, col: 4, championId: 'DA_Aurora19', items: ['DA_JeweledGauntlet'], stars: 1 },
        { row: 3, col: 6, championId: 'DA_Jinx19', items: ['DA_GuinsoosRageblade'], stars: 1 },
      ],
      late: [
        { row: 0, col: 2, championId: 'DA_Elise19', items: [], stars: 2 },
        { row: 0, col: 3, championId: 'DA_Shyvana19', items: ['DA_WarmogsArmor', 'DA_IonicSpark', 'DA_DragonsClaw'], stars: 2 },
        { row: 0, col: 4, championId: 'DA_Briar19', items: [], stars: 2 },
        { row: 1, col: 5, championId: 'DA_Gwen19', items: ['DA_HandOfJustice', 'DA_JeweledGauntlet', 'DA_EdgeOfNight'], stars: 2 },
        { row: 3, col: 0, championId: 'DA_Aurora19', items: ['DA_Morellonomicon'], stars: 2 },
        { row: 3, col: 2, championId: 'DA_Annie19', items: [], stars: 2 },
        { row: 3, col: 6, championId: 'DA_Jinx19', items: ['DA_GuinsoosRageblade', 'DA_InfinityEdge', 'DA_GiantSlayer'], stars: 2 },
      ],
    },
    notes: '希瓦娜前排扛伤并挂离子减魔抗，后排金克丝配合格温切后排收割。',
  },
]

export function getBaseComponents(items: readonly TftItem[]): TftItem[] {
  return COMPONENTS.map(([suffix, name]) => {
    const id = `TFT_Item_${suffix}`
    return items.find((item) => item.isComponent && item.id === `DA_Component_${suffix}`) ??
      items.find((item) => item.isComponent && item.id === id) ??
      { id, apiName: id, name, isComponent: true }
  })
}

export function getHudItems(dataset: TftStaticDataset | null): { components: TftItem[]; recipes: TftItem[] } {
  const components = getBaseComponents(dataset?.items ?? [])
  if (!dataset) {
    return { components, recipes: BUILTIN_RECIPES.map(([suffix, name, left, right]) => {
      const id = `DA_${suffix}`
      return { id, apiName: id, name, isComponent: false, composition: [components[left].id, components[right].id] }
    }) }
  }
  const normalized = new Map<string, string>()
  COMPONENTS.forEach(([suffix], index) => {
    normalized.set(`TFT_Item_${suffix}`, components[index].id)
    normalized.set(`DA_Component_${suffix}`, components[index].id)
  })
  const recipes = dataset.items.flatMap((item) => {
    if (!item.composition || item.isComponent) return []
    const [left, right] = item.composition.map((id) => normalized.get(id))
    return left && right ? [{ ...item, composition: [left, right] as [string, string] }] : []
  })
  return { components, recipes }
}

export function createSampleComps(dataset: TftStaticDataset | null): TftCompGuide[] {
  if (!dataset || dataset.setNumber === 19) {
    return S19_STARTER_COMPS.map((comp) => ({
      ...comp,
      coreCarryIds: [...comp.coreCarryIds],
      recommendedAugmentIds: [...comp.recommendedAugmentIds],
      tags: [...comp.tags],
      stages: {
        early: comp.stages.early.map((u) => ({ ...u, items: [...u.items] })),
        mid: comp.stages.mid.map((u) => ({ ...u, items: [...u.items] })),
        late: comp.stages.late.map((u) => ({ ...u, items: [...u.items] })),
      },
    }))
  }
  const defaultRoster = Object.keys(FALLBACK_CHAMPIONS)
  const roster = dataset.teamPlannerMap.entries.map(({ championId }) => championId)
  const sourceRoster = roster.length ? roster : defaultRoster
  const { recipes } = getHudItems(dataset)
  return SAMPLE_COMP_IDS.slice(0, 2).map((id, index) => {
    const order = index ? [...sourceRoster].reverse() : sourceRoster
    const rec = [...recipes].sort((a, b) => Number(b.id.startsWith('DA_')) - Number(a.id.startsWith('DA_')))
    const units = order.slice(0, 7).map((championId, position) => ({
      championId, row: position % 2 === 0 ? 0 : 3, col: position,
      items: position < 2 ? rec.slice(index * 2 + position, index * 2 + position + 1).map((item) => item.id) : [],
    }))
    return {
      id, tier: 'B', name: index ? '后排输出 · 样例' : '前后排过渡 · 样例',
      coreCarryIds: units.slice(0, 2).map((unit) => unit.championId),
      recommendedAugmentIds: [], tags: [],
      stages: { early: units.slice(0, 3), mid: units.slice(0, 5), late: units },
    }
  })
}

export function currentComp(state: TftSessionState, dataset: TftStaticDataset | null): TftCompGuide | undefined {
  if (state.libraryComp) return state.libraryComp.guide
  if (state.activeCompId === IMPORTED_COMP_ID) {
    return state.importedComp?.setName === dataset?.teamPlannerMap.setName ? state.importedComp?.guide : undefined
  }
  const samples = createSampleComps(dataset)
  return samples.find((comp) => comp.id === state.activeCompId) ?? samples[0]
}

export function datasetForComp(state: TftSessionState, dataset: TftStaticDataset | null): TftStaticDataset | null {
  const selected = state.libraryComp
  return !selected || (selected.setNumber === dataset?.setNumber && selected.patch === dataset.patch) ? dataset : null
}

export function plannerComp(championIds: readonly string[]): TftCompGuide {
  return {
    id: IMPORTED_COMP_ID, name: '导入的小队', tier: 'B', coreCarryIds: [], recommendedAugmentIds: [], tags: [],
    stages: { early: [], mid: [], late: championIds.map((championId, index) => ({
      championId, row: Math.floor(index / 7), col: index % 7, items: [],
    })) },
  }
}
