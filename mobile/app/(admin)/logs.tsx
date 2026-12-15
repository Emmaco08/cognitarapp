import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchLogs } from '../../src/api';
import { Cell, Note, ScreenFrame, TitleBlock, TopBar } from '../../src/components/ui';

export default function AdminAuditLogsScreen() {
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: () => fetchLogs('audit'),
  });

  const logs = data?.audit_logs ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="Audit log" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <TitleBlock
        title="School activity"
        subtitle="Administrative actions, publishing events, and sync history."
      />
      {logs.length === 0 ? (
        <Note text="No audit events recorded yet." />
      ) : (
        logs.map((entry, idx) => (
          <Cell
            key={entry.id}
            icon="clock"
            title={entry.action}
            subtitle={`${entry.actor_name}${entry.details ? ` · ${entry.details}` : ''}`}
            borderTop={idx > 0}
          />
        ))
      )}
    </ScreenFrame>
  );
}
