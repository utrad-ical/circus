export const up = async db => {
  const groups = db.collection('groups');
  const legacy = { writeDomains: { $exists: false } };
  for await (const group of groups.find(legacy)) {
    const privileges = group.privileges.filter(
      p => !['createProject', 'deleteProject', 'downloadVolume'].includes(p)
    );
    privileges.push('issueAccessToken', 'publishMyList');
    await groups.updateOne(
      { _id: group._id, ...legacy },
      {
        $set: {
          privileges,
          writeDomains: group.domains,
          downloadVolumeDomains: group.privileges.includes('downloadVolume')
            ? group.domains
            : [],
          deleteDomains: [],
          updatedAt: new Date()
        }
      }
    );
  }
};
