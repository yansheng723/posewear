// 衣姿 PoseWear 转发代理（v11）：只转发、不记录、不存储任何请求内容或密钥。
// 限制：① 只接受本站页面发起的请求（Origin / Referer 同源）；② 官方接口只走标准 https；
// 自定义中转必须带 x-proxy-custom: 1 且路径符合图片接口格式，可用 http/https 任意端口（内网地址除外）；
// ③ 结果图片只从官方结果 CDN 下载；④ 每 IP 频率限制；⑤ 只转发服务商必需的请求头。
const API_PATH=/^\/(api\/v3|v\d+(beta|alpha)?)\/(images\/(edits|generations)|models(\/[^/]+(:generateContent)?)?)$/;
const OFFICIAL=[/^api\.x\.ai$/,/^api\.openai\.com$/,/^generativelanguage\.googleapis\.com$/,/^ark\.[a-z0-9-]+\.volces\.com$/,/^ark\.[a-z0-9-]+\.bytepluses\.com$/];
const IMG_HOSTS=[/^oaidalleapiprodscus\.blob\.core\.windows\.net$/,/(^|\.)volces\.com$/,/(^|\.)bytepluses\.com$/,/(^|\.)googleusercontent\.com$/];
const FORWARD = ['accept', 'content-type', 'authorization', 'x-goog-api-key'];
// 每个 isolate 的内存限流（尽力而为）；正式防护建议在 Cloudflare 控制台为 /api/proxy 加速率限制规则。
const RL=new Map(),WIN=60e3,MAX_API=20,MAX_IMG=40;
function limited(ip,kind){const now=Date.now(),k=kind+'|'+ip;let e=RL.get(k);if(!e||now-e.t>WIN){e={t:now,n:0};RL.set(k,e)}e.n++;
  if(RL.size>5000)for(const[x,v]of RL)if(now-v.t>WIN)RL.delete(x);return e.n>(kind==='img'?MAX_IMG:MAX_API)}
// 同一机房内共享的计数（Cache API，近似值，非原子）
async function cacheCount(ip,kind,ctx){try{const c=caches.default,m=Math.floor(Date.now()/WIN),key=new Request(`https://rl.invalid/${kind}/${encodeURIComponent(ip)}/${m}`);
  const r=await c.match(key),n=(r?+(await r.text())||0:0)+1;const p=c.put(key,new Response(String(n),{headers:{'cache-control':'max-age=120'}}));await p;return n}catch(e){return 0}}
async function over(ip,kind,ctx){const mem=limited(ip,kind);const n=await cacheCount(ip,kind,ctx);return mem||n>(kind==='img'?MAX_IMG:MAX_API)}
function sameSite(req){const self=new URL(req.url).origin;for(const h of['origin','referer']){const v=req.headers.get(h);if(v){try{return new URL(v).origin===self}catch(e){return false}}}return false}
function nonPublicIpv6(host){
  const raw=host.slice(1,-1).toLowerCase();
  if(raw.includes('.'))return true;
  const halves=raw.split('::');if(halves.length>2)return true;
  const left=halves[0]?halves[0].split(':'):[],right=halves.length===2&&halves[1]?halves[1].split(':'):[];
  if([...left,...right].some(x=>! /^[0-9a-f]{1,4}$/.test(x)))return true;
  const missing=8-left.length-right.length;if(halves.length===1?missing!==0:missing<1)return true;
  const words=[...left.map(x=>parseInt(x,16)),...Array(missing).fill(0),...right.map(x=>parseInt(x,16))];
  const [a,b]=words;
  // Only global-unicast space is eligible; also exclude protocol and documentation allocations.
  return a<0x2000||a>=0x4000||a===0x2001&&(b<=0x01ff||b===0x0db8)||a===0x2002||a===0x3fff&&b<=0x0fff;
}
function nonPublicIp(host){
  if(host.startsWith('['))return nonPublicIpv6(host);
  const parts=host.split('.');if(parts.length!==4||parts.some(x=>!/^\d+$/.test(x)))return false;
  const a=parts.map(Number);if(a.some(x=>x>255))return false;
  const [x,y,z]=a;
  return x===0||x===10||x===127||x>=224||
    (x===100&&y>=64&&y<=127)||(x===169&&y===254)||
    (x===172&&y>=16&&y<=31)||(x===192&&(y===168||(y===0&&(z===2||z===0&&a[3]!==9&&a[3]!==10))||(y===88&&z===99)))||
    (x===198&&(y===18||y===19||y===51&&z===100))||(x===203&&y===0&&z===113);
}
export async function onRequest(ctx){const {request}=ctx;
  if(request.method==='OPTIONS')return new Response(null,{status:204});
  if(!['GET','POST'].includes(request.method))return j(405,'只支持 GET / POST');
  if(!sameSite(request))return j(403,'只接受本站页面发起的请求');
  let t;try{t=new URL(request.headers.get('x-target-url')||'')}catch(e){return j(400,'缺少或无效的 x-target-url')}
  if(t.username||t.password)return j(400,'目标地址不能带账号密码');
  const official0=OFFICIAL.some(r=>r.test(t.hostname));
  if(official0?(t.protocol!=='https:'||(t.port&&t.port!=='443')):!/^https?:$/.test(t.protocol))return j(400,official0?'官方接口地址必须是标准 https 地址':'目标地址必须是 http/https 地址');
  const ip=request.headers.get('cf-connecting-ip')||'0';
  const img=request.headers.get('x-proxy-kind')==='image';
  if(img){if(request.method!=='GET')return j(405,'图片下载只支持 GET');
    if(t.port||!IMG_HOSTS.some(r=>r.test(t.hostname)))return j(403,'该图片地址不在允许范围内');
    if(await over(ip,'img',ctx))return j(429,'请求过于频繁，请稍后再试');
    const r=await fetch(t.toString(),{redirect:'manual'}).catch(()=>null);const ct=r&&r.headers.get('content-type')||'';
    if(!r||!r.ok||!/^image\//.test(ct))return j(502,'结果图片下载失败');return new Response(r.body,{headers:{'content-type':ct,'cache-control':'no-store','x-content-type-options':'nosniff'}})}
  const official=OFFICIAL.some(r=>r.test(t.hostname)),custom=request.headers.get('x-proxy-custom')==='1';
  if(!official&&!custom)return j(403,'该地址不是官方接口；自定义中转需在设置中选择「自定义」');
  const path=t.pathname.replace(/\/+$/,'');
  if(official?!API_PATH.test(path):!/\/(images\/(edits|generations)|models(\/[^/]+(:generateContent)?)?)$/.test(path))return j(403,'该路径不允许通过代理转发');
  if(custom&&(t.hostname==='localhost'||t.hostname.endsWith('.localhost')||nonPublicIp(t.hostname)))return j(403,'不能转发到内网地址');
  if(await over(ip,'api',ctx))return j(429,'请求过于频繁，请稍后再试');
  const h=new Headers();for(const name of FORWARD)if(request.headers.has(name))h.set(name,request.headers.get(name));
  try{const r=await fetch(t.toString(),{method:request.method,headers:h,...(request.method==='POST'?{body:request.body,duplex:'half'}:{}),redirect:'manual'});
    const oh=new Headers();['content-type'].forEach(k=>r.headers.get(k)&&oh.set(k,r.headers.get(k)));oh.set('cache-control','no-store');
    return new Response(r.body,{status:r.status,headers:oh})}
  catch(e){return j(502,'代理无法连接目标服务')}
}
const j=(s,m)=>new Response(JSON.stringify({error:{message:m}}),{status:s,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
