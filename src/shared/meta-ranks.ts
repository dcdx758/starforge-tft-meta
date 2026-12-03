export const META_RANKS = [
  { id: 'emerald_plus', label: '翡翠+', file: 'meta-emerald-plus.json' },
  { id: 'diamond_plus', label: '钻石+', file: 'meta-diamond-plus.json' },
  { id: 'master_plus', label: '大师+', file: 'meta-master-plus.json' },
] as const

export type MetaRank = (typeof META_RANKS)[number]['id']
export const DEFAULT_META_RANK: MetaRank = 'emerald_plus'

export function isMetaRank(value: unknown): value is MetaRank {
  return META_RANKS.some(({ id }) => id === value)
}
