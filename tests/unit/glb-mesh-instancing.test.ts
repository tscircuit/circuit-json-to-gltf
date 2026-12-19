import { expect, test } from "bun:test"
import { convertSceneToGLTF } from "../../lib/converters/scene-to-gltf"
import { parseGLB } from "../../lib/loaders/glb"
import type { Point3, Scene3D, Triangle } from "../../lib/types"
import { COORDINATE_TRANSFORMS } from "../../lib/utils/coordinate-transform"

// Asymmetric off-origin tetrahedron so every axis, translation, rotation, and
// reflection is distinguishable.
const tetraPoints: Point3[] = [
  { x: 0, y: 0, z: 0 },
  { x: 2, y: 0, z: 0 },
  { x: 0, y: 3, z: 0 },
  { x: 0, y: 0, z: 4 },
]
const tetraFaces = [
  [0, 2, 1],
  [0, 1, 3],
  [0, 3, 2],
  [1, 2, 3],
]

function subtract(a: Point3, b: Point3): Point3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function cross(a: Point3, b: Point3): Point3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

function dot(a: Point3, b: Point3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function centroid(vertices: Point3[]): Point3 {
  return {
    x: vertices.reduce((sum, p) => sum + p.x, 0) / vertices.length,
    y: vertices.reduce((sum, p) => sum + p.y, 0) / vertices.length,
    z: vertices.reduce((sum, p) => sum + p.z, 0) / vertices.length,
  }
}

function buildTetraGLB({
  meshCount = 1,
  nodes,
  scenes,
  scene,
}: {
  meshCount?: number
  nodes?: Record<string, unknown>[]
  scenes?: { nodes: number[] }[]
  scene?: number
}): ArrayBuffer {
  const positions: number[] = []
  const normals: number[] = []
  for (const face of tetraFaces) {
    const [a, b, c] = face.map((idx) => tetraPoints[idx]!)
    const n = cross(subtract(b!, a!), subtract(c!, a!))
    const len = Math.hypot(n.x, n.y, n.z)
    for (const p of [a!, b!, c!]) {
      positions.push(p.x, p.y, p.z)
      normals.push(n.x / len, n.y / len, n.z / len)
    }
  }

  const posArray = new Float32Array(positions)
  const normArray = new Float32Array(normals)
  const idxArray = new Uint16Array(Array.from({ length: 12 }, (_, i) => i))

  const binary = new Uint8Array(
    posArray.byteLength + normArray.byteLength + idxArray.byteLength,
  )
  binary.set(new Uint8Array(posArray.buffer), 0)
  binary.set(new Uint8Array(normArray.buffer), posArray.byteLength)
  binary.set(
    new Uint8Array(idxArray.buffer),
    posArray.byteLength + normArray.byteLength,
  )

  const meshes = Array.from({ length: meshCount }, () => ({
    primitives: [
      {
        attributes: { POSITION: 0, NORMAL: 1 },
        indices: 2,
      },
    ],
  }))

  const gltf: Record<string, unknown> = {
    asset: { version: "2.0" },
    ...(scene !== undefined ? { scene } : {}),
    ...(scenes !== undefined ? { scenes } : {}),
    ...(nodes !== undefined ? { nodes } : {}),
    meshes,
    buffers: [{ byteLength: binary.byteLength }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posArray.byteLength },
      {
        buffer: 0,
        byteOffset: posArray.byteLength,
        byteLength: normArray.byteLength,
      },
      {
        buffer: 0,
        byteOffset: posArray.byteLength + normArray.byteLength,
        byteLength: idxArray.byteLength,
      },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 12, type: "VEC3" },
      { bufferView: 1, componentType: 5126, count: 12, type: "VEC3" },
      { bufferView: 2, componentType: 5123, count: 12, type: "SCALAR" },
    ],
  }

  const json = new TextEncoder().encode(JSON.stringify(gltf))
  const paddedJsonLength = Math.ceil(json.length / 4) * 4
  const paddedBinLength = Math.ceil(binary.length / 4) * 4
  const buffer = new ArrayBuffer(
    12 + 8 + paddedJsonLength + 8 + paddedBinLength,
  )
  const view = new DataView(buffer)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, buffer.byteLength, true)
  view.setUint32(12, paddedJsonLength, true)
  view.setUint32(16, 0x4e4f534a, true)
  new Uint8Array(buffer, 20, paddedJsonLength).fill(0x20)
  new Uint8Array(buffer, 20, json.length).set(json)
  const binOffset = 20 + paddedJsonLength
  view.setUint32(binOffset, paddedBinLength, true)
  view.setUint32(binOffset + 4, 0x004e4942, true)
  new Uint8Array(buffer, binOffset + 8, binary.length).set(binary)
  return buffer
}

function expectOutwardTetra(
  triangles: Triangle[],
  expectedPoints: Point3[],
  expectedVolume: number,
) {
  expect(triangles).toHaveLength(4)
  const interior = centroid(expectedPoints)
  let signedVolume = 0
  for (const triangle of triangles) {
    const [a, b, c] = triangle.vertices
    const faceNormal = cross(subtract(b, a), subtract(c, a))
    expect(
      dot(faceNormal, subtract(centroid(triangle.vertices), interior)),
    ).toBeGreaterThan(0)
    expect(dot(faceNormal, triangle.normal)).toBeGreaterThan(0)
    signedVolume += dot(a, cross(b, c)) / 6
    for (const v of triangle.vertices) {
      expect(
        expectedPoints.some(
          (p) =>
            Math.abs(p.x - v.x) < 1e-4 &&
            Math.abs(p.y - v.y) < 1e-4 &&
            Math.abs(p.z - v.z) < 1e-4,
        ),
      ).toBe(true)
    }
  }
  expect(signedVolume).toBeCloseTo(expectedVolume, 4)
}

