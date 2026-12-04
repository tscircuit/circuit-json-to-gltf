import { expect, test } from "bun:test"
import type { CircuitJson } from "circuit-json"
import {
  convertCircuitJsonToGltf,
  renderBoardLayer,
  renderBoardTextures,
} from "../../lib"

const board: CircuitJson = [
  {
    type: "pcb_board",
    pcb_board_id: "board",
    center: { x: 0, y: 0 },
    width: 20,
    height: 20,
    thickness: 1.6,
    num_layers: 2,
    material: "fr4",
  },
]

const silkscreen: CircuitJson = ["top", "bottom"].map((layer) => ({
  type: "pcb_silkscreen_path",
  pcb_silkscreen_path_id: `silkscreen_${layer}`,
  layer,
  route: [
    { x: -4, y: -4 },
    { x: 4, y: -4 },
  ],
  stroke_width: 0.5,
})) as CircuitJson

const fabricationNotes: CircuitJson = ["top", "bottom"].flatMap((layer) => [
  {
    type: "pcb_fabrication_note_text",
    pcb_fabrication_note_text_id: `text_${layer}`,
    layer,
    text: layer.toUpperCase(),
    color: layer === "top" ? "#ff00ff" : "#00ffff",
    font: "tscircuit2024",
    font_size: 2,
    anchor_position: { x: 0, y: 0 },
    anchor_alignment: "center",
  },
  {
    type: "pcb_fabrication_note_path",
    pcb_fabrication_note_path_id: `path_${layer}`,
    layer,
    route: [
      { x: -5, y: 3 },
      { x: 5, y: 3 },
    ],
    stroke_width: 0.5,
    color: layer === "top" ? "#ff00ff" : "#00ffff",
  },
  {
    type: "pcb_fabrication_note_rect",
    pcb_fabrication_note_rect_id: `rect_${layer}`,
    layer,
    center: { x: 0, y: 0 },
    width: 12,
    height: 12,
    stroke_width: 0.5,
    color: layer === "top" ? "#ff00ff" : "#00ffff",
  },
  {
    type: "pcb_fabrication_note_dimension",
    pcb_fabrication_note_dimension_id: `dimension_${layer}`,
    layer,
    from: { x: -5, y: 6 },
    to: { x: 5, y: 6 },
    font_size: 1,
    arrow_size: 0.5,
    color: layer === "top" ? "#ff00ff" : "#00ffff",
  },
]) as CircuitJson

test("board textures omit fabrication notes on both sides and retain silkscreen", async () => {
  const options = { resolution: 128 }
  const bare = await renderBoardTextures(board, options)
  const expected = await renderBoardTextures([...board, ...silkscreen], options)
  expect(expected.top).not.toBe(bare.top)
  expect(expected.bottom).not.toBe(bare.bottom)

  for (const note of fabricationNotes) {
    const actual = await renderBoardTextures(
      [...board, ...silkscreen, note],
      options,
    )
    expect(actual.top).toBe(expected.top)
    expect(actual.bottom).toBe(expected.bottom)
  }
})

test("showPcbNotes does not enable fabrication overlays", async () => {
  const options = { resolution: 128, showPcbNotes: true }
  const expected = await renderBoardTextures([...board, ...silkscreen], options)
  for (const showFabricationNotes of [undefined, false]) {
    const actual = await renderBoardTextures(
      [...board, ...silkscreen, ...fabricationNotes],
      { ...options, showFabricationNotes },
    )
    expect(actual).toEqual(expected)
  }
})

test("GLB export is unchanged by fabrication notes", async () => {
  const options = { format: "glb" as const, boardTextureResolution: 128 }
  const expected = await convertCircuitJsonToGltf(
    [...board, ...silkscreen],
    options,
  )
  const actual = await convertCircuitJsonToGltf(
    [...board, ...silkscreen, ...fabricationNotes],
    options,
  )
  expect(actual).toBeInstanceOf(ArrayBuffer)
  expect(new Uint8Array(actual as ArrayBuffer)).toEqual(
    new Uint8Array(expected as ArrayBuffer),
  )
})

const engineeringOverlayOptions = { showFabricationNotes: true }

for (const note of fabricationNotes) {
  if (!("layer" in note)) continue
  const layer = note.layer as "top" | "bottom"
  const oppositeLayer = layer === "top" ? "bottom" : "top"

  test(`${note.type} on ${layer} can be enabled without appearing on ${oppositeLayer}`, async () => {
    const options = { resolution: 128, ...engineeringOverlayOptions }
    const circuit = [...board, ...silkscreen, note]
    const expected = await renderBoardTextures(
      [...board, ...silkscreen],
      options,
    )
    const actual = await renderBoardTextures(circuit, options)

    expect(actual[layer]).not.toBe(expected[layer])
    expect(actual[oppositeLayer]).toBe(expected[oppositeLayer])
    expect(await renderBoardLayer(circuit, { ...options, layer })).toBe(
      actual[layer],
    )
  })
}

test("GLB export forwards the explicit fabrication overlay opt-in", async () => {
  const circuit = [...board, ...silkscreen, ...fabricationNotes]
  const options = { format: "glb" as const, boardTextureResolution: 128 }
  const physical = await convertCircuitJsonToGltf(circuit, options)
  const engineering = await convertCircuitJsonToGltf(circuit, {
    ...options,
    ...engineeringOverlayOptions,
  })

  expect(new Uint8Array(engineering as ArrayBuffer)).not.toEqual(
    new Uint8Array(physical as ArrayBuffer),
  )
})

function embeddedPngs(glb: ArrayBuffer): Buffer[] {
  const view = new DataView(glb)
  expect(view.getUint32(0, true)).toBe(0x46546c67)
  const jsonLength = view.getUint32(12, true)
  const gltf = JSON.parse(
    new TextDecoder().decode(new Uint8Array(glb, 20, jsonLength)),
  ) as {
    images: { mimeType: string; bufferView: number }[]
    bufferViews: { byteOffset?: number; byteLength: number }[]
  }
  const binaryOffset = 20 + jsonLength + 8
  return gltf.images.map((image) => {
    expect(image.mimeType).toBe("image/png")
    const bufferView = gltf.bufferViews[image.bufferView]!
    return Buffer.from(
      glb,
      binaryOffset + (bufferView.byteOffset ?? 0),
      bufferView.byteLength,
    )
  })
}

test("fabrication overlay texture snapshots for both board faces", async () => {
  const circuit = [...board, ...silkscreen, ...fabricationNotes]
  for (const mode of ["physical", "engineering"] as const) {
    const glb = await convertCircuitJsonToGltf(circuit, {
      format: "glb",
      boardTextureResolution: 384,
      ...(mode === "engineering" ? engineeringOverlayOptions : {}),
    })
    // Inspect the embedded textures before any viewer or material transforms.
    const [top, bottom, ...extraImages] = embeddedPngs(glb as ArrayBuffer)
    expect(top).toBeDefined()
    expect(bottom).toBeDefined()
    expect(extraImages).toHaveLength(0)
    for (const [layer, png] of [
      ["top", top!],
      ["bottom", bottom!],
    ] as const) {
      await expect(png).toMatchPngSnapshot(
        import.meta.path,
        `fabrication-notes-${mode}-${layer}`,
        { maxDiffFraction: 0 },
      )
    }
  }
})
