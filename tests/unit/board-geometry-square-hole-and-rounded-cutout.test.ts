import { expect, test } from "bun:test"
import type { PcbBoard, PcbCutout, PcbHole, PcbPanel } from "circuit-json"
import { createBoardMesh } from "../../lib/utils/pcb-board-geometry"
import { createPanelMesh } from "../../lib/utils/pcb-panel-geometry"

const triangleArea = (
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  c: { x: number; y: number; z: number },
): number => {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
  const ac = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }
  const cross = {
    x: ab.y * ac.z - ab.z * ac.y,
    y: ab.z * ac.x - ab.x * ac.z,
    z: ab.x * ac.y - ab.y * ac.x,
  }
  return 0.5 * Math.hypot(cross.x, cross.y, cross.z)
}

const getTopFaceArea = (mesh: ReturnType<typeof createBoardMesh>): number =>
  mesh.triangles
    .filter((triangle) => triangle.normal.y > 0.9)
    .reduce(
      (sum, triangle) =>
        sum +
        triangleArea(
          triangle.vertices[0]!,
          triangle.vertices[1]!,
          triangle.vertices[2]!,
        ),
      0,
    )

test("createBoardMesh and createPanelMesh subtract square non-plated holes as squares (issue #39)", () => {
  const board = {
    type: "pcb_board",
    pcb_board_id: "square_hole_board",
    center: { x: 0, y: 0 },
    width: 30,
    height: 20,
    thickness: 1.6,
    num_layers: 2,
    material: "fr4",
  } as PcbBoard

  const squareHole = {
    type: "pcb_hole",
    pcb_hole_id: "sq_hole_1",
    x: 0,
    y: 0,
    hole_shape: "square",
    hole_diameter: 4,
  } as unknown as PcbHole

  const expectedArea = 30 * 20 - 4 * 4 // 584 (a 4mm circle would leave ~587.43)

  const boardMesh = createBoardMesh(board, {
    thickness: 1.6,
    holes: [squareHole],
  })
  expect(getTopFaceArea(boardMesh)).toBeCloseTo(expectedArea, 2)

  const panelMesh = createPanelMesh(board as unknown as PcbPanel, {
    thickness: 1.6,
    holes: [squareHole],
  })
  expect(getTopFaceArea(panelMesh)).toBeCloseTo(expectedArea, 2)
})

test("createBoardMesh and createPanelMesh honor corner_radius on rectangular pcb_cutout (issue #39)", () => {
  const board = {
    type: "pcb_board",
    pcb_board_id: "rounded_cutout_board",
    center: { x: 0, y: 0 },
    width: 30,
    height: 20,
    thickness: 1.6,
    num_layers: 2,
    material: "fr4",
  } as PcbBoard

  const width = 10
  const height = 6
  const cornerRadius = 2
  const roundedCutout = {
    type: "pcb_cutout",
    pcb_cutout_id: "rounded_rect_cutout_1",
    shape: "rect",
    center: { x: 0, y: 0 },
    width,
    height,
    corner_radius: cornerRadius,
  } as unknown as PcbCutout

  // Rounded rect area = W*H - (4 - pi)*r^2 = 60 - 0.8584*4 = 56.5664
  // Sharp rect would remove 60 (leaving 540.0 instead of ~543.43)
  const expectedCutoutArea = width * height - (4 - Math.PI) * cornerRadius ** 2
  const expectedTopArea = 30 * 20 - expectedCutoutArea

  const boardMesh = createBoardMesh(board, {
    thickness: 1.6,
    cutouts: [roundedCutout],
  })
  expect(getTopFaceArea(boardMesh)).toBeCloseTo(expectedTopArea, 0)
  expect(getTopFaceArea(boardMesh)).toBeGreaterThan(
    30 * 20 - width * height + 2,
  )

  const panelMesh = createPanelMesh(board as unknown as PcbPanel, {
    thickness: 1.6,
    cutouts: [roundedCutout],
  })
  expect(getTopFaceArea(panelMesh)).toBeCloseTo(expectedTopArea, 0)
  expect(getTopFaceArea(panelMesh)).toBeGreaterThan(
    30 * 20 - width * height + 2,
  )
})
