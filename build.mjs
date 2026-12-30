import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
const read=p=>readFileSync(p,'utf8')
const files={}
function add(path,body,type='text/javascript'){files[path]=[body,200,type]}
add('/preview',read('index.html'),'text/html')
add('/studio.css',read('studio.css'),'text/css')
add('/',read('index.html'),'text/html')
for(const p of ['login','admin']){
 add('/'+p,read(p+'.html'),'text/html')
 add('/'+p+'.js',read(p+'.js'))
}
add('/read.css',read('read.css'),'text/css')
add('/read.js',read('read.js'))
const original=JSON.parse(read('stories/correction.json'))
const stories=read('examples.js')+'\nlibrary["2afa2c91-a33e-4d9d-b5d0-810b6519bcb9"]='+JSON.stringify({...original,issue:5})+';'
mkdirSync('dist/server',{recursive:true})
writeFileSync('dist/server/index.js',stories+'\n;const files='+JSON.stringify(files)+'\n'+read('worker.mjs'))
