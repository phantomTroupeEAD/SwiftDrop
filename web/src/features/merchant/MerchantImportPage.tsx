import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { queryClient } from '@/app/providers/QueryProvider';
import { Button } from '@/shared/components/ui/button';
import { PortalLayout } from '@/features/customer-merchant/portal/PortalLayout';
import { MerchantOrderImport } from '@/features/customer-merchant/portal/MerchantOrderImport';

export function MerchantImportPage() {
  const { accessToken } = useAuth();

  return (
    <PortalLayout
      title="Upload orders"
      subtitle="Import 1 to 100 orders from a CSV spreadsheet and print QR labels"
      profile="merchant"
    >
      <div className="mb-4">
        <Button asChild variant="ghost" size="sm" className="gap-1.5 rounded-full px-3 text-text-muted">
          <Link to="/portal/merchants/orders">
            <ArrowLeft className="size-4" strokeWidth={1.5} />
            Back to orders
          </Link>
        </Button>
      </div>

      <MerchantOrderImport
        token={accessToken}
        onComplete={() => {
          void queryClient.invalidateQueries({ queryKey: ['parcels', 'merchant'] });
        }}
      />
    </PortalLayout>
  );
}
