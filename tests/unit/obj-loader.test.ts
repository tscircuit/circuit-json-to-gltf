import { expect, test } from "bun:test"
import { parseOBJ } from "../../lib/loaders/obj"

test("parseOBJ resolves negative (relative) vertex and normal indices", () => {
  const obj = `
    # First object with 1-based positive indices
    v 0 0 0
    v 1 0 0
    v 0 1 0
    vn 0 0 1
    f 1//1 2//1 3//1

    # Second object using negative relative indices (quad -> 2 triangles)
    v 10 0 0
    v 12 0 0
    v 12 2 0
    v 10 2 0
    vn 0 0 -1
    f -4//-1 -3//-1 -2//-1 -1//-1
  `

  const mesh = parseOBJ(obj)
  expect(mesh.triangles).toHaveLength(3)

  // First triangle (positive indices)
  expect(mesh.triangles[0]!.vertices).toEqual([
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
  ])
  expect(mesh.triangles[0]!.normal).toEqual({ x: 0, y: 0, z: 1 })

  // Second and third triangles (negative relative indices)
  expect(mesh.triangles[1]!.vertices).toEqual([
    { x: 10, y: 0, z: 0 },
    { x: 12, y: 0, z: 0 },
    { x: 12, y: 2, z: 0 },
  ])
  expect(mesh.triangles[1]!.normal).toEqual({ x: 0, y: 0, z: -1 })

  expect(mesh.triangles[2]!.vertices).toEqual([
    { x: 10, y: 0, z: 0 },
    { x: 12, y: 2, z: 0 },
    { x: 10, y: 2, z: 0 },
  ])
  expect(mesh.triangles[2]!.normal).toEqual({ x: 0, y: 0, z: -1 })
  expect(mesh.boundingBox).toEqual({
    min: { x: 0, y: 0, z: 0 },
    max: { x: 12, y: 2, z: 0 },
  })
})

test("parseOBJ ignores inline comments and skips out-of-range face indices", () => {
  const obj = `
    v 0 0 0 # origin
    v 2 0 0 # +x
    v 0 2 0 # +y
    vn 0 0 1 # up
    f 1//1 2//1 3//1 # valid face with inline comment
    f 1 2 99 # out-of-range positive index
    f -10 -2 -1 # out-of-range negative index
    f 0 1 2 # invalid 0 index
  `

  const mesh = parseOBJ(obj)
  expect(mesh.triangles).toHaveLength(1)
  expect(mesh.triangles[0]!.vertices).toEqual([
    { x: 0, y: 0, z: 0 },
    { x: 2, y: 0, z: 0 },
    { x: 0, y: 2, z: 0 },
  ])
  expect(mesh.triangles[0]!.normal).toEqual({ x: 0, y: 0, z: 1 })
})
