import { expect, test } from "bun:test"
import type {
  CircuitJson,
  PcbBoard,
  PcbCutoutPath,
  PcbPanel,
} from "circuit-json"
import { convertCircuitJsonTo3D } from "../../lib/converters/circuit-to-3d"
import type { STLMesh } from "../../lib/types"
import { createBoardMesh } from "../../lib/utils/pcb-board-geometry"
import { createPanelMesh } from "../../lib/utils/pcb-panel-geometry"

const computeTopSurfaceArea = (mesh: STLMesh): number => {
  return mesh.triangles
    .filter((triangle) => triangle.normal.y > 0.9)
    .reduce((sum, triangle) => {
      const [a, b, c] = triangle.vertices
      const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
      const ac = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }
      const cross = {
        x: ab.y * ac.z - ab.z * ac.y,
        y: ab.z * ac.x - ab.x * ac.z,
        z: ab.x * ac.y - ab.y * ac.x,
      }
      return sum + 0.5 * Math.hypot(cross.x, cross.y, cross.z)
    }, 0)
}

const BOARD: PcbBoard = {
  type: "pcb_board",
  pcb_board_id: "board_1",
  center: { x: 0, y: 0 },
  width: 40,
  height: 30,
  thickness: 1.6,
  num_layers: 2,
  material: "fr4",
}

test("createBoardMesh subtracts straight continuous path cutout", () => {
  const board = BOARD
  const cutout: PcbCutoutPath = {
    type: "pcb_cutout",
    pcb_cutout_id: "cutout_straight",
    shape: "path",
    route: [
      { x: -10, y: 0 },
      { x: 10, y: 0 },
    ],
    slot_width: 2,
  }

  const mesh = createBoardMesh(board, {
    thickness: 1.6,
    cutouts: [cutout],
  })

  const expectedArea = 40 * 30 - 20 * 2
  expect(computeTopSurfaceArea(mesh)).toBeCloseTo(expectedArea, 1)
})

test("createBoardMesh subtracts rounded-corner path cutout", () => {
  const board = BOARD
  const radius = 1
  const cutout: PcbCutoutPath = {
    type: "pcb_cutout",
    pcb_cutout_id: "cutout_rounded",
    shape: "path",
    route: [
      { x: -10, y: 0 },
      { x: 10, y: 0 },
    ],
    slot_width: 4,
    slot_corner_radius: radius,
  }

  const mesh = createBoardMesh(board, {
    thickness: 1.6,
    cutouts: [cutout],
    drillQuality: "high",
  })

  const slotArea = 20 * 4 - (4 - Math.PI) * radius * radius
  const expectedArea = 40 * 30 - slotArea
  expect(computeTopSurfaceArea(mesh)).toBeCloseTo(expectedArea, 1)
})

test("createBoardMesh subtracts dashed path cutout (slot_length + space_between_slots)", () => {
  const board = BOARD
  // Total length = 20, slot_length = 4, space_between_slots = 2 -> stride = 6
  // Dashes: [0,4] (len 4), [6,10] (len 4), [12,16] (len 4), [18,20] (len 2) => total slot len = 14
  const cutout: PcbCutoutPath = {
    type: "pcb_cutout",
    pcb_cutout_id: "cutout_dashed",
    shape: "path",
    route: [
      { x: -10, y: 0 },
      { x: 10, y: 0 },
    ],
    slot_width: 2,
    slot_length: 4,
    space_between_slots: 2,
  }

  const mesh = createBoardMesh(board, {
    thickness: 1.6,
    cutouts: [cutout],
  })

  const expectedArea = 40 * 30 - 14 * 2
  expect(computeTopSurfaceArea(mesh)).toBeCloseTo(expectedArea, 1)
})

