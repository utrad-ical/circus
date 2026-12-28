import { randomBytes } from 'node:crypto';
import type { TransactionManager } from '../interface.ts';

export const tokenLimitMessage =
  'A user can have at most 10 permanent access tokens.';

const generateRandomToken = () => randomBytes(20).toString('hex');

const generatePermanentToken = async (
  transactionManager: TransactionManager,
  userEmail: string,
  description: string
) => {
  const accessToken = generateRandomToken();
  const refreshToken = generateRandomToken(); // dummy
  const permanentTokenId = generateRandomToken();
  const expiresAt = new Date('2100-12-31T00:00:00');
  const data = {
    accessToken,
    accessTokenExpiresAt: expiresAt,
    refreshToken,
    refreshTokenExpiresAt: expiresAt,
    clientId: 'CIRCUS Front UI', // Retain the existing token record format
    userId: userEmail,
    permanentTokenId,
    permanentTokenDescription: description
  };
  return transactionManager.withTransaction(async models => {
    // Serialize issuance for this user, including requests from the admin CLI.
    await models.user.findByIdOrFail(userEmail, { withLock: true });
    const tokens = models.token.findAsCursor({
      userId: userEmail,
      permanentTokenId: { $ne: null }
    });
    if ((await tokens.count()) >= 10) return null;
    await models.token.insert(data);
    return data;
  });
};

export default generatePermanentToken;
