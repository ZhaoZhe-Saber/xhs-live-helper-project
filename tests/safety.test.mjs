import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','extension');
const files=fs.readdirSync(root).filter(f=>f.endsWith('.js'));

test('P0 安全红线：扩展任何 JS 都不得用 tabs.update 激活/切换标签',()=>{
  for(const file of files){
    const code=fs.readFileSync(path.join(root,file),'utf8');
    // Allow comments, but forbid an actual chrome.tabs.update(..., {active:true})
    const stripped=code.replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');
    assert.equal(/chrome\.tabs\.update\s*\([^)]*active\s*:\s*true/s.test(stripped),false,`${file} 仍包含激活标签调用`);
  }
});
