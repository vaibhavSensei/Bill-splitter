// Production start: one server for the API, live updates AND the built
// React app (client/dist). Same as `SERVE_CLIENT=1 node src/index.js`, but
// works the same way on Windows, macOS and Linux.
process.env.SERVE_CLIENT = '1';
await import('../src/index.js');
