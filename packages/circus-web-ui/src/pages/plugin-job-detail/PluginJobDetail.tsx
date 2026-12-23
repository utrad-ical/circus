import MyListStar from '#components/MyListStar.tsx';
import classnames from 'classnames';
import u from '#components/utilities.module.css';
import Button from '#components/Button.tsx';
import type {
  CsResultsContextType,
  FeedbackReport
} from '@utrad-ical/circus-ui-kit';
import type {
  PluginJob,
  PluginJobFeedbackCreate,
  PluginJobSearchItem,
  Series
} from '@utrad-ical/circus-api-schema';
import { CsResultsContext } from '@utrad-ical/circus-ui-kit';
import type { DataGridColumnDefinition } from '#components/DataGrid.tsx';
import DataGrid from '#components/DataGrid.tsx';
import DropdownButton from '#components/DropdownButton.tsx';
import FullSpanContainer from '#components/FullSpanContainer.tsx';
import Icon from '#components/Icon.tsx';
import MenuItem from '#components/MenuItem.tsx';
import PatientInfoBox from '#components/PatientInfoBox.tsx';
import PieProgress from '#components/PieProgress.tsx';
import PluginDisplay from '#components/PluginDisplay.tsx';
import SearchResultsView from '#components/SearchResultsView.tsx';
import UserDisplay from '#components/UserDisplay.tsx';
import Dialog from '#components/Dialog.tsx';
import React, {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useState
} from 'react';
import {
  useQueryClient,
  useSuspenseQueries,
  useSuspenseQuery
} from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useLocalList } from '#utils/searchList.ts';
import { api } from '#utils/api.ts';
import { pluginJobQuery, pluginQuery, seriesQuery } from '../../queries.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import {
  FeedbackRenderer,
  PluginRenderer,
  Status,
  Times
} from '../search/SearchResultRenderer.tsx';
import DeleteFeedbackModal from './DeleteFeedbackModal.tsx';
import InvestigateJobModal from './InvestigateJobModal.tsx';
import JobProgress from './JobProgress.tsx';
import MainDisplay from './MainDisplay.tsx';
import PersonalConsensualSwitch from './PersonalConsensualSwitch.tsx';
import loadDisplay from './loadDisplay.ts';
import useFeedback, { actions } from './useFeedback.tsx';
import styles from './PluginJobDetail.module.css';

const Menu: React.FC<{
  onMenuSelect: (selected: any) => void;
}> = React.memo(props => {
  const { onMenuSelect } = props;
  return (
    <DropdownButton
      id="submenu"
      variant="link"
      title={<Icon icon="material-menu" />}
      onSelect={onMenuSelect}
      align="end"
      noCaret
    >
      <MenuItem eventKey="deleteFeedback">
        <Icon icon="material-close" />
        Delete feedback
      </MenuItem>
      <MenuItem eventKey="investigate">
        <Icon icon="material-search" />
        Investigate
      </MenuItem>
    </DropdownButton>
  );
});

const RelevantJobs: React.FC<{
  currentJobId: string;
  patientId: string | undefined;
}> = props => {
  const { currentJobId, patientId } = props;
  const list = useLocalList<PluginJobSearchItem>({
    listName: 'relevantJobs',
    endPoint: 'plugin-jobs',
    filter: patientId ? { 'patientInfo.patientId': patientId } : undefined,
    defaultSort: '-createdAt'
  });

  const RelevantJobsDataView: React.FC<{ value: PluginJobSearchItem[] }> =
    React.memo(props => {
      const { value } = props;
      const columns: DataGridColumnDefinition<PluginJobSearchItem>[] = [
        {
          caption: 'Plugin',
          className: 'plugin',
          renderer: PluginRenderer('xs')
        },
        {
          caption: 'Register/Finish',
          className: 'execution-time',
          renderer: Times('createdAt', 'finishedAt')
        },
        { caption: 'Status', className: 'status', renderer: Status },
        { caption: 'FB', className: 'feedback', renderer: FeedbackRenderer },
        {
          key: 'action',
          caption: '',
          renderer: ({ value }) =>
            currentJobId === value.jobId ? null : (
              <div className="register">
                <Link to="/plugin-job/$jobId" params={{ jobId: value.jobId }}>
                  <Button icon="circus-series" size="small" variant="primary">
                    View
                  </Button>
                </Link>
              </div>
            )
        }
      ];
      return <DataGrid value={value} columns={columns} />;
    });

  return (
    <div style={{ whiteSpace: 'nowrap', margin: '1em' }}>
      <div>Showing jobs from the same patient</div>
      <SearchResultsView
        list={list}
        primaryKey="jobId"
        dataView={RelevantJobsDataView}
      />
    </div>
  );
};

const dataOf = <T,>(results: { data: T }[]) => results.map(r => r.data);

