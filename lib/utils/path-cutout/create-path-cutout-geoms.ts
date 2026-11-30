import type { Geom3 } from "@jscad/modeling/src/geometries/types"
import type { Vec2 } from "@jscad/modeling/src/maths/types"
import { extrudeLinear } from "@jscad/modeling/src/operations/extrusions"
import { translate } from "@jscad/modeling/src/operations/transforms"
import { cylinder, polygon } from "@jscad/modeling/src/primitives"
import type { PcbCutoutPath } from "circuit-json"
import { signedArea } from "../geometry-loops"
import { cleanPathRoute } from "./clean-path-route"
import { createPathSegmentLoop } from "./create-path-segment-loop"
import { slicePathCutoutPolyline } from "./slice-path-cutout-polyline"

/** Builds extruded 3D JSCAD geometries for a PcbCutoutPath (used for panels and boundary/overlap boolean subtraction). */
export const createPathCutoutGeoms = ({
  cutout,
  boardCenter,
  thickness,
  segments,
}: {
  cutout: PcbCutoutPath
  boardCenter: { x: number; y: number }
  thickness: number
  segments: number
}): Geom3[] => {
  if (
    typeof cutout.slot_width !== "number" ||
    !Number.isFinite(cutout.slot_width) ||
    cutout.slot_width <= 0
  ) {
    return []
  }

  const route = cleanPathRoute({ route: cutout.route, boardCenter })
  if (route.length < 2) return []

  const halfWidth = cutout.slot_width / 2
  const cornerRadius =
    typeof cutout.slot_corner_radius === "number" &&
    Number.isFinite(cutout.slot_corner_radius) &&
    cutout.slot_corner_radius > 0
      ? cutout.slot_corner_radius
      : 0

  const dashes = slicePathCutoutPolyline({
    points: route,
    slotLength: cutout.slot_length,
    spaceBetweenSlots: cutout.space_between_slots,
  })

  const geoms: Geom3[] = []
  const extrudeHeight = thickness + 1

  for (const dash of dashes) {
    for (let i = 0; i < dash.length - 1; i++) {
      const segLoop = createPathSegmentLoop({
        from: dash[i]!,
        to: dash[i + 1]!,
        halfWidth,
        cornerRadius,
        segments,
      })
      if (!segLoop) continue

      const ccwLoop =
        signedArea(segLoop) < 0 ? segLoop.slice().reverse() : segLoop
      const points: Vec2[] = ccwLoop.map((p) => [p.x, p.y])
      const shape2d = polygon({ points })
      const extruded = extrudeLinear({ height: extrudeHeight }, shape2d)
      geoms.push(translate([0, 0, -extrudeHeight / 2], extruded))
    }

    for (let i = 1; i < dash.length - 1; i++) {
      const vertex = dash[i]!
      geoms.push(
        cylinder({
          center: [vertex.x, vertex.y, 0],
          height: extrudeHeight,
          radius: halfWidth,
          segments,
        }),
      )
    }
  }

  return geoms
}
