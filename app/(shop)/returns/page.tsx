import type { Metadata } from 'next';
import { PolicyPage } from '@/components/features/policy/policy-page';

export const metadata: Metadata = { title: '退換貨政策' };

export default function Page() {
  return <PolicyPage slug="returns" />;
}
