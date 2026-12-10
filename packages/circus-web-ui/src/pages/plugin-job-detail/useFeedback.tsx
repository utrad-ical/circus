import React, { useReducer } from 'react';
import type {
  PluginJobFeedback,
  PluginJobFeedbackCreate
} from '@utrad-ical/circus-api-schema';
import { formatDistanceToNow, formatISO } from 'date-fns';
import { produce } from 'immer';
import UserDisplay from '#components/UserDisplay.tsx';

const registeredMessage = (feedback: PluginJobFeedback) => {
  const modeStr = feedback.isConsensual ? 'Consensual' : 'Personal';
  return (
    <>
      {modeStr} feedback registered by{' '}
      <UserDisplay userEmail={feedback.userEmail} />{' '}
      <span title={formatISO(feedback.createdAt)}>
        {formatDistanceToNow(feedback.createdAt, { addSuffix: true })}
      </span>
    </>
  );
};

type ActionLogEntry = NonNullable<PluginJobFeedbackCreate['actionLog']>[number];

interface FeedbackState {
  isConsensual: boolean;
  currentData: unknown;
  actionLog: ActionLogEntry[];
  valid: boolean;
  count: { total: number; finished: number };
  feedbacks: PluginJobFeedback[];
  editable: boolean;
  message?: React.ReactNode;
  myUserEmail: string;
}

const initialState: FeedbackState = {
  isConsensual: false,
  currentData: {},
  actionLog: [],
  valid: false,
  count: { total: 1, finished: 0 },
  editable: false,
  message: null,
  feedbacks: [],
  myUserEmail: ''
};

export type FeedbackAction =
  | {
      type: 'reset';
      payload: {
        feedbacks: PluginJobFeedback[];
        myUserEmail: string;
        preferMode: 'personal' | 'consensual' | null;
      };
    }
  | { type: 'validFeedbackEntered'; payload: { value?: unknown } }
  | {
      type: 'invalidFeedbackEntered';
      payload: { total: number; finished: number };
    }
  | { type: 'enterConsensualMode'; payload: {} }
  | { type: 'enterPersonalMode'; payload: {} }
  | { type: 'logEventHappened'; payload: ActionLogEntry };

const reducer = produce((state: FeedbackState, action: FeedbackAction) => {
  switch (action.type) {
    case 'reset': {
      const { feedbacks, myUserEmail, preferMode } = action.payload;
      // Nothing is kept from the previous job or feedback
      Object.assign(state, initialState, { feedbacks, myUserEmail });
      const consensual = action.payload.feedbacks.find(f => f.isConsensual);
      const myPersonal = feedbacks.find(
        f => !f.isConsensual && f.userEmail === myUserEmail
      );
      // 1. If consensual feedback is registered, show it by default
      if (consensual) {
        if (preferMode === 'personal' && myPersonal) {
          state.currentData = myPersonal.data;
          state.message = registeredMessage(myPersonal);
          state.editable = false;
          return;
        } else {
          state.isConsensual = true;
          state.currentData = consensual.data;
          state.message = registeredMessage(consensual);
          state.editable = false;
          return;
        }
      }
      // 2. If current user's personal feedback is registered show it by default
      if (myPersonal) {
        if (preferMode === 'consensual') {
          state.isConsensual = true;
          state.editable = true;
        } else {
          state.currentData = myPersonal.data;
          state.message = registeredMessage(myPersonal);
          state.editable = false;
          return;
        }
      }
      // 3. Otherwise, enter personal mode and show empty feedback
      state.editable = true;
      break;
    }
    case 'validFeedbackEntered': {
      const { value } = action.payload;
      state.valid = true;
      state.count = { total: 1, finished: 1 };
      state.currentData = value;
      break;
    }
    case 'invalidFeedbackEntered': {
      state.valid = false;
      state.count = action.payload;
      break;
    }
    case 'enterConsensualMode': {
      const consensual = state.feedbacks.find(f => f.isConsensual);
      state.isConsensual = true;
      state.editable = !consensual;
      state.currentData = consensual ? consensual.data : {};
      state.message = consensual ? registeredMessage(consensual) : '';
      state.actionLog = [];
      break;
    }
    case 'enterPersonalMode': {
      const consensual = state.feedbacks.find(f => f.isConsensual);
      const myPersonal = state.feedbacks.find(
        f => !f.isConsensual && f.userEmail === state.myUserEmail
      );
      state.isConsensual = false;
      state.editable = !myPersonal && !consensual;
      state.currentData = myPersonal ? myPersonal.data : {};
      state.message = myPersonal ? registeredMessage(myPersonal) : '';
      state.actionLog = [];
      break;
    }
    case 'logEventHappened': {
      const { date, action: logAction, data } = action.payload;
      const entry: ActionLogEntry = { date, action: logAction };
      if (data) entry.data = data;
      state.actionLog.push(entry);
      break;
    }
  }
});

const useFeedback = () => {
  return useReducer(reducer, initialState);
};

/** The payload of the action of the type */
type PayloadOf<T extends FeedbackAction['type']> =
  Extract<FeedbackAction, { type: T }> extends { payload: infer P } ? P : never;

export const actions = {
  reset: (payload: PayloadOf<'reset'>): FeedbackAction => ({
    type: 'reset',
    payload
  }),
  validFeedbackEntered: (
    payload: PayloadOf<'validFeedbackEntered'>
  ): FeedbackAction => ({
    type: 'validFeedbackEntered',
    payload
  }),
  invalidFeedbackEntered: (
    payload: PayloadOf<'invalidFeedbackEntered'>
  ): FeedbackAction => ({
    type: 'invalidFeedbackEntered',
    payload
  }),
  enterConsensualMode: (
    payload: PayloadOf<'enterConsensualMode'>
  ): FeedbackAction => ({
    type: 'enterConsensualMode',
    payload
  }),
  enterPersonalMode: (
    payload: PayloadOf<'enterPersonalMode'>
  ): FeedbackAction => ({
    type: 'enterPersonalMode',
    payload
  }),
  logEventHappened: (
    payload: PayloadOf<'logEventHappened'>
  ): FeedbackAction => ({
    type: 'logEventHappened',
    payload
  })
};

export default useFeedback;
