import type { TokenCreate, TokenCreated } from '@utrad-ical/circus-api-schema';
import Input from '#components/Input.tsx';
import Alert from '#components/Alert.tsx';
import Panel, { PanelList, PanelListItem } from '#components/Panel.tsx';
import Button from '#components/Button.tsx';
import { ActionPopover, ConfirmPanel } from '#components/ActionPopover.tsx';
import Icon from '#components/Icon.tsx';
import TimeDisplay from '#components/TimeDisplay.tsx';
import React, { useState } from 'react';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { api } from '#utils/api.ts';
import useLoginUser from '#utils/useLoginUser.ts';
import { tokensQuery } from '../queries.ts';
import CopyToClipboardButton from '#components/CopyToClipboardButton.tsx';
import styles from './TokenManagement.module.css';

const AccessToken: React.FC<{ accessToken: string }> = props => {
  const { accessToken } = props;
  return (
    <>
      <Alert variant="warning">
        Your access token: <b>{accessToken}</b>
        &ensp;
        <CopyToClipboardButton string={accessToken} />
      </Alert>
      <div>
        Copy and save this token <strong>now</strong>, you cannot show this
        again!
      </div>
    </>
  );
};

const TokenManagement: React.FC<{}> = props => {
  const { data } = useSuspenseQuery(tokensQuery());
  const canIssue = useLoginUser().globalPrivileges.includes('issueAccessToken');
  const queryClient = useQueryClient();
  const reload = () => queryClient.invalidateQueries(tokensQuery());

  const [accessTokens, setAccessTokens] = useState<{
    [tokenId: string]: string;
  }>({});
  const [description, setDescription] = useState('');

  const handleCreate = async () => {
    if (!canIssue || !description.length) return;
    const res = await api<TokenCreated, TokenCreate>('/tokens', {
      method: 'post',
      data: { description }
    });
    const { tokenId, accessToken } = res;
    setAccessTokens(t => ({ ...t, [tokenId]: accessToken }));
    setDescription('');
    reload();
  };

  const handleRemove = async (tokenId: string) => {
    await api(`/tokens/${tokenId}`, { method: 'delete' });
    reload();
  };

  return (
    <div>
      <h1>
        <Icon icon="material-key" /> Permanent API Access Tokens
      </h1>
      <p>
        API tokens can be used to access CIRCUS Rest API programmatically.
        Tokens are bound to your user account.
      </p>

      <Panel>
        <PanelList>
          {data.map((token, i) => (
            <PanelListItem
              key={token.tokenId}
              className={styles.item}
              variant={accessTokens[token.tokenId] ? 'info' : undefined}
            >
              <div>
                <div className={styles.description}>
                  <Icon icon="material-key" />
                  &ensp;
                  {token.description}
                </div>
                <div>
                  Created at: <TimeDisplay value={token.createdAt} />
                </div>
                {accessTokens[token.tokenId] && (
                  <AccessToken accessToken={accessTokens[token.tokenId]} />
                )}
              </div>
              <ActionPopover
                title={
                  <>
                    <Icon icon="material-close" /> Remove
                  </>
                }
                variant="danger"
                align="end"
                popupLabel="Remove access token"
              >
                <ConfirmPanel
                  heading="Remove access token?"
                  submitLabel="Remove"
                  onSubmit={() => handleRemove(token.tokenId)}
                >
                  Apps using <strong>{token.description}</strong> will lose
                  access. This cannot be undone.
                </ConfirmPanel>
              </ActionPopover>
            </PanelListItem>
          ))}
          {Array.isArray(data) && data.length === 0 && (
            <PanelListItem>
              You have not created any permanent access tokens.
            </PanelListItem>
          )}
        </PanelList>
      </Panel>
      {canIssue && (
        <>
          <hr />
          <h1>Add new token</h1>
          <div className={styles.newTokenForm}>
            <Input
              placeholder="Description of the new token"
              value={description}
              onChange={ev => setDescription(ev.target.value)}
            />
            <Button
              variant="primary"
              disabled={description.length <= 0}
              onClick={handleCreate}
              icon="material-add"
            >
              Create
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

export default TokenManagement;
