import React from "react";
import { formatDate, statusLabel } from "../../lib/format";
import { useApi } from "../../lib/hooks";
import { ErrorState } from "../../components/ui/EmptyState";
import { PageLoader } from "../../components/ui/Skeleton";
import { AdminHead, Panel, Table } from "./ui";

interface Entry { id: string; actor_email: string; action: string; entity_type: string; entity_id: string | null; details: Record<string, unknown> | null; created_at: string }

export const AuditPage: React.FC = () => {
  const { data, error, reload } = useApi<Entry[]>("/admin/audit-logs");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <PageLoader />;
  return (
    <>
      <AdminHead title="Audit log" />
      <Panel title="The latest 200 staff actions">
        <Table rows={data} rowKey={(e) => e.id} empty="No staff actions recorded yet." columns={[
          { head: "When", cell: (e) => <span className="whitespace-nowrap">{formatDate(e.created_at, true)}</span> },
          { head: "Who", cell: (e) => e.actor_email },
          { head: "What", cell: (e) => statusLabel(e.action) },
          { head: "Details", cell: (e) => <span className="text-taupe">{Object.entries(e.details ?? {}).map(([k, v]) => `${statusLabel(k)}: ${Array.isArray(v) ? v.join(" to ") : String(v)}`).join(". ")}</span> },
        ]} />
      </Panel>
    </>
  );
};
