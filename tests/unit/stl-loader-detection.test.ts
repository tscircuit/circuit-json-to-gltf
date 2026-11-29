import { expect, test } from "bun:test"
import { loadSTL } from "../../lib/loaders/stl"
import { COORDINATE_TRANSFORMS } from "../../lib/utils/coordinate-transform"

test("loadSTL parses binary STL files whose 80-byte header starts with solid", async () => {
  const binaryBuffer = new ArrayBuffer(84 + 50)
  new TextEncoder().encodeInto(
    "solid CAD Binary Export",
    new Uint8Array(binaryBuffer, 0, 80),
  )
  const view = new DataView(binaryBuffer)
  view.setUint32(80, 1, true)
  view.setFloat32(84 + 8, 1, true)
  view.setFloat32(84 + 24, 2, true)
  view.setFloat32(84 + 40, 3, true)

  const stlUrl = `data:model/stl;base64,${Buffer.from(binaryBuffer).toString("base64")}`
  const mesh = await loadSTL({
    url: stlUrl,
    transform: COORDINATE_TRANSFORMS.IDENTITY,
  })

  expect(mesh.triangles).toHaveLength(1)
  expect(mesh.boundingBox).toEqual({
    min: { x: 0, y: 0, z: 0 },
    max: { x: 2, y: 3, z: 0 },
  })
})

test("loadSTL parses BOM-prefixed and uppercase ASCII STL files without RangeError", async () => {
  const asciiStl = [
    "\uFEFF  ",
    "SOLID BRACKET",
    "  FACET NORMAL 0 0 1",
    "    OUTER LOOP",
    "      VERTEX 0 0 0",
    "      VERTEX 4 0 0",
    "      VERTEX 0 5 0",
    "    ENDLOOP",
    "  ENDFACET",
    "ENDSOLID BRACKET",
  ].join("\n")

  const stlUrl = `data:model/stl;base64,${Buffer.from(asciiStl).toString("base64")}`
  const mesh = await loadSTL({
    url: stlUrl,
    transform: COORDINATE_TRANSFORMS.IDENTITY,
  })

  expect(mesh.triangles).toHaveLength(1)
  expect(mesh.boundingBox).toEqual({
    min: { x: 0, y: 0, z: 0 },
    max: { x: 4, y: 5, z: 0 },
  })
})
