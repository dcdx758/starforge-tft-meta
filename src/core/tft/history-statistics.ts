import type { ArchivedMatch, HistoryFilter, HistoryPageData } from '../../shared/index.js'
import { asMatchRow } from './match-settlement.js'

export function parseHistoryFilter(value: unknown): HistoryFilter | null {
  const row = asMatchRow(value)
  if (!row) return null
  const { setNumber, result } = row
  if (setNumber !== undefined && (typeof setNumber !== 'number' || !Number.isInteger(setNumber) || setNumber < 0 || setNumber > 999)) return null
  if (result !== undefined && result !== 'win' && result !== 'top4' && result !== 'eliminated') return null
  return { setNumber, result }
}

export function summarizeMatches(rows: readonly ArchivedMatch[]): Omit<HistoryPageData, 'sets' | 'rows'> {
  const units = new Map<string, HistoryPageData['commonUnits'][number]>()
  const boards = new Map<string, HistoryPageData['commonBoards'][number]>()
  let placements = 0
  let top = 0
  let wins = 0
  for (const { placement, details } of rows) {
    placements += placement
    if (placement <= 4) top++
    if (placement === 1) wins++
    const ids = new Set<string>()
    for (const unit of details.units) {
      if (ids.has(unit.id)) continue
      ids.add(unit.id)
      const known = units.get(unit.id)
      units.set(unit.id, { id: unit.id, name: known?.name ?? unit.name ?? details.names?.[unit.id], count: (known?.count ?? 0) + 1 })
    }
    if (ids.size) {
      const roster = [...ids].sort()
      const key = JSON.stringify(roster)
      boards.set(key, { units: roster, count: (boards.get(key)?.count ?? 0) + 1 })
    }
  }
  return {
    total: rows.length, averagePlacement: rows.length ? placements / rows.length : null,
    topFourRate: rows.length ? top / rows.length : null, winRate: rows.length ? wins / rows.length : null,
    commonUnits: [...units.values()].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)).slice(0, 8),
    commonBoards: [...boards.values()].sort((a, b) => b.count - a.count || a.units.join().localeCompare(b.units.join())).slice(0, 5),
  }
}

export function csvCell(value: unknown): string {
  const cell = String(value ?? '')
  const safe = /^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(cell) ? "'" + cell : cell
  return `"${safe.replace(/"/g, '""')}"`
}

const CSV_HEADER = ['对局 ID', '赛季', '补丁', '开局时间', '结算时间', '名次', '结果', '最终棋子', '羁绊', '强化', '缺失字段']
export const MATCH_RESULT_LABELS = { win: '登顶', top4: '前四吃分', eliminated: '淘汰' } as const

export function exportMatches(rows: readonly ArchivedMatch[], format: 'json' | 'csv'): string {
  if (format === 'json') return JSON.stringify({ schemaVersion: 1, matches: rows }, null, 2)
  const lines = rows.map((row) => {
    const { details } = row
    const name = (id: string) => details.names?.[id] ?? id
    return [details.gameId, row.setNumber || '', row.patch, row.startedAt, row.endedAt, row.placement,
      MATCH_RESULT_LABELS[row.result],
      details.units.map((unit) => `${unit.name ?? name(unit.id)}${unit.stars ? ` ${unit.stars}星` : ''}${unit.items.length ? ` [${unit.items.map(name).join('、')}]` : ''}`).join(' / '),
      details.traits.map((trait) => `${trait.name ?? name(trait.id)}${trait.count === null ? '' : ` ×${trait.count}`}${trait.tier === null ? '' : `（${trait.tier} 阶）`}`).join(' / '),
      details.augments.map(name).join(' / '), details.missing.join(' / ')]
  })
  return '\uFEFF' + [CSV_HEADER, ...lines].map((columns) => columns.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
