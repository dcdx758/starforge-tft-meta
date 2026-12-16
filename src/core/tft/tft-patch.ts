import type { LibraryScope } from '../../shared/index.js'

const S19_LAUNCH_CLIENT_PATCH = '16.23'
const S19_LAUNCH_TFT_PATCH = '19.1'
const S19_VERIFIED_PAIRS: ReadonlyArray<readonly [client: string, tft: string]> = [
  ['16.23', '19.1'],
  ['16.24', '19.2'],
]
const S19_CLIENT_TO_TFT = new Map(S19_VERIFIED_PAIRS)
const S19_TFT_TO_CLIENT = new Map(S19_VERIFIED_PAIRS.map(([client, tft]) => [tft, client]))

function majorMinor(patch: string): string | undefined {
  const match = /^(\d{1,3})\.(\d{1,3})(?:\.\d+)*$/.exec(patch.trim())
  return match ? `${Number(match[1])}.${Number(match[2])}` : undefined
}

export function normalizeTftPatch(setNumber: number, patch: string): string {
  const version = majorMinor(patch) ?? patch.trim()
  return setNumber === 19 ? (S19_CLIENT_TO_TFT.get(version) ?? version) : version
}

export function sameTftPatch(setNumber: number, left: string, right: string): boolean {
  return normalizeTftPatch(setNumber, left) === normalizeTftPatch(setNumber, right)
}

export function sameTftScope(left: LibraryScope | null | undefined, right: LibraryScope | null | undefined): boolean {
  return !!left && !!right && left.setNumber === right.setNumber &&
    typeof left.patch === 'string' && typeof right.patch === 'string' &&
    sameTftPatch(left.setNumber, left.patch, right.patch)
}

export function clientPatchForTftPatch(setNumber: number, patch: string): string {
  const version = normalizeTftPatch(setNumber, patch)
  return setNumber === 19 ? (S19_TFT_TO_CLIENT.get(version) ?? version) : version
}

export function compareTftPatches(setNumber: number, left: string, right: string): number | undefined {
  if (sameTftPatch(setNumber, left, right)) return 0
  const leftPatch = majorMinor(left)
  const rightPatch = majorMinor(right)
  if (!leftPatch || !rightPatch) return undefined

  const compare = (a: string, b: string) => {
    const [majorA, minorA] = a.split('.').map(Number)
    const [majorB, minorB] = b.split('.').map(Number)
    return majorA - majorB || minorA - minorB
  }
  const leftIsTft = leftPatch.startsWith('19.')
  const rightIsTft = rightPatch.startsWith('19.')
  if (setNumber !== 19 || leftIsTft === rightIsTft) {
    return compare(leftPatch, rightPatch)
  }
  // Compare cross-track versions when at least one verified anchor separates them and none contradict.
  let order: number | undefined
  for (const [clientAnchor, tftAnchor] of S19_VERIFIED_PAIRS) {
    const leftSide = Math.sign(compare(leftPatch, leftIsTft ? tftAnchor : clientAnchor))
    const rightSide = Math.sign(compare(rightPatch, rightIsTft ? tftAnchor : clientAnchor))
    if (leftSide === rightSide) continue
    const candidate = leftSide - rightSide
    if (order !== undefined && Math.sign(order) !== Math.sign(candidate)) return undefined
    order = candidate
  }
  return order
}
