import type { TeamPlannerChampionMap } from '../../shared/index.js'

const SLOT_COUNT = 10

export function encodeTeamPlannerCode(ids: readonly string[], map: TeamPlannerChampionMap): string {
  const byId = new Map(map.entries.map((entry) => [entry.championId, entry.teamPlannerCode]))
  const codes = [...new Set(ids)].map((id) => byId.get(id))
  if (!codes.length || codes.length > SLOT_COUNT || codes.some((code) => !code || code > 0xfff)) return ''
  const body = codes.map((code) => code!.toString(16).padStart(3, '0')).join('')
  return `02${body.padEnd(SLOT_COUNT * 3, '0')}${map.setName}`
}

export function decodeTeamPlannerCode(code: string, map: TeamPlannerChampionMap): string[] {
  const match = /^02([0-9a-f]{30})(TFTSet[0-9]+)$/i.exec(code.trim())
  if (!match || match[2].toLowerCase() !== map.setName.toLowerCase()) return []
  const byCode = new Map(map.entries.map((entry) => [entry.teamPlannerCode, entry.championId]))
  const result: string[] = []
  for (const slot of match[1].match(/.{3}/g) ?? []) {
    const numeric = Number.parseInt(slot, 16)
    if (numeric === 0) continue
    const champion = byCode.get(numeric)
    if (!champion || result.includes(champion)) return []
    result.push(champion)
  }
  return result
}
