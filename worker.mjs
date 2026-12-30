// Built-in stories seed the catalog. Only dispatch explicit public routes.
const reply=(body,status=200,type='application/json')=>new Response(
 type==='application/json'?JSON.stringify(body):body,
 {status,headers:{'content-type':type+'; charset=utf-8','cache-control':'private, no-store',
 'x-content-type-options':'nosniff','referrer-policy':'no-referrer',
 'content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'self'"}})
const notFound=()=>reply({error:'内容暂未开放'},404)
const asHex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')
const digest=async s=>asHex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))
const unauthorized=()=>reply({error:'请登录管理员账号'},401)
async function passwordHash(password,salt){
 const enc=new TextEncoder()
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits'])
 return asHex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},key,256))
}
async function adminAuth(req,env,path){
 const db=env.DB
 if(req.method==='POST'&&req.headers.get('x-darkfolio')!=='1')return reply({},403)
 if(req.method!==((path==='/api/admin'||path==='/api/favorites')&&req.method==='GET'?'GET':'POST'))return reply({},405)
 const now=Date.now()
 await db.prepare('CREATE TABLE IF NOT EXISTS account_sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL, username TEXT NOT NULL)').run()
 if(path==='/api/login'||path==='/api/register'){
  const ip=req.headers.get('cf-connecting-ip')||'local'
  const bucket=await digest(ip+':'+Math.floor(now/300000))
  await db.prepare('CREATE TABLE IF NOT EXISTS attempts (bucket TEXT PRIMARY KEY, n INTEGER, created INTEGER)').run()
  await db.prepare('DELETE FROM attempts WHERE created < ?').bind(now-600000).run()
  const {n}=await db.prepare('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET n=n+1 RETURNING n').bind(bucket,now).first()
  if(n>12)return reply({error:'尝试过多，五分钟后再试'},429)
  const body=await req.json().catch(()=>null)
  if(typeof body?.username!=='string'||typeof body.password!=='string'||body.password.length>128||Object.keys(body).length!==2)return reply({error:'请检查账号和密码'},400)
  const username=body.username.trim().normalize('NFKC').toLowerCase()
  const admin=username==='demo_admin'
  const role=admin?'admin':'reader'
  await db.prepare('CREATE TABLE IF NOT EXISTS readers (username TEXT PRIMARY KEY, salt TEXT, hash TEXT)').run()
  if(path==='/api/register'){
   if(!/^[a-z0-9_一-鿿]{3,24}$/.test(username)||body.password.trim().length<10)return reply({error:'账号格式不正确或密码不足 10 位'},400)
   if(admin)return reply({error:'账号已被使用'},409)
   const salt=asHex(crypto.getRandomValues(new Uint8Array(16)))
   const created=await db.prepare('INSERT OR IGNORE INTO readers VALUES(?,?,?) RETURNING username').bind(username,salt,await passwordHash(body.password,salt)).first()
   if(!created)return reply({error:'账号已被使用'},409)
  }else{
   const row=admin?null:await db.prepare('SELECT * FROM readers WHERE username=?').bind(username).first()
   const ok=admin?await digest(body.password)===env.ADMIN_DIGEST:row&&await passwordHash(body.password,row.salt)===row.hash
   if(!ok)return reply({error:'账号或密码错误'},401)
  }
  const token=asHex(crypto.getRandomValues(new Uint8Array(32)))
  await db.prepare('DELETE FROM account_sessions WHERE expires<=?').bind(now).run()
  await db.prepare('INSERT INTO account_sessions VALUES(?,?,?)').bind(await digest(token),now+8*3600000,username).run()
  const r=reply({role,username})
  r.headers.set('Set-Cookie','__Host-darkfolio='+token+'; Max-Age=28800; Path=/; Secure; HttpOnly; SameSite=Strict')
  return r
 }
 const token=req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-darkfolio=([a-f0-9]{64})(?:;|$)/)?.[1]
 if(!token)return unauthorized()
 const key=await digest(token)
 if(path==='/api/logout'){
  await db.prepare('DELETE FROM account_sessions WHERE token=?').bind(key).run()
  const r=reply({});r.headers.set('Set-Cookie','__Host-darkfolio=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict')
  return r
 }
 const row=await db.prepare('SELECT username FROM account_sessions WHERE token=? AND expires>?').bind(key,now).first()
 if(!row)return unauthorized()
 if(path==='/api/admin'&&row.username!=='demo_admin')return reply({error:'仅管理员可操作'},403)
 return row.username
}
async function favorites(req,db,live,username){
 const uid='account:'+username
 await db.prepare('CREATE TABLE IF NOT EXISTS favorites (reader TEXT, book TEXT, PRIMARY KEY(reader,book))').run()
 if(req.method==='POST'){
  if(req.headers.get('x-darkfolio')!=='1')return reply({},403)
  const body=await req.json().catch(()=>null)
  if(typeof body?.id!=='string'||!live(body.id)||typeof body.save!=='boolean')return reply({},400)
  await db.prepare(body.save?'INSERT OR IGNORE INTO favorites VALUES(?,?)':'DELETE FROM favorites WHERE reader=? AND book=?').bind(uid,body.id).run()
 }
 const rows=await db.prepare('SELECT book FROM favorites WHERE reader=?').bind(uid).all()
 return reply({signedIn:true,username,role:username==='demo_admin'?'admin':'reader',ids:rows.results.map(r=>r.book).filter(live)})
}
// Copy-on-write editions. Never expose a draft through the reader routes.
function validateBook(b,ready){
 const str=(s,n)=>typeof s==='string'&&s.length<=n
 const filled=s=>s.trim().length>0
 const arr=(a,n)=>Array.isArray(a)&&a.length<=n
 if(!b||!str(b.title,80)||!str(b.hook,400)||!str(b.review,100)||!arr(b.tags,12)||
   !b.tags.every(t=>str(t,20)&&filled(t)&&!['全部','我的收藏'].includes(t)))return '请检查标题、引子和标签（最多 12 个，每个 20 字）。'
 if(!arr(b.pages,80)||!b.pages.length||!b.pages.every(p=>arr(p,4)&&p.length===4&&p.every((s,i)=>str(s,i===3?100000:100))))return '请检查场景格式和长度。'
 if(!arr(b.chapters,6)||!b.chapters.length||!b.chapters.every((c,i)=>c&&Number.isInteger(c.start)&&c.start<b.pages.length&&(i?c.start>b.chapters[i-1].start:c.start===0)&&str(c.name??'',80)))return '每部作品限 1 至 6 页。'
 const pair=b.tags.includes('双篇')
 if(pair&&(b.chapters.length!==2||b.pages.length!==2))return '双篇应分别填写甲、乙两篇。'
 const refs=a=>arr(a,80)&&a.every(i=>Number.isInteger(i)&&i>=0&&i<b.pages.length)
 if(!arr(b.readings,100)||!b.readings.every(r=>arr(r,3)&&str(r[0],500)&&refs(r[1])&&str(r[2],8000))
 ||!arr(b.essay,100)||!b.essay.every(r=>arr(r,2)&&str(r[0],20000)&&refs(r[1])))return '解读或引用格式错误。'
 if(!ready)return ''
 if(!filled(b.title)||!filled(b.hook)||!b.tags.length)return '请填写作品名、故事引子并选择标签。'
 if(pair&&b.chapters.some(c=>!c.name?.trim()))return '请为甲乙两篇分别填写篇名。'
 const missing=b.pages.findIndex(p=>!filled(p[3]))
 if(missing>=0)return '第 '+(missing+1)+' 个场景还没有正文。'
 if(b.readings.some(r=>!filled(r[0])||!filled(r[2])))return '请填写每条短评的关键词和内容。'
 if(b.essay.length&&(!filled(b.review)||b.essay.some(r=>!filled(r[0]))))return '请填写长评标题和每段内容。'
 return ''
}
const summary=b=>({title:b.title,issue:b.issue,tags:b.tags,hook:b.hook,chapters:b.chapters,length:b.pages.reduce((n,p)=>n+p[3].length,0)})
async function studio(req,url,db,admin,reader,username){
 await db.prepare('CREATE TABLE IF NOT EXISTS publication (id TEXT PRIMARY KEY, live INTEGER NOT NULL, updated TEXT NOT NULL)').run()
 await db.prepare('CREATE TABLE IF NOT EXISTS editions (issue INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE, rev INTEGER, draft TEXT, public TEXT, meta TEXT, live INTEGER, updated TEXT)').run()
 const legacy=(await db.prepare('SELECT id,live FROM publication').all()).results
 await db.prepare('CREATE TABLE IF NOT EXISTS featured (slot INTEGER PRIMARY KEY, id TEXT NOT NULL)').run()
 const pinned=(await db.prepare('SELECT id FROM featured WHERE slot=?').bind(1).first())?.id
 const initial=id=>Object.hasOwn(library,id)?library[id]:null
 const on=id=>Boolean(legacy.find(r=>r.id===id)?.live??initial(id))
 const fail=(error,status=400)=>reply({error},status)
 if(admin){
  const input=req.method==='POST'?await req.json().catch(()=>null):null
  const key=input?.id||url.searchParams.get('id')
  if(req.method==='GET'&&!key){
   const list=new Map(Object.entries(library).map(([id,b])=>[id,{id,title:b.title,live:on(id),draft:false,rev:0,issue:b.issue}]))
   const rows=await db.prepare("SELECT issue,id,rev,live,updated,draft IS NOT NULL AS pending,json_extract(COALESCE(draft,public),'$.title') AS title FROM editions").all()
   for(const row of rows.results)list.set(row.id,{...row,live:!!row.live,draft:!!row.pending,issue:initial(row.id)?.issue??row.issue+5})
   return reply([...list.values()].map(a=>({...a,pinned:a.live&&a.id===pinned})).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.issue-a.issue))
  }
  const create=input?.action==='save'&&input.id===null
  if(!create&&(typeof key!=='string'||!/^[-a-z0-9]+$/.test(key)))return fail('无效的作品编号')
  const id=create&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(input.clientId)?input.clientId:create?crypto.randomUUID():key
  const row=await db.prepare('SELECT * FROM editions WHERE id=?').bind(id).first()
  if(!row&&!initial(id)&&!create)return notFound()
  const rev=row?.rev??0
  const pub=row?JSON.parse(row.public):initial(id)
  const draft=row?.draft?JSON.parse(row.draft):null
  const live=row?!!row.live:on(id)
  const issue=initial(id)?.issue??(row?.issue||0)+5
  if(req.method==='GET')return reply({id,rev,live,draft:!!draft,error:validateBook(draft||pub,true),book:{...(draft||pub),issue}})
  const conflict=()=>fail('其他页面已修改这部作品。请先复制当前修改，再重新打开作品。',409)
  if(!input)return fail('请求无效')
  if(input.rev!==rev&&!(input.rev===undefined&&typeof input.live==='boolean'&&!draft))return conflict()
  await db.prepare(`CREATE TABLE IF NOT EXISTS versions(
   id TEXT,rev INTEGER,kind TEXT,stamp TEXT,title TEXT,body TEXT,
   PRIMARY KEY(id,rev,kind))`).run()
  if(input.action==='pin'){
   if(!live||!pub||typeof input.pinned!=='boolean')return fail('请先发布作品')
   if(input.pinned)await db.prepare('INSERT OR REPLACE INTO featured(slot,id) VALUES(1,?)').bind(id).run()
   else await db.prepare('DELETE FROM featured WHERE id=?').bind(id).run()
   return reply({id,pinned:input.pinned})
  }
  if(input.action==='history'){
   const versions=(await db.prepare('SELECT rev,kind,stamp,title FROM versions WHERE id=? ORDER BY rev DESC,kind').bind(id).all()).results
   return reply({versions,publicAvailable:!!(pub&&draft)})
  }
  let snapshot
  if(input.action==='inspect'||input.action==='restore'){
   if(input.kind==='current'&&pub&&draft)snapshot=pub
   else if(Number.isSafeInteger(input.version)&&['draft','public'].includes(input.kind)){
    const found=await db.prepare('SELECT body FROM versions WHERE id=? AND rev=? AND kind=?').bind(id,input.version,input.kind).first()
    if(found)snapshot=JSON.parse(found.body)
   }
   if(!snapshot)return fail('版本不存在或已超出保留范围',404)
   if(input.action==='inspect')return reply({book:snapshot})
  }
  let next=draft,published=pub,visible=live
  if(input.action==='save'){
   if(new TextEncoder().encode(JSON.stringify(input.book)).length>400000)return fail('草稿超过 400 KB，请拆分作品。')
   const error=validateBook(input.book,false)
   if(error)return fail(error)
   const {title,hook,tags,pages,chapters,readings,review,essay}=input.book
   next={title,hook,tags,pages,chapters,readings,review,essay}
  }else if(input.action==='restore'){
   next=snapshot
  }else if(input.action==='publish'){
   published={...(draft||pub),issue}
   const error=validateBook(published,true)
   if(error)return fail(error)
   next=null;visible=true
  }else if(typeof input.live==='boolean'&&(!input.live||pub))visible=input.live
  else return fail('操作无效')
  const json=v=>v?JSON.stringify(v):null
  // Archive before overwriting. A retry or two competing tabs save the same old revision only once.
  async function archive(kind,book,limit){
   if(!book)return
   await db.prepare('INSERT OR IGNORE INTO versions VALUES(?,?,?,?,?,?)')
    .bind(id,rev,kind,row?.updated||new Date().toISOString(),book.title,json(book)).run()
   await db.prepare('DELETE FROM versions WHERE id=? AND kind=? AND rev NOT IN (SELECT rev FROM versions WHERE id=? AND kind=? ORDER BY rev DESC LIMIT ?)')
    .bind(id,kind,id,kind,limit).run()
  }
  if(draft&&draft!==next)await archive('draft',draft,50)
  if(pub&&published!==pub)await archive('public',pub,20)
  const changed=await db.prepare(`INSERT INTO editions(id,rev,draft,public,meta,live,updated)
   VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET rev=excluded.rev,draft=excluded.draft,
   public=excluded.public,meta=excluded.meta,live=excluded.live,updated=excluded.updated
   WHERE editions.rev=? RETURNING rev,issue`).bind(id,rev+1,json(next),json(published),json(published&&summary(published)),+visible,new Date().toISOString(),rev).first()
  if(!changed)return conflict()
  return reply({id,rev:changed.rev,live:visible,draft:!!next,...(snapshot?{book:snapshot}:{}),issue:initial(id)?.issue??changed.issue+5})
 }
 if(!reader&&url.pathname!=='/api/books'){
  const id=url.pathname.slice('/api/story/'.length)
  const row=await db.prepare('SELECT public,live FROM editions WHERE id=?').bind(id).first()
  if(row)return row.live&&row.public?reply(JSON.parse(row.public)):notFound()
  return initial(id)&&on(id)?reply(initial(id)):notFound()
 }
 const list=Object.create(null)
 for(const [id,b] of Object.entries(library))if(on(id))list[id]=summary(b)
 for(const r of (await db.prepare('SELECT id,live,meta FROM editions').all()).results){
  if(r.live&&r.meta)list[r.id]=JSON.parse(r.meta)
  else delete list[r.id]
 }
 if(pinned&&list[pinned])list[pinned].pinned=true
 return reader?favorites(req,db,id=>Object.hasOwn(list,id),username):reply(list)
}
export default {
 async fetch(req,env){
  const url=new URL(req.url),path=url.pathname
  if(req.method==='GET'&&Object.hasOwn(files,path))return reply(...files[path])
  const admin=path==='/api/admin'
  let username
  if(admin||path==='/api/favorites'||path==='/api/login'||path==='/api/register'||path==='/api/logout'){
   const result=await adminAuth(req,env,path)
   if(typeof result!=='string')return result
   username=result
  }
  const reader=path==='/api/favorites'
  if(!admin&&!reader&&path!=='/api/books'&&!path.startsWith('/api/story/'))return notFound()
  if(req.method!=='GET'&&!((admin||reader)&&req.method==='POST'))return reply({},405)
  return studio(req,url,env.DB,admin,reader,username)
 }
}
