// No retries: a retry hides the attempt-1 failure behind downstream errors (e.g. 404s after the delete test).
jest.retryTimes(0);
