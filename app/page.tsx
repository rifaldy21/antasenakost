import { redirect } from 'next/navigation';
import { getRoleDef } from '@/lib/session';
export default async function Home() { redirect((await getRoleDef()).home); }
