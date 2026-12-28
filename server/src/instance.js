// Instance URLs are typed in by users, so every outgoing request is checked against SSRF.
import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns';
import { BlockList, isIP } from 'node:net';

const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT = 30_000;

const reserved = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) reserved.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]]) reserved.addSubnet(net, bits, 'ipv6');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(ip) {
  if (isIP(ip) === 4) return !reserved.check(ip, 'ipv4');
  if (isIP(ip) === 6) return globalV6.check(ip, 'ipv6') && !reserved.check(ip, 'ipv6');
  return false;
}

const bare = (hostname) => hostname.replace(/^\[|\]$/g, '');
const isTrusted = (url, trustedHosts) => trustedHosts.includes(bare(url.hostname));

/** Turns user input into a base URL such as https://host or https://host/forgejo. */
export function normalizeInstance(input, trustedHosts = []) {
  let value = String(input ?? '').trim();
  if (!value || value.length > 200) throw new Error('Enter the address of your Forgejo instance.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;
  let url;
  try { url = new URL(value); } catch { throw new Error('This is not a valid address.'); }
  const trusted = isTrusted(url, trustedHosts);
  if (url.protocol !== 'https:' && !(trusted && url.protocol === 'http:')) throw new Error('The instance must use https://.');
  if (url.username || url.password || url.search || url.hash) throw new Error('Use the plain instance address, without login data or parameters.');
  const host = bare(url.hostname);
  if (!trusted && isIP(host) && !isPublicAddress(host)) throw new Error('This address is not publicly reachable.');
  return `${url.origin}${url.pathname.replace(/\/+$/, '').replace(/\/api\/v1$/, '')}`;
}

// Runs at connect time, so the address that was checked is the one that gets used.
function publicLookup(hostname, options, callback) {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) {
      return callback(new Error(`${hostname} is not a public address`));
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

/** Minimal HTTP request: no redirects, size and time limits, private networks only for trusted hosts. */
export function request(target, { method = 'GET', headers, body, trustedHosts = [] } = {}) {
  return new Promise((resolve, reject) => {
    const trusted = isTrusted(target, trustedHosts);
    const host = bare(target.hostname);
    if (!trusted && isIP(host) && !isPublicAddress(host)) return reject(new Error(`${host} is not a public address`));
    const req = (target.protocol === 'http:' ? http : https).request(target, {
      method,
      headers: { ...headers, ...(body && { 'content-length': Buffer.byteLength(body) }) },
      signal: AbortSignal.timeout(TIMEOUT),
      ...(!trusted && { lookup: publicLookup }),
    }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BYTES) req.destroy(new Error('Response too large, use page/limit or a narrower request'));
        else chunks.push(chunk);
      });
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}
