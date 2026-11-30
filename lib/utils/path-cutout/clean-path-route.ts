import type { Point } from "circuit-json"
import type { Vec2Point } from "../geometry-loops"

const POINT_EPSILON = 1e-6

/** Converts route points to board-local XY coordinates and removes invalid or consecutive duplicate points. */
export const cleanPathRoute = ({
  route,
  boardCenter,
}: {
  route: Point[]
  boardCenter: { x: number; y: number }
}): Vec2Point[] => {
  if (!Array.isArray(route)) return []

  const cleaned: Vec2Point[] = []
  for (const point of route) {
    if (
      !point ||
      typeof point.x !== "number" ||
      !Number.isFinite(point.x) ||
      typeof point.y !== "number" ||
      !Number.isFinite(point.y)
    ) {
      continue
    }

    const localPoint: Vec2Point = {
      x: point.x - boardCenter.x,
      y: -(point.y - boardCenter.y),
    }
    const prev = cleaned[cleaned.length - 1]
    if (
      !prev ||
      Math.hypot(localPoint.x - prev.x, localPoint.y - prev.y) > POINT_EPSILON
    ) {
      cleaned.push(localPoint)
    }
  }

  return cleaned
}
