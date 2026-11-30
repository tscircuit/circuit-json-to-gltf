import { isValidLoop, normalizeLoop, type Vec2Point } from "../geometry-loops"

const LENGTH_EPSILON = 1e-6

/** Builds a CCW 2D loop for a single straight path slot segment, optionally with rounded corners. */
export const createPathSegmentLoop = ({
  from,
  to,
  halfWidth,
  cornerRadius,
  segments,
}: {
  from: Vec2Point
  to: Vec2Point
  halfWidth: number
  cornerRadius: number
  segments: number
}): Vec2Point[] | null => {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  if (length === 0 || length <= LENGTH_EPSILON || !(halfWidth > 0)) return null

  const halfLength = length / 2
  const radius = Math.min(Math.max(cornerRadius, 0), halfLength, halfWidth)
  const centerX = (from.x + to.x) / 2
  const centerY = (from.y + to.y) / 2
  const cos = dx / length
  const sin = dy / length

  if (radius <= 1e-9) {
    const localCorners: [number, number][] = [
      [halfLength, -halfWidth],
      [halfLength, halfWidth],
      [-halfLength, halfWidth],
      [-halfLength, -halfWidth],
    ]
    const loop = normalizeLoop(
      localCorners.map(([lx, ly]) => ({
        x: centerX + lx * cos - ly * sin,
        y: centerY + lx * sin + ly * cos,
      })),
    )
    return isValidLoop(loop) ? loop : null
  }

  const quarterSteps = Math.max(2, Math.round(segments / 4))
  const insetX = halfLength - radius
  const insetY = halfWidth - radius
  const cornerCenters: [number, number][] = [
    [insetX, insetY],
    [-insetX, insetY],
    [-insetX, -insetY],
    [insetX, -insetY],
  ]

  const points: Vec2Point[] = []
  for (let corner = 0; corner < 4; corner++) {
    const [cx, cy] = cornerCenters[corner]!
    const startAngle = (corner * Math.PI) / 2
    for (let step = 0; step <= quarterSteps; step++) {
      const angle = startAngle + ((Math.PI / 2) * step) / quarterSteps
      const lx = cx + radius * Math.cos(angle)
      const ly = cy + radius * Math.sin(angle)
      points.push({
        x: centerX + lx * cos - ly * sin,
        y: centerY + lx * sin + ly * cos,
      })
    }
  }

  const loop = normalizeLoop(points)
  return isValidLoop(loop) ? loop : null
}
