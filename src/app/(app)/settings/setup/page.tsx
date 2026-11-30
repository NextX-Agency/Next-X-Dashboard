import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { PageHeader } from '@/components/patterns/page-header';
import { BusinessSetupEditor } from '@/components/settings/business-setup-editor';
import { Button } from '@/components/ui/button';
import { setupValues } from '@/lib/business-setup';
import { getCurrentMember } from '@/server/auth';
import { getBusinessSetup } from '@/server/queries/business-setup';

// Staff pages read live, per-member data behind sign-in: blocking routes by design.
export const instant = false;

export const metadata: Metadata = { title: 'Business setup' };

export default async function BusinessSetupPage() {
  await connection();
  const [member, setup] = await Promise.all([getCurrentMember(), getBusinessSetup()]);
  const previous = setup.history[0] ?? null;
  return (
    <>
      <PageHeader
        title="Business setup"
        description="Choose which tools your team uses and what the Overview puts first. Changes are previewed before they apply, recorded in the activity log, and can be undone."
        action={
          <Button asChild variant="ghost">
            <Link href={'/settings' as Route}>Back to settings</Link>
          </Button>
        }
      />
      <div className="mx-auto w-full max-w-[920px]">
        <BusinessSetupEditor
          values={setupValues(setup)}
          revision={setup.revision}
          savedAt={setup.savedAt}
          savedBy={setup.savedBy}
          previous={previous}
          canEdit={member?.role === 'owner'}
        />
      </div>
    </>
  );
}
