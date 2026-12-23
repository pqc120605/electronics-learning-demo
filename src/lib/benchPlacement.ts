/** Bounded coordinates of the virtual tabletop. These are view placement,
 * not a part/contact model or a measurement from a physical kit. */
export const BENCH_MM = { width: 280, depth: 190 }
export type BenchPositionMm = { x: number; z: number }

export function validBenchPosition(value: unknown): value is BenchPositionMm {
  if (!value || typeof value!=='object' || Array.isArray(value)) return false
  const { x,z } = value as Partial<BenchPositionMm>
  return typeof x==='number' && Number.isFinite(x) && Math.abs(x)<=BENCH_MM.width/2
    && typeof z==='number' && Number.isFinite(z) && Math.abs(z)<=BENCH_MM.depth/2
}
