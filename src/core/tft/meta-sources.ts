import { META_RANKS, type MetaRank } from '../../shared/meta-ranks.js'

const cdn = 'https://cdn.jsdelivr.net/gh/dcdx758/starforge-tft-meta@main/data/'
const raw = 'https://raw.githubusercontent.com/dcdx758/starforge-tft-meta/main/data/'

export function resolveMetaSyncSources(rank: MetaRank, customUrl?: string): string[] {
  const file = META_RANKS.find(({ id }) => rank === id)!.file
  const custom = customUrl?.trim()
  return custom && rank === 'emerald_plus' ? [custom, cdn + file, raw + file] : [cdn + file, raw + file]
}

export function isBuiltInMetaSource(source: string): boolean {
  return source.startsWith(cdn) || source.startsWith(raw)
}
