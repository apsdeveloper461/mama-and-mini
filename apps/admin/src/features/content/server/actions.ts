'use server';

import { announcementSettingSchema, type AnnouncementSetting } from '@mm/contracts';
import { revalidatePath } from 'next/cache';
import { failure, issuesToFieldErrors, type ActionResult } from '@/lib/action-result';
import { adminApi } from '@/lib/api';

/** Content editors (content:write); the storefront refreshes as soon as this is saved. */
export async function saveAnnouncement(
  input: AnnouncementSetting,
): Promise<ActionResult<AnnouncementSetting>> {
  const parsed = announcementSettingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, fieldErrors: issuesToFieldErrors(parsed.error.issues) };
  try {
    const saved = await adminApi<AnnouncementSetting>('/v1/admin/content/announcement', {
      method: 'PUT',
      body: parsed.data,
    });
    revalidatePath('/homepage');
    return { ok: true, data: saved };
  } catch (error) {
    return failure(error);
  }
}
