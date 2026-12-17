// v16：/api/proxy 端口与协议策略单元测试（node 直跑，不经浏览器）
// node tests/v16-proxy.mjs
import { onRequest } from '../functions/api/proxy.js';
let pass = 0, fail = 0;
const ok = (n, c, d) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (d ? ' :: ' + d : '')); c ? pass++ : fail++; };
const SELF = 'https://posewear.pages.dev';
async function call(target, headers = {}, withOrigin = true) {
  const h = new Headers(headers);
  if (withOrigin) h.set('origin', SELF);
  if (target) h.set('x-target-url', target);
  const req = new Request(SELF + '/api/proxy', { method: 'POST', headers: h, body: '{}' });
  const r = await onRequest({ request: req, env: {} });
  const t = await r.text().catch(() => '');
  return { status: r.status, body: t.slice(0, 120) };
}
let forwarded, fetchCount = 0;
globalThis.fetch = async (url, init) => { fetchCount++; forwarded = init.headers; return new Response('{}') };
let r = await call('https://example.com:8443/v1/images/generations', { 'x-proxy-custom': '1', 'cookie':'test-cookie', 'authorization':'Bearer test-only', 'x-unrelated':'test' });
ok('custom https 非443 端口放行', r.status === 200, r.status + ' ' + r.body);
ok('只转发上游必需的请求头', forwarded.get('authorization') === 'Bearer test-only' && !forwarded.has('cookie') && !forwarded.has('x-unrelated'));
r = await call('https://other.example/v1/models', { 'x-proxy-custom':'1' });
ok('任意公网中转可放行', r.status === 200, r.status + ' ' + r.body);
r = await call('https://192.0.1.1/v1/models', { 'x-proxy-custom':'1' });
ok('未分配给特殊用途的 192.0/16 公网地址可放行', r.status === 200, r.status + ' ' + r.body);
r = await call('https://192.0.0.9/v1/models', { 'x-proxy-custom':'1' });
ok('IANA 全球可达的 192.0.0.9 可放行', r.status === 200, r.status + ' ' + r.body);
r = await call('https://192.0.0.10/v1/models', { 'x-proxy-custom':'1' });
ok('IANA 全球可达的 192.0.0.10 可放行', r.status === 200, r.status + ' ' + r.body);
r = await call('https://[2606:4700:4700::1111]:8443/v1/models', { 'x-proxy-custom':'1' });
ok('公网 IPv6 中转可放行', r.status === 200, r.status + ' ' + r.body);
r = await call('http://example.com:8080/v1/images/edits', { 'x-proxy-custom': '1' });
ok('custom http 非443 端口放行', r.status === 200, r.status + ' ' + r.body);
r = await call('https://api.openai.com:8443/v1/images/generations', {});
ok('官方域名带端口仍拒绝', r.status === 400, r.status + ' ' + r.body);
for (const [label, host] of [
  ['10/8','10.0.0.1'], ['172.16/12 起点','172.16.0.0'], ['172.16/12 终点','172.31.255.255'],
  ['192.168/16','192.168.1.5'], ['loopback','127.0.0.1'], ['link-local','169.254.1.1'],
  ['unspecified','0.0.0.0'], ['shared','100.64.0.1'], ['multicast','224.0.0.1'],
  ['保留地址','240.0.0.1'], ['IPv4 缩写形式','127.1'], ['整数 IPv4','2130706433'],
]) {
  const before = fetchCount;
  r = await call(`https://${host}:8188/v1/images/generations`, { 'x-proxy-custom': '1' });
  ok(`自定义 ${label} 地址拒绝且不请求上游`, r.status === 403 && fetchCount === before, r.status + ' fetches=' + (fetchCount - before));
}
for (const host of ['192.0.0.1','192.0.0.8','192.0.0.11','192.0.2.1','192.88.99.1']) {
  const before = fetchCount;
  r = await call(`https://${host}/v1/models`, { 'x-proxy-custom': '1' });
  ok(`自定义特殊用途 IPv4 ${host} 拒绝且不请求上游`, r.status === 403 && fetchCount === before, r.status + ' fetches=' + (fetchCount - before));
}
r = await call('https://[2001:db8::1]/v1/models', { 'x-proxy-custom':'1' });
ok('IPv6 文档地址拒绝', r.status === 403, r.status + ' ' + r.body);
r = await call('https://example.com:8443/v1/chat/completions', { 'x-proxy-custom': '1' });
ok('自定义非图片路径仍拒绝', r.status === 403, r.status + ' ' + r.body);
r = await call('https://example.com/v1/images/generations', { 'x-proxy-custom': '1' }, false);
ok('无同源来源仍拒绝', r.status === 403, r.status + ' ' + r.body);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
