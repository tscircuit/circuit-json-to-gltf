import { expect, test } from "bun:test"
import type { CircuitJson } from "circuit-json"
import { convertCircuitJsonToGltf } from "../../lib"
import { embeddedPngs } from "../fixtures/glb-images"

const compressed = await Bun.file(
  new URL(
    "../assets/nema17-fabrication-notes.circuit.json.gz",
    import.meta.url,
  ),
).bytes()
const original = JSON.parse(
  new TextDecoder().decode(Bun.gunzipSync(compressed)),
) as CircuitJson

// Keep the PCB intact while avoiding unrelated external component-model fetches.
const circuit = original.filter((element) => element.type !== "cad_component")
const notes = circuit.filter((element) =>
  element.type.startsWith("pcb_fabrication_note_"),
)
const withoutNotes = circuit.filter((element) => !notes.includes(element))

async function exportTextures(
  input: CircuitJson,
  showFabricationNotes?: boolean,
) {
  // Spread the proposed option so the reproduction compiles before API support.
  const overlayOptions = { showFabricationNotes }
  const glb = await convertCircuitJsonToGltf(input, {
    format: "glb",
    boardTextureResolution: 1024,
    ...overlayOptions,
  })
  expect(glb).toBeInstanceOf(ArrayBuffer)
  const images = embeddedPngs(glb as ArrayBuffer)
  expect(images).toHaveLength(2)
  return { top: images[0]!, bottom: images[1]! }
}

test("real NEMA17 board retains its original top-only fabrication artwork", () => {
  expect(
    original.filter((element) => element.type === "pcb_component"),
  ).toHaveLength(130)
  expect(notes).toHaveLength(47)
  expect(notes.every((note) => "layer" in note && note.layer === "top")).toBe(
    true,
  )
})

test("real NEMA17 physical GLB textures exclude fabrication notes on both faces", async () => {
  const expected = await exportTextures(withoutNotes)
  for (const showFabricationNotes of [undefined, false]) {
    expect(await exportTextures(circuit, showFabricationNotes)).toEqual(
      expected,
    )
  }
}, 20_000)

test.failing("real NEMA17 engineering GLB shows top fabrication notes without leaking onto bottom", async () => {
  const baseline = await exportTextures(withoutNotes, true)
  const actual = await exportTextures(circuit, true)
  expect(actual.top).not.toEqual(baseline.top)
  expect(actual.bottom).toEqual(baseline.bottom)
}, 20_000)

test("real NEMA17 embedded board texture snapshots", async () => {
  for (const mode of ["physical", "engineering"] as const) {
    const textures = await exportTextures(circuit, mode === "engineering")
    for (const layer of ["top", "bottom"] as const) {
      await expect(textures[layer]).toMatchPngSnapshot(
        import.meta.path,
        `nema17-fabrication-notes-${mode}-${layer}`,
        { maxDiffFraction: 0 },
      )
    }
  }
}, 20_000)
