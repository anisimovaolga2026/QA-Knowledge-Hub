if (process.env.QAH_PRODUCTION_CONFIRM === 'YES') {
  await import('./production-build.mjs');
} else {
  await import('./guest-build.mjs');
}
