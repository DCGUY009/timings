/** Local development server: `npm run dev` -> http://localhost:8787 */
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { handleRequest } from '../src/app';

// Env is read lazily on the first request, so loading it here is early enough.
try {
  process.loadEnvFile('.env');
} catch {
  console.warn('No Backend/.env file found, using the current environment');
}

const port = Number(process.env.PORT ?? 8787);

createServer(async (req, res) => {
  try {
    const url = `http://${req.headers.host ?? `localhost:${port}`}${req.url ?? '/'}`;
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const request = new Request(url, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: hasBody ? (Readable.toWeb(req) as ReadableStream) : undefined,
      // @ts-expect-error Node's fetch requires duplex for streamed bodies
      duplex: 'half',
    });
    const response = await handleRequest(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (err) {
    console.error(err);
    res.writeHead(500).end();
  }
}).listen(port, () => console.log(`Timings API listening on http://localhost:${port}`));
