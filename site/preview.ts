import { build } from "./build.ts";

await build();
const root = import.meta.dir + "/dist";
const policy =
  (await Bun.file(root + "/_headers").text()).match(/Content-Security-Policy: (.+)/u)?.[1] ?? "";

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT ?? 4321),
  async fetch(request) {
    let path = new URL(request.url).pathname;
    if (!path.endsWith("/") && !path.includes("."))
      return Response.redirect(new URL(path + "/", request.url));
    if (path.endsWith("/")) path += "index.html";
    const file = Bun.file(root + path);
    const ok = await file.exists();
    return new Response(ok ? file : Bun.file(root + "/404.html"), {
      status: ok ? 200 : 404,
      headers: { "Content-Security-Policy": policy, "Cache-Control": "no-store" },
    });
  },
});
console.info(`Keywright preview at ${server.url}`);
