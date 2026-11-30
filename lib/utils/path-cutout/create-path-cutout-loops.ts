import type { PcbCutoutPath } from "circuit-json"
import { createCircleLoop, type Vec2Point } from "../geometry-loops"
import { cleanPathRoute } from "./clean-path-route"
import { createPathSegmentLoop } from "./create-path-segment-loop"
import { slicePathCutoutPolyline } from "./slice-path-cutout-polyline"

/** Builds 2D board-local loops for a PcbCutoutPath (supports continuous, dashed, rounded, and multi-segment paths). */
export const createPathCutoutLoops = ({
  cutout,
  boardCenter,
  segments,
}: {
  cutout: PcbCutoutPath
  boardCenter: { x: number; y: number }
  segments: number
}): Vec2Point[][] => {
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

  const loops: Vec2Point[][] = []
  for (const dash of dashes) {
    for (let i = 0; i < dash.length - 1; i++) {
      const segLoop = createPathSegmentLoop({
        from: dash[i]!,
        to: dash[i + 1]!,
        halfWidth,
        cornerRadius,
        segments,
      })
      if (segLoop) {
        loops.push(segLoop)
      }
    }

    for (let i = 1; i < dash.length - 1; i++) {
      loops.push(
        createCircleLoop({
          center: dash[i]!,
          radius: halfWidth,
          segments,
        }),
      )
    }
  }

  return loops
}
