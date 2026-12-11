const $=id=>document.getElementById(id);
$('version').textContent=`V${chrome.runtime.getManifest().version}`;

async function refresh(){
  try{
    const result=await chrome.runtime.sendMessage({to:'background',type:'state'});
    if(!result?.ok)throw Error(result?.message||'未连接');
    const runtime=result.data?.runtime||{};
    const connected=Number.isInteger(runtime.controlTab);
    const enabled=!!runtime.enabled;
    $('status').textContent=connected?(enabled?'本场运行中':'千帆已连接'):'未连接千帆';
    $('status-dot').className=connected?(enabled?'live':'ok'):'';
  }catch{
    $('status').textContent='扩展未连接';
    $('status-dot').className='';
  }
}

$('open-dashboard').addEventListener('click',()=>{
  void chrome.tabs.create({url:chrome.runtime.getURL('dashboard.html')});
});

$('stop').addEventListener('click',async()=>{
  if(!confirm('确定停止全部自动操作和监听吗？'))return;
  try{await chrome.runtime.sendMessage({to:'background',type:'stop'});}
  catch{}
  await refresh();
});

void refresh();
setInterval(()=>void refresh(),2000);
