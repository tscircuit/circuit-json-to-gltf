import type {
  AuthHeaders,
  Color,
  CoordinateTransformConfig,
  OBJMaterial,
  OBJMesh,
  Point3,
  Triangle,
} from "../types"
import { boundsOfTriangles } from "../utils/bounding-box"
import {
  COORDINATE_TRANSFORMS,
  transformTriangles,
} from "../utils/coordinate-transform"
import { fetchWithTimeout } from "./fetch-with-timeout"
import { resolveModelUrl } from "./resolve-model-url"

const objCache = new Map<string, OBJMesh>()

export async function loadOBJ({
  url,
  transform,
  projectBaseUrl,
  authHeaders,
}: {
  url: string
  transform?: CoordinateTransformConfig
  projectBaseUrl?: string
  authHeaders?: AuthHeaders
}): Promise<OBJMesh> {
  const resolvedUrl = await resolveModelUrl(url, projectBaseUrl)
  const cacheKey = `${resolvedUrl}:${JSON.stringify(transform ?? {})}`
  if (objCache.has(cacheKey)) {
    return objCache.get(cacheKey)!
  }
  const response = await fetchWithTimeout(resolvedUrl, { authHeaders })
  const text = await response.text()
  const mesh = parseOBJ(text, transform)
  objCache.set(cacheKey, mesh)
  return mesh
}

function resolveObjIndex(
  raw: string | undefined,
  length: number,
): number | undefined {
  if (!raw) return undefined
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed) || parsed === 0) return undefined
  const index = parsed < 0 ? length + parsed : parsed - 1
  return index >= 0 && index < length ? index : undefined
}

