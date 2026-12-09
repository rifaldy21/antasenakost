import { redirect } from 'next/navigation';
import { getRoleDef } from '@/lib/session';
export default function Home() { redirect(getRoleDef().home); }
