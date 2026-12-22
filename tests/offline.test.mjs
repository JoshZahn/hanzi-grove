import {test} from "node:test"
import assert from "node:assert/strict"
import vm from "node:vm"
import {readFileSync} from "node:fs"

test("offline shell, fonts, and script chunks work without intercepting study data or microphone traffic",async()=>{
  const handlers={}, responses=new Map()
  let connected=true
  const location=new URL("https://study.test/")
  const key=url=>new URL(url.url||url,location).href
  const ctx={
    location,URL,Response,
    self:{addEventListener(name,cb){handlers[name]=cb},skipWaiting(){},clients:{claim(){}}},
    fetch:async url=>{
      if(!connected)throw Error("offline")
      return new Response(key(url))
    },
    caches:{
      open:async()=>({put:async(url,r)=>responses.set(key(url),r)}),
      match:async url=>responses.get(key(url)),
      keys:async()=>[],
    },
  }
  vm.runInNewContext(readFileSync("public/sw.js","utf8"),ctx)
  async function run(name,event={}){
    let done
    handlers[name]({...event,waitUntil(p){done=p},respondWith(p){done=p}})
    return done
  }
  const req=(path,mode="cors")=>run("fetch",{request:{url:key(path),mode,method:"GET",headers:new Headers()}})
  await run("install");await run("activate")
  await run("message",{data:{assets:["/_next/static/chunks/test.js","/api/deck","https://elsewhere.test/assets/foo.js"]}})
  connected=false
  assert.equal(await (await req("/","navigate")).text(),key("/"))
  assert.equal(await (await req("/_next/static/chunks/test.js")).text(),key("/_next/static/chunks/test.js"))
  assert.equal(await (await req("/dm.woff2")).text(),key("/dm.woff2"))
  assert.equal(await req("/api/sound?id=123"),undefined)
  assert.equal(await req("/api/deck"),undefined)
  assert.equal(await req("https://elsewhere.test/assets/foo.js"),undefined)
})
