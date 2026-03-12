const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 4000);

export function createServer() {
  return {
    host,
    port,
    status: "ready"
  };
}

if (process.argv[1] && process.argv[1].endsWith("server.js")) {
  const server = createServer();

  console.log(`API scaffold ready on ${server.host}:${server.port}`);
}
