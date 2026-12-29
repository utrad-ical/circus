import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import inquirer from 'inquirer';
import createTransactionManager from '../createTransactionManager.ts';
import { setUpMongoFixture, usingModels } from '../test/util-mongo.ts';
import { command } from './change-series-domain.ts';

const setup = usingModels();
const options = {
  condition: 'domain:sirius.org modality:CT,MR',
  to: 'default'
};

beforeEach(async () => {
  const { database } = await setup;
  await setUpMongoFixture(database.db, [
    'series',
    'clinicalCases',
    'pluginJobs',
    'serverParams'
  ]);
});

test('the bulk command can move both inputs of a job together after confirmation', async t => {
  t.mock.method(console, 'log', () => {});
  const deps = await setup;
  const transactionManager = await createTransactionManager({}, deps);
  const run = await command(undefined, { transactionManager });
  const series = deps.database.db.collection('series');
  const filter = {
    seriesUid: { $in: ['111.222.333.444.555', '111.222.333.444.666'] }
  };
  const count = (domain: string) =>
    series.countDocuments({ ...filter, domain });
  let proceed = false;
  t.mock.method(inquirer, 'prompt', async () => ({ proceed }));
  await run(options);
  assert.equal(await count('sirius.org'), 2);
  proceed = true;
  await run(options);
  assert.equal(await count('default'), 2);
  assert.equal(
    await deps.database.db
      .collection('clinicalCases')
      .countDocuments({ domains: ['default'] }),
    1
  );
});

test('a changed selection during confirmation cancels the whole move', async t => {
  t.mock.method(console, 'log', () => {});
  const deps = await setup;
  const transactionManager = await createTransactionManager({}, deps);
  const run = await command(undefined, { transactionManager });
  const series = deps.database.db.collection('series');
  t.mock.method(inquirer, 'prompt', async () => {
    await series.updateOne(
      { seriesUid: '333.444.555.666.777' },
      { $set: { modality: 'CR' } }
    );
    return { proceed: true };
  });
  await assert.rejects(run(options), /selection or its references changed/);
  assert.equal(await series.countDocuments({ domain: 'default' }), 0);
});
