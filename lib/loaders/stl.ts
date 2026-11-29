import type {
  AuthHeaders,
  CoordinateTransformConfig,
  Point3,
  STLMesh,
  Triangle,
} from "../types"
import { boundsOfTriangles } from "../utils/bounding-box"
import {
  COORDINATE_TRANSFORMS,
  transformTriangles,
} from "../utils/coordinate-transform"
import { fetchWithTimeout } from "./fetch-with-timeout"
import { resolveModelUrl } from "./resolve-model-url"

const stlCache = new Map<string, STLMesh>()

export async function loadSTL({
  url,
  transform,
  projectBaseUrl,
  authHeaders,
}: {
  url: string
  transform?: CoordinateTransformConfig
  projectBaseUrl?: string
  authHeaders?: AuthHeaders
}): Promise<STLMesh> {
  const resolvedUrl = await resolveModelUrl(url, projectBaseUrl)
  const cacheKey = `${resolvedUrl}:${JSON.stringify(transform ?? {})}`
  if (stlCache.has(cacheKey)) {
    return stlCache.get(cacheKey)!
  }

  const response = await fetchWithTimeout(resolvedUrl, { authHeaders })
  const buffer = await response.arrayBuffer()
  const mesh = parseSTL(buffer, transform)
  stlCache.set(cacheKey, mesh)
  return mesh
}

function parseSTL(
  buffer: ArrayBuffer,
  transform?: CoordinateTransformConfig,
): STLMesh {
  const view = new DataView(buffer)
  const decodedText = new TextDecoder()
    .decode(buffer)
    .replace(/^\uFEFF/, "")
    .trimStart()

  if (
    buffer.byteLength >= 84 &&
    84 + view.getUint32(80, true) * 50 === buffer.byteLength &&
    !/\bfacet\s+normal\b/i.test(decodedText)
  ) {
    return parseBinarySTL(view, transform)
  }

  if (
    buffer.byteLength < 84 ||
    (/^solid(?:\s|$)/i.test(decodedText) &&
      /\bfacet\s+normal\b|\bendsolid\b/i.test(decodedText))
  ) {
    return parseASCIISTL(buffer, transform)
  }

  return parseBinarySTL(view, transform)
}

function parseASCIISTL(
  buffer: ArrayBuffer,
  transform?: CoordinateTransformConfig,
): STLMesh {
  const text = new TextDecoder().decode(buffer).replace(/^\uFEFF/, "")
  const lines = text.split("\n").map((line) => line.trim())

  const triangles: Triangle[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (line && /^facet\s+normal\b/i.test(line)) {
      const normalMatch = line.match(
        /^facet\s+normal\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/i,
      )
      const normal: Point3 = normalMatch
        ? {
            x: Number(normalMatch[1]),
            y: Number(normalMatch[2]),
            z: Number(normalMatch[3]),
          }
        : { x: 0, y: 0, z: 1 }

      i++
      const vertices: Point3[] = []

      while (i < lines.length) {
        const vertexLine = lines[i]
        if (!vertexLine || /^endfacet\b/i.test(vertexLine)) break
        const vertexMatch = vertexLine.match(
          /^vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/i,
        )
        if (vertexMatch) {
          vertices.push({
            x: Number(vertexMatch[1]),
            y: Number(vertexMatch[2]),
            z: Number(vertexMatch[3]),
          })
        }
        i++
      }

      const [v0, v1, v2] = vertices
      if (v0 && v1 && v2 && vertices.length === 3) {
        triangles.push({
          vertices: [v0, v1, v2],
          normal,
        })
      }
    }
    i++
  }

  // Apply coordinate transformation
  const finalConfig = transform ?? COORDINATE_TRANSFORMS.Z_UP_TO_Y_UP
  const transformedTriangles = transformTriangles(triangles, finalConfig)

  return {
    triangles: transformedTriangles,
    boundingBox: boundsOfTriangles(transformedTriangles),
  }
}

function parseBinarySTL(
  view: DataView,
  transform?: CoordinateTransformConfig,
): STLMesh {
  // Skip 80-byte header
  let offset = 80

  // Read number of triangles (4 bytes, little endian)
  const numTriangles = view.getUint32(offset, true)
  offset += 4

  const triangles: Triangle[] = []

  for (let i = 0; i < numTriangles; i++) {
    // Read normal vector (3 floats, 12 bytes)
    const normal: Point3 = {
      x: view.getFloat32(offset, true),
      y: view.getFloat32(offset + 4, true),
      z: view.getFloat32(offset + 8, true),
    }
    offset += 12

    // Read vertices (3 vertices × 3 floats × 4 bytes = 36 bytes)
    const vertices: [Point3, Point3, Point3] = [
      {
        x: view.getFloat32(offset, true),
        y: view.getFloat32(offset + 4, true),
        z: view.getFloat32(offset + 8, true),
      },
      {
        x: view.getFloat32(offset + 12, true),
        y: view.getFloat32(offset + 16, true),
        z: view.getFloat32(offset + 20, true),
      },
      {
        x: view.getFloat32(offset + 24, true),
        y: view.getFloat32(offset + 28, true),
        z: view.getFloat32(offset + 32, true),
      },
    ]
    offset += 36

    // Skip attribute byte count (2 bytes)
    offset += 2

    triangles.push({ vertices, normal })
  }

  // Apply coordinate transformation
  const finalConfig = transform ?? COORDINATE_TRANSFORMS.Z_UP_TO_Y_UP
  const transformedTriangles = transformTriangles(triangles, finalConfig)

  return {
    triangles: transformedTriangles,
    boundingBox: boundsOfTriangles(transformedTriangles),
  }
}

export function clearSTLCache() {
  stlCache.clear()
}
