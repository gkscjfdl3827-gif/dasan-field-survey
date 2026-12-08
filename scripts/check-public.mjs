import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const problems=[];
for(const path of files){
 if(/(^|\/)(data|downloads|node_modules|build|\.dart_tool)\//.test(path)||/(^|\/)\.env$|(^|\/)config\.json$|\.(apk|aab|jks|keystore|db|sqlite|pdf)$/i.test(path))problems.push(path+': forbidden runtime/data file');
 if(/\.(png|jpg|jpeg|ttf|hwpx|jar)$/i.test(path))continue;
 const text=fs.readFileSync(path,'utf8');
 if(/sb_(?:secret|publishable)_[A-Za-z0-9_-]{16,}|KakaoAK\s+[a-f0-9]{16,}|https:\/\/[a-z]{20}\.supabase\.co|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text))problems.push(path+': possible credential');
}
if(problems.length){console.error(problems.join('\n'));process.exit(1);}
console.log(`Public-source check passed (${files.length} files). Binary templates require separate content review.`);
