// Older multipart uploads decoded UTF-8 filenames as Latin-1. Repair only
// reversible valid UTF-8 sequences; never rewrite the stored source record.
export function displayName(value){
 const name=String(value??'');
 if(!name||[...name].some(c=>c.charCodeAt(0)>255))return name;
 try{return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(name,c=>c.charCodeAt(0)));}catch{return name;}
}
