
## R22: exact-source CP2102 power discrepancy

The functional paths above describe the intended bridge and auto-reset operation, not verified hardware operation of this Brij Modi reference PCB. Both the supplied upstream PCB and normalized working copy declare U3.6 VDD on `/5v`, U3.7 REGIN on `unconnected-(U3-REGIN-Pad7)`, and U3.8 VBUS on `/5v`. The actual U3 schematic instance identifies CP2102-GMR; its symbol distinguishes these three pins. These are declared source pad nets, not measured voltages, a complete schematic connectivity graph, copper-continuity checks or DRC results.

If `/5v` is supplied 5 V, the declared U3.6 VDD connection conflicts with the CP2102 operating range of 3.0–3.6 V and its absolute maximum of 4.2 V. U3.7 REGIN is the 5 V regulator input; U3.8 VBUS is the separate USB sense input. A 5 V signal permitted at VBUS does not permit 5 V at VDD. See the official [Silicon Labs CP2102/9 datasheet Rev. 1.8, January 2017](https://www.silabs.com/documents/public/data-sheets/CP2102-9.pdf), page 6 Table 2 and page 11 Table 9.

This discrepancy applies to these exact reference files, not every retail ESP32 DevKit V1 clone. No physical board was measured and no damage is asserted. Do not use this geometry or its path explanations as power-wiring guidance or evidence that USB–UART/auto-reset works on assembled hardware. R22 only corrects descriptive claims and records the source issue; the published CAD, nets, pins, GLB, firmware and user drafts remain unchanged. Any electrical repair requires a separately reviewed and explicitly approved configuration.
