import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import assert from 'node:assert/strict'
import app from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
const testPassword='a'.repeat(32)
const requireDigest=(await import('node:crypto')).createHash('sha256').update(testPassword).digest('hex')
const env={ADMIN_DIGEST:requireDigest,DB:{prepare(sql){
 const stmt=db.prepare(sql)
 return {run:()=>stmt.run(),bind:(...args)=>({run:()=>stmt.run(...args),first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})}),all:()=>({results:stmt.all()})}
}}}
let cookie=''
const call=(path,body,auth=false)=>app.fetch(new Request('http://localhost'+path,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{'X-Darkfolio':'1',cookie:auth?cookie:''}}),env)
assert.equal((await call('/api/admin',{id:'night',live:false})).status,401)
assert.equal((await call('/night.js')).status,404)
assert.equal((await call('/api/story/night')).status,200)
const login=await call('/api/login',{username:'demo_admin',password:testPassword})
assert.equal(login.status,200)
cookie=login.headers.get('set-cookie').split(';')[0]
const id='2afa2c91-a33e-4d9d-b5d0-810b6519bcb9'
const story=await (await call('/api/story/'+id)).json()
assert.deepEqual(story.chapters.map(c=>c.name),['更正','家属灶'])
assert.equal(story.pages.length,2)
assert.ok(story.readings.length>=22 && story.essay.length>=11)
for(const [,refs] of [...story.readings,...story.essay])assert.ok(refs.length && refs.every(i=>story.pages[i]))
for(const pinned of [true,false]){
 assert.equal((await call('/api/admin',{id,rev:0,action:'pin',pinned},true)).status,200)
 assert.equal(!!(await (await call('/api/books')).json())[id].pinned,pinned)
}
await call('/api/admin',{id:'night',live:false},true)
assert.equal((await call('/api/story/night')).status,404)
assert.equal((await (await call('/api/books')).json()).night,undefined)
await call('/api/admin',{id:'night',live:true},true)
assert.ok((await (await call('/api/story/night')).json()).pages)
await call('/api/logout',{},true)
assert.equal((await call('/api/admin',null,true)).status,401)
const reader={username:'reader',password:'another-test-user'}
const signup=await call('/api/register',reader)
assert.equal(signup.status,200)
cookie=signup.headers.get('set-cookie').split(';')[0]
assert.equal((await call('/api/admin',null,true)).status,403)
assert.equal((await call('/api/favorites',{id:'dog',save:true},true)).status,200)
assert.equal((await call('/api/register',reader)).status,409)
assert.equal((await call('/api/login',reader)).status,200)
console.log('API passed')
if(process.argv.includes('--preview'))createServer(async(req,res)=>{
 const chunks=[];for await(const chunk of req)chunks.push(chunk)
 const r=await app.fetch(new Request('http://localhost'+req.url,{headers:req.headers,method:req.method,body:chunks.length?Buffer.concat(chunks):undefined}),env)
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text())
}).listen(49171,'127.0.0.1',()=>console.log('http://127.0.0.1:49171'))
