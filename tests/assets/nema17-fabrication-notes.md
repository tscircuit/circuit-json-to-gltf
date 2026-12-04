This is the full real NEMA17/RP2040 motor-controller Circuit JSON fixture from
[circuit-json-to-altium at bcad32f](https://github.com/tscircuit/circuit-json-to-altium/blob/bcad32fdd777ea44cb377a7d2514c7791dc5e039/tests/assets/nema17.circuit.json),
compressed without changing the decompressed bytes.

Decompressed SHA-256:
`7574739983e6e03f737334dbcef8157516fdd2a153d09b9a86ba5cab7f494188`

The 42.3 × 42.32 mm four-layer PCB has 130 components, 285 routed traces,
273 vias, 28 copper pours, and 47 existing fabrication annotations (36 paths
and 11 text records). All fabrication notes are on the top face, including
diode/polarity artwork and “MARKED INTERNALLY CONNECTED” text. No annotations
were added, recolored, moved, or assigned to another layer for this test.

The texture test removes only `cad_component` records when exporting, so it
does not fetch external 3D models. Every PCB record remains intact. The
annotation-free comparison removes only `pcb_fabrication_note_*` records.
Snapshots inspect the top and bottom PNGs embedded in the resulting GLB,
before any viewer, camera, or material transforms.
