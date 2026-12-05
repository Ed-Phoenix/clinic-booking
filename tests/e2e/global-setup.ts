import { execSync } from 'node:child_process';

/** Every run starts from the same demo data (and with no rate-limit counters). */
export default function globalSetup() {
  execSync('npm run db:seed', { stdio: 'inherit' });
}
