import { expect, test } from "bun:test"
import type { CadComponent } from "circuit-json"
import type { Triangle } from "../../lib/types"
import { getMeshWithBoardNormalTransform } from "../../lib/utils/cad-mesh-placement"
import {
  COORDINATE_TRANSFORMS,
  transformTriangles,
} from "../../lib/utils/coordinate-transform"
import { getDefaultModelTransform } from "../../lib/utils/get-default-model-transform"

test("getDefaultModelTransform returns IDENTITY for x+ board normal so +X rotates cleanly to +Y", () => {
  const cad: CadComponent = {
    type: "cad_component",
    cad_component_id: "cad_x_plus",
    pcb_component_id: "pcb_1",
    source_component_id: "src_1",
    position: { x: 0, y: 0, z: 0 },
    model_object_fit: "contain_within_bounds",
    anchor_alignment: "center",
    model_board_normal_direction: "x+",
  }

  for (const formatFlags of [
    {
      usingGlbCoordinates: false,
      usingObjFormat: true,
      usingStepFormat: false,
      hasFootprinterModel: false,
    },
    {
      usingGlbCoordinates: false,
      usingObjFormat: false,
      usingStepFormat: true,
      hasFootprinterModel: false,
    },
    {
      usingGlbCoordinates: false,
      usingObjFormat: false,
      usingStepFormat: false,
      hasFootprinterModel: true,
    },
    {
      usingGlbCoordinates: false,
      usingObjFormat: false,
      usingStepFormat: false,
      hasFootprinterModel: false,
    },
  ]) {
    expect(getDefaultModelTransform(cad, formatFlags)).toBe(
      COORDINATE_TRANSFORMS.IDENTITY,
    )
  }

  const transform = getDefaultModelTransform(cad, {
    usingGlbCoordinates: false,
    usingObjFormat: true,
    usingStepFormat: false,
    hasFootprinterModel: false,
  })
  if (!transform) {
    throw new Error("Expected identity coordinate transform")
  }

  const rawTriangles: Triangle[] = [
    {
      vertices: [
        { x: 1, y: 0, z: 0 },
        { x: 1, y: 2, z: 0 },
        { x: 1, y: 0, z: 5 },
      ],
      normal: { x: 1, y: 0, z: 0 },
    },
  ]
  const loadedTriangles = transformTriangles(rawTriangles, transform)
  const oriented = getMeshWithBoardNormalTransform(
    {
      triangles: loadedTriangles,
      boundingBox: { min: { x: 1, y: 0, z: 0 }, max: { x: 1, y: 2, z: 5 } },
    },
    "x+",
  )

  const firstTriangle = oriented.triangles[0]
  expect(firstTriangle?.normal.x).toBeCloseTo(0, 6)
  expect(firstTriangle?.normal.y).toBeCloseTo(1, 6)
  expect(firstTriangle?.normal.z).toBeCloseTo(0, 6)
  expect(oriented.boundingBox.max.z).toBeCloseTo(5, 6)
})
