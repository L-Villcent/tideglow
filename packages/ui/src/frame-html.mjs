// The document of the hidden frame that starts the worker. build.mjs also writes it to dist/frame.html, for pages that do not allow inline scripts
const POLICY = "default-src 'none'; script-src 'wasm-unsafe-eval' 'nonce-N'; worker-src blob:"
const BOOT = `onmessage=(e)=>{onmessage=null;const p=e.ports[0];let w;p.postMessage({here:1});try{w=new Worker(URL.createObjectURL(new Blob([e.data],{type:'text/javascript'})))}catch(x){p.postMessage({broken:String(x)});return}
w.onmessage=(m)=>p.postMessage({m:m.data});w.onerror=(x)=>p.postMessage({broken:x.message||'worker'});p.onmessage=(m)=>w.postMessage(m.data)}`

/** @param {string} nonce @returns {string} */
export const frameHTML = (nonce) =>
  `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY.replace('N', nonce)}"><script nonce="${nonce}">${BOOT}</script>`
