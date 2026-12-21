import { redirect } from 'next/navigation';

/** The back office opens on today's overview (補充 US-13.4). */
export default function AdminIndex() {
  redirect('/admin/analytics');
}
