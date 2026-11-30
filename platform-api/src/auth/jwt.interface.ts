import { UserRole } from 'src/user/user-role';

export interface JwtPayload {
  application?: string;
  realm?: string;
  email: string;
  userId: number;
  role: UserRole;
  familyId?: string;
  exp?: number;
}