export function parseOBJ(
  text: string,
  transform?: CoordinateTransformConfig,
): OBJMesh {
  const lines = text.split(/\r?\n/)
  const vertices: Point3[] = []
  const vertexColors: (Color | undefined)[] = []
  const normals: Point3[] = []
  const triangles: Triangle[] = []
  const materials = new Map<string, OBJMaterial>()
  let activeMaterial: string | undefined
  let materialIndex = 0
  const materialIndexMap = new Map<string, number>()

  for (const line of lines) {
    const commentIndex = line.indexOf("#")
    const trimmed = (
      commentIndex === -1 ? line : line.slice(0, commentIndex)
    ).trim()
    if (!trimmed) continue
    if (trimmed.startsWith("v ")) {
      const parts = trimmed.split(/\s+/)
      const x = parts[1]!
      const y = parts[2]!
      const z = parts[3]!
      vertices.push({ x: parseFloat(x), y: parseFloat(y), z: parseFloat(z) })
      if (parts.length >= 7) {
        const [rStr, gStr, bStr] = parts.slice(4, 7) as [string, string, string]
        let r = Number(rStr)
        let g = Number(gStr)
        let b = Number(bStr)
        if (r <= 1 && g <= 1 && b <= 1) {
          r *= 255
          g *= 255
          b *= 255
        }
        vertexColors.push([r, g, b, 1])
      } else {
        vertexColors.push(undefined)
      }
    } else if (trimmed.startsWith("vn ")) {
      const parts = trimmed.split(/\s+/)
      const x = parts[1]!
      const y = parts[2]!
      const z = parts[3]!
      normals.push({ x: parseFloat(x), y: parseFloat(y), z: parseFloat(z) })
    } else if (trimmed.startsWith("newmtl ")) {
      const name = trimmed.split(/\s+/)[1]!
      materials.set(name, { name })
      materialIndexMap.set(name, materialIndex++)
      activeMaterial = name
    } else if (trimmed.startsWith("Kd ") && activeMaterial) {
      const parts = trimmed.split(/\s+/)
      const rStr = parts[1]!
      const gStr = parts[2]!
      const bStr = parts[3]!
      let r = parseFloat(rStr)
      let g = parseFloat(gStr)
      let b = parseFloat(bStr)
      if (r <= 1 && g <= 1 && b <= 1) {
        r *= 255
        g *= 255
        b *= 255
      }
      const mat = materials.get(activeMaterial)!
      mat.color = [r, g, b, 1]
    } else if (trimmed.startsWith("Ka ") && activeMaterial) {
      const parts = trimmed.split(/\s+/)
      const rStr = parts[1]!
      const gStr = parts[2]!
      const bStr = parts[3]!
      let r = parseFloat(rStr)
      let g = parseFloat(gStr)
      let b = parseFloat(bStr)
      if (r <= 1 && g <= 1 && b <= 1) {
        r *= 255
        g *= 255
        b *= 255
      }
      const mat = materials.get(activeMaterial)!
      mat.ambient = [r, g, b, 1]
    } else if (trimmed.startsWith("Ks ") && activeMaterial) {
      const parts = trimmed.split(/\s+/)
      const rStr = parts[1]!
      const gStr = parts[2]!
      const bStr = parts[3]!
      let r = parseFloat(rStr)
      let g = parseFloat(gStr)
      let b = parseFloat(bStr)
      if (r <= 1 && g <= 1 && b <= 1) {
        r *= 255
        g *= 255
        b *= 255
      }
      const mat = materials.get(activeMaterial)!
      mat.specular = [r, g, b, 1]
    } else if (trimmed.startsWith("Ns ") && activeMaterial) {
      const shininess = parseFloat(trimmed.split(/\s+/)[1]!)
      const mat = materials.get(activeMaterial)!
      mat.shininess = shininess
    } else if (trimmed.startsWith("d ") && activeMaterial) {
      const dissolve = parseFloat(trimmed.split(/\s+/)[1]!)
      const mat = materials.get(activeMaterial)!
      mat.dissolve = dissolve
    } else if (trimmed === "endmtl") {
      activeMaterial = undefined
    } else if (trimmed.startsWith("usemtl ")) {
      activeMaterial = trimmed.split(/\s+/)[1]!
    } else if (trimmed.startsWith("f ")) {
      const parts = trimmed.slice(2).trim().split(/\s+/).filter(Boolean)
      const idxs = parts.map((p) => {
        const [vi, _ti, ni] = p.split("/") as [string, string?, string?]
        return {
          v: resolveObjIndex(vi, vertices.length),
          n: resolveObjIndex(ni, normals.length),
        }
      })
      for (let i = 1; i < idxs.length - 1; i++) {
        const a = idxs[0]!
        const b = idxs[i]!
        const c = idxs[i + 1]!
        if (a.v === undefined || b.v === undefined || c.v === undefined) {
          continue
        }
        const v0 = vertices[a.v]!
        const v1 = vertices[b.v]!
        const v2 = vertices[c.v]!
        let normal: Point3
        if (a.n !== undefined && normals[a.n]) {
          normal = normals[a.n]!
        } else if (b.n !== undefined && normals[b.n]) {
          normal = normals[b.n]!
        } else if (c.n !== undefined && normals[c.n]) {
          normal = normals[c.n]!
        } else {
          const edge1 = {
            x: v1.x - v0.x,
            y: v1.y - v0.y,
            z: v1.z - v0.z,
          }
          const edge2 = {
            x: v2.x - v0.x,
            y: v2.y - v0.y,
            z: v2.z - v0.z,
          }
          normal = {
            x: edge1.y * edge2.z - edge1.z * edge2.y,
            y: edge1.z * edge2.x - edge1.x * edge2.z,
            z: edge1.x * edge2.y - edge1.y * edge2.x,
          }
        }

        const triangle: Triangle = {
          vertices: [v0, v1, v2],
          normal,
        }

        // Add material index if we have an active material
        if (activeMaterial && materialIndexMap.has(activeMaterial)) {
          triangle.materialIndex = materialIndexMap.get(activeMaterial)
        }

        // Add vertex color if available
        const vColor =
          vertexColors[a.v] ?? vertexColors[b.v] ?? vertexColors[c.v]
        if (vColor) {
          triangle.color = vColor
        }

        triangles.push(triangle)
      }
    }
  }

  // Apply coordinate transformation (default to identity for OBJ files)
  const finalConfig = transform ?? COORDINATE_TRANSFORMS.IDENTITY
  const transformedTriangles = transformTriangles(triangles, finalConfig)

  return {
    triangles: transformedTriangles,
    boundingBox: boundsOfTriangles(transformedTriangles),
    materials: materials.size > 0 ? materials : undefined,
    materialIndexMap: materials.size > 0 ? materialIndexMap : undefined,
  }
}

export function clearOBJCache() {
  objCache.clear()
}