test("parseGLB extracts every node instance when multiple nodes share one mesh", () => {
  const glb = buildTetraGLB({
    scene: 0,
    scenes: [{ nodes: [0, 1, 2] }],
    nodes: [
      { mesh: 0, translation: [0, 0, 0] },
      { mesh: 0, translation: [10, 0, 0] },
      { mesh: 0, translation: [-10, 5, 0], scale: [-1, 1, 1] },
    ],
  })

  const mesh = parseGLB(glb, COORDINATE_TRANSFORMS.IDENTITY)
  expect(mesh.triangles).toHaveLength(12)

  // First instance at origin
  expectOutwardTetra(mesh.triangles.slice(0, 4), tetraPoints, 4)
  // Second instance translated +10 along X
  expectOutwardTetra(
    mesh.triangles.slice(4, 8),
    tetraPoints.map((p) => ({ x: p.x + 10, y: p.y, z: p.z })),
    4,
  )
  // Third instance reflected in X and translated (-10, 5, 0)
  expectOutwardTetra(
    mesh.triangles.slice(8, 12),
    tetraPoints.map((p) => ({ x: -p.x - 10, y: p.y + 5, z: p.z })),
    4,
  )
})

test("parseGLB preserves all instances when round-tripping an instanced GLB exported by convertSceneToGLTF", async () => {
  const unitTri: Triangle = {
    vertices: [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
    ],
    normal: { x: 0, y: 0, z: 1 },
  }
  const sharedMesh = {
    triangles: [unitTri],
    boundingBox: {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 1, y: 1, z: 0 },
    },
  }
  const scene: Scene3D = {
    boxes: [
      {
        center: { x: 2, y: 0, z: 0 },
        size: { x: 1, y: 1, z: 1 },
        mesh: sharedMesh,
      },
      {
        center: { x: 20, y: 0, z: 0 },
        size: { x: 1, y: 1, z: 1 },
        mesh: sharedMesh,
      },
      {
        center: { x: 40, y: 0, z: 0 },
        size: { x: 1, y: 1, z: 1 },
        mesh: sharedMesh,
      },
    ],
  }

  const glb = (await convertSceneToGLTF(scene, { binary: true })) as ArrayBuffer
  const reimported = parseGLB(glb, COORDINATE_TRANSFORMS.IDENTITY)

  // All 3 instanced boxes must survive round-trip instead of collapsing to 1
  expect(reimported.triangles).toHaveLength(3)
  const minXs = reimported.triangles
    .map((t) => Math.min(...t.vertices.map((v) => v.x)))
    .sort((a, b) => a - b)
  expect(minXs[0]).toBeCloseTo(-41, 4)
  expect(minXs[1]).toBeCloseTo(-21, 4)
  expect(minXs[2]).toBeCloseTo(-3, 4)
})

test("parseGLB extracts every hierarchical instance when parent nodes share child mesh nodes", () => {
  const glb = buildTetraGLB({
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { translation: [0, 0, 0], children: [2, 3] },
      { translation: [100, 0, 0], children: [2, 3] },
      { mesh: 0, translation: [0, 0, 0] },
      { mesh: 0, translation: [0, 10, 0] },
    ],
  })

  const mesh = parseGLB(glb, COORDINATE_TRANSFORMS.IDENTITY)
  expect(mesh.triangles).toHaveLength(16)
  expect(mesh.boundingBox.min.x).toBeCloseTo(0, 4)
  expect(mesh.boundingBox.max.x).toBeCloseTo(102, 4)
  expect(mesh.boundingBox.min.y).toBeCloseTo(0, 4)
  expect(mesh.boundingBox.max.y).toBeCloseTo(13, 4)
})

test("parseGLB ignores meshes referenced only by inactive scenes", () => {
  const glb = buildTetraGLB({
    meshCount: 2,
    scene: 1,
    scenes: [{ nodes: [0] }, { nodes: [1] }],
    nodes: [
      { mesh: 0, translation: [500, 0, 0] },
      { mesh: 1, translation: [10, 20, 30] },
    ],
  })

  const mesh = parseGLB(glb, COORDINATE_TRANSFORMS.IDENTITY)
  expectOutwardTetra(
    mesh.triangles,
    tetraPoints.map((p) => ({ x: p.x + 10, y: p.y + 20, z: p.z + 30 })),
    4,
  )
})

test("parseGLB supports minimal GLBs without scenes or nodes", () => {
  const noNodesGlb = buildTetraGLB({ meshCount: 1 })
  const noNodesMesh = parseGLB(noNodesGlb, COORDINATE_TRANSFORMS.IDENTITY)
  expectOutwardTetra(noNodesMesh.triangles, tetraPoints, 4)

  const noScenesGlb = buildTetraGLB({
    meshCount: 1,
    nodes: [
      { mesh: 0, translation: [0, 0, 0] },
      { mesh: 0, translation: [10, 0, 0] },
    ],
  })
  const noScenesMesh = parseGLB(noScenesGlb, COORDINATE_TRANSFORMS.IDENTITY)
  expect(noScenesMesh.triangles).toHaveLength(8)
})
