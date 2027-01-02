import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { META_RANKS, type TftStaticDataset, type CommunityCompBundleV1 } from '../src/shared/index.js'
import { pathToFileURL } from 'node:url'
import { parseCommunityDragonDataset, readCommunityDragonPatch } from '../src/core/tft/community-dragon.js'
import { aggregateRiotMatches, matchesRiotPatch, matchesForRank, RIOT_RANKS, type RiotMatchRecord, type RiotRankTier } from '../src/core/tft/meta-aggregator.js'
import { patchPlaceholderWindow, loadRiotTftLaunchCatalog, publishedTftPatchAnnouncements, RIOT_TFT_GAME_UPDATES, RIOT_TFT_LAUNCH_SCOPE, RIOT_TFT_PATCH_NOTES, type TftPatchAnnouncement } from '../src/core/tft/riot-tft-launch.js'
import { sameTftScope } from '../src/core/tft/tft-patch.js'

type Region = 'asia' | 'americas' | 'europe' | 'sea'
export const PLATFORM_TO_REGIONAL: Partial<Record<string, Region>> = {
  kr: 'asia',
  jp1: 'asia',
  tw2: 'sea',
  vn2: 'sea',
  sg2: 'sea',
  oc1: 'sea',
  ph2: 'sea',
  th2: 'sea',
  na1: 'americas',
  br1: 'americas',
  la1: 'americas',
  la2: 'americas',
  euw1: 'europe',
  eun1: 'europe',
  tr1: 'europe',
  ru: 'europe',
}

interface MatchPoolSnapshot {
  setNumber: number
  updatedAt: string
  matches: RiotMatchRecord[]
  earlyLaunchTransition?: true
}

export class RateLimiter {
  private nextAllowedAt = 0
  constructor(private readonly minIntervalMs: number) {}

  async wait(): Promise<void> {
    const now = Date.now()
    const scheduled = Math.max(now, this.nextAllowedAt)
    this.nextAllowedAt = scheduled + this.minIntervalMs
    const delay = scheduled - now
    if (delay > 0) {
      await new Promise((r) => setTimeout(r, delay))
    }
  }
}

async function fetchJsonWithRetry<T>(
  url: string,
  apiKey: string,
  limiter: RateLimiter,
  retries = 3,
): Promise<T | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    await limiter.wait()
    const response = await fetch(url, {
      headers: {
        'X-Riot-Token': apiKey,
        Accept: 'application/json',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)
    if (!response || response.status >= 500) {
      if (attempt === retries) throw new Error('Riot API 暂时不可用')
      await new Promise((resolve) => setTimeout(resolve, 800 * 2 ** attempt))
      continue
    }
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('Retry-After'))
      if (attempt === retries) throw new Error('Riot API 限流尚未解除')
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 60_000
      await new Promise((resolve) => setTimeout(resolve, Math.max(1300, waitMs)))
      continue
    }
    if (response.status === 404) return null
    if (!response.ok) throw new Error('Riot API HTTP ' + response.status)
    return (await response.json()) as T
  }
  return null
}

async function fetchLiveStaticDataset(): Promise<TftStaticDataset> {
  const root = 'https://raw.communitydragon.org/'
  const json = async (url: string) => {
    let status: number | undefined
    for (const delay of [0, 800, 1800]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => null)
      if (response?.ok) return response.json()
      status = response?.status
      if (status && status < 500 && status !== 429) break
    }
    const source = new URL(url)
    throw new Error(`赛季库请求失败：${source.hostname}${source.pathname}（${status ?? '连接超时'}）`)
  }
  const legacy = await (async () => {
    const patch = readCommunityDragonPatch(await json(root + 'latest/content-metadata.json'))
    const [data, planner] = await Promise.all([
      json(root + patch + '/cdragon/tft/zh_cn.json'),
      json(root + patch + '/plugins/rcp-be-lol-game-data/global/zh_cn/v1/tftchampions-teamplanner.json'),
    ])
    return parseCommunityDragonDataset(data, planner, patch)
  })().catch(() => undefined)
  if (legacy && legacy.setNumber >= RIOT_TFT_LAUNCH_SCOPE.setNumber) return legacy
  return loadRiotTftLaunchCatalog(json, (path) => json('https://game.gtimg.cn/images/lol/act/img/tft/' + path))
}

