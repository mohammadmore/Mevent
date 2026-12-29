import { loadSettings, needsSetup } from './src/setup/settings';

// The program starts here. Settings come from the host's environment variables or from
// settings.env / .env next to the program. A site without a database yet shows the setup page.
// The site itself is imported afterwards, because its modules read their settings when they load.
async function main() {
  loadSettings();
  if (needsSetup()) (await import('./src/setup/setupServer')).startSetup();
  else await (await import('./src/server/start')).startServer();
}

// A server without its database is no use: stop with an error so that the service manager tries again.
main().catch((err) => {
  console.error('The server could not start:', err);
  process.exit(1);
});
