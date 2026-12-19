// Offline authentication regression entry point. The profile harness supplies
// synthetic identities, an in-memory SDK and disposable storage. No live mode.
//
// A separately approved integration suite on a disposable test project would
// still need to verify registration, sign-in, a server save/read round trip,
// rejection of cross-account reads and writes, and cleanup of test records.
// Keep real adapters and project configuration out of this command.
if (process.argv.length > 2) throw new Error('Offline auth checks accept no arguments.');
await import('./offline/auth-guard.test.mjs');