export async function fetchOfficialTftPatchAnnouncements(request = fetch): Promise<TftPatchAnnouncement[]> {
  const listings = await Promise.all([RIOT_TFT_PATCH_NOTES, RIOT_TFT_GAME_UPDATES].map(async (url) => {
    try {
      const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(10_000) })
      if (!response.ok) {
        await response.body?.cancel()
        return ''
      }
      const reader = response.body?.getReader()
      if (!reader) return ''
      const maxBytes = 4 * 1024 * 1024
      const chunks: Uint8Array[] = []
      let size = 0
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) return Buffer.concat(chunks, size).toString('utf8')
          size += value.byteLength
          if (size > maxBytes) return ''
          chunks.push(value)
        }
      } finally {
        await reader.cancel().catch(() => undefined)
      }
    } catch {
      return ''
    }
  }))
  return publishedTftPatchAnnouncements(listings.join('\n'))
}

async function atomicWriteUtf8(targetPath: string, text: string): Promise<void> {
  await mkdir(dirname(targetPath), { recursive: true })
  const temp = `${targetPath}.${randomUUID()}.tmp`
  await writeFile(temp, text, { encoding: 'utf8', flag: 'wx' })
  try {
    await rename(temp, targetPath)
  } catch (err) {
    await rm(temp, { force: true }).catch(() => undefined)
    throw err
  }
}

async function loadMatchPool(poolPath: string): Promise<Pick<MatchPoolSnapshot, 'matches' | 'earlyLaunchTransition'>> {
  try {
    const raw = await readFile(poolPath, 'utf8')
    const parsed = JSON.parse(raw) as Partial<MatchPoolSnapshot> | RiotMatchRecord[]
    if (Array.isArray(parsed)) return { matches: parsed }
    if (parsed && Array.isArray(parsed.matches)) return {
      matches: parsed.matches,
      earlyLaunchTransition: parsed.setNumber === RIOT_TFT_LAUNCH_SCOPE.setNumber && parsed.earlyLaunchTransition === true ? true : undefined,
    }
    return { matches: [] }
  } catch {
    return { matches: [] }
  }
}

interface LeagueEntry { puuid?: string; leaguePoints?: number }

export async function collectRankedPlayers(
  platform: string,
  limit: number,
  rotation: number,
  request: <T>(path: string) => Promise<T | null>,
  masterOnly = false,
): Promise<Map<string, RiotRankTier>> {
  const root = 'https://' + platform + '.api.riotgames.com/tft/league/v1/'
  const players = new Map<string, RiotRankTier>()
  const ingest = (entries: readonly LeagueEntry[], rank: RiotRankTier, count: number) => {
    const ordered = entries.filter(({ puuid }) => typeof puuid === 'string' && !!puuid)
      .sort((a, b) => (b.leaguePoints ?? 0) - (a.leaguePoints ?? 0))
    const first = ordered.slice(0, 2)
    const rest = ordered.slice(2)
    const offset = rest.length ? rotation * Math.max(1, count - first.length) % rest.length : 0
    for (const { puuid } of [...first, ...rest.slice(offset), ...rest.slice(0, offset)].slice(0, count)) {
      if (puuid && !players.has(puuid)) players.set(puuid, rank)
    }
  }
  for (const rank of ['challenger', 'grandmaster', 'master'] as const) {
    const ladder = await request<{ entries?: LeagueEntry[] }>(root + rank + '?queue=RANKED_TFT')
    ingest(ladder?.entries ?? [], rank, Math.ceil(limit / (masterOnly ? 3 : 9)))
  }
  if (masterOnly) return players
  for (const rank of ['diamond', 'emerald'] as const) {
    for (const division of ['I', 'II', 'III', 'IV']) {
      const ladder = await request<LeagueEntry[]>(root + 'entries/' + rank.toUpperCase() + '/' + division + '?queue=RANKED_TFT&page=1')
      ingest(ladder ?? [], rank, Math.ceil(limit / 12))
    }
  }
  return players
}

export function highestSampleRank(existing: RiotRankTier | undefined, sampled: RiotRankTier): RiotRankTier {
  return existing && RIOT_RANKS.indexOf(existing) >= RIOT_RANKS.indexOf(sampled) ? existing : sampled
}

