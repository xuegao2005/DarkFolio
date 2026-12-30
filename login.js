const $=id=>document.getElementById(id)
let register=false
$('mode').onclick=()=>{
 register=!register
 document.querySelector('h1').textContent=register?'注册读者账号':'登录暗页'
 $('again').hidden=!register
 $('repeat').required=register
 $('key').autocomplete=register?'new-password':'current-password'
 $('key').value=$('repeat').value=$('status').textContent=''
 $('help').textContent=register?'账号限 3–24 个汉字、英文字母、数字或下划线，密码至少 10 位。':'登录后可以在不同设备上查看收藏。'
 $('submit').textContent=register?'注册并登录':'登录'
 $('mode').textContent=register?'已有账号？返回登录':'没有账号？注册读者账号'
}
$('login').onsubmit=async e=>{
 e.preventDefault()
 const username=$('user').value.trim(),password=$('key').value
 if(register&&password!==$('repeat').value){$('status').textContent='两次密码不一致';return}
 $('submit').disabled=$('mode').disabled=true
 $('status').textContent='正在处理…'
 try{
  const r=await fetch(register?'/api/register':'/api/login',{method:'POST',headers:{'Content-Type':'application/json','X-Darkfolio':'1'},body:JSON.stringify({username,password})})
  const data=await r.json()
  if(!r.ok){$('status').textContent=data.error||'请检查账号和密码';return}
  location.replace(data.role==='admin'?'/admin':'/')
 }catch{$('status').textContent='请求失败，请稍后重试'}
 finally{$('submit').disabled=$('mode').disabled=false}
}
