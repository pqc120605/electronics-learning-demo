import { expect } from '@playwright/test'

// Isolated test-page observation only: retain the real renderer created by the
// application. Neither coordinates, meshes, scene API, nor app events are
// replaced. The tests still drive real mouse/keyboard events and inspect the UI.
export async function captureAssemblyScene(page, canvas, to2D, to3D) {
  await expect(canvas).toBeVisible()
  await page.evaluate(async () => {
    const candidates = [...new Set(performance.getEntriesByType('resource').map(entry => entry.name))]
      .map(url=>new URL(url))
      .filter(url=>url.origin===location.origin
        && /\/(?:AssemblyScene|useAssemblyPartDrag|AssemblyWireTool)(?:-[^/]+)?\.(?:ts|tsx|js)$/.test(url.pathname))
      .sort((a,b)=>Number(!a.pathname.includes('/AssemblyScene'))-Number(!b.pathname.includes('/AssemblyScene')))
    const observed = Symbol.for('machmo.e2e.assemblyScene')
    const wrapped = Symbol.for('machmo.e2e.assemblySceneFactory')
    for(const url of candidates){
      const namespace = await import(url.href)
      const Scene = Object.values(namespace).find(value=>typeof value==='function'
        && typeof value.create==='function' && typeof value.prototype?.partTop==='function'
        && typeof value.prototype?.pickSurface==='function' && typeof value.prototype?.planePoint==='function')
      if(!Scene) continue
      delete window[observed]
      if(!Scene[wrapped]){
        const create=Scene.create
        Scene.create=function(...args){
          const scene=Reflect.apply(create,this,args)
          window[observed]=scene
          return scene
        }
        Scene[wrapped]=true
      }
      return
    }
    throw new Error('Native AssemblyScene module not found in loaded resources')
  })
  // Lazily loaded module is now observable; make the real app recreate its
  // renderer, through controls, while preserving the current draft.
  await to2D.click()
  await expect(canvas).toHaveCount(0)
  await to3D.click()
  await expect(canvas).toBeVisible()
  await page.waitForFunction(() => {
    const scene=window[Symbol.for('machmo.e2e.assemblyScene')]
    return scene?.canvas?.isConnected && scene.plan?.grid && scene.loading?.size===0
  })
}

export function projectAssemblyPoint(page, { pin, hole }) {
  return page.evaluate(({ pin, hole }) => {
    const scene=window[Symbol.for('machmo.e2e.assemblyScene')]
    const grid=scene.plan.grid, rect=scene.canvas.getBoundingClientRect()
    const world=pin ? scene.plan.pinPoints[pin] : [
      grid.originX+grid.firstColumnX+(hole.col-1)*grid.pitch,
      grid.topY,
      grid.originZ+grid.rows[hole.row],
    ]
    if(!world) throw new Error('No native anchor for '+pin)
    const p=scene.project(world.map(mm=>mm/1000))
    if(!p.visible) throw new Error('Projected endpoint outside the scene: '+JSON.stringify(pin??hole))
    return {x:rect.x+p.x,y:rect.y+p.y}
  },{ pin, hole })
}

/** Pick a point that really hits the requested model, even if its top-center
 * happens to be a mesh gap or fall under an annotation at this camera angle. */
export function actualAssemblyBody(page, partId) {
  return page.evaluate((id) => {
    const scene=window[Symbol.for('machmo.e2e.assemblyScene')]
    const canvas=scene.canvas, rect=canvas.getBoundingClientRect()
    const top=scene.partTop(id)
    if(!top) throw new Error('No loaded 3D body for '+id)
    const pt=scene.project(top)
    const center={x:rect.x+pt.x,y:rect.y+pt.y}
    for(const r of [0,1,2,3,4,6,8,10,12,15,18]){
      for(const [dx,dy] of r===0?[[0,0]]:[[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,r],[r,-r],[-r,-r]]){
        const x=center.x+dx,y=center.y+dy
        if(document.elementFromPoint(x,y)!==canvas)continue
        const hit=scene.pickSurface(x,y)
        if(hit?.kind==='part'&&hit.hit.partId===id)return {x,y}
      }
    }
    throw new Error('No visible canvas body ray for '+id+' near '+JSON.stringify(center))
  },partId)
}

export function projectAssemblyDrop(page, from, origin, target) {
  return page.evaluate(({ from, origin, target }) => {
    const scene=window[Symbol.for('machmo.e2e.assemblyScene')]
    const grid=scene.plan.grid, rect=scene.canvas.getBoundingClientRect()
    const start=scene.planePoint(from.x,from.y,grid.topY)
    if(!start) throw new Error('3D press ray does not face the breadboard')
    // Maintain the body grab offset. Projecting the hole alone would shift a
    // drag begun at an off-center vertex by one or more rows.
    const p=scene.project([
      (start[0]+(target.col-origin.col)*grid.pitch)/1000,
      grid.topY/1000,
      (start[1]+grid.rows[target.row]-grid.rows[origin.row])/1000,
    ])
    if(!p.visible) throw new Error('Projected drop outside the scene: '+JSON.stringify(target))
    return {x:rect.x+p.x,y:rect.y+p.y}
  },{ from, origin, target })
}
