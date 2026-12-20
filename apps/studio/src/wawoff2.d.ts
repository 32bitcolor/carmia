declare module "wawoff2" {
  export function compress(buf: Uint8Array): Promise<Uint8Array>;
  export function decompress(buf: Uint8Array): Promise<Uint8Array>;
}
