import React from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import AdminContainer from './AdminContainer.tsx';
import DataGrid from '#components/DataGrid.tsx';
import Button from '#components/Button.tsx';
import { jobRunnersQuery } from '../../queries.ts';

const JobRunnersAdmin = () => {
  const { data, isFetching, refetch } = useSuspenseQuery({
    ...jobRunnersQuery(),
    refetchInterval: 15000
  });
  return (
    <AdminContainer title="Job Runners" icon="material-list_alt">
      {data.length ? (
        <DataGrid
          value={data}
          itemPrimaryKey="id"
          columns={[
            { key: 'id', caption: 'Runner' },
            { key: 'endpoint', caption: 'Endpoint' },
            { key: 'status', caption: 'Health' },
            {
              caption: 'Running / Limit',
              renderer: ({ value }) => (
                <>
                  {value.running ?? '–'} / {value.maxConcurrency}
                </>
              )
            },
            {
              caption: 'CAD Plug-ins',
              renderer: ({ value }) => (
                <>
                  {value.plugins
                    .map(p => p.pluginName + ' v' + p.version)
                    .join(', ') || '–'}
                </>
              )
            }
          ]}
        />
      ) : (
        <p>No job runners are configured.</p>
      )}
      <Button
        icon="material-refresh"
        onClick={() => refetch()}
        disabled={isFetching}
      >
        Refresh
      </Button>
    </AdminContainer>
  );
};

export default JobRunnersAdmin;
