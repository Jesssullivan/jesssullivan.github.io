#!/usr/bin/env node
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'build');
const port = Number(process.argv[3] ?? process.env.PORT ?? 3000);

if (!existsSync(root) || !statSync(root).isDirectory()) {
	console.error(`Static build root does not exist: ${root}`);
	process.exit(1);
}

// Exercise the exact attachment rules in the built Pages artifact. The site
// emits only literal paths and never needs a wildcard or a header rewrite.
const headerFile = join(root, '_headers');
const headers = new Map();
if (existsSync(headerFile)) {
	for (const rule of readFileSync(headerFile, 'utf8').trim().split('\n\n')) {
		const [path, ...lines] = rule.split('\n');
		const values = {};
		for (const line of lines) {
			const field = /^  (Content-Type|X-Content-Type-Options|Content-Security-Policy|Content-Disposition): (.+)$/i.exec(line);
			if (!field) throw new Error(`Unsupported attachment header at ${path}`);
			values[field[1].toLowerCase()] = field[2];
		}
		headers.set(path, values);
	}
}

const server = createServer((request, response) => {
	const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
	const candidates = candidatePaths(url.pathname);
	let filePath = candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
	let status = 200;

	if (!filePath) {
		filePath = join(root, '404.html');
		status = 404;
	}

	if (!filePath || !existsSync(filePath)) {
		response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
		response.end('not found');
		return;
	}

	response.writeHead(status, {
		'content-type': contentType(filePath),
		...(status === 200 ? headers.get(url.pathname) : undefined),
	});
	createReadStream(filePath).pipe(response);
});

// The server never closes an idle keep-alive connection (TIN-8867). Node closes one after about
// five seconds idle by default. Playwright's route.fetch keeps its sockets with no idle limit of
// its own. On a busy two-CPU runner the client can write a request into a socket the server has
// just closed, and route.fetch fails with "socket hang up". Every client of this loopback server
// is the test run, and the run ends by stopping the server, so an idle socket costs nothing.
server.keepAliveTimeout = 0;

server.listen(port, '127.0.0.1', () => {
	// Port 0 asks for any free port: print the one the server got.
	console.log(`Serving ${root} at http://127.0.0.1:${server.address().port}`);
});

function candidatePaths(pathname) {
	const decoded = decodeURIComponent(pathname);
	const clean = normalize(decoded).replace(/^(\.\.[/\\])+/, '');
	const relative = clean === sep ? '' : clean.replace(/^[/\\]/, '');
	const base = resolve(root, relative);

	if (!base.startsWith(root)) {
		return [];
	}

	if (decoded.endsWith('/')) {
		return [join(base, 'index.html')];
	}

	const candidates = [base];
	if (!extname(base)) {
		candidates.push(`${base}.html`);
	}
	candidates.push(join(base, 'index.html'));
	return candidates;
}

function contentType(path) {
	switch (extname(path)) {
		case '.avif':
			return 'image/avif';
		case '.css':
			return 'text/css; charset=utf-8';
		case '.html':
			return 'text/html; charset=utf-8';
		case '.js':
			return 'text/javascript; charset=utf-8';
		case '.json':
			return 'application/json; charset=utf-8';
		case '.pdf':
			return 'application/pdf';
		case '.png':
			return 'image/png';
		case '.svg':
			return 'image/svg+xml';
		case '.webp':
			return 'image/webp';
		case '.xml':
			return 'application/xml; charset=utf-8';
		default:
			return 'application/octet-stream';
	}
}
