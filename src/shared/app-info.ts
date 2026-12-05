export function getAppInfo() {
  const fullSha =
    process.env.GIT_SHA || process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || 'development';

  return {
    name: 'habit-tracker-api',
    version: '0.1.0',
    status: 'ok',
    commit: fullSha.length > 7 ? fullSha.slice(0, 7) : fullSha,
    fullCommit: fullSha,
  };
}
