import { cookies } from 'next/headers';
import { ROLES, isRoleId, type RoleId } from './roles';

export function getRole(): RoleId {
  const v = cookies().get('role')?.value;
  return v && isRoleId(v) ? v : 'owner';
}
export const getRoleDef = () => ROLES[getRole()];
