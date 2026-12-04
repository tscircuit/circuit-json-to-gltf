import { expect, test } from "bun:test"
import { GLTFBuilder } from "../lib/gltf/gltf-builder"
import type { GLTF } from "../lib/gltf/gltf-types"
import type { Scene3D } from "../lib/types"

test("parses 3-digit and 4-digit shorthand hex and padded CSS colors without NaN in glTF materials", async () => {
  const scene: Scene3D = {
    boxes: [
      {
        center: { x: 0, y: 0, z: 0 },
        size: { x: 2, y: 2, z: 2 },
        color: "#f80",
        label: "Hex3",
      },
      {
        center: { x: 4, y: 0, z: 0 },
        size: { x: 2, y: 2, z: 2 },
        color: "#0f8c",
        label: "Hex4",
        isTranslucent: true,
        mesh: {
          triangles: [
            {
              vertices: [
                { x: 0, y: 0, z: 0 },
                { x: 1, y: 0, z: 0 },
                { x: 0, y: 1, z: 0 },
              ],
              normal: { x: 0, y: 0, z: 1 },
            },
          ],
          boundingBox: {
            min: { x: 0, y: 0, z: 0 },
            max: { x: 1, y: 1, z: 0 },
          },
        },
      },
      {
        center: { x: 8, y: 0, z: 0 },
        size: { x: 2, y: 2, z: 2 },
        color: "  RGB(255, 0, 128) ",
        label: "PaddedRgb",
      },
    ],
  }

  const builder = new GLTFBuilder()
  await builder.buildFromScene3D(scene)
  const gltf = builder.export(false) as GLTF
  const materials = gltf.materials ?? []

  // Skip default material at index 0
  const hex3Factor = materials[1]?.pbrMetallicRoughness?.baseColorFactor
  expect(hex3Factor).toBeDefined()
  for (const channel of hex3Factor!) {
    expect(Number.isFinite(channel)).toBe(true)
  }
  expect(hex3Factor![0]).toBeCloseTo(1, 5)
  expect(hex3Factor![1]).toBeCloseTo(0x88 / 255, 5)
  expect(hex3Factor![2]).toBeCloseTo(0, 5)
  expect(hex3Factor![3]).toBeCloseTo(0.5, 5)

  const hex4Factor = materials[2]?.pbrMetallicRoughness?.baseColorFactor
  expect(hex4Factor).toBeDefined()
  for (const channel of hex4Factor!) {
    expect(Number.isFinite(channel)).toBe(true)
  }
  expect(hex4Factor![0]).toBeCloseTo(0, 5)
  expect(hex4Factor![1]).toBeCloseTo(1, 5)
  expect(hex4Factor![2]).toBeCloseTo(0x88 / 255, 5)
  expect(hex4Factor![3]).toBeCloseTo(0xcc / 255, 5)

  const rgbFactor = materials[3]?.pbrMetallicRoughness?.baseColorFactor
  expect(rgbFactor).toBeDefined()
  expect(rgbFactor![0]).toBeCloseTo(1, 5)
  expect(rgbFactor![1]).toBeCloseTo(0, 5)
  expect(rgbFactor![2]).toBeCloseTo(128 / 255, 5)
})
