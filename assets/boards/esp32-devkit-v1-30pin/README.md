# ESP32 Dev Kit Clone 30-pin reference model

The web model now comes from the supplied KiCad design, rather than the earlier generated approximation. The chosen source is the open ESP32 Dev Kit Clone project by Brij Modi. Its board is 2-layer and measures about 47.06 × 29.23 mm. It is a specific educational reference design; “ESP32 DevKit V1” clones sold by different vendors may not match its layout, components, or pin order.

## Source files

- `upstream/ESP32 Dev Kit.kicad_pcb` and `.kicad_sch` are the supplied upstream board and schematic.
- `upstream/Connectors.kicad_sch` is the schematic sheet for connectors.
- `esp32-devkit-v1-30pin.kicad_pcb` is the normalized working copy used for exports. The PCB layout, nets, routing, component values, and board outline are preserved from upstream.
- `prepare_reference_board.py` replaces the author's machine-specific CP2102 STEP path with KiCad's standard 5 × 5 mm QFN-28 package model. This generic shell shows the correct package form and size but not the CP2102 top marking.
- The stock KiCad QFN model uses the board coordinate convention. The source CP2102 footprint carried a legacy X=-90° transform for its vendor model; `prepare_reference_board.py` now clears that rotation, offset, and scale when substituting the KiCad package. `correct_cp2102_glb_orientation.py` applies the same correction to an already-exported GLB without changing its geometry buffers.
- `../../../../public/models/esp32-devkit-v1-30pin.glb` is exported from the working PCB with KiCad 9.
- `../../../../public/models/esp32-led-assembly.glb` adds the lesson breadboard, external LED, resistor, and illustrative wires. Those external objects are educational geometry; they are not part of the board schematic or an electrical simulation.

The upstream README declares the board project MIT-licensed. The archive did not contain a separate `LICENSE` file, so preserve author attribution and the upstream repository link if redistributing the design. KiCad stock footprint 3D models use KiCad's published license and exception; see the [KiCad footprint license](https://github.com/KiCad/kicad-footprints/blob/master/LICENSE.md) and [KiCad 3D model license](https://github.com/KiCad/kicad-packages3D/blob/master/LICENSE.md).

## Rebuild the reference GLB

Run in PowerShell from this directory on a machine with KiCad 9 and its standard 3D model library installed:

```powershell
& 'C:\Program Files\KiCad\9.0\bin\python.exe' .\prepare_reference_board.py
& 'C:\Program Files\KiCad\9.0\bin\kicad-cli.exe' pcb export glb --force --subst-models --include-silkscreen --output '..\..\..\public\models\esp32-devkit-v1-30pin.glb' '.\esp32-devkit-v1-30pin.kicad_pcb'
python ..\..\..\assets\boards\esp32-devkit-v1-30pin\compose_led_assembly.py
```

The viewer manifest is in `src/data/esp32DevkitModel.ts`. Its hotspot node names are KiCad footprint references (U1, J1, U2, U3, SW1, SW2, J2, J3, D1, D2, R1–R6, C1–C6, Q1, Q2). Pin anchors use the actual pad centers from J2/J3. Recheck them whenever the source layout or exported GLB changes.

## Electrical-path notes

The board schematic connects USB VBUS through D1 to the AMS1117 regulator input, then distributes 3.3 V to the ESP32 module. USB D+/D− go to the CP2102; its UART connects to ESP32 RX0/TX0. DTR/RTS drive Q1/Q2 for automatic BOOT/EN control. SW1 pulls Boot low, SW2 pulls EN low, and J2 pad 15 is GPIO23. These explanations describe the supplied schematic/netlist. The browser viewer displays geometry and explanatory paths; it does not simulate current, firmware, or electrical behavior.

## R22: exact-source CP2102 power discrepancy

The functional paths above describe the intended bridge and auto-reset operation, not verified hardware operation of this Brij Modi reference PCB. Both the supplied upstream PCB and normalized working copy declare U3.6 VDD on `/5v`, U3.7 REGIN on `unconnected-(U3-REGIN-Pad7)`, and U3.8 VBUS on `/5v`. The actual U3 schematic instance identifies CP2102-GMR; its symbol distinguishes these three pins. These are declared source pad nets, not measured voltages, a complete schematic connectivity graph, copper-continuity checks or DRC results.

If `/5v` is supplied 5 V, the declared U3.6 VDD connection conflicts with the CP2102 operating range of 3.0–3.6 V and its absolute maximum of 4.2 V. U3.7 REGIN is the 5 V regulator input; U3.8 VBUS is the separate USB sense input. A 5 V signal permitted at VBUS does not permit 5 V at VDD. See the official [Silicon Labs CP2102/9 datasheet Rev. 1.8, January 2017](https://www.silabs.com/documents/public/data-sheets/CP2102-9.pdf), page 6 Table 2 and page 11 Table 9.

This discrepancy applies to these exact reference files, not every retail ESP32 DevKit V1 clone. No physical board was measured and no damage is asserted. Do not use this geometry or its path explanations as power-wiring guidance or evidence that USB–UART/auto-reset works on assembled hardware. R22 only corrects descriptive claims and records the source issue; the published CAD, nets, pins, GLB, firmware and user drafts remain unchanged. Any electrical repair requires a separately reviewed and explicitly approved configuration.
