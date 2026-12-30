const $=id=>document.getElementById(id)
let doc,tab,dirty=false,busy=false,all=[],section=0
const scene=()=>['','','','']
const empty=()=>({title:'',tags:[],hook:'',pages:[scene()],chapters:[{start:0}],readings:[],review:'',essay:[]})
const pair=()=>doc.book.tags.includes('双篇')
function el(root,tag,text='',cls=''){
 const n=document.createElement(tag);n.textContent=text;n.className=cls;root.append(n);return n
}
function button(root,text,fn,cls='chip'){
 const n=el(root,'button',text,cls);n.onclick=fn;return n
}
async function api(body,id){
 const r=await fetch('/api/admin'+(id?'?id='+encodeURIComponent(id):''),{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Darkfolio':'1'},body:body?JSON.stringify(body):undefined})
 if(r.status===401||r.status===403){
  if(!dirty)location.replace(r.status===401?'/login':'/')
  throw Error('登录已过期。请在另一标签页登录后再保存。')
 }
 const data=await r.json()
 if(!r.ok)throw Error(data.error||'保存失败，请重试')
 return data
}
async function run(fn){
 if(busy)return
 busy=true;$('error').textContent=''
 $('editor').inert=$('library').inert=true
 try{await fn()}catch(e){
  ($('timeline').open?$('historyError'):$('proof').open?$('warning'):$('error')).textContent=e.message
 }finally{busy=false;$('editor').inert=$('library').inert=false}
}
window.onbeforeunload=e=>{if(dirty&&!localOK){e.preventDefault();e.returnValue=true}}
$('exit').onclick=()=>run(async()=>{
 if(dirty||pending)await save()
 const r=await fetch('/api/logout',{method:'POST',headers:{'X-Darkfolio':'1'}})
 if(r.ok||r.status===401)location.replace('/')
})
async function list(){
 all=await api();recoveries()
 $('editor').hidden=true;$('library').hidden=false
 $('stats').textContent=all.length+' 部作品　·　'+all.filter(x=>x.live).length+' 部在线　·　'+all.filter(x=>x.draft).length+' 份草稿'
 $('rows').replaceChildren()
 for(const a of all){
  const row=el($('rows'),'div','','line'),text=el(row,'div')
  el(text,'strong',(a.pinned?'置顶 · ':'')+(a.title||'未命名故事'))
  el(text,'span',(a.live?'已上线':a.draft?'未上线':'已下线')+(a.draft?'　·　有草稿':'')+(a.updated?'　'+new Date(a.updated).toLocaleString('zh-CN'):''),'hint')
  const tools=el(row,'div','','tools')
  if(a.live)el(tools,'a','查看线上版').href='/#'+a.id
  button(tools,'编辑',()=>run(async()=>edit(await api(null,a.id))))
  button(tools,'预览',()=>run(async()=>{edit(await api(null,a.id));proof()}))
  if(a.live)button(tools,a.pinned?'取消置顶':'置顶',()=>run(async()=>{
   if(!a.pinned&&all.some(x=>x.pinned)&&!confirm('替换当前置顶作品？'))return
   await api({id:a.id,rev:a.rev,action:'pin',pinned:!a.pinned});await list()
  }))
  if(a.live)button(tools,'下线',()=>run(async()=>{
   if(confirm('下线后，读者将无法重新打开这部作品。确定下线吗？')){
    await api({id:a.id,rev:a.rev,live:false});await list()
   }
  }))
 }
 window.scrollTo(0,0)
}
$('create').onclick=()=>edit({book:empty(),id:null,rev:0,live:false})
$('back').onclick=()=>run(async()=>{
 try{if(dirty||pending)await save()}
 catch(e){
  if(!localOK||!confirm(e.message+' 保留本机备份并返回列表？'))throw e
  dirty=false;clearTimeout(timer)
 }
 await list()
})
function edit(data){
 clearTimeout(timer);slot=prefix+crypto.randomUUID();localOK=false;firstEdit=0
 doc=data;if(!doc.id)doc.clientId??=crypto.randomUUID()
 dirty=false;section=0;tab=0
 $('error').textContent='';$('editor').hidden=false;$('library').hidden=true
 info();draw();window.scrollTo(0,0)
}
function info(){
 $('state').textContent=doc.live?'线上版保留中':'未上线'
 $('notice').textContent=dirty?'修改尚未保存':doc.draft?'草稿已保存，仅你可见。':doc.live?'编辑不会改变线上版，重新发布后才会更新。':'写作时自动保存，预览确认后再上线。'
}

function redraw(){change();draw()}
function field(root,title,obj,k,max,rows=0,hint=''){
 const label=el(root,'label',title)
 const n=el(label,rows?'textarea':'input')
 if(rows)n.rows=rows
 n.value=obj[k]||'';n.maxLength=max;n.placeholder=hint
 n.oninput=()=>{obj[k]=n.value;change()}
 return n
}
function draw(){
 const b=doc.book,w=$('work')
 w.replaceChildren();$('tabs').replaceChildren()
 ;['基本信息','正文与分篇','追问短评','完整长评'].forEach((name,i)=>{
  button($('tabs'),name,()=>{tab=i;draw();window.scrollTo(0,0)},'').setAttribute('aria-pressed',i===tab)
 })
 if(tab===0){
  field(w,'作品名',b,'title',80)
  field(w,'故事引子',b,'hook',400,3,'显示在故事集，尽量不剧透')
  el(w,'h2','叙事结构')
  const types=el(w,'div','','picks')
  for(const dual of [false,true]){
   const btn=button(types,dual?'双篇 · 甲乙任选':'单篇 · 可分页',()=>{
    if(pair()===dual)return
    if(dual){
     if(b.pages.length>2)return alert('双篇各用一个正文框。请先将场景整理为两个，再切换。')
     if(b.pages.length===1)b.pages.push(scene())
     b.chapters=[{start:0,name:b.title},{start:1,name:''}];b.tags.push('双篇')
    }else{
     b.tags=b.tags.filter(x=>x!=='双篇')
    }
    section=0;redraw()
   })
   btn.setAttribute('aria-pressed',dual===pair())
  }
  const tags=field(w,'故事标签（逗号或空格分隔）',{v:b.tags.filter(t=>t!=='双篇').join('，')},'v',260,0,'如 微恐，都市，旧案')
  const preset=el(w,'div','','picks')
  function chips(){
   preset.replaceChildren()
   for(const tag of new Set(['微恐','现实悬疑','旧案','都市','多视角','怪谈',...b.tags])){
    if(tag==='双篇')continue
    const t=button(preset,tag,()=>{
     b.tags=b.tags.includes(tag)?b.tags.filter(x=>x!==tag):[...b.tags,tag]
     tags.value=b.tags.filter(t=>t!=='双篇').join('，');change();chips()
    })
    t.setAttribute('aria-pressed',b.tags.includes(tag))
   }
  }
  tags.oninput=()=>{
   b.tags=[...(pair()?['双篇']:[]),...new Set(tags.value.split(/[，,、\s]+/).filter(t=>t&&t!=='双篇'))]
   change();chips()
  };chips()
  el(w,'p','双篇标签随叙事结构自动设置。','hint')
 }else if(tab===1)bodyEditor(w,b)
 else annotations(w,b,tab===2)
}
function bodyEditor(w,b){
 const nav=el(w,'div','','picks')
 const chapter=i=>b.chapters.filter(c=>c.start<=i).length
 b.pages.forEach((p,i)=>{
  const n=button(nav,pair()?['甲篇','乙篇'][i]:'场景 '+(i+1)+' · 第 '+chapter(i)+' 页',()=>{section=i;draw()})
  n.setAttribute('aria-pressed',i===section)
 })
 const i=section,p=b.pages[i]
 if(pair())field(w,i?'乙篇标题':'甲篇标题',b.chapters[i],'name',80)
 else if(i>0){
  const label=el(w,'label'),box=el(label,'input');box.type='checkbox'
  box.checked=b.chapters.some(c=>c.start===i);label.append(' 从这个场景另起一页')
  box.onchange=()=>{
   if(box.checked&&b.chapters.length>=6){box.checked=false;return alert('最多六页，可在同页继续添加场景。')}
   b.chapters=box.checked?[...b.chapters,{start:i}].sort((a,b)=>a.start-b.start):b.chapters.filter(c=>c.start!==i)
   redraw()
  }
 }
 const cols=el(w,'div','','cols')
 ;['时间','地点','视角'].forEach((s,j)=>field(cols,s+'（可选）',p,j,100))
 field(w,'正文',p,3,100000,14,'空一行分段，保留你的原文和标点。')
 if(!pair()){
  const tools=el(w,'div','','tools')
  button(tools,'添加场景',()=>{section=b.pages.push(scene())-1;redraw();window.scrollTo(0,0)}).disabled=b.pages.length>=80
  if(b.pages.length>1)button(tools,'移除此场景',()=>{
   if(!confirm('移除当前场景及其解读引用？保存草稿后生效。'))return
   b.pages.splice(i,1)
   for(const r of [...b.readings,...b.essay]){
    r[1]=r[1].filter(x=>x!==i).map(x=>x>i?x-1:x)
   }
   b.chapters=[...new Set(b.chapters.map(c=>c.start>i?c.start-1:c.start).filter(x=>x<b.pages.length))].map(start=>({start}))
   section=Math.min(i,b.pages.length-1);redraw()
  },'remove')
 }
}
function annotations(w,b,short){
 const rows=short?b.readings:b.essay
 if(!short)field(w,'长评标题',b,'review',100)
 el(w,'p',short?'每条短评可设置多个触发词，读者追问时按关键词匹配。':'按段落编排，读者可逐段对照原文。','hint')
 const add=()=>{rows.push(short?['',[],'']:['',[]]);redraw();const d=w.querySelector('details:last-of-type');d.open=true;d.scrollIntoView({block:'center'})}
 rows.forEach((row,i)=>{
  const d=el(w,'details'),head=el(d,'summary',(i+1)+'　'+(row[0].slice(0,38)||'待填写'))
  if(short)field(d,'关键词（空格或逗号分隔）',row,0,500)
  field(d,short?'短评内容':'长评段落',row,short?2:0,short?8000:20000,5)
  d.oninput=()=>head.textContent=(i+1)+'　'+(row[0].slice(0,38)||'待填写')
  el(d,'p','引用原文（可多选）','hint')
  const picks=el(d,'div','','picks')
  b.pages.forEach((p,j)=>{
   const label=el(picks,'label'),box=el(label,'input');box.type='checkbox';box.checked=row[1].includes(j)
   label.append(' '+(pair()?['甲','乙'][j]:'场景 '+(j+1))+' '+(p[2]||p[3].slice(0,10)))
   box.onchange=()=>{row[1]=box.checked?[...row[1],j]:row[1].filter(x=>x!==j);change()}
  })
  const tools=el(d,'div','','tools')
  if(i)button(tools,'上移',()=>{rows.splice(i-1,0,...rows.splice(i,1));redraw()})
  button(tools,'移除',()=>{if(confirm('确定移除这段解读？')){rows.splice(i,1);redraw()}},'remove')
 })
 button(w,short?'添加短评':'添加段落',add).disabled=rows.length>=100
}
const prefix='darkfolio:unsynced:'
let timer,pending,slot,serial=0,localOK=false,firstEdit=0
function backup(){
 try{
  localStorage.setItem(slot,JSON.stringify({doc,tab,section,time:Date.now()}))
  localOK=true
 }catch{localOK=false}
}
function schedule(){
 clearTimeout(timer)
 if(!firstEdit)firstEdit=Date.now()
 timer=setTimeout(autosave,Math.min(1600,Math.max(0,12000-Date.now()+firstEdit)))
}
function autosave(){
 if(!dirty||pending||busy||!navigator.onLine)return
 save().catch(e=>{
  $('notice').textContent=(localOK?'已备份到本机。':'本机备份失败，请勿关闭。')+e.message
 })
}
function change(){
 dirty=true;serial++;backup();schedule()
 $('notice').textContent=localOK?'本机已备份，等待同步…':'本机备份失败，正在等待云端保存。'
}
window.addEventListener('online',autosave)
document.addEventListener('visibilitychange',()=>{if(document.hidden)autosave()})
function recoveries(){
 const root=$('recover');root.replaceChildren()
 try{
  for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
   const raw=localStorage.getItem(key)
   if(!raw)continue
   const data=JSON.parse(raw),old=data.doc
   const row=el(root,'div','','line')
   el(row,'strong','本机未同步 · '+(old.book.title||'未命名故事'))
   el(row,'span',new Date(data.time).toLocaleString('zh-CN'),'hint')
   button(row,'继续写作',()=>run(async()=>{
    const remote=all.find(x=>x.id===(old.id||old.clientId))
    if(remote&&remote.rev!==old.rev){
     const latest=await api(null,remote.id)
     const contents=b=>JSON.stringify([b.title,b.tags,b.hook,b.pages,b.chapters,b.readings,b.review,b.essay])
     if(contents(latest.book)===contents(old.book)){
      localStorage.removeItem(key);edit(latest);tab=data.tab;section=data.section;draw();return
     }
     if(!confirm('云端已有新版本。将本机内容恢复为独立的新草稿，保留原作品？'))return
     old.id=null;old.rev=0;old.live=false;old.clientId=crypto.randomUUID()
    }
    edit(old);slot=key;tab=data.tab;section=data.section;draw();change()
   }))
   button(row,'丢弃备份',()=>{
    if(confirm('仅删除这份本机备份，确定吗？')){localStorage.removeItem(key);row.remove()}
   })
  }
 }catch{el(root,'p','本机备份不可用，请确认云端保存状态。')}
}
async function save(){
 clearTimeout(timer)
 if(pending)await pending
 if(!dirty&&doc.id)return
 firstEdit=0
 const mark=serial
 const book=structuredClone(doc.book)
 for(const r of book.readings)r[0]=r[0].trim().split(/[，,、\s]+/).join(' ')
 $('notice').textContent='正在保存到云端…'
 pending=(async()=>{
  const data=await api({action:'save',id:doc.id,clientId:doc.clientId,rev:doc.rev,book})
  Object.assign(doc,data)
  if(mark===serial){
   dirty=false;localOK=false
   try{localStorage.removeItem(slot)}catch{}
   info()
   $('notice').textContent='草稿已保存到云端　'+new Date().toLocaleTimeString('zh-CN')
  }else{backup();schedule()}
 })()
 try{await pending}finally{pending=null}
}
function openHistory(){
 run(async()=>{
  if(dirty||pending)await save()
  if(!doc.id){$('notice').textContent='开始写作并保存后，历史版本将显示在这里。';return}
  const {versions,publicAvailable}=await api({id:doc.id,rev:doc.rev,action:'history'})
  const rows=$('records')
  rows.hidden=false;rows.replaceChildren();$('inspect').replaceChildren()
  $('historyError').textContent=''
  if(publicAvailable)versions.unshift({kind:'current',title:'最近发布稿',stamp:null})
  if(!versions.length)el(rows,'p','还没有旧版本。下次保存修改时会保留当前内容。')
  for(const v of versions){
   const row=el(rows,'div','','line')
   el(row,'span',v.stamp?new Date(v.stamp).toLocaleString('zh-CN')+'　'+(v.kind==='draft'?'草稿':'发布稿')+' · '+(v.title||'未命名故事'):v.title)
   const args={id:doc.id,rev:doc.rev,kind:v.kind,version:v.rev}
   button(row,'查看',()=>run(async()=>{
    const {book:b}=await api({...args,action:'inspect'})
    rows.hidden=true
    const view=$('inspect');view.replaceChildren()
    button(view,'返回版本列表',()=>{view.replaceChildren();rows.hidden=false})
    button(view,'恢复为草稿',()=>run(async()=>{
     if(!confirm('当前草稿会保留在历史中，线上内容不变。确定恢复？'))return
     const result=await api({...args,action:'restore'})
     $('timeline').close();edit(result)
     $('notice').textContent='已恢复为新草稿。预览并发布后，读者才能看到修改。'
    }),'filled')
    el(view,'h3',b.title);el(view,'p',b.tags.join(' · ')+'\n'+b.hook)
    b.pages.forEach((p,i)=>{
     const c=b.chapters.find(x=>x.start===i)
     el(view,'h3',[c?.name,...p.slice(0,3)].filter(Boolean).join(' · ')||'场景 '+(i+1))
     el(view,'p',p[3])
    })
    for(const [keys,refs,text] of b.readings){el(view,'h3',keys);el(view,'p',text+'\n引用场景 '+refs.map(i=>i+1).join('、'))}
    if(b.essay.length)el(view,'h3',b.review)
    for(const [body,refs] of b.essay)el(view,'p',body+'\n引用场景 '+refs.map(i=>i+1).join('、'))
    $('timeline').scrollTop=0
   }))
  }
  $('timeline').showModal()
 })
}
$('versions').onclick=openHistory
$('dismiss').onclick=()=>$('timeline').close()
$('save').onclick=()=>run(save)
function proof(){
 $('warning').textContent='正在加载草稿…'
 $('publish').disabled=true
 $('publish').textContent=doc.live?'发布更新':'确认上线'
 $('sample').src='/preview?v='+doc.rev+'#'+doc.id
 $('proof').showModal()
}
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==$('sample').contentWindow||e.data?.rev!==doc.rev||e.data?.id!==doc.id)return
 $('warning').textContent=e.data.error||''
 $('publish').disabled=!!e.data.error
})
$('preview').onclick=()=>run(async()=>{await save();proof()})
$('close').onclick=()=>$('proof').close()
$('proof').onclose=()=>$('sample').src='about:blank'
$('publish').onclick=()=>run(async()=>{
 if(!confirm('现在将《'+doc.book.title+'》发布给所有读者？'))return
 await api({action:'publish',id:doc.id,rev:doc.rev})
 $('proof').close();await list()
})
run(list)
