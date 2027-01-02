'use client';

import { useState } from 'react';
import { ExportImportCard } from '@/components/email-receipts/ExportImportCard';
import { PurchaseReviewList } from '@/components/import/PurchaseReviewList';

/** The PayPal or Amazon tab of Import Transactions: upload above, review below. */
export function PurchaseImportTab() {
  const [uploads, setUploads] = useState(0);
  return (
    <div className="space-y-6">
      <div className="max-w-xl mx-auto">
        <ExportImportCard onImported={() => setUploads((n) => n + 1)} />
      </div>
      <PurchaseReviewList refreshKey={uploads} />
    </div>
  );
}
