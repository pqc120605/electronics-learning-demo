import assert from 'node:assert/strict'
import { after,before,test } from 'node:test'
import { createServer } from 'vite'
import { createClassroomHttp,classroomRoute } from '../server/api/classrooms.mjs'
let server,api
before(async()=>{server=await createServer({configFile:'vite.config.ts',logLevel:'silent',server:{middlewareMode:true}});api=await server.ssrLoadModule('/src/lib/classroomKit.ts')})
after(async()=>{await server?.close()})
const origin='https://classroom.example.test'
const headers={host:'classroom.example.test',origin,'x-machmo-csrf':'1',cookie:'__Host-mm_session='+'t'.repeat(43)}
test('approved v3 projects only board and lesson coursework context through existing HTTP handler',async()=>{
 const full={...api.createDefaultClassroomKitBundle(),title:'Lớp học',lessonIds:['analog-ldr'],stationCount:3,quantityOverrides:{led:9},variantOverrides:{'resistor:ohm:220':{value:220,unit:'ohm',package:'teacher choice',quantity:11}}}
 const source=JSON.stringify(full)
 const context=api.createClassroomCourseworkContext(full)
 assert.deepEqual(context,{schemaVersion:1,boardId:'esp32-devkit',lessonIds:['analog-ldr']})
 let stored
 const handler=createClassroomHttp({origin,authStore:{read:async()=>({id:'teacher'})},store:{create:async value=>{stored=value;return{id:'classroom',title:value.title}}}})
 const result=await handler(classroomRoute('POST','/api/classes'),{headers},async()=>({title:full.title,kit:context}))
 assert.equal(result.status,201)
 assert.deepEqual(stored,{title:'Lớp học',kit:{schemaVersion:1,boardId:'esp32-devkit',lessonIds:['analog-ldr']}})
 assert.doesNotMatch(JSON.stringify(stored),/quantity|variant|presetRevision|configurationSHA256|package|planId|stationCount/)
 context.lessonIds.push('blink')
 assert.equal(JSON.stringify(full),source)
 assert.equal(JSON.parse(api.serializeClassroomKitBundle(full)).schemaVersion,3)
})
test('invalid kit hashes reject before projection and current handler authentication/CSRF rules stay active',async()=>{
 const full=api.createDefaultClassroomKitBundle()
 assert.throws(()=>api.createClassroomCourseworkContext({...full,configurationSHA256:'0'.repeat(64)}),/hash/i)
 assert.throws(()=>api.createClassroomCourseworkContext({...full,presetRevision:'future'}),/revision/i)
 const handler=createClassroomHttp({origin,authStore:{read:async()=>({id:'teacher'})},store:{create:async()=>{throw Error('must not create')}}})
 const route=classroomRoute('POST','/api/classes')
 assert.equal((await handler(route,{headers:{...headers,'x-machmo-csrf':'0'}},async()=>({}))).status,403)
 assert.equal((await handler(route,{headers:{...headers,cookie:''}},async()=>({}))).status,401)
 assert.equal((await handler(route,{headers},async()=>({title:'Lớp',kit:full}))).status,400)
})
