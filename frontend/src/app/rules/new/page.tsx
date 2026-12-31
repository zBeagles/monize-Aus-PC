'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { RuleEditorScreen } from '@/components/rules/RuleEditorScreen';

export default function NewRulePage() {
  return (
    <ProtectedRoute>
      {/* useSearchParams needs a Suspense boundary at build time. */}
      <Suspense>
        <NewRule />
      </Suspense>
    </ProtectedRoute>
  );
}

function NewRule() {
  const key = useSearchParams().get('suggestion') ?? undefined;
  return <RuleEditorScreen suggestionKey={key} />;
}
