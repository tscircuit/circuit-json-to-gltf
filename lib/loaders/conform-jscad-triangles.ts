import { NEPS } from "@jscad/modeling/src/maths/constants"
import type { Point3, Triangle } from "../types"

type VertexPositionKey = string
type EdgePositionKey = string

function getVertexKey(point: Point3): VertexPositionKey {
  return [point.x, point.y, point.z]
    .map((coordinate) =>
      Math.abs(coordinate) < NEPS ? 0 : Math.fround(coordinate),
    )
    .join(",")
}

/** Conform JSCAD's Z-up mm surface before its existing frame conversion.
 * Reuse original positions equal at glTF's Float32 precision and subdivide
 * unmatched edges at existing collinear vertices. No caps or hulls are added.
 */
export function conformJscadTriangles(
  triangles: Triangle[],
  epsilon: number,
): Triangle[] {
  // Vertices are shared between triangles, so key each point once instead of
  // rebuilding its string key on every edge lookup.
  const vertexKeys = new Map<Point3, VertexPositionKey>()
  const vertexKey = (point: Point3): VertexPositionKey => {
    let key = vertexKeys.get(point)
    if (key === undefined) {
      key = getVertexKey(point)
      vertexKeys.set(point, key)
    }
    return key
  }
  const edgeKey = (first: Point3, second: Point3): EdgePositionKey => {
    const firstKey = vertexKey(first)
    const secondKey = vertexKey(second)
    return firstKey < secondKey
      ? `${firstKey}:${secondKey}`
      : `${secondKey}:${firstKey}`
  }

  const sharedVertices = new Map<VertexPositionKey, Point3>()
  const normalizedTriangles = triangles
    .map((triangle) => ({
      ...triangle,
      vertices: triangle.vertices.map((point) => {
        const key = vertexKey(point)
        const existingPoint = sharedVertices.get(key)
        if (existingPoint) return existingPoint
        sharedVertices.set(key, point)
        return point
      }) as [Point3, Point3, Point3],
    }))
    .filter((triangle) => new Set(triangle.vertices.map(vertexKey)).size === 3)
  const edgeCounts = new Map<EdgePositionKey, number>()
  for (const triangle of normalizedTriangles) {
    for (let index = 0; index < 3; index++) {
      const key = edgeKey(
        triangle.vertices[index]!,
        triangle.vertices[(index + 1) % 3]!,
      )
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1)
    }
  }
  const boundaryPoints = new Map<VertexPositionKey, Point3>()
  for (const triangle of normalizedTriangles) {
    for (let index = 0; index < 3; index++) {
      const first = triangle.vertices[index]!
      const second = triangle.vertices[(index + 1) % 3]!
      if (edgeCounts.get(edgeKey(first, second)) !== 1) continue
      boundaryPoints.set(vertexKey(first), first)
      boundaryPoints.set(vertexKey(second), second)
    }
  }
  if (!boundaryPoints.size) return normalizedTriangles

  // Index boundary points by X so each open edge only tests points inside its
  // padded bounding box instead of scanning every boundary point.
  const boundaryPointList = Array.from(
    boundaryPoints,
    ([key, point], order) => ({ key, point, order }),
  ).sort((a, b) => a.point.x - b.point.x || a.order - b.order)
  const boundaryPointXs = boundaryPointList.map(({ point }) => point.x)

  const lowerBoundX = (x: number) => {
    let low = 0
    let high = boundaryPointXs.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (boundaryPointXs[mid]! < x) low = mid + 1
      else high = mid
    }
    return low
  }

  return normalizedTriangles.flatMap((triangle) => {
    const perimeter: Point3[] = []
    for (let index = 0; index < 3; index++) {
      const first = triangle.vertices[index]!
      const second = triangle.vertices[(index + 1) % 3]!
      perimeter.push(first)
      if (edgeCounts.get(edgeKey(first, second)) !== 1) continue
      const dx = second.x - first.x
      const dy = second.y - first.y
      const dz = second.z - first.z
      const lengthSquared = dx * dx + dy * dy + dz * dz
      if (!lengthSquared) continue
      const firstKey = vertexKey(first)
      const secondKey = vertexKey(second)
      // Any point within epsilon of the segment is inside this padded box.
      const pad = epsilon + 1e-9
      const minX = Math.min(first.x, second.x) - pad
      const maxX = Math.max(first.x, second.x) + pad
      const minY = Math.min(first.y, second.y) - pad
      const maxY = Math.max(first.y, second.y) + pad
      const minZ = Math.min(first.z, second.z) - pad
      const maxZ = Math.max(first.z, second.z) + pad
      const interior: { point: Point3; fraction: number; order: number }[] = []
      for (let i = lowerBoundX(minX); i < boundaryPointList.length; i++) {
        const entry = boundaryPointList[i]!
        if (entry.point.x > maxX) break
        const point = entry.point
        if (
          point.y < minY ||
          point.y > maxY ||
          point.z < minZ ||
          point.z > maxZ
        )
          continue
        if (entry.key === firstKey || entry.key === secondKey) continue
        const fraction =
          ((point.x - first.x) * dx +
            (point.y - first.y) * dy +
            (point.z - first.z) * dz) /
          lengthSquared
        if (fraction <= 0 || fraction >= 1) continue
        const distanceSquared =
          (point.x - first.x - fraction * dx) ** 2 +
          (point.y - first.y - fraction * dy) ** 2 +
          (point.z - first.z - fraction * dz) ** 2
        if (distanceSquared <= epsilon * epsilon)
          interior.push({ point, fraction, order: entry.order })
      }
      interior.sort(
        (left, right) =>
          left.fraction - right.fraction || left.order - right.order,
      )
      perimeter.push(...interior.map(({ point }) => point))
    }
    if (perimeter.length === 3) return [triangle]
    const center = { x: 0, y: 0, z: 0 }
    for (const point of triangle.vertices) {
      center.x += point.x / 3
      center.y += point.y / 3
      center.z += point.z / 3
    }
    return perimeter.map(
      (point, index): Triangle => ({
        ...triangle,
        vertices: [center, point, perimeter[(index + 1) % perimeter.length]!],
      }),
    )
  })
}
