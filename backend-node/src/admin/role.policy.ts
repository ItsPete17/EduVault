import { Actor } from '../auth/auth.guard';
import { Transaction } from '../database/database.module';
import { conflict } from '../common/errors';

export async function validateRoleChange(tx: Transaction, user: Actor, role: 'student' | 'lecturer'): Promise<void> {
  if (role === user.role) return;
  if (role === 'student' && user.role === 'lecturer' && await tx.resources.count({ where: { uploader_id: user.id } })) {
    throw conflict('This lecturer owns resources (including archived resources). Resolve ownership before demotion; no automatic transfer is permitted.');
  }
  const blocked = role === 'student'
    ? await tx.course_instructors.count({ where: { user_id: user.id, is_active: true } })
    : await tx.course_enrollments.count({ where: { user_id: user.id, status: { in: ['active', 'pending'] } } });
  if (blocked) throw conflict("Resolve active teaching assignments or student enrollments before changing this account's role.");
}