test("createBoardMesh subtracts bent multi-segment L-shaped path cutout", () => {
  const board = BOARD
  // L-shape: (-10, 0) -> (0, 0) -> (0, 10), slot_width = 2 (halfWidth = 1)
  // Two 10x2 rectangles overlap by a 1x1 inner corner square, plus 1/4 disk of radius 1 on outer corner:
  // Area = 2*(10*2) - 1*1 + (PI/4)*1^2 - wait: segments end at (0,0), so each segment extends 0 past (0,0):
  // Seg 1 covers x in [-10, 0], y in [-1, 1] (area 20)
  // Seg 2 covers x in [-1, 1], y in [0, 10] (area 20)
  // Overlap between Seg 1 and Seg 2 is x in [-1, 0], y in [0, 1] (area 1)
  // Join circle of radius 1 centered at (0,0) adds the missing quadrant x in [0, 1], y in [-1, 0] (area PI/4)
  // Total cutout area = 20 + 20 - 1 + PI/4 = 39 + PI/4 ~= 39.7854
  const cutout: PcbCutoutPath = {
    type: "pcb_cutout",
    pcb_cutout_id: "cutout_bent",
    shape: "path",
    route: [
      { x: -10, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 10 },
    ],
    slot_width: 2,
  }

  const mesh = createBoardMesh(board, {
    thickness: 1.6,
    cutouts: [cutout],
    drillQuality: "high",
  })

  const expectedArea = 40 * 30 - (39 + Math.PI / 4)
  expect(computeTopSurfaceArea(mesh)).toBeCloseTo(expectedArea, 1)
})

test("createBoardMesh subtracts boundary-crossing path cutout", () => {
  const board = BOARD
  // Board X spans [-20, 20]; route spans [10, 25] -> inside board is [10, 20] (length 10, width 2 => area 20)
  const cutout: PcbCutoutPath = {
    type: "pcb_cutout",
    pcb_cutout_id: "cutout_edge",
    shape: "path",
    route: [
      { x: 10, y: 0 },
      { x: 25, y: 0 },
    ],
    slot_width: 2,
  }

  const mesh = createBoardMesh(board, {
    thickness: 1.6,
    cutouts: [cutout],
  })

  const expectedArea = 40 * 30 - 10 * 2
  expect(computeTopSurfaceArea(mesh)).toBeCloseTo(expectedArea, 1)
})

test("createPanelMesh subtracts path cutouts", () => {
  const panel: PcbPanel = {
    type: "pcb_panel",
    pcb_panel_id: "panel_1",
    center: { x: 0, y: 0 },
    width: 60,
    height: 40,
    thickness: 1.6,
    covered_with_solder_mask: true,
  }
  const cutout: PcbCutoutPath = {
    type: "pcb_cutout",
    pcb_cutout_id: "panel_path_cutout",
    shape: "path",
    route: [
      { x: -15, y: 0 },
      { x: 15, y: 0 },
    ],
    slot_width: 2,
  }

  const mesh = createPanelMesh(panel, {
    thickness: 1.6,
    cutouts: [cutout],
  })

  const expectedArea = 60 * 40 - 30 * 2
  expect(computeTopSurfaceArea(mesh)).toBeCloseTo(expectedArea, 1)
})

test("convertCircuitJsonTo3D applies path pcb_cutout to board mesh", async () => {
  const circuitJson: CircuitJson = [
    BOARD,
    {
      type: "pcb_cutout",
      pcb_cutout_id: "cutout_e2e",
      pcb_board_id: "board_1",
      shape: "path",
      route: [
        { x: -8, y: 0 },
        { x: 8, y: 0 },
      ],
      slot_width: 2,
    },
  ]

  const scene = await convertCircuitJsonTo3D(circuitJson, {
    renderBoardTextures: false,
  })

  const boardBox = scene.boxes.find((box) => box.mesh)
  expect(boardBox?.mesh).toBeDefined()
  expect(computeTopSurfaceArea(boardBox!.mesh!)).toBeCloseTo(
    40 * 30 - 16 * 2,
    1,
  )
})

test("degenerate path cutouts are safely ignored", () => {
  const board = BOARD
  const invalidCutouts: PcbCutoutPath[] = [
    {
      type: "pcb_cutout",
      pcb_cutout_id: "zero_width",
      shape: "path",
      route: [
        { x: -5, y: 0 },
        { x: 5, y: 0 },
      ],
      slot_width: 0,
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "single_point",
      shape: "path",
      route: [{ x: 0, y: 0 }],
      slot_width: 2,
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "duplicate_points",
      shape: "path",
      route: [
        { x: 3, y: 3 },
        { x: 3, y: 3 },
      ],
      slot_width: 2,
    },
    {
      type: "pcb_cutout",
      pcb_cutout_id: "nan_point",
      shape: "path",
      route: [
        { x: Number.NaN, y: 0 },
        { x: 5, y: 0 },
      ],
      slot_width: 2,
    },
  ]

  const mesh = createBoardMesh(board, {
    thickness: 1.6,
    cutouts: invalidCutouts,
  })

  expect(computeTopSurfaceArea(mesh)).toBeCloseTo(40 * 30, 1)
})
