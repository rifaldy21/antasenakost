import { cookies } from 'next/headers';
import { isRoleId, resolveDef, type RoleId } from './roles';

export function getRole(): RoleId {
  const v = cookies().get('role')?.value;
  return v && isRoleId(v) ? v : 'owner';
}
export const getUid = () => cookies().get('uid')?.value;
export const getRoleDef = () => resolveDef(getRole(), getUid());
