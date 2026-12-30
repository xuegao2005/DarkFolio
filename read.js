async function start(){
 const id=location.hash.slice(1).split('/')[0]
 const preview=location.pathname==='/preview'
 let library,proof
 if(preview){
  const resp=await fetch('/api/admin?id='+encodeURIComponent(id))
  if(!resp.ok){parent.postMessage({id,rev:Number(new URLSearchParams(location.search).get('v')),error:'请重新登录再预览。'},location.origin);return}
  proof=await resp.json()
  if(proof.rev!==Number(new URLSearchParams(location.search).get('v')))throw Error()
  library={[id]:proof.book}
 }else{
 const resp=await fetch('/api/books')
 if(!resp.ok)throw Error()
 library=await resp.json()
 if(Object.hasOwn(library,id)){
  const r=await fetch('/api/story/'+id)
  if(r.ok)library[id]=await r.json()
  else if(r.status===404)delete library[id]
  else throw Error()
 }
 if(id&&!Object.hasOwn(library,id)||!Object.keys(library).length){
  const msg=document.createElement('p')
  msg.textContent=id?'这部作品暂未开放。':'目前没有上线的作品。'
  document.getElementById('books').before(msg)
 }
 }
 const $=id=>document.getElementById(id)
{
let book,pages,chapters,readings,essay,dual
let KEY='darkfolio:tape:edition1',total=0
const fresh=()=>({seen:[],at:0,furthest:0,notes:{},night:false,size:0,done:false,unlocked:false})
let state=fresh(),saved=true
function validate(o){
 if(!o||!Number.isInteger(o.at)||!Number.isInteger(o.furthest)||o.at<0||o.furthest<o.at||o.furthest>=total||![0,1,2].includes(o.size)||typeof o.night!=='boolean'||typeof o.done!=='boolean'||(o.done&&o.furthest!==total-1)||!o.notes||typeof o.notes!=='object'||Array.isArray(o.notes))throw Error()
 for(const [k,v] of Object.entries(o.notes))if(!/^\d+$/.test(k)||Number(k)>o.furthest||typeof v!=='string'||v.length>2000)throw Error()
 o.seen=[0,1].filter(i=>Array.isArray(o.seen)&&o.seen.includes(i))
 o.unlocked=o.done&&o.unlocked===true&&(!dual||o.seen.length===2)
 delete o.found;delete o.solved
 return o
}
function persist(){
 try{localStorage.setItem('darkfolio:night',String(state.night));if(!book)return;localStorage.setItem(KEY,JSON.stringify(state));saved=true}catch{saved=false}
 $('hint').hidden=state.unlocked&&saved
 $('hint').textContent=saved?(dual?'双篇可换序阅读　·　点击甲乙切换':'上下滚动阅读　·　点击页码跳转'):'本页无法自动保存，请在「更多」里导出进度'
}
function node(el,tag,text,cls=''){
 const n=document.createElement(tag);n.className=cls;n.textContent=text;el.append(n);return n
}
function btn(el,text,fn,cls='list'){
 const n=node(el,'button',text,cls);n.onclick=fn;return n
}
const num=i=>String(i+1).padStart(2,'0')
function style(){
 document.documentElement.classList.toggle('dark',state.night)
 $('theme').textContent=state.night?'日读':'夜读'
 const sizes=matchMedia('(max-width:620px)').matches?[18,21,16]:[21,25,18]
 document.documentElement.style.setProperty('--size',sizes[state.size]+'px')
}
// 保留旧版存档中的场景编号。
function chapterOf(i){return chapters.reduce((n,c,j)=>c.start<=i?j:n,0)}
function selectChapter(i){if(chapters[i])render(chapters[i].start)}
function controls(c){
 $('prev').disabled=c===0
 $('prev').textContent=dual?'← 上篇':'← 上页'
 $('next').disabled=c===chapters.length-1
 $('next').textContent=$('next').disabled?'已完结':dual?'下篇 →':'下页 →'
 $('progress').style.width=100*(c+1)/chapters.length+'%'
 $('number').replaceChildren()
 chapters.forEach((ch,i)=>{
  const b=btn($('number'),dual?['甲','乙'][i]:String(i+1),()=>selectChapter(i),'pager')
  b.setAttribute('aria-label',dual?ch.name:'第 '+(i+1)+' 页')
  if(i===c)b.setAttribute('aria-current','page')
 })
}
function render(at){
 if(at<0||at>=total)return
 const c=chapterOf(at),first=chapters[c].start,end=chapters[c+1]?.start||total
 state.at=first;state.furthest=Math.max(end-1,state.furthest)
 if(end===total)state.done=true
 endObserver.disconnect()
 if(dual)history.replaceState(null,'',location.hash.split('/')[0]+'/'+c)
 $('page').classList.toggle('first',dual||c===0)
 $('series').textContent=dual?'双篇　／　'+['甲','乙'][c]:'第 '+(c+1)+' 页　/　共 '+chapters.length+' 页'
 $('bookTitle').textContent=dual?chapters[c].name:book.title
 const root=$('prose');root.replaceChildren();$('after').replaceChildren()
 for(let i=first;i<end;i++){
  const [day,place,person,text]=pages[i]
  const scene=node(root,'section','','scene')
  scene.id='scene-'+i
  const meta=node(scene,'div','','meta')
  node(meta,'span',day);node(meta,'span',place,'place');node(meta,'b',person)
  for(const item of [...meta.children])if(!item.textContent)item.remove()
  if(!meta.children.length)meta.remove()
  const paragraphs=text.split(/\n\s*\n/)
  paragraphs.forEach((p,j)=>{
   node(scene,'p',p,j===0&&i===0?'opening':'')
  })
 }
 if(dual||c===chapters.length-1){
  const endMark=node($('after'),'p',dual?'〔 本篇完 〕':'〔 完 〕')
  if(dual)endObserver.observe(endMark)
  if(dual&&!state.seen.includes(1-c)){
   btn($('after'),'接着读《'+chapters[1-c].name+'》 →',()=>{remember(c);selectChapter(1-c)},'plain')
  }else{
   if(essay.length||readings.length)btn($('after'),'读完了，翻到背面　↗',()=>{if(dual)remember(c);state.unlocked=true;persist();toolsVisible();discussion()},'plain')
  }
  if(!preview)node($('after'),'a','回故事集').href='#'
 }
 toolsVisible()
 controls(c);persist()
 window.scrollTo({top:0,behavior:'instant'})
 if(at!==first)document.getElementById('scene-'+at).scrollIntoView({block:'start'})
}
const dlg=$('modal')
function closeDialog(){dlg.close()}
$('close').onclick=closeDialog
function panel(title){
 const d=$('inside');d.replaceChildren();$('title').textContent=title
 if(!dlg.open)dlg.showModal()
 dlg.scrollTop=0
 return d
}

$('settings').onclick=()=>{
 const d=panel('阅读与存档')
 node(d,'p','《'+book.title+'》　'+book.tags.join(' · ')+'。作品纯属虚构。'+(dual?'甲乙两篇可任选顺序，读到两篇篇末即可查看解读。':'读到文末可查看解读。'))
 btn(d,'回到第一页',()=>{closeDialog();render(0)})
 btn(d,'跳到读得最远的一页',()=>{closeDialog();selectChapter(chapterOf(state.furthest))})
 node(d,'p','本作进度留在本机浏览器。迁移文件夹或更换浏览器之前，请将存档导出并一同带走。')
 btn(d,'导出阅读存档',()=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify({id:KEY,state})],{type:'application/json'}))
  a.download='暗页-'+book.title+'-进度.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 })
 btn(d,'导入阅读存档',()=>{
  const f=document.createElement('input');f.type='file';f.accept='.json'
  f.onchange=async()=>{
   const file=f.files[0];if(!file)return
   try{
    if(file.size>400000)throw Error()
    const o=JSON.parse(await file.text());if(o.id!==KEY)throw Error()
    validate(o.state)
    if(confirm('用备份替换本机进度？')){state=o.state;closeDialog();style();render(state.at)}
   }catch{alert('请使用本书导出的阅读存档。')}
  };f.click()
 })
}
$('theme').onclick=()=>{state.night=!state.night;style();persist()}
$('font').onclick=()=>{state.size=(state.size+1)%3;style();persist()}
$('prev').onclick=()=>selectChapter(chapterOf(state.at)-1)
$('next').onclick=()=>selectChapter(chapterOf(state.at)+1)
addEventListener('keydown',event=>{
 if(!book||event.target.matches('input,textarea')||dlg.open||event.altKey||event.ctrlKey||event.metaKey||event.repeat)return
 if(event.key==='ArrowLeft')selectChapter(chapterOf(state.at)-1)
 if(event.key==='ArrowRight')selectChapter(chapterOf(state.at)+1)
})
let touch
$('page').addEventListener('touchstart',e=>{touch=!e.target.closest('button,input,textarea')&&e.touches.length===1?e.touches[0]:null},{passive:true})
$('page').addEventListener('touchend',e=>{
 if(!touch||e.touches.length||window.getSelection()?.toString())return
 const dx=e.changedTouches[0].clientX-touch.clientX,dy=e.changedTouches[0].clientY-touch.clientY
 if(Math.abs(dx)>65&&Math.abs(dx)>2*Math.abs(dy))selectChapter(chapterOf(state.at)+(dx<0?1:-1))
 touch=null
},{passive:true})
function toolsVisible(){
 $('ask').hidden=!state.unlocked||!(essay.length||readings.length)
 $('hint').hidden=state.unlocked&&saved
}
function sources(d,ids){
 if(!ids.length)return
 const box=node(d,'details')
 node(box,'summary','对照原文　·　'+ids.length+' 处')
 for(const i of ids){
  const [date,place,who,text]=pages[i]
  node(box,'small',(dual?'《'+chapters[i].name+'》　':'')+date+'　'+place+'　'+who)
  node(box,'p',text)
  btn(box,'回第 '+(chapterOf(i)+1)+' 页重读 ↗',()=>{closeDialog();render(i)},'plain')
 }
}
function review(){
 const d=panel('长评　／　'+book.review)
 node(d,'small','含完整剧透　·　作者解读')
 for(const [body,refs] of essay){
  node(d,'p',body)
  sources(d,refs)
 }
 if(readings.length)btn(d,'回到读后页',()=>discussion())
}
function matchReadings(question,scene){
 const normalize=s=>s.replace(/[的了啊嘛吗呢\s，。？！]/g,'').replaceAll('为啥','为什么')
 const q=normalize(question)
 return readings.map(([keys,refs,body])=>{
  const hits=keys.split(' ').filter(k=>q.includes(normalize(k)))
  const score=hits.reduce((s,k)=>s+k.length**2,0)
  return {refs,body,score:score+(score&&refs.includes(scene)?4:0)}
 }).filter(x=>x.score).sort((a,b)=>b.score-a.score)
}
let lastQuery='',lastScene=-1
function discussion(query=lastQuery,scene=lastScene){
 if(!readings.length)return review()
 const d=panel(book.title+'　／　读后')
 node(d,'p','你在哪一句停了一下？')
 const f=node(d,'form'),field=node(f,'input')
 field.placeholder='写下疑问，或贴入原句';field.maxLength=400
 field.setAttribute('aria-label','追问');field.value=query
 node(f,'button','追问 →')
 const result=node(d,'div')
 result.setAttribute('aria-live','polite')
 function search(){
  lastQuery=field.value.trim();lastScene=scene
  result.replaceChildren()
  if(!lastQuery)return
  const matches=matchReadings(lastQuery,scene)
  if(!matches.length){
   const ids=pages.flatMap((p,i)=>p[3].includes(lastQuery)?[i]:[])
   node(result,'p','这句话暂时没有对应的短评。可以换个说法，或摘一小段原文。')
   if(ids.length)sources(result,ids)
   return
  }
  const show=({body,refs})=>{node(result,'p',body);sources(result,refs)}
  show(matches[0])
  if(matches.length>1)btn(result,'再读一则相关短评',e=>{e.target.remove();show(matches[1])},'plain')
 }
 field.oninput=()=>{scene=-1;result.replaceChildren()}
 f.onsubmit=e=>{e.preventDefault();search()}
 if(query)search()
 node(d,'p','重读时，选中正文再点底栏「追问」。也可以合上这一页，保留自己的理解。')
 node(d,'small','本地关键词匹配作者短评，每则可展开出处。')
 if(essay.length)btn(d,'读完整长评　／　含剧透　↗',review)
 btn(d,'回到第一页重读',()=>{closeDialog();render(0)})
}
$('ask').onmousedown=e=>e.preventDefault()
$('ask').onclick=()=>{
 const s=getSelection(),el=s.anchorNode?.parentElement?.closest('.scene')
 if(el&&s.toString().trim()&&$('prose').contains(el)){
  const query=s.toString().trim().slice(0,400)
  s.removeAllRanges()
  discussion(query,Number(el.id.slice(6)))
 }else discussion()
}
addEventListener('resize',style)

