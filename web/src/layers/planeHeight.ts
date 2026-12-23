export interface Ground {
  metres: number
  relief: boolean
  lift: number
}

export interface Raised {
  floor: number
  top: number
}

const NEAR_GROUND_M = 300
const FAR_FROM_GROUND_M = 3000

function closeness(above: number): number {
  const far = Math.max(0, Math.min(1, (above - NEAR_GROUND_M) / (FAR_FROM_GROUND_M - NEAR_GROUND_M)))
  return 1 - far * far * (3 - 2 * far)
}

export function drawnHeight({ height, landed }: { height: number; landed: number }, { metres, relief, lift }: Ground): Raised {
  const floor = relief ? metres * lift : 0
  const flying = relief ? Math.max(metres, height) * lift : Math.max(0, height - metres * closeness(height - metres)) * lift
  return { floor, top: floor + (flying - floor) * (1 - landed) }
}