export function encodeRankBundle(bundle: CommunityCompBundleV1): string {
  const limit = 1024 * 1024
  let result = JSON.stringify(bundle) + '\n'
  if (Buffer.byteLength(result) < limit) return result
  const build = <T extends { topItems: unknown[]; itemCombinations: unknown[]; partners: unknown[] }>(entry: T) =>
    ({ ...entry, topItems: entry.topItems.slice(0, 4), itemCombinations: entry.itemCombinations.slice(0, 3),
      partners: entry.partners.slice(0, 4) })
  const payload = bundle.data
  result = JSON.stringify({ ...bundle, data: { ...payload, championStats: payload.championStats?.map((entry) =>
    ({ ...build(entry), stars: entry.stars.map(build) })), earlyBoardStats: payload.earlyBoardStats?.slice(0, 30) } }) + '\n'
  if (Buffer.byteLength(result) >= limit) throw new Error('段位快照超过 1 MiB 上限')
  return result
}

function envInt(key: string, fallback: number, min: number, max: number): number {
  const value = Number(process.env[key] ?? fallback)
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(key + ' 需为 ' + min + ' 至 ' + max + ' 之间的整数')
  }
  return value
}

function compactMatch({ metadata, info, rankTier }: RiotMatchRecord): RiotMatchRecord {
  return {
    rankTier,
    metadata: { match_id: metadata.match_id },
    info: {
      game_datetime: info.game_datetime, game_version: info.game_version, queue_id: info.queue_id,
      tft_set_number: info.tft_set_number,
      participants: info.participants.map(({ placement, units, traits }) => ({
        placement,
        units: (units ?? []).map(({ character_id, tier, itemNames }) => ({ character_id, tier, itemNames })),
        traits: (traits ?? []).map(({ name, num_units, style, tier_current }) => ({ name, num_units, style, tier_current })),
      })),
    },
  }
}

