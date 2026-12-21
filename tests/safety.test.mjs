import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','extension');
const files=fs.readdirSync(root).filter(f=>f.endsWith('.js'));
const stripped=file=>fs.readFileSync(path.join(root,file),'utf8').replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
const activateRe=/chrome\.tabs\.update\s*\([^)]*active\s*:\s*true/s;

test('P0 安全红线：background 与其它脚本永远不得激活/切换标签',()=>{
  for(const file of files.filter(f=>f!=='sidepanel.js')){
    assert.equal(activateRe.test(stripped(file)),false,`${file} 仍包含激活标签调用`);
  }
});
test('P0 例外：只允许 sidepanel 在用户点击「开始监听」时受控切一次大屏标签',()=>{
  const code=stripped('sidepanel.js');
  const matches=code.match(new RegExp(activateRe.source,'gs'))||[];
  assert.equal(matches.length,1,'sidepanel 只能有一处激活标签调用');
  assert.match(code,/activateScreenTabOnce/,'必须经 activateScreenTabOnce 冷却/监听中守卫');
  assert.match(code,/lastScreenAutoActivate/,'必须有 8 秒冷却');
});

test('开始监听不得在 screenTab 尚未发现时提前 return（应由 watch-live→verify 确认本场）',()=>{
  const code=stripped('sidepanel.js');
  const i=code.indexOf("$('listen').addEventListener");
  assert.ok(i>=0);
  const block=code.slice(i,code.indexOf("$('model').addEventListener",i));
  assert.equal(block.includes('请先连接并确认本场直播'),false);
  assert.match(block,/watch-live/);
});
