import {
  LayoutDashboard,
  Users,
  GraduationCap,
  FileText,
  CodeSquareIcon,
  FlaskConical,
  Puzzle,
} from 'lucide-react';
import { Route } from '@/app/routes';

export const TEACHER_ROUTES = [
  {
    href: '/modules',
    label: 'Módulos',
    icon: Puzzle,
  },
  {
    href: '/admin/classes',
    label: 'Turmas',
    icon: GraduationCap,
  },
  {
    href: Route.AdminAssignments,
    label: 'Atividades',
    icon: FileText,
  },
  {
    href: Route.AdminTemplate,
    label: 'Templates',
    icon: CodeSquareIcon,
  },
  {
    href: Route.AdminAttempts,
    label: 'Tentativas de testes',
    icon: FlaskConical,
  },
];

export const ADMIN_ROUTES = [
  {
    href: '/admin',
    label: 'Painel',
    icon: LayoutDashboard,
  },
  {
    href: '/admin/users',
    label: 'Usuários',
    icon: Users,
  },
  ...TEACHER_ROUTES
];
