'use client';

import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { TargetAllocationView } from '@/components/investments/TargetAllocationView';

export default function TargetAllocationPage() {
  return (
    <ProtectedRoute>
      <TargetAllocationView />
    </ProtectedRoute>
  );
}
