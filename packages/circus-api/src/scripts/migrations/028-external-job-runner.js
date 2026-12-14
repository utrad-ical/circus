export async function up(db) {
  await db
    .collection('pluginDefinitions')
    .updateMany(
      { runConfiguration: { $exists: true } },
      { $unset: { runConfiguration: '' } }
    );
  await db
    .collection('pluginJobs')
    .createIndex({ status: 1, priority: -1, createdAt: 1, _id: 1 });
}
