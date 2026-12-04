import { expect, test } from "bun:test"
import { parseGLB } from "../../lib/loaders/glb"
import { COORDINATE_TRANSFORMS } from "../../lib/utils/coordinate-transform"

function makeGLB(
  gltf: Record<string, unknown>,
  binary: ArrayBuffer,
): ArrayBuffer {
  const json = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: "2.0" },
      buffers: [{ byteLength: binary.byteLength }],
      ...gltf,
    }),
  )
  const jsonLength = Math.ceil(json.length / 4) * 4
  const binaryLength = Math.ceil(binary.byteLength / 4) * 4
  const buffer = new ArrayBuffer(28 + jsonLength + binaryLength)
  const view = new DataView(buffer)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, buffer.byteLength, true)
  view.setUint32(12, jsonLength, true)
  view.setUint32(16, 0x4e4f534a, true)
  new Uint8Array(buffer, 20, jsonLength).fill(0x20)
  new Uint8Array(buffer, 20, json.length).set(json)
  view.setUint32(20 + jsonLength, binaryLength, true)
  view.setUint32(24 + jsonLength, 0x004e4942, true)
  new Uint8Array(buffer, 28 + jsonLength).set(new Uint8Array(binary))
  return buffer
}

function makeSingleTriangleBuffer(): ArrayBuffer {
  // Single right triangle in XY plane: (0,0,0), (1,0,0), (0,2,0)
  return new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0]).buffer
}

test("parseGLB emits every node instance referencing a shared mesh", () => {
  const binary = makeSingleTriangleBuffer()
  const glb = makeGLB(
    {
      scene: 0,
      scenes: [{ nodes: [0, 1, 2] }],
      nodes: [
        { mesh: 0, translation: [0, 0, 0] },
        { mesh: 0, translation: [10, 0, 0] },
        {
          translation: [0, 5, 0],
          children: [3],
        },
        { mesh: 0, translation: [2, 0, 0] },
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
      ],
    },
    binary,
  )

  const parsed = parseGLB(glb, COORDINATE_TRANSFORMS.IDENTITY)
  expect(parsed.triangles).toHaveLength(3)

  const firstVertices = parsed.triangles
    .map((t) => t.vertices[0]!)
    .sort((a, b) => a.x - b.x)
  expect(firstVertices[0]).toEqual({ x: 0, y: 0, z: 0 })
  expect(firstVertices[1]).toEqual({ x: 2, y: 5, z: 0 })
  expect(firstVertices[2]).toEqual({ x: 10, y: 0, z: 0 })
})

test("parseGLB only emits meshes referenced by the active scene", () => {
  const binary = new Float32Array([
    // Mesh 0 at x=[0..1]
    0, 0, 0, 1, 0, 0, 0, 1, 0,
    // Mesh 1 at x=[20..21]
    20, 0, 0, 21, 0, 0, 20, 1, 0,
  ]).buffer

  const glb = makeGLB(
    {
      scene: 1,
      scenes: [{ nodes: [0] }, { nodes: [1] }],
      nodes: [{ mesh: 0 }, { mesh: 1, translation: [0, 3, 0] }],
      meshes: [
        { primitives: [{ attributes: { POSITION: 0 } }] },
        { primitives: [{ attributes: { POSITION: 1 } }] },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 36 },
        { buffer: 0, byteOffset: 36, byteLength: 36 },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
        { bufferView: 1, componentType: 5126, count: 3, type: "VEC3" },
      ],
    },
    binary,
  )

  const parsed = parseGLB(glb, COORDINATE_TRANSFORMS.IDENTITY)
  expect(parsed.triangles).toHaveLength(1)
  expect(parsed.triangles[0]!.vertices[0]).toEqual({ x: 20, y: 3, z: 0 })
})

test("parseGLB falls back to all meshes when scenes/nodes are absent", () => {
  const binary = makeSingleTriangleBuffer()
  const glb = makeGLB(
    {
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
      ],
    },
    binary,
  )

  const parsed = parseGLB(glb, COORDINATE_TRANSFORMS.IDENTITY)
  expect(parsed.triangles).toHaveLength(1)
  expect(parsed.triangles[0]!.vertices[0]).toEqual({ x: 0, y: 0, z: 0 })
})
