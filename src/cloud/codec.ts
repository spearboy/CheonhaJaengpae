// 세이브를 클라우드에 올릴 글자로 바꾼다. JSON(약 260KB)을 gzip하면 40KB 안팎이 된다.
const CHUNK = 0x8000;

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}
function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function pipe(bytes: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(t);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encode(value: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(value));
  if (typeof CompressionStream === 'undefined') return `json:${JSON.stringify(value)}`;
  return `gz:${toBase64(await pipe(json, new CompressionStream('gzip')))}`;
}

export async function decode(text: string): Promise<unknown> {
  if (text.startsWith('json:')) return JSON.parse(text.slice(5));
  if (!text.startsWith('gz:')) throw new Error('알 수 없는 클라우드 세이브 형식');
  const bytes = await pipe(fromBase64(text.slice(3)), new DecompressionStream('gzip'));
  return JSON.parse(new TextDecoder().decode(bytes));
}
