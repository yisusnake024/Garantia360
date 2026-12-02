import { z } from 'zod';
import { paginationQuerySchema } from './common.ts';

export const notificationsQuerySchema = paginationQuerySchema.extend({
  unreadOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
});

export type NotificationsQuery = z.infer<typeof notificationsQuerySchema>;
