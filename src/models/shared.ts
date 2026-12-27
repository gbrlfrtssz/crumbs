import { z } from 'zod'

const date = z.iso.datetime()
/** Fields every record that can change carries, for sync and later multi-user. */
export const recordBase = {
  id: z.uuid(), ownerId: z.string().min(1).max(80), deviceId: z.uuid(),
  revision: z.number().int().min(1), createdAt: date, updatedAt: date, deletedAt: date.nullable(),
}
export type RecordBase = z.infer<z.ZodObject<typeof recordBase>>
export type Details<T extends RecordBase> = Omit<T, keyof RecordBase>
