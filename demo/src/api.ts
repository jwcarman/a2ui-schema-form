// How the page reaches the demo's host: over HTTP to the dev server, or, in the Pages build, a call into the host
// running in the page (src/browser/host.ts). Every component goes through here, so both behave the same.
export async function api(path: string, body?: unknown): Promise<any> {
  if (import.meta.env.VITE_HOST_IN_PAGE === "true") {
    const { host } = await import("./browser/host");
    return JSON.parse(
      JSON.stringify(await host(new URL(path, window.location.href), (body ?? {}) as Record<string, unknown>)),
    );
  }
  const res = await fetch(path, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) });
  return res.json();
}
