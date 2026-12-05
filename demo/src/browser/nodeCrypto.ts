// The two node:crypto functions the library uses, for the page: the docs site's live demo runs the host in the
// browser. Same algorithm and encoding, so a token minted here verifies in Node and back.
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";

const bytes = (value: string | Uint8Array) => (typeof value === "string" ? new TextEncoder().encode(value) : value);

export function createHmac(algorithm: "sha256", key: string | Uint8Array) {
  if (algorithm !== "sha256") throw new Error(`Only sha256 is available in the page, not ${algorithm}.`);
  const mac = hmac.create(sha256, bytes(key));
  const self = {
    update(data: string | Uint8Array) {
      mac.update(bytes(data));
      return self;
    },
    digest(encoding: "base64url") {
      if (encoding !== "base64url")
        throw new Error(`Only base64url digests are available in the page, not ${encoding}.`);
      const binary = String.fromCharCode(...mac.digest());
      return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    },
  };
  return self;
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) throw new RangeError("Input buffers must have the same byte length");
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= (a[i] as number) ^ (b[i] as number);
  return difference === 0;
}
