// Run from a clean checkout. Recreates the exact tested browser adaptation
// from pinned official npm package and official browser-runtime helper text.
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const root=process.cwd(),tmp=await mkdtemp(path.join(tmpdir(),'qf-sherpa-'));
const urls={npm:'https://registry.npmjs.org/sherpa-onnx/-/sherpa-onnx-2.0.3.tgz',license:'https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/v1.13.7/LICENSE',bzip:'https://raw.githubusercontent.com/antimatter15/bzip2.js/master/bzip2.js'};
async function fetchBytes(url,max){const r=await fetch(url,{redirect:'follow'});if(!r.ok)throw Error(`Download failed: ${r.status}`);const b=Buffer.from(await r.arrayBuffer());if(b.length>max)throw Error('Download exceeds size limit');return b;}
try{
 const npm=await fetchBytes(urls.npm,12000000);
 const npmHash=createHash('sha256').update(npm).digest('hex');
 if(npmHash!=='9937fb87a9c18f62bc9f1d2916ce652bdc90dfe25bbe9425e1147e88de0b5eb3')throw Error('Pinned npm archive checksum mismatch');
 const tar=path.join(tmp,'sherpa.tgz');await writeFile(tar,npm);
 execFileSync(process.platform==='win32'?'tar.exe':'tar',['-xzf',tar,'-C',tmp,'package/sherpa-onnx-asr.js','package/sherpa-onnx-wasm-nodejs.js','package/sherpa-onnx-wasm-nodejs.wasm']);
 let js=await readFile(path.join(tmp,'package/sherpa-onnx-wasm-nodejs.js'),'utf8');
 // Minimal POSIX path helpers from the official sherpa-onnx browser build
 // (v1.13.7, Apache-2.0); replaces only Node's path dependency.
 const pathCode=`var PATH={isAbs:path=>path.charAt(0)==="/",splitPath:filename=>{var splitPathRe=/^(\\/?|)([\\s\\S]*?)((?:\\.{1,2}|[^\\/]+?|)(\\.[^.\\/]*|))(?:[\\/]*)$/;return splitPathRe.exec(filename).slice(1)},normalizeArray:(parts,allowAboveRoot)=>{var up=0;for(var i=parts.length-1;i>=0;i--){var last=parts[i];if(last==="."){parts.splice(i,1)}else if(last===".."){parts.splice(i,1);up++}else if(up){parts.splice(i,1);up--}}if(allowAboveRoot){for(;up;up--)parts.unshift("..")}return parts},normalize:path=>{var absolute=PATH.isAbs(path),trailing=path.slice(-1)==="/";path=PATH.normalizeArray(path.split("/").filter(Boolean),!absolute).join("/");if(!path&&!absolute)path=".";if(path&&trailing)path+="/";return(absolute?"/":"")+path},dirname:path=>{var r=PATH.splitPath(path),root=r[0],dir=r[1];if(!root&&!dir)return".";if(dir)dir=dir.slice(0,-1);return root+dir},basename:path=>path&&path.match(/([^\\/]+|\\/)\\/*$/)[1],join:(...p)=>PATH.normalize(p.join("/")),join2:(a,b)=>PATH.normalize(a+"/"+b)};`;
 const fsPathCode=`var PATH_FS={resolve:(...args)=>{var out="",absolute=false;for(var i=args.length-1;i>=-1&&!absolute;i--){var p=i>=0?args[i]:FS.cwd();if(typeof p!=="string")throw new TypeError("path.resolve expects strings");if(!p)return"";out=p+"/"+out;absolute=PATH.isAbs(p)}out=PATH.normalizeArray(out.split("/").filter(Boolean),!absolute).join("/");return(absolute?"/":"")+out||"."},relative:(from,to)=>{from=PATH_FS.resolve(from).replace(/^\\//,"");to=PATH_FS.resolve(to).replace(/^\\//,"");var a=from.split("/"),b=to.split("/"),i=0;while(i<Math.min(a.length,b.length)&&a[i]===b[i])i++;return[...a.slice(i).map(()=>".."),...b.slice(i)].join("/")}};`;
 const from='var nodePath=require("path");var PATH={isAbs:nodePath.isAbsolute,normalize:nodePath.normalize,dirname:nodePath.dirname,basename:nodePath.basename,join:nodePath.join,join2:nodePath.join};';
 if(!js.includes(from)||!js.includes('var PATH_FS={resolve:(...paths)=>{paths.unshift(FS.cwd());return nodePath.posix.resolve(...paths)},relative:(from,to)=>nodePath.posix.relative(from||FS.cwd(),to||FS.cwd())};'))throw Error('Pinned upstream PATH markers changed');
 js=js.replace(from,pathCode).replace('var PATH_FS={resolve:(...paths)=>{paths.unshift(FS.cwd());return nodePath.posix.resolve(...paths)},relative:(from,to)=>nodePath.posix.relative(from||FS.cwd(),to||FS.cwd())};',fsPathCode);
 js=js.replace('if(!ENVIRONMENT_IS_NODE){throw new Error("NODERAWFS is currently only supported on Node.js environment.")}', '');
 js=js.replace('for(var _key in NODERAWFS){FS[_key]=_wrapNodeError(NODERAWFS[_key])}', 'if(ENVIRONMENT_IS_NODE){for(var _key in NODERAWFS){FS[_key]=_wrapNodeError(NODERAWFS[_key])}}');
 const wasm=await readFile(path.join(tmp,'package/sherpa-onnx-wasm-nodejs.wasm'));
 let at=8,patched=false;const leb=()=>{let n=0,shift=0,c;do{c=wasm[at++];n+=(c&127)*2**shift;shift+=7;}while(c&128);return n;};
 while(at<wasm.length){const type=wasm[at++],len=leb(),end=at+len;if(type===5){if(leb()!==1)throw Error('Unexpected memory count');const flags=leb(),start=at,min=leb();if(min!==8192||at-start!==2)throw Error('Unexpected upstream memory layout');wasm[start]=0x80;wasm[start+1]=0x10;patched=true;}at=end;}
 if(!patched||!WebAssembly.validate(wasm))throw Error('Patched WASM invalid');
 const bzip=await fetchBytes(urls.bzip,100000);if(createHash('sha256').update(bzip).digest('hex')!=='68d84c442889458d94b10445e3615acbdf683e21b251d594da02ab1aa8b2ecd9')throw Error('Pinned BZip2 checksum mismatch');
 const license=await fetchBytes(urls.license,30000);if(createHash('sha256').update(license).digest('hex')!=='cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30')throw Error('Pinned Apache license checksum mismatch');
 const out=path.join(root,'extension','vendor');await mkdir(out,{recursive:true});
 await writeFile(path.join(out,'bzip2.js'),bzip);await writeFile(path.join(out,'SHERPA-LICENSE'),license);
 await writeFile(path.join(out,'sherpa-onnx-asr.js'),await readFile(path.join(tmp,'package/sherpa-onnx-asr.js')));
 await writeFile(path.join(out,'sherpa-onnx-wasm-nodejs.js'),js);await writeFile(path.join(out,'sherpa-onnx-wasm-nodejs.wasm'),wasm);

 const bzipOut=await readFile(path.join(out,'bzip2.js'));if(!bzipOut.toString().includes('Copyright 2011 by antimatter15'))throw Error('BZip2 license header missing');
 console.log('Prepared pinned Sherpa browser runtime. Model is downloaded on first user request; no model saved in repository.');
}finally{await rm(tmp,{recursive:true,force:true});}