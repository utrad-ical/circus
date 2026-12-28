import type { Models } from './interface.ts';
import { ValidationError } from './createValidator.ts';

const invalid = (field: 'domains' | 'defaultDomain', message: string) => {
  const error = new ValidationError([
    { path: [field], code: 'custom', message }
  ]);
  error.phase = 'request';
  return error;
};

const domainNames = (value: unknown): string[] => {
  if (
    !Array.isArray(value) ||
    value.some(name => typeof name !== 'string' || !name.trim())
  )
    throw invalid('domains', 'Expected a list of nonempty domain names.');
  return value;
};

// Serialize removals and new references on the same document within a transaction.
const lockDomains = async (models: Models) => {
  const param = await models.serverParam.findById('domains', {
    withLock: true
  });
  return param ? domainNames(param.value) : [];
};

export const checkNewDomains = async (models: Models, names: string[]) => {
  if (!names.length) return;
  const registered = await lockDomains(models);
  for (const name of names) {
    if (!registered.includes(name))
      throw invalid('domains', `Unknown domain: ${name}`);
  }
};

export const checkDomainSettings = async (
  models: Models,
  updates: Record<string, unknown>
) => {
  if (!('domains' in updates || 'defaultDomain' in updates)) return;

  const current = await lockDomains(models);
  const next = 'domains' in updates ? domainNames(updates.domains) : current;
  const defaultDomain =
    'defaultDomain' in updates
      ? updates.defaultDomain
      : (await models.serverParam.findById('defaultDomain'))?.value;
  if (
    defaultDomain !== undefined &&
    defaultDomain !== '' &&
    (typeof defaultDomain !== 'string' || !next.includes(defaultDomain))
  )
    throw invalid(
      'defaultDomain',
      'Choose a default domain from the domain list.'
    );

  const removed = current.filter(name => !next.includes(name));
  if (!removed.length) return;
  if (
    await models.series
      .findAsCursor({ domain: { $in: removed } }, { limit: 1 })
      .hasNext()
  )
    throw invalid('domains', 'Cannot remove a domain that contains series.');
  if (
    await models.group
      .findAsCursor({ domains: { $in: removed } }, { limit: 1 })
      .hasNext()
  )
    throw invalid('domains', 'Cannot remove a domain assigned to a group.');
};
