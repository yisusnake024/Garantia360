import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_URL: z.string().optional(),
  GCS_BUCKET_NAME: z.string().trim().optional(),
  PRIVATE_STORAGE_DIR: z.string().trim().default('.private_storage'),
  INITIAL_ADMIN_EMAIL: z.string().trim().optional(),
  GEMINI_API_KEY: z.string().trim().optional(),
  SQL_HOST: z.string().optional(),
  SQL_DB_NAME: z.string().optional(),
  SQL_USER: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid server environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Error en la configuración de variables de entorno del servidor.');
}

export const env = parsed.data;
