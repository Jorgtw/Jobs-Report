const files = new Map<string, Blob>();
export const supabase = {storage:{from(bucket:string){if(bucket!=='communication-photos') throw Error('Wrong bucket');return {
 async upload(path:string,blob:Blob){if(files.has(path))return {error:Error('Duplicate')};files.set(path,blob);return {error:null};},
 async list(folder:string,{offset,limit}:{offset:number;limit:number}){return {data:[...files.keys()].filter(k=>k.startsWith(folder+'/')).map(k=>({name:k.slice(folder.length+1)})).slice(offset,offset+limit),error:null};},
 async download(path:string){return {data:files.get(path)||null,error:files.has(path)?null:Error('Missing')};}
};}}};
