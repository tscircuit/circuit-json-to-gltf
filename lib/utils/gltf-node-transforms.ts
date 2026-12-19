import { mat4, vec3 } from "gl-matrix"
import type { Point3, Triangle } from "../types"
import { transformTriangle } from "./mesh-orientation"

/**
 * Apply a quaternion rotation to a point.
 * Quaternion format: [x, y, z, w]
 */
export function applyQuaternion(
  p: Point3,
  q: [number, number, number, number],
): Point3 {
  const [qx, qy, qz, qw] = q
  const { x, y, z } = p

  // Quaternion rotation formula: p' = q * p * q^-1
  const ix = qw * x + qy * z - qz * y
  const iy = qw * y + qz * x - qx * z
  const iz = qw * z + qx * y - qy * x
  const iw = -qx * x - qy * y - qz * z

  return {
    x: ix * qw + iw * -qx + iy * -qz - iz * -qy,
    y: iy * qw + iw * -qy + iz * -qx - ix * -qz,
    z: iz * qw + iw * -qz + ix * -qy - iy * -qx,
  }
}

export interface NodeTransform {
  translation?: number[]
  rotation?: number[]
  scale?: number[]
  matrix?: number[]
}

/**
 * Transform a point from glTF node-local to parent space (Y-up, source units).
 * As in glTF's node contract, an explicit column-major matrix takes precedence
 * over TRS; otherwise the order is scale -> rotate -> translate.
 */
export function applyNodeTransform(p: Point3, node: NodeTransform): Point3 {
  const result = vec3.transformMat4(
    vec3.create(),
    [p.x, p.y, p.z],
    nodeTransformMatrix(node),
  )
  return { x: result[0]!, y: result[1]!, z: result[2]! }
}

function nodeTransformMatrix(node: NodeTransform): mat4 {
  if (node.matrix) return mat4.clone(node.matrix)
  return mat4.fromRotationTranslationScale(
    mat4.create(),
    node.rotation ?? [0, 0, 0, 1],
    node.translation ?? [0, 0, 0],
    node.scale ?? [1, 1, 1],
  )
}

/**
 * Compose glTF node-local -> world transforms in glTF's Y-up/source-unit frame.
 * buildMeshTransforms records ancestors first, so world = parent * local, as
 * specified by the glTF node hierarchy (the local transform acts first).
 */
export function composeNodeTransforms(transforms: NodeTransform[]): mat4 {
  const worldMatrix = mat4.create()
  for (const transform of transforms) {
    mat4.multiply(worldMatrix, worldMatrix, nodeTransformMatrix(transform))
  }
  return worldMatrix
}

/**
 * Bake a glTF node-local triangle into world space (Y-up, source units).
 * Points receive translation; normal directions use the inverse transpose.
 * A reflected world matrix reverses vertex/UV order once to retain outward
 * facing triangles. This runs before the loader's coordinate-frame conversion.
 */
export function applyNodeTransformToTriangle(
  triangle: Triangle,
  worldMatrix: mat4,
): Triangle {
  const transformed = transformTriangle(triangle, [
    worldMatrix[0]!,
    worldMatrix[4]!,
    worldMatrix[8]!,
    worldMatrix[1]!,
    worldMatrix[5]!,
    worldMatrix[9]!,
    worldMatrix[2]!,
    worldMatrix[6]!,
    worldMatrix[10]!,
  ])
  transformed.vertices = transformed.vertices.map((vertex) => ({
    x: vertex.x + worldMatrix[12]!,
    y: vertex.y + worldMatrix[13]!,
    z: vertex.z + worldMatrix[14]!,
  })) as Triangle["vertices"]
  return transformed
}

export interface MeshInstance {
  meshIndex: number
  transforms: NodeTransform[]
}

/**
 * Collect every mesh instance in the active glTF scene along with its
 * ancestor-first node transforms (Y-up, source units). When multiple nodes
 * reference the same mesh, each node visit produces its own instance.
 *
 * Falls back to root nodes when `scenes` is omitted, or to identity-transformed
 * entries for every mesh when neither `scenes` nor `nodes` is present.
 */
export function buildMeshInstances(gltf: any): MeshInstance[] {
  const instances: MeshInstance[] = []
  const meshCount = Array.isArray(gltf.meshes) ? gltf.meshes.length : 0
  if (meshCount === 0) return instances

  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : undefined
  if (!nodes || nodes.length === 0) {
    for (let meshIndex = 0; meshIndex < meshCount; meshIndex++) {
      instances.push({ meshIndex, transforms: [] })
    }
    return instances
  }

  function processNode(
    nodeIndex: number,
    parentTransforms: NodeTransform[],
    ancestors: Set<number>,
  ) {
    if (ancestors.has(nodeIndex)) return
    const node = nodes![nodeIndex]
    if (!node) return

    const currentTransforms =
      node.translation || node.rotation || node.scale || node.matrix
        ? [
            ...parentTransforms,
            {
              translation: node.translation,
              rotation: node.rotation,
              scale: node.scale,
              matrix: node.matrix,
            },
          ]
        : parentTransforms

    if (
      typeof node.mesh === "number" &&
      node.mesh >= 0 &&
      node.mesh < meshCount
    ) {
      instances.push({
        meshIndex: node.mesh,
        transforms: currentTransforms,
      })
    }

    if (Array.isArray(node.children) && node.children.length > 0) {
      const nextAncestors = new Set(ancestors)
      nextAncestors.add(nodeIndex)
      for (const childIndex of node.children) {
        processNode(childIndex, currentTransforms, nextAncestors)
      }
    }
  }

  const scenes = Array.isArray(gltf.scenes) ? gltf.scenes : undefined
  if (scenes && scenes.length > 0) {
    const scene = scenes[gltf.scene ?? 0]
    if (Array.isArray(scene?.nodes)) {
      for (const rootNodeIndex of scene.nodes) {
        processNode(rootNodeIndex, [], new Set())
      }
    }
    return instances
  }

  // No scenes defined: traverse root nodes (nodes without a parent)
  const childNodeIndices = new Set<number>()
  for (const node of nodes) {
    if (Array.isArray(node?.children)) {
      for (const childIndex of node.children) {
        childNodeIndices.add(childIndex)
      }
    }
  }
  for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex++) {
    if (!childNodeIndices.has(nodeIndex)) {
      processNode(nodeIndex, [], new Set())
    }
  }

  return instances
}

/**
 * Collect ancestor-first glTF node-local transforms (Y-up, source units),
 * keyed by mesh index (retaining the last transform per mesh for callers that
 * only expect a single entry per mesh).
 */
export function buildMeshTransforms(gltf: any): Map<number, NodeTransform[]> {
  const meshTransforms = new Map<number, NodeTransform[]>()
  for (const { meshIndex, transforms } of buildMeshInstances(gltf)) {
    meshTransforms.set(meshIndex, transforms)
  }
  return meshTransforms
}