async function main(): Promise<void> {
  const apiKey = process.env.RIOT_API_KEY?.trim()
  if (!apiKey) {
    console.error('缺少环境变量 RIOT_API_KEY。请先从 https://developer.riotgames.com/ 获取免费 API Key 后再执行。')
    process.exit(1)
  }

  const platforms = (process.env.RIOT_REGIONS || 'kr,jp1,na1,br1,euw1,eun1,tw2,vn2')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => !!PLATFORM_TO_REGIONAL[s])

  if (!platforms.length) throw new Error('RIOT_REGIONS 没有受支持的区服')
  const playersPerRegion = envInt('META_SAMPLE_PLAYERS', 72, 1, 250)
  const matchesPerPlayer = envInt('META_MATCHES_PER_PLAYER', 20, 1, 100)
  const windowHours = envInt('META_WINDOW_HOURS', 72, 1, 72)
  const halfLifeHours = envInt('META_HALF_LIFE_HOURS', 24, 1, 72)
  const maxPoolMatches = envInt('META_MAX_POOL_MATCHES', 50_000, 100, 50_000)
  const newMatchesPerRegion = envInt('META_NEW_MATCHES_PER_REGION', 900, 1, 1800)
  const aggregateOnly = process.env.META_AGGREGATE_ONLY === 'true'
  const masterOnly = process.env.META_MASTER_ONLY === 'true'
  const outFile = resolve(process.env.META_OUT_FILE || 'data/meta-latest.json')
  const poolFile = resolve(process.env.META_POOL_FILE || 'data/match-pool.json')

  console.log(`[1/5] 正在拉取最新赛季静态数据库...`)
  const dataset = await fetchLiveStaticDataset()
  console.log(`      当前赛季: S${dataset.setNumber} (${dataset.patch}) · 棋子 ${dataset.champions.length} · 强化 ${dataset.augments.length}`)

  const nowMs = Date.now()
  const existingPool = await loadMatchPool(poolFile)
  const officialPatches = !aggregateOnly && dataset.setNumber >= RIOT_TFT_LAUNCH_SCOPE.setNumber ? await fetchOfficialTftPatchAnnouncements() : []
  const placeholderWindow = patchPlaceholderWindow(dataset, nowMs, officialPatches, existingPool.earlyLaunchTransition)
  if (officialPatches.length) console.log('Riot 已公告的最新 TFT 补丁：' + officialPatches[0].patch)
  if (placeholderWindow) {
    console.log(
      `S${dataset.setNumber}.${dataset.patch} 占位样本窗口（UTC）：${new Date(placeholderWindow.from).toISOString()} ~ ${new Date(placeholderWindow.until).toISOString()}`,
    )
  }
  const cutoffMs = nowMs - windowHours * 3_600_000
  function isCurrentRanked(match: RiotMatchRecord): boolean {
    const info = match?.info
    return !!match?.metadata?.match_id && info?.tft_set_number === dataset.setNumber &&
      info.queue_id === 1100 && typeof info.game_datetime === 'number' &&
      info.game_datetime >= cutoffMs && info.game_datetime <= nowMs &&
      matchesRiotPatch(info, dataset, placeholderWindow) &&
      Array.isArray(info.participants) && info.participants.length === 8
  }

  const poolById = new Map(existingPool.matches.filter((match) => isCurrentRanked(match) && match.rankTier && RIOT_RANKS.includes(match.rankTier)).map((match) => [match.metadata.match_id, match]))
  console.log('[2/5] 已载入有效滚动池：' + poolById.size + ' 场')
  const platformGroups = new Map<Region, Set<string>>()
  for (const platform of platforms) {
    const region = PLATFORM_TO_REGIONAL[platform]!
    const group = platformGroups.get(region) ?? new Set()
    group.add(platform)
    platformGroups.set(region, group)
  }

  let newFetchedCount = 0
  const rejectedVersions = new Set<string>()
  const promotedMatchIds = new Set<string>()
  const startTime = Math.floor(cutoffMs / 1000)
  const rotation = Math.floor(nowMs / 3_600_000)
  console.log('[3/5] 采样翡翠至王者：' + platforms.join(', '))
  const fetchedDetails = new Set<string>()
  const collected = aggregateOnly ? [] : await Promise.allSettled([...platformGroups].map(async ([region, group]) => {
    const matchesLimiter = new RateLimiter(1300)
    const ids = new Map<string, RiotRankTier>()
    const playerCounts: Partial<Record<RiotRankTier, number>> = {}
    for (const platform of group) {
      const ladderLimiter = new RateLimiter(1300)
      let players: Map<string, RiotRankTier>
      try {
        players = await collectRankedPlayers(platform, playersPerRegion, rotation,
          (url) => fetchJsonWithRetry(url, apiKey, ladderLimiter), masterOnly)
      } catch (error) {
        console.warn(platform + ' 榜单读取失败：', error)
        continue
      }
      for (const [puuid, rank] of players) {
        playerCounts[rank] = (playerCounts[rank] ?? 0) + 1
        const matchList = await fetchJsonWithRetry<string[]>(
          'https://' + region + '.api.riotgames.com/tft/match/v1/matches/by-puuid/' + encodeURIComponent(puuid) +
            '/ids?startTime=' + startTime + '&count=' + matchesPerPlayer,
          apiKey, matchesLimiter,
        )
        for (const id of matchList ?? []) {
          const existing = poolById.get(id)
          if (!existing) {
            ids.set(id, highestSampleRank(ids.get(id), rank))
            continue
          }
          const highestRank = highestSampleRank(existing.rankTier, rank)
          if (highestRank !== existing.rankTier) {
            existing.rankTier = highestRank
            promotedMatchIds.add(id)
          }
        }
      }
    }
    console.log('[4/5] ' + region + '：候选新对局 ' + ids.size + ' 场 · 分层采样人数 ' + JSON.stringify(playerCounts))
    // Balance requests among platforms sharing a host instead of exhausting the
    // detail budget on the first platform inserted into the set.
    const queues = new Map<string, string[]>()
    for (const [id, rank] of ids) {
      const platform = id.split('_', 1)[0] + '/' + rank
      const queue = queues.get(platform) ?? []
      queue.push(id)
      queues.set(platform, queue)
    }
    let fetched = 0
    for (let rank = 0; fetched < newMatchesPerRegion; rank++) {
      const batch = [...queues.values()].flatMap((queue) => queue[rank] ?? [])
      if (!batch.length) break
      for (const matchId of batch) {
        if (fetched++ >= newMatchesPerRegion) break
        if (poolById.has(matchId) || fetchedDetails.has(matchId)) continue
        fetchedDetails.add(matchId)
        const match = await fetchJsonWithRetry<RiotMatchRecord>(
          'https://' + region + '.api.riotgames.com/tft/match/v1/matches/' + encodeURIComponent(matchId),
          apiKey, matchesLimiter,
        )
        if (!match) continue
        if (!isCurrentRanked(match)) {
          if (rejectedVersions.size < 5) {
            rejectedVersions.add(`S${match.info?.tft_set_number ?? '?'}|${match.info?.game_version ?? 'unknown'}`)
          }
          continue
        }
        poolById.set(matchId, { ...match, rankTier: ids.get(matchId) })
        newFetchedCount++
      }
    }
  }))
  for (const result of collected) if (result.status === 'rejected') console.warn('部分区服采样失败：', result.reason)
  if (collected.length && collected.every((result) => result.status === 'rejected')) throw new Error('所有区服采样失败')
  if (newFetchedCount === 0 && rejectedVersions.size > 0) {
    console.warn('被过滤样本版本样例：' + [...rejectedVersions].join(', '))
  }
  
  const rolledMatches = [...poolById.values()]
    .sort((a, b) => (b.info?.game_datetime ?? 0) - (a.info?.game_datetime ?? 0))
    .slice(0, maxPoolMatches)

  const poolSnapshot: MatchPoolSnapshot = {
    setNumber: dataset.setNumber,
    updatedAt: new Date(nowMs).toISOString(),
    matches: rolledMatches.map(compactMatch),
    earlyLaunchTransition: dataset.setNumber === RIOT_TFT_LAUNCH_SCOPE.setNumber &&
      (placeholderWindow?.earlyTransition || existingPool.earlyLaunchTransition) ? true : undefined,
  }
  await atomicWriteUtf8(poolFile, JSON.stringify(poolSnapshot))

  console.log('[5/5] 新增 ' + newFetchedCount + ' 场，段位上调 ' + promotedMatchIds.size + ' 场，滚动池共 ' + rolledMatches.length + ' 场')
  if (!rolledMatches.length) throw new Error('没有可聚合的当前补丁排位样本，保留已发布快照')
  if (!newFetchedCount && !promotedMatchIds.size && !aggregateOnly) {
    console.log('本轮样本无更新，保留已发布快照')
    return
  }
  const outputs = META_RANKS.flatMap(({ id, file }) => {
    const matches = matchesForRank(rolledMatches, id)
    if (!matches.length) {
      console.warn(file + ' 暂无该段位排位样本，保留已发布快照')
      return []
    }
    const bundle = aggregateRiotMatches(matches, {
      dataset, rank: id, targetPatch: dataset.patch, placeholderWindow, nowIso: new Date(nowMs).toISOString(),
      minCompSamples: Math.min(envInt('META_MIN_COMP_SAMPLES', 120, 3, 500), Math.max(3, Math.ceil(matches.length / 20))),
      maxComps: envInt('META_MAX_COMPS', 28, 12, 80),
      minPickRate: matches.length >= 800 ? 0.003 : 0,
      windowHours, halfLifeHours,
      maxPerPrimaryTrait: envInt('META_MAX_PER_TRAIT', 4, 2, 20),
    })
    if (!bundle.data.statsSample?.boards) {
      console.warn(file + ' 没有可用的当前卡池棋盘，保留已发布快照')
      return []
    }
    const content = encodeRankBundle(bundle)
    console.log(file + ' · ' + matches.length + ' 场 · ' + bundle.data.statsSample.boards + ' 个棋盘 · ' + bundle.data.comps.length + ' 套阵容')
    return [{ rank: id, file: resolve(dirname(outFile), file), content }]
  })
  const baseline = outputs.find(({ rank }) => rank === 'emerald_plus')
  if (!baseline) throw new Error('当前补丁没有可发布的翡翠+排位样本')
  for (const { file, content } of outputs) await atomicWriteUtf8(file, content)
  await atomicWriteUtf8(outFile, baseline.content)

}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) void main().catch((err) => {
  console.error('同步失败:', err)
  process.exit(1)
})
