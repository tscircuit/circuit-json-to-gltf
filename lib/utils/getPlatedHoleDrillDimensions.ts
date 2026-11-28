import type { PcbPlatedHole } from "circuit-json"

export type PlatedHoleDrillDimensions =
  | {
      kind: "oval"
      width: number
      height: number
      rotationRad: number
    }
  | {
      kind: "pill"
      width: number
      height: number
      rotationRad: number
    }
  | {
      kind: "circle"
      diameter: number
    }

export const getPlatedHoleDrillDimensions = (
  plated: PcbPlatedHole,
): PlatedHoleDrillDimensions | null => {
  if (
    plated.shape === "circle" ||
    plated.shape === "circular_hole_with_rect_pad"
  ) {
    return plated.hole_diameter
      ? { kind: "circle", diameter: plated.hole_diameter }
      : null
  }
  const holeShape = "hole_shape" in plated ? plated.hole_shape : null
  const fallbackDiameter =
    "hole_diameter" in plated && typeof plated.hole_diameter === "number"
      ? plated.hole_diameter
      : "outer_diameter" in plated && typeof plated.outer_diameter === "number"
        ? plated.outer_diameter
        : 0
  const holeWidth =
    "hole_width" in plated && typeof plated.hole_width === "number"
      ? plated.hole_width
      : "outer_width" in plated && typeof plated.outer_width === "number"
        ? plated.outer_width
        : fallbackDiameter
  const holeHeight =
    "hole_height" in plated && typeof plated.hole_height === "number"
      ? plated.hole_height
      : "outer_height" in plated && typeof plated.outer_height === "number"
        ? plated.outer_height
        : fallbackDiameter
  const ccwDegrees =
    "hole_ccw_rotation" in plated &&
    typeof plated.hole_ccw_rotation === "number"
      ? plated.hole_ccw_rotation
      : "ccw_rotation" in plated && typeof plated.ccw_rotation === "number"
        ? plated.ccw_rotation
        : 0
  const rotationRad = -(ccwDegrees * Math.PI) / 180

  if (plated.shape === "oval" || holeShape === "oval") {
    if (!holeWidth || !holeHeight) return null
    return { kind: "oval", width: holeWidth, height: holeHeight, rotationRad }
  }

  if (
    plated.shape === "pill" ||
    plated.shape === "pill_hole_with_rect_pad" ||
    plated.shape === "rotated_pill_hole_with_rect_pad" ||
    holeShape === "pill" ||
    holeShape === "rotated_pill"
  ) {
    const pillWidth =
      "hole_width" in plated && typeof plated.hole_width === "number"
        ? plated.hole_width
        : "outer_diameter" in plated &&
            typeof plated.outer_diameter === "number"
          ? plated.outer_diameter
          : 0
    const pillHeight =
      "hole_height" in plated && typeof plated.hole_height === "number"
        ? plated.hole_height
        : "hole_diameter" in plated && typeof plated.hole_diameter === "number"
          ? plated.hole_diameter
          : 0
    if (!pillWidth || !pillHeight) return null
    return { kind: "pill", width: pillWidth, height: pillHeight, rotationRad }
  }

  if (!fallbackDiameter) return null
  return { kind: "circle", diameter: fallbackDiameter }
}
