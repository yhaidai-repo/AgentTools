const http = require("http");

const port = Number(process.env.PORT);
const upstreamUrl = process.env.UPSTREAM_URL;

async function relayUpstream(response) {
  try {
    const upstream = await fetch(upstreamUrl);

    response.writeHead(upstream.status, { "content-type": "application/json" });
    response.end(await upstream.text());
  } catch (error) {
    response.writeHead(502);
    response.end(`upstream not reachable: ${error.message}`);
  }
}

http
  .createServer((request, response) => {
    if (request.url === "/health") {
      response.end("ok");

      return;
    }

    relayUpstream(response);
  })
  .listen(port, () => console.log(`web listening on ${port}, upstream ${upstreamUrl}`));
