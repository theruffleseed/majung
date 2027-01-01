// CloudLinux Setup Node.js App (Passenger) entry point.
// Passenger only loads a .js startup file; the real server is an ES module.
import("./apps/web/server.mjs").catch((error) => {
  console.error(error);
  process.exit(1);
});
