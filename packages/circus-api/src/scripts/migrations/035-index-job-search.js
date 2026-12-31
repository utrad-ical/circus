export const up = async db => {
  await db.collection('pluginJobs').createIndex({ createdAt: -1, jobId: 1 });
};
