import { expect, test } from "bun:test"
import type { PcbBoard, PcbPanel, PcbPlatedHole } from "circuit-json"
import { createBoardMesh } from "../../lib/utils/pcb-board-geometry"
import { createPanelMesh } from "../../lib/utils/pcb-panel-geometry"

// Circuit JSON (+X right, +Y up, +Z up) maps to board-local Scene3D (+X right, +Y up, +Z = +Y_circuit).
test("subtracts rotated_pill_hole_with_rect_pad slots with hole_ccw_rotation on boards and panels", () => {
  const board: PcbBoard = {
    type: "pcb_board",
    pcb_board_id: "board_rot_pill",
    center: { x: 0, y: 0 },
    width: 20,
    height: 10,
    thickness: 1.6,
    num_layers: 2,
    material: "fr4",
  }
  const panel: PcbPanel = {
    type: "pcb_panel",
    pcb_panel_id: "panel_rot_pill",
    center: { x: 0, y: 0 },
    width: 20,
    height: 10,
    thickness: 1.6,
    covered_with_solder_mask: true,
  }
  const platedHole: PcbPlatedHole = {
    type: "pcb_plated_hole",
    pcb_plated_hole_id: "ph_rot_pill",
    shape: "rotated_pill_hole_with_rect_pad",
    hole_shape: "rotated_pill",
    pad_shape: "rect",
    hole_width: 4,
    hole_height: 1,
    hole_ccw_rotation: 45,
    rect_pad_width: 5,
    rect_pad_height: 2,
    rect_ccw_rotation: 0,
    hole_offset_x: 2,
    hole_offset_y: 1,
    x: 0,
    y: 0,
    layers: ["top", "bottom"],
  }

  const expectedSlotArea = (4 - 1) * 1 + Math.PI * 0.5 ** 2
  for (const mesh of [
    createBoardMesh(board, {
      thickness: 1.6,
      platedHoles: [platedHole],
      drillQuality: "high",
    }),
    createPanelMesh(panel, {
      thickness: 1.6,
      platedHoles: [platedHole],
      drillQuality: "high",
    }),
  ]) {
    const topArea = mesh.triangles
      .filter((triangle) => triangle.normal.y > 0.9)
      .reduce((sum, triangle) => {
        const [a, b, c] = triangle.vertices
        const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
        const ac = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }
        const crossX = ab.y * ac.z - ab.z * ac.y
        const crossY = ab.z * ac.x - ab.x * ac.z
        const crossZ = ab.x * ac.y - ab.y * ac.x
        return sum + 0.5 * Math.hypot(crossX, crossY, crossZ)
      }, 0)
    expect(topArea).toBeCloseTo(20 * 10 - expectedSlotArea, 1)

    const wallVertices = mesh.triangles
      .filter(
        (triangle) =>
          Math.abs(triangle.normal.y) < 0.1 &&
          triangle.vertices.every((vertex) => Math.abs(vertex.x) < 9),
      )
      .flatMap((triangle) => triangle.vertices)
    expect(
      wallVertices.some((vertex) => vertex.x - 2 > 1 && vertex.z - 1 > 1),
    ).toBe(true)
    expect(
      wallVertices.some((vertex) => vertex.x - 2 < -1 && vertex.z - 1 < -1),
    ).toBe(true)
    expect(
      wallVertices.some((vertex) => vertex.x - 2 > 1 && vertex.z - 1 < -1),
    ).toBe(false)
  }
})
