import { describe, expect, test } from "bun:test"
import type { CircuitJson } from "circuit-json"
import { BufferBuilder } from "../../lib/gltf/buffer-builder"
import {
  extractPackageInfoFromNodeModulesPath,
  resolveModelUrl,
} from "../../lib/loaders/resolve-model-url"
import { getBestCameraPosition } from "../../lib/utils/camera-position"

describe("getBestCameraPosition", () => {
  const boardCircuit: CircuitJson = [
    {
      type: "pcb_board",
      pcb_board_id: "board_1",
      center: { x: 0, y: 0 },
      width: 100,
      height: 100,
      thickness: 1.6,
      num_layers: 2,
      material: "fr4",
    },
  ]

  test("computes proper framing distance for purely vertical camera directions [0, 1, 0] and [0, -1, 0]", () => {
    const topDown = getBestCameraPosition(boardCircuit, {
      direction: [0, 1, 0],
    })
    const bottomUp = getBestCameraPosition(boardCircuit, {
      direction: [0, -1, 0],
    })

    // Previously collapsed right/up to [0,1,0], yielding requiredDistance=0 -> clamped to 1
    expect(topDown.camPos[1]).toBeGreaterThan(50)
    expect(bottomUp.camPos[1]).toBeLessThan(-50)
    expect(topDown.camPos.every(Number.isFinite)).toBe(true)
    expect(bottomUp.camPos.every(Number.isFinite)).toBe(true)
  })

  test("falls back cleanly when focalLength, sensorHeight, or direction are non-finite", () => {
    const res = getBestCameraPosition(boardCircuit, {
      focalLength: Number.POSITIVE_INFINITY,
      sensorHeight: Number.POSITIVE_INFINITY,
      direction: [Number.NaN, 1, 0],
    })

    expect(Number.isFinite(res.fov)).toBe(true)
    expect(res.camPos.every(Number.isFinite)).toBe(true)
    expect(res.camPos[1]).toBeGreaterThan(50)
  })
})

describe("resolve-model-url", () => {
  test("extractPackageInfoFromNodeModulesPath handles Windows backslashes and rejects malformed @tsci names", () => {
    expect(
      extractPackageInfoFromNodeModulesPath(
        ".\\node_modules\\@tsci\\alice.resistor\\model.glb",
      ),
    ).toEqual({
      packageName: "@alice/resistor",
      filePath: "model.glb",
    })

    expect(
      extractPackageInfoFromNodeModulesPath("node_modules/@tsci/.pkg/a.glb"),
    ).toBeNull()
    expect(
      extractPackageInfoFromNodeModulesPath("node_modules/@tsci/alice./a.glb"),
    ).toBeNull()
  })

  test("resolveModelUrl percent-encodes spaces and hash/query characters in absolute file paths", async () => {
    const resolved = await resolveModelUrl("/tmp/my models/part#1?v=2.glb")
    expect(resolved).toBe("file:///tmp/my%20models/part%231%3Fv%3D2.glb")
    const parsed = new URL(resolved)
    expect(parsed.hash).toBe("")
    expect(parsed.search).toBe("")
    expect(decodeURIComponent(parsed.pathname)).toBe(
      "/tmp/my models/part#1?v=2.glb",
    )
  })
})

describe("BufferBuilder", () => {
  test("rejects non-positive, fractional, or non-finite alignment instead of corrupting offset to NaN", () => {
    const builder = new BufferBuilder(16)
    builder.addUint16(42)

    expect(() => builder.align(0)).toThrow(RangeError)
    expect(() => builder.align(-4)).toThrow(RangeError)
    expect(() => builder.align(Number.NaN)).toThrow(RangeError)
    expect(() => builder.align(2.5)).toThrow(RangeError)
    expect(builder.getCurrentOffset()).toBe(2)
  })
})
