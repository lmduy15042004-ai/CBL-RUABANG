const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
function run(file, ...params) {
  const r = spawnSync(process.execPath, params.concat(file), {cwd: root, stdio: 'inherit'});
  if (r.error || r.status !== 0) throw new Error('Failed: ' + file + (r.error ? ': ' + r.error.message : ''));
}
function files(dir) {
  return fs.readdirSync(dir, {withFileTypes:true}).flatMap(e => {
    if (['.git','node_modules','backend','assets'].includes(e.name)) return [];
    const p = path.join(dir,e.name);
    return e.isDirectory() ? files(p) : e.isFile() && /\.(?:js|cjs|mjs)$/.test(e.name) ? [p] : [];
  });
}
try {
  if (args[0] === '--repeat') {
    const count = Number(args[1] ?? 3);
    if (!Number.isInteger(count) || count < 1 || count > 20) throw Error('Rounds must be 1–20');
    for(let i=0;i<count;i++) {
      console.log('Round',i+1,'/',count);
      run('tests/egress-sync.cjs'); run('tests/session-model.cjs'); run('tests/quiz-import.cjs'); run('tests/attempt-import.cjs');
      run('tests/media.cjs'); run('tests/word-safe.cjs'); run('tests/personal-sync.cjs'); run('tests/group-study.cjs');
    }
  } else {
    for(const file of files(root)) run(file, '--check');
    const index = fs.readFileSync(path.join(root,'index.html'),'utf8');
    const version = JSON.parse(fs.readFileSync(path.join(root,'version.json'),'utf8')).version;
    const meta = index.match(/<meta\s+name=["']app-version["']\s+content=["']([^"']+)["']/i)?.[1];
    if(!version || meta !== version) throw Error('version.json and app-version mismatch');
    const refs = [...index.matchAll(/(?:src|href)=["']([^"'?]+\.(?:js|css))(?:\?v=([^"'&]+))?["']/gi)];
    for(const [,name] of refs) {
      if (/^(?:https?:|\/\/)/i.test(name)) continue;
      if(!fs.existsSync(path.join(root,name))) throw Error('Missing local asset: '+name);
    }
    for(const changed of args) {
      const name = changed.replace(/^\.\//,'');
      const matching = refs.filter(r => r[1].replace(/^\.\//,'') === name);
      if(matching.length && matching.some(r => r[2] !== version)) throw Error('Stale asset version: '+name);
    }
    console.log('PASS frontend syntax and release asset consistency:',version);
  }
} catch(e) {console.error(e.message);process.exitCode=1;}

