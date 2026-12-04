import { expect } from "bun:test"

/** Extract embedded PNG bytes directly from the standard GLB JSON/BIN chunks. */
export function embeddedPngs(glb: ArrayBuffer): Buffer[] {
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