function remember(c){
 if(!state.seen.includes(c)){state.seen.push(c);persist()}
}
const endObserver=new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting&&dual&&book&&e.target.isConnected)remember(chapterOf(state.at))
},{rootMargin:'0px 0px -105px 0px'})
const keyFor=id=>(preview?'proof:'+proof.rev+':':'darkfolio:')+id+':edition1'
function readLocal(key){try{return localStorage.getItem(key)}catch{return null}}
const catalog=Object.keys(library).sort((a,b)=>Number(!!library[b].pinned)-Number(!!library[a].pinned)||library[b].issue-library[a].issue)
let active='全部',account=null
async function syncFavorites(update){
 const r=await fetch('/api/favorites',{method:update?'POST':'GET',headers:{'Content-Type':'application/json','X-Darkfolio':'1'},body:JSON.stringify(update)})
 if(r.status===401){account={signedIn:false};if(update)alert('请重新登录')}
 else if(r.ok)account=await r.json()
 else throw Error()
 if(!book)shelf()
}
function accountBar(){
 const bar=$('account');bar.replaceChildren()
 if(account?.signedIn){
  const admin=account.role==='admin'
  node(bar,'span',account.username+'　·　'+(admin?'管理员':'读者'))
  if(admin)node(bar,'a','作品管理').href='/admin'
  btn(bar,'退出',async()=>{
   const r=await fetch('/api/logout',{method:'POST',headers:{'X-Darkfolio':'1'}})
   if(r.ok||r.status===401)location.reload()
   else alert('退出失败，请重试')
  },'logout')
 }else node(bar,'a','登录 / 注册').href='/login'
}
function shelf(){
 const filters=$('filters'),list=$('books')
 accountBar()
 filters.replaceChildren();list.replaceChildren()
 for(const tag of new Set(['全部',...(account?.signedIn?['我的收藏']:[]),...catalog.flatMap(id=>library[id].tags)])){
  const b=btn(filters,tag,()=>{active=tag;shelf()},'chip')
  b.setAttribute('aria-pressed',String(tag===active))
 }
 for(const id of catalog){
  const a=library[id]
  if(active==='我的收藏'?!account?.ids?.includes(id):active!=='全部'&&!a.tags.includes(active))continue
  const row=node(list,'section','','entry')
  const link=node(row,'a','');link.href='#'+id
  const line=node(link,'div','','topline')
  const len=a.length??a.pages.reduce((s,p)=>s+p[3].length,0)
  node(line,'small',(a.pinned?'置顶　·　':'')+'NO. '+num(a.issue-1)+'　／　约 '+Math.ceil(len/380)+' 分钟')
  let progress
  try{progress=JSON.parse(readLocal(keyFor(id)))}catch{}
  const pair=a.tags.includes('双篇')
  const pos=a.chapters.filter(ch=>ch.start<=progress?.at).length
  node(line,'span',progress?.unlocked?'重读 ↗':pos?'继续 · '+(pair?['甲','乙'][pos-1]:'第 '+pos+' 页')+' ↗':'阅读 ↗')
  node(link,'h2',a.title)
  node(link,'p',a.hook)
  const tags=node(row,'div','','labels')
  for(const tag of a.tags)btn(tags,'#'+tag,()=>{active=tag;shelf();window.scrollTo(0,0)},'tag')
  if(account?.signedIn){
   const on=account.ids.includes(id)
   const toggle=btn(tags,on?'已收藏':'收藏',async()=>{
    toggle.disabled=true
    try{await syncFavorites({id,save:!on})}
    catch{toggle.disabled=false;alert('未能保存，请重试')}
   },'chip')
   toggle.setAttribute('aria-pressed',String(on))
   toggle.style.marginLeft='auto'
  }
  if(pair){
   const paths=node(row,'div','','paths')
   a.chapters.forEach((ch,i)=>{node(paths,'a',['甲','乙'][i]+'　'+ch.name).href='#'+id+'/'+i})
  }
 }
 $('count').textContent=list.children.length+' 部'
 if(active==='我的收藏'&&!list.children.length)node(list,'p','还没有收藏，去「全部」挑一篇吧。')
}
function route(){
 endObserver.disconnect();closeDialog();lastQuery='';lastScene=-1
 const [id,start]=location.hash.slice(1).split('/')
 book=catalog.includes(id)?library[id]:null
 $('shelf').hidden=!!book
 $('reader').hidden=!book
 for(const key of ['home','settings','font'])$(key).hidden=!book
 document.title=book?book.title+' · 暗页':'暗页 · 故事集'
 state=fresh()
 if(book){
  ;({pages,chapters,readings,essay}=book)
  dual=book.tags.includes('双篇')
  total=pages.length;KEY=keyFor(id)
  try{const raw=readLocal(KEY);if(raw)state=validate(JSON.parse(raw))}catch{saved=false}
 }else shelf()
 const night=readLocal('darkfolio:night')
 if(night!==null)state.night=night==='true'
 style()
 if(book)render(dual&&['0','1'].includes(start)?Number(start):state.at)
 else window.scrollTo(0,0)
}

route()
if(preview){
 $('home').hidden=true
 $('after').querySelector('a')?.remove()
 parent.postMessage({id,rev:proof.rev,error:proof.error},location.origin)
}
if(!book)syncFavorites().catch(()=>{})
}
}
addEventListener('hashchange',()=>location.reload())
start().catch(()=>{if(location.pathname==='/preview')parent.postMessage({id:location.hash.slice(1).split('/')[0],rev:Number(new URLSearchParams(location.search).get('v')),error:'预览加载失败或版本已更改，请返回作品列表重新打开。'},location.origin);document.getElementById('books').textContent='加载失败，请刷新重试。'})
