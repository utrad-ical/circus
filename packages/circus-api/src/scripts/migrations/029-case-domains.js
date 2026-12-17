// Older revisions could add series without updating the case's domains.
export async function up(db) {
  const cases = db.collection('clinicalCases');
  const migrateBatch = async batch => {
    const uids = new Set(batch.flatMap(c => c.uids));
    const series = await db
      .collection('series')
      .find(
        { seriesUid: { $in: [...uids] } },
        { projection: { _id: 0, seriesUid: 1, domain: 1 } }
      )
      .toArray();
    const byUid = new Map(series.map(s => [s.seriesUid, s.domain]));
    const updates = [];
    for (const { _id, caseId, domains, uids } of batch) {
      const required = [...new Set(uids.map(uid => byUid.get(uid)))];
      if (!required.length || required.some(d => typeof d !== 'string'))
        throw new Error(
          `Cannot resolve all series domains for case ${caseId}.`
        );
      if (
        domains?.length === required.length &&
        required.every(d => domains.includes(d))
      )
        continue;
      updates.push({
        updateOne: { filter: { _id }, update: { $set: { domains: required } } }
      });
    }
    if (updates.length) await cases.bulkWrite(updates);
  };

  const cursor = cases.find(
    {},
    {
      projection: { caseId: 1, domains: 1, 'revisions.series.seriesUid': 1 }
    }
  );
  let batch = [];
  for await (const { _id, caseId, domains, revisions } of cursor) {
    const uids = revisions.flatMap(r => r.series.map(s => s.seriesUid));
    batch.push({ _id, caseId, domains, uids });
    if (batch.length === 500) {
      await migrateBatch(batch);
      batch = [];
    }
  }
  if (batch.length) await migrateBatch(batch);
}
