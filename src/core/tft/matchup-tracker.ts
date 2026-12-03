import type { MatchupOpponent, MatchupPrediction } from '../../shared/index.js'

export interface MatchupTrackerState {
  round: number
  opponents: MatchupOpponent[]
}

export function createMatchupState(
  names: readonly string[],
): MatchupTrackerState {
  return {
    round: 1,
    opponents: names.slice(0, 7).map((name, index) => ({
      id: `opp-${index + 1}`,
      name,
      eliminated: false,
      lastFacedRound: null,
    })),
  }
}

export function recordFacedOpponent(
  state: MatchupTrackerState,
  opponentId: string,
): MatchupTrackerState {
  return {
    round: state.round + 1,
    opponents: state.opponents.map((opp) =>
      opp.id === opponentId ? { ...opp, lastFacedRound: state.round } : opp,
    ),
  }
}

export function markOpponentEliminated(
  state: MatchupTrackerState,
  opponentId: string,
  eliminated = true,
): MatchupTrackerState {
  return {
    ...state,
    opponents: state.opponents.map((opp) =>
      opp.id === opponentId ? { ...opp, eliminated } : opp,
    ),
  }
}

export function predictNextOpponents(
  state: MatchupTrackerState,
): MatchupPrediction {
  const alive = state.opponents.filter((opp) => !opp.eliminated)
  if (alive.length === 0) {
    return { round: state.round, candidates: [] }
  }

  // Standard TFT matchmaking avoids recent opponents; avoidance window shrinks as lobby shrinks.
  const avoidCount = Math.max(0, Math.min(4, alive.length - 3))
  const sortedByRecency = [...alive].sort((a, b) => {
    const ar = a.lastFacedRound ?? -1
    const br = b.lastFacedRound ?? -1
    return br - ar
  })

  const avoidedIds = new Set(
    sortedByRecency
      .filter((opp) => opp.lastFacedRound !== null)
      .slice(0, avoidCount)
      .map((opp) => opp.id),
  )

  const pool = alive.filter((opp) => !avoidedIds.has(opp.id))
  const effectivePool = pool.length > 0 ? pool : alive
  const prob = 1 / effectivePool.length

  const candidates = effectivePool
    .map((opp) => ({
      opponentId: opp.id,
      name: opp.name,
      probability: Number(prob.toFixed(3)),
      roundsSinceLastFaced:
        opp.lastFacedRound === null ? null : state.round - opp.lastFacedRound,
    }))
    .sort((a, b) => {
      const ar = a.roundsSinceLastFaced ?? Number.MAX_SAFE_INTEGER
      const br = b.roundsSinceLastFaced ?? Number.MAX_SAFE_INTEGER
      return br - ar
    })

  return {
    round: state.round,
    candidates,
  }
}
