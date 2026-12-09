import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { primitiveParts } from './make-primitive-part-glb.mjs'
import { writeGlb } from './glb-writer.mjs'

const proposalPath = 'docs/software/2026-12-08-xiao-c3-usb0-visible-reference-r34-proposal.json'
const approvalSha256 = '7b6d1d2f5db05f5fa3d1f5950f9c6e8fbe51824adb0fb5df2e144378ef640748'
const baseAssetPath = '/models/seeed-xiao-esp32-c3.glb'
const assetPath = '/models/seeed-xiao-esp32-c3-usb0-reference-r34.glb'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function roundedSection(x, [y,z], height, width, radius, segments) {
  const contour = []
  const quarterCenters = [[1,1], [1,-1], [-1,-1], [-1,1]]
  for (const [quarter, [sy, sz]] of quarterCenters.entries()) {
    const centerY = y + sy * (height / 2 - radius)
    const centerZ = z + sz * (width / 2 - radius)
    for (let i = 0; i <= segments; i++) {
      const angle = (quarter + i / segments) * Math.PI / 2
      contour.push([x, centerY + radius * Math.sin(angle), centerZ + radius * Math.cos(angle)])
    }
  }
  return contour
}

function solid(material, [cy,cz]) {
  const positions = [], normals = [], indices = []
  function polygon(points, outward) {
    const [a,b,c] = points
    const u = b.map((v,i) => v - a[i])
    const v = c.map((n,i) => n - a[i])
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const size = Math.hypot(...cross)
    assert(size > 0)
    const orientation = Math.sign(cross.reduce((sum, component, i) => sum + component * outward[i], 0))
    assert(orientation)
    const normal = cross.map(component => orientation * component / size)
    const start = positions.length / 3
    for (const point of points) {
      positions.push(...point.map(mm => mm / 1000))
      normals.push(...normal)
    }
    for (let i = 1; i + 1 < points.length; i++) {
      indices.push(start, start + i + (orientation < 0 ? 1 : 0), start + i + (orientation > 0 ? 1 : 0))
    }
  }
  function connect(from, to, side) {
    for (let i = 0; i < from.length; i++) {
      const next = (i + 1) % from.length, a = from[i], b = from[next]
      const outward = typeof side === 'number'
        ? [0, side * ((a[1] + b[1]) / 2 - cy), side * ((a[2] + b[2]) / 2 - cz)]
        : side
      polygon([a,b,to[next],to[i]], outward)
    }
  }
  function cap(profile, direction) {
    const center = [profile[0][0], cy, cz]
    for (let i = 0; i < profile.length; i++) polygon([center, profile[i], profile[(i + 1) % profile.length]], [direction,0,0])
  }
  return {
    connect, cap,
    primitive: () => ({ positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint16Array(indices),
      color: material.colorSrgb, metallic: material.metallic, roughness: material.roughness }),
  }
}

export function deriveR34Artifacts(proposalBytes = readFileSync(proposalPath)) {
  assert.equal(digest(proposalBytes), approvalSha256, 'R34 approval SHA mismatch')
  const proposal = JSON.parse(proposalBytes)
  for (const input of proposal.sources) assert.equal(digest(readFileSync(input.path)), input.sha256, input.path)
  const baseSha256 = digest(readFileSync('public' + baseAssetPath))
  const { shell, tongue, rearCarrier, crossSectionCenterYzMm, boundsMm } = proposal.geometry
  const { nodeName } = proposal.application
  const shellBuilder = solid(shell, crossSectionCenterYzMm)
  const section = (x, height, width, radius) => roundedSection(x, crossSectionCenterYzMm, height, width, radius, shell.segmentsPerCorner)
  const outer = x => section(x, shell.outerHeightMm, shell.outerWidthMm, shell.outerCornerRadiusMm)
  const inner = (x, delta = 0) => section(x, shell.cavityHeightMm + 2 * delta, shell.cavityWidthMm + 2 * delta, shell.cavityCornerRadiusMm + delta)
  const outerRear = outer(shell.minXmm), outerFace = outer(shell.maxXmm)
  const cavityRear = inner(shell.minXmm), cavityBeforeBevel = inner(shell.maxXmm - shell.openingBevel.axialDepthMm)
  const cavityMouth = inner(shell.maxXmm, shell.openingBevel.radialChangeMm)
  shellBuilder.connect(outerRear, outerFace, 1)
  shellBuilder.connect(cavityRear, cavityBeforeBevel, -1)
  shellBuilder.connect(cavityBeforeBevel, cavityMouth, -1)
  shellBuilder.connect(outerFace, cavityMouth, [1,0,0])
  shellBuilder.connect(outerRear, cavityRear, [-1,0,0])

  const carrierBuilder = solid(rearCarrier, crossSectionCenterYzMm)
  const carrier = x => section(x, rearCarrier.heightMm, rearCarrier.widthMm, rearCarrier.cornerRadiusMm)
  const carrierRear = carrier(rearCarrier.minXmm), carrierFront = carrier(rearCarrier.maxXmm)
  carrierBuilder.connect(carrierRear, carrierFront, 1)
  carrierBuilder.cap(carrierRear, -1)
  carrierBuilder.cap(carrierFront, 1)

  const [tonguePart] = primitiveParts([{ name: nodeName, type: 'box',
    center: tongue.minMm.map((value, i) => (value + tongue.maxMm[i]) / 2),
    size: tongue.maxMm.map((value, i) => value - tongue.minMm[i]),
    color: tongue.colorSrgb, metallic: tongue.metallic, roughness: tongue.roughness }])
  const glb = writeGlb([{ name: nodeName,
    primitives: [shellBuilder.primitive(), carrierBuilder.primitive(), ...tonguePart.primitives] }],
  { rootName: 'xiao-c3-usb0-reference-r34', generator: 'Mạch Mở USB0 reference R34',
    extras: { revision: proposal.id, approvalSha256, baseSha256, physicalValidation: false } })
  const meta = {
    boardId: proposal.boardId, baseSha256, assetPath, assetSha256: digest(glb), nodeName, featureId: proposal.part.featureId,
    boundsMm, source: proposal.publicSources.seeedOlderStep,
    topArt: {
      center: boundsMm.min.map((value, i) => (value + boundsMm.max[i]) / 2),
      size: boundsMm.max.map((value, i) => value - boundsMm.min[i]),
      color: 'rgb(' + shell.colorSrgb.map(value => Math.round(value * 255)).join(',') + ')',
    },
    approvalSha256,
  }
  return new Map([['public' + assetPath, glb], ['src/data/xiaoC3UsbReferenceR34.json', Buffer.from(JSON.stringify(meta, null, 2) + '\n')]])
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const verify = process.argv.includes('--verify-only')
  for (const [path, contents] of deriveR34Artifacts()) {
    if (verify) assert(readFileSync(path).equals(contents), 'R34 output differs from approved derivation: ' + path)
    else writeFileSync(path, contents)
    console.log(path, digest(contents))
  }
}
