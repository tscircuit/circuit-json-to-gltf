import type { Point3 } from "../types"

function convertRotationFromCadRotation(rot: Point3): Point3 {
  return {
    x: (rot.x * Math.PI) / 180,
    y: (rot.y * Math.PI) / 180,
    z: (rot.z * Math.PI) / 180,
  }
}

/**
 * Resolve scene Euler rotation (radians, +Y-up) for a CAD component, falling back to
 * PCB placement rotation and bottom-layer flip conventions when cad.rotation is omitted.
 */
export function getCadComponentSceneRotation(options: {
  cadRotation?: Point3
  pcbRotation?: number
  isBottomLayer: boolean
  usesGlbBottomFlip: boolean
}): Point3 | undefined {
  const { cadRotation, pcbRotation, isBottomLayer, usesGlbBottomFlip } = options

  if (cadRotation) {
    // Circuit JSON uses +Z up while scene meshes use +Y up after conversion.
    return convertRotationFromCadRotation({
      x: cadRotation.x,
      y: cadRotation.z,
      z: cadRotation.y,
    })
  }

  const pcbRotationZ =
    typeof pcbRotation === "number" &&
    Number.isFinite(pcbRotation) &&
    pcbRotation !== 0
      ? pcbRotation
      : 0

  if (isBottomLayer) {
    // Bottom flips invert the horizontal plane orientation, negating Z-axis PCB rotation.
    const boardRotationZ = pcbRotationZ === 0 ? 0 : -pcbRotationZ
    return convertRotationFromCadRotation({
      x: usesGlbBottomFlip ? 0 : 180,
      y: boardRotationZ,
      z: usesGlbBottomFlip ? 180 : 0,
    })
  }

  if (pcbRotationZ !== 0) {
    return convertRotationFromCadRotation({
      x: 0,
      y: pcbRotationZ,
      z: 0,
    })
  }

  return undefined
}
