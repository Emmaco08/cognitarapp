// Only the local Flask host supplies this marker. Every request still requires
// a verified staff session on that host. Never fall back to the Internet.
export const studio = typeof document !== 'undefined' && !!document.querySelector('meta[name="ct-studio"]');
export const csrf = studio ? document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content : null;
export function servicePath(path: string) {
  if (!studio) return path;
  const prefix = '/api/v1/ai/copilot-';
  if (!path.startsWith(prefix)) return path;
  const name = path.slice(prefix.length);
  return '/api/copilot/' + (name === 'agent' ? 'chat' : name);
}

const files = new Map<string, {attachment: unknown; expires: number}>();
export async function stageFile(file: {filename: string; data_url?:string; file_base64?:string; mime_type?:string; signal?:AbortSignal}) {
  const data = file.data_url || 'data:' + (file.mime_type || 'application/octet-stream') + ';base64,' + file.file_base64;
  const raw = atob(data.slice(data.indexOf(',') + 1));
  const binary = Uint8Array.from(raw, c => c.charCodeAt(0));
  const blob = new Blob([binary], {type:file.mime_type || 'application/octet-stream'});
  const body = new FormData();
  body.append('file',blob,file.filename);
  const response = await fetch('/api/copilot/upload',{method:'POST', body, headers:csrf?{'X-CSRFToken':csrf}:{}, signal:file.signal});
  const result = await response.json();
  if (!response.ok || !result.ok || !result.attachment) throw Error(result.message || 'Cannot read this file.');
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), x=>x.toString(16).padStart(2,'0')).join('');
  const expires = Date.now()+900000;
  for (const [key,value] of files) if (value.expires <= Date.now()) files.delete(key);
  files.set(id,{attachment:result.attachment,expires});
  return {ok:true as const,upload_id:id,state:'ready' as const,filename:file.filename,mime_type:blob.type,
    kind:blob.type.startsWith('image')?'image':blob.type==='application/pdf'?'pdf':'document',preview_available:true,size_bytes:blob.size,expires_at:new Date(expires).toISOString()};
}
export function forgetFile(id:string) { files.delete(id); return {ok:true}; }
export function localAttachments(ids:string[]) {
  return ids.map(id=>{
    const file=files.get(id);
    if (!file || file.expires<=Date.now()) throw Error('Please attach the file again.');
    return file.attachment;
  });
}
