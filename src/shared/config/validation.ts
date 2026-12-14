import { z } from 'zod';

// Configure before App imports create schemas: strict CSP also blocks JIT probes.
z.config({ ...z.locales.ru(), jitless: true });
export { z };
