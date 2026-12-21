import type { Metadata } from 'next';
import { PolicyPage } from '@/components/features/policy/policy-page';

export const metadata: Metadata = { title: '服務條款' };

export default function Page() {
  return <PolicyPage slug="terms" />;
}
