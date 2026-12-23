export const up = async db => {
  await db.collection('serverParams').createIndex({ key: 1 }, { unique: true });
  await db
    .collection('autoRunRules')
    .createIndex({ ruleId: 1 }, { unique: true });
  await db.collection('series').createIndex({ updatedAt: 1 });
  await db.collection('series').createIndex({ studyUid: 1, domain: 1 });
  await db.collection('pluginJobs').createIndex(
    {
      'autoRun.ruleId': 1,
      pluginId: 1,
      'autoRun.primarySeriesUid': 1,
      'autoRun.attempt': 1
    },
    { unique: true, partialFilterExpression: { autoRun: { $exists: true } } }
  );
};
