import React from 'react';
import { useAtomValue } from 'jotai';
import Alert, { type AlertVariant } from '#components/Alert.tsx';
import { dismissMessage, messagesAtom } from '#utils/messages.ts';
import styles from './MessageBox.module.css';

const MessageBox: React.FC<{}> = React.memo(props => {
  const messages = useAtomValue(messagesAtom);

  if (!messages.length) return null;
  return (
    <div className={styles.root}>
      {messages.map(m => {
        return (
          <Alert
            key={m.id}
            variant={(m.style || 'success') as AlertVariant}
            onDismiss={() => dismissMessage(m.id)}
          >
            {m.message}
          </Alert>
        );
      })}
    </div>
  );
});

export default MessageBox;