const PluginJobDetail = () => {
  const { jobId } = useParams({ from: '/app/plugin-job/$jobId' });
  const { data: job } = useSuspenseQuery({
    ...pluginJobQuery(jobId),
    refetchOnMount: false,
    refetchInterval: query => {
      const status = query.state.data?.status;
      return status === 'in_queue' || status === 'processing' ? 1500 : false;
    }
  });
  if (job.status !== 'finished' && job.status !== 'invalidated')
    return <JobProgress key={jobId} job={job} />;
  return <JobResults job={job} />;
};

const JobResults = ({ job }: { job: PluginJob }) => {
  const { jobId } = useParams({ from: '/app/plugin-job/$jobId' });
  const initialMode =
    useSearch({ from: '/app/plugin-job/$jobId' }).initialmode ?? '';

  const user = useLoginUser();
  const [busy, setBusy] = useState(false);
  const [feedbackState, dispatch] = useFeedback();

  const [showInvestigateModal, setShowInvestigateModal] = useState(false);
  const [showDeleteFeedbackModal, setShowDeleteFeedbackModal] = useState(false);
  const [noPermissionMessage, setNoPermissionMessage] = useState<string | null>(
    null
  );
  const memoizedAccessiblePlugins = useMemo(
    () => user.accessiblePlugins,
    [user]
  );
  const queryClient = useQueryClient();

  const { data: pluginData } = useSuspenseQuery(pluginQuery(job.pluginId));
  const seriesUids = useMemo(
    () => Array.from(new Set(job.series.map(s => s.seriesUid))),
    [job]
  );
  const seriesList = useSuspenseQueries({
    queries: seriesUids.map(uid => seriesQuery(uid)),
    combine: dataOf
  });
  const viewPersonalInfoFlag = memoizedAccessiblePlugins
    .filter(p => p.roles.includes('viewPersonalInfo'))
    .some(p => p.pluginId === job.pluginId);
  const seriesData = useMemo(
    () =>
      Object.fromEntries(
        seriesList.map(series => {
          if (viewPersonalInfoFlag) return [series.seriesUid, series];
          const { patientInfo, ...rest } = series;
          return [series.seriesUid, rest];
        })
      ) as Record<string, Series>,
    [seriesList, viewPersonalInfoFlag]
  );
  const primaryPatientId =
    seriesData[job.series[0].seriesUid]?.patientInfo?.patientId;

  // The job whose feedback is in `feedbackState`
  const [feedbackJobId, setFeedbackJobId] = useState<string>();
  // Recreates the display, which keeps the feedback being entered
  const [resetCount, setResetCount] = useState(0);
  useEffect(() => {
    dispatch(
      actions.reset({
        feedbacks: job.feedbacks,
        myUserEmail: user.userEmail,
        preferMode: ['consensual', 'personal'].includes(initialMode)
          ? (initialMode as 'personal' | 'consensual')
          : null
      })
    );
    setFeedbackJobId(job.jobId);
    setResetCount(c => c + 1);
  }, [dispatch, job, user.userEmail, initialMode]);

  const handleMenuSelect = useCallback(async (selected: string) => {
    switch (selected) {
      case 'deleteFeedback': {
        setShowDeleteFeedbackModal(true);
        break;
      }
      case 'investigate': {
        setShowInvestigateModal(true);
        break;
      }
    }
  }, []);

  const insertLog = useCallback(
    (action: string, data?: Record<string, unknown>) => {
      dispatch(
        actions.logEventHappened({
          date: new Date().toISOString(),
          action,
          data
        })
      );
    },
    [dispatch]
  );

  const resultsContext = useMemo<CsResultsContextType>(() => {
    const loadAttachment = (path: string, signal?: AbortSignal) => {
      // Authenticated with the session cookie
      const url = `/api/plugin-jobs/${job.jobId}/attachment/${path}`;
      return fetch(url, { signal });
    };
    loadAttachment.list = () =>
      api<string[]>(`plugin-jobs/${job.jobId}/attachment`);

    const inputtableFeedback = memoizedAccessiblePlugins
      .filter(p =>
        p.roles.includes(
          feedbackState.isConsensual
            ? 'inputConsensualFeedback'
            : 'inputPersonalFeedback'
        )
      )
      .some(p => p.pluginId === job.pluginId);

    setNoPermissionMessage(
      inputtableFeedback
        ? null
        : `You do not have permission to input ${
            feedbackState.isConsensual ? 'consensual' : 'personal'
          } feedback`
    );

    return {
      consensual: feedbackState.isConsensual,
      editable: inputtableFeedback && feedbackState.editable,
      // Published plug-in displays use the legacy ui-kit context types.
      job: job as CsResultsContextType['job'],
      plugin: pluginData as CsResultsContextType['plugin'],
      eventLogger: insertLog,
      loadAttachment,
      loadDisplay: loadDisplay(pluginData.pluginId),
      UserDisplay
    };
  }, [
    job,
    pluginData,
    feedbackState.isConsensual,
    feedbackState.editable,
    insertLog,
    memoizedAccessiblePlugins
  ]);

  const handleFeedbackChange = useCallback(
    (state: FeedbackReport<unknown>) => {
      if (state.valid) {
        dispatch(actions.validFeedbackEntered({ value: state.value }));
      } else {
        dispatch(
          actions.invalidFeedbackEntered({
            total: state.error.total,
            finished: state.error.finished
          })
        );
      }
    },
    [dispatch]
  );

  // Wait until the feedback of this job is set
  if (feedbackJobId !== job.jobId) return null;

  const primarySeriesUid = job.series[0].seriesUid;

  const handleChangeFeedbackMode = (isConsensual: boolean) => {
    if (isConsensual) {
      dispatch(actions.enterConsensualMode({}));
    } else {
      dispatch(actions.enterPersonalMode({}));
    }
  };

  const handleRegisterClick = async () => {
    setBusy(true);
    try {
      const mode = feedbackState.isConsensual ? 'consensual' : 'personal';
      await api<unknown, PluginJobFeedbackCreate>(
        `plugin-jobs/${jobId}/feedback/${mode}`,
        {
          method: 'POST',
          data: {
            data: feedbackState.currentData,
            actionLog: feedbackState.actionLog
          }
        }
      );
      await queryClient.invalidateQueries(pluginJobQuery(jobId));
    } finally {
      setBusy(false);
    }
  };

  const modeText = feedbackState.isConsensual ? 'consensual' : 'personal';

  return (
    <FullSpanContainer>
      <div className={styles.root}>
        <div className={classnames('job-detail-header', styles.header)}>
          {seriesData[primarySeriesUid].patientInfo ? (
            <DropdownButton
              id="jobmenu"
              title={
                <PatientInfoBox
                  value={seriesData[primarySeriesUid].patientInfo}
                />
              }
              noCaret
              disabled={busy}
              style={{ textAlign: 'left', border: 'none', padding: '0px' }}
            >
              <RelevantJobs currentJobId={jobId} patientId={primaryPatientId} />
            </DropdownButton>
          ) : (
            <PatientInfoBox value={seriesData[primarySeriesUid].patientInfo} />
          )}
          <div
            className={classnames(
              'feedback-mode-switch',
              styles.feedbackModeSwitch
            )}
          >
            <PersonalConsensualSwitch
              feedbackState={feedbackState}
              consensualEntered={job.feedbacks.some(f => f.isConsensual)}
              myPersonalEntered={job.feedbacks.some(
                f => !f.isConsensual && f.userEmail === user.userEmail
              )}
              onChange={handleChangeFeedbackMode}
            />
          </div>
          <PluginDisplay
            plugin={pluginData}
            pluginId={job.pluginId}
            size="xl"
          />
          <MyListStar resourceType="pluginJobs" resourceId={jobId} />
          <Menu onMenuSelect={handleMenuSelect} />
        </div>
        <CsResultsContext.Provider value={resultsContext}>
          <MainDisplay
            key={`${feedbackState.isConsensual ? 'consensual' : 'personal'}-${resetCount}`}
            initialFeedbackValue={feedbackState.currentData}
            options={resultsContext.plugin.displayStrategy}
            personalOpinions={
              feedbackState.isConsensual
                ? feedbackState.feedbacks.filter(fb => !fb.isConsensual)
                : []
            }
            onFeedbackChange={handleFeedbackChange}
          />
        </CsResultsContext.Provider>
        <div className={classnames('job-detail-footer', styles.footer)}>
          {noPermissionMessage && (
            <span
              className={classnames(
                'regisiter-message',
                styles.registerMessage,
                u.danger
              )}
            >
              {noPermissionMessage}
            </span>
          )}
          {feedbackState.message && (
            <span
              className={classnames(
                'regisiter-message',
                styles.registerMessage,
                u.success
              )}
            >
              {feedbackState.message}
            </span>
          )}
          {feedbackState.editable && (
            <Fragment>
              <PieProgress
                max={feedbackState.count.total}
                value={feedbackState.count.finished}
              />
              &ensp;
            </Fragment>
          )}
          <Button
            icon={
              feedbackState.isConsensual ? 'material-crown' : 'material-person'
            }
            disabled={!feedbackState.valid || busy}
            onClick={handleRegisterClick}
          >
            Register {modeText} feedback
          </Button>
        </div>
        <CsResultsContext.Provider value={resultsContext}>
          <Dialog
            size="large"
            open={showInvestigateModal}
            onClose={() => setShowInvestigateModal(false)}
          >
            <InvestigateJobModal
              seriesData={seriesData}
              autoRun={job.autoRun}
            />
          </Dialog>
          <Dialog
            size="large"
            open={showDeleteFeedbackModal}
            onClose={() => setShowDeleteFeedbackModal(false)}
          >
            <DeleteFeedbackModal />
          </Dialog>
        </CsResultsContext.Provider>
      </div>
    </FullSpanContainer>
  );
};

export default PluginJobDetail;
