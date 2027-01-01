
// url shim for Cloudflare Workers (no Node 'url' module)
export const domainToASCII = (s) => typeof s==='string' ? s.split('.').map(x=>x.trim()).join('.') : s;

