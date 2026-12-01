import { expect, test } from "bun:test"
import type { CadComponent, PcbComponent } from "circuit-json"
import {
  type CadComponentMesh,
  convertCircuitJsonTo3D,
  convertSceneToGLTF,
  loadCadComponentMesh,
} from "../../lib"
import { boundsOfPositions } from "../../lib/utils/bounding-box"
import { COORDINATE_TRANSFORMS } from "../../lib/utils/coordinate-transform"
import { makeAccessorCube } from "../fixtures/glb-accessor-cubes"

const baseCad: CadComponent = {
  type: "cad_component",
  cad_component_id: "cad_placed",
  source_component_id: "source_placed",
  position: { x: 10, y: 20, z: 30 },
  anchor_alignment: "center",
  model_origin_alignment: "unknown",
  model_object_fit: "contain_within_bounds",
  model_origin_position: { x: 4, y: 4, z: 8 },
  model_jscad: { type: "cuboid", size: [2, 4, 6], center: [3, 5, 7] },
}

function getSpans(mesh: CadComponentMesh): [number, number][] {
  const { min, max } = boundsOfPositions(mesh.positions)
  return [
    [min.x, max.x],
    [min.y, max.y],
    [min.z, max.z],
  ]
}

function expectSpansClose(
  actual: [number, number][],
  expected: [number, number][],
) {
  for (const [axis, span] of actual.entries()) {
    for (const [end, coordinate] of span.entries()) {
      expect(coordinate).toBeCloseTo(expected[axis]![end]!, 10)
    }
  }
}

test("top and bottom components fall back to pcb_component.rotation when cad.rotation is omitted", async () => {
  const topPcb: PcbComponent = {
    type: "pcb_component",
    pcb_component_id: "pcb_top_rot",
    source_component_id: baseCad.source_component_id,
    center: { x: 10, y: 20 },
    width: 2,
    height: 4,
    rotation: 90,
    layer: "top",
    obstructs_within_bounds: true,
  }
  const topFallbackMesh = await loadCadComponentMesh(
    { ...baseCad, pcb_component_id: topPcb.pcb_component_id },
    { pcbComponent: topPcb },
  )
  const topExplicitMesh = await loadCadComponentMesh({
    ...baseCad,
    rotation: { x: 0, y: 0, z: 90 },
  })
  expectSpansClose(getSpans(topFallbackMesh), getSpans(topExplicitMesh))

  const zeroTopScene = await convertCircuitJsonTo3D(
    [
      {
        type: "source_component",
        ftype: "simple_chip",
        source_component_id: baseCad.source_component_id,
        name: "U_ZERO",
      },
      { ...topPcb, pcb_component_id: "pcb_top_zero", rotation: 0 },
      { ...baseCad, pcb_component_id: "pcb_top_zero" },
    ],
    { renderBoardTextures: false },
  )
  expect(zeroTopScene.boxes[0]?.rotation).toBeUndefined()

  const bottomNonGlbPcb: PcbComponent = {
    ...topPcb,
    pcb_component_id: "pcb_bottom_jscad",
    layer: "bottom",
    rotation: 90,
  }
  const bottomJscadMesh = await loadCadComponentMesh(
    { ...baseCad, pcb_component_id: bottomNonGlbPcb.pcb_component_id },
    { pcbComponent: bottomNonGlbPcb },
  )
  const bottomExplicitJscadMesh = await loadCadComponentMesh({
    ...baseCad,
    layer: "bottom",
    rotation: { x: 180, y: 0, z: -90 },
  })
  expectSpansClose(getSpans(bottomJscadMesh), getSpans(bottomExplicitJscadMesh))

  const bottomGlbDataUrl = `data:model/gltf-binary;base64,${Buffer.from(makeAccessorCube("packed")).toString("base64")}`
  const bottomGlbMesh = await loadCadComponentMesh(
    {
      ...baseCad,
      pcb_component_id: bottomNonGlbPcb.pcb_component_id,
      model_jscad: undefined,
      model_glb_url: bottomGlbDataUrl,
    },
    {
      pcbComponent: bottomNonGlbPcb,
      coordinateTransform: COORDINATE_TRANSFORMS.IDENTITY,
    },
  )
  const bottomExplicitGlbMesh = await loadCadComponentMesh(
    {
      ...baseCad,
      layer: "bottom",
      rotation: { x: 0, y: 180, z: -90 },
      model_jscad: undefined,
      model_glb_url: bottomGlbDataUrl,
    },
    { coordinateTransform: COORDINATE_TRANSFORMS.IDENTITY },
  )
  expectSpansClose(getSpans(bottomGlbMesh), getSpans(bottomExplicitGlbMesh))
})

test("multi-material EasyEDA OBJ pins keep 32-bit indices and inherit pcb_component.rotation", async () => {
  const pinTriangleCount = 22_000
  const lines = [
    "newmtl body",
    "Kd 0.25 0.25 0.25",
    "d 0.0",
    "newmtl pins",
    "Kd 0.85 0.85 0.85",
    "d 0.0",
    "usemtl body",
    "v 0 0 0",
    "v 4 0 0",
    "v 0 1 0",
    "f 1 2 3",
    "usemtl pins",
  ]
  for (let i = 0; i < pinTriangleCount; i++) {
    const base = 4 + i * 3
    lines.push(
      "v 3 0 0",
      "v 5 0 0",
      "v 4 0.5 0",
      `f ${base} ${base + 1} ${base + 2}`,
    )
  }

  const pcb: PcbComponent = {
    type: "pcb_component",
    pcb_component_id: "pcb_ic",
    source_component_id: "src_ic",
    center: { x: 0, y: 0 },
    width: 4,
    height: 2,
    rotation: -90,
    layer: "top",
    obstructs_within_bounds: true,
  }
  const objUrl = `data:text/plain;base64,${Buffer.from(lines.join("\n")).toString("base64")}`

  const fallbackScene = await convertCircuitJsonTo3D(
    [
      {
        type: "source_component",
        ftype: "simple_chip",
        source_component_id: "src_ic",
        name: "U1",
      },
      pcb,
      {
        type: "cad_component",
        cad_component_id: "cad_ic",
        source_component_id: "src_ic",
        pcb_component_id: "pcb_ic",
        anchor_alignment: "center",
        model_object_fit: "contain_within_bounds",
        position: { x: 0, y: 0, z: 0 },
        model_obj_url: objUrl,
      },
    ],
    { renderBoardTextures: false },
  )

  expect(fallbackScene.boxes).toHaveLength(1)
  expect(fallbackScene.boxes[0]!.rotation?.y).toBeCloseTo(-Math.PI / 2, 10)

  const gltf = (await convertSceneToGLTF(fallbackScene, { binary: false })) as {
    meshes: Array<{ primitives: Array<{ indices: number }> }>
    accessors: Array<{ componentType: number; count: number }>
    materials: Array<{
      alphaMode?: string
      pbrMetallicRoughness?: { baseColorFactor?: number[] }
    }>
  }

  const primitives = gltf.meshes[0]!.primitives
  expect(primitives).toHaveLength(2)
  const pinAccessor = gltf.accessors[primitives[1]!.indices]!
  expect(pinAccessor.componentType).toBe(5125)
  expect(pinAccessor.count).toBe(pinTriangleCount * 3)

  const objMaterials = gltf.materials.filter((m) => m.alphaMode === "OPAQUE")
  expect(objMaterials.length).toBeGreaterThanOrEqual(2)
})
