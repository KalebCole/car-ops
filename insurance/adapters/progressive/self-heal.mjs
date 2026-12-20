export async function retryWithSelfHeal(action, options = {}) {
  const {
    maxAttempts = 3,
    onAttemptFailure = null,
    waitMs = 250
  } = options;

  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await action(attempt);
    } catch (error) {
      lastError = error;
      if (typeof onAttemptFailure === 'function') {
        await onAttemptFailure({ attempt, error });
      }

      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
  }

  throw new Error(`Progressive self-heal exhausted after ${maxAttempts} attempts: ${lastError?.message || lastError}`);
}

export function classifyProgressiveError(error) {
  const message = String(error?.message || error || '').toLowerCase();
  if (message.includes('timeout')) {
    return 'timeout';
  }
  if (message.includes('selector')) {
    return 'selector';
  }
  if (message.includes('navigation')) {
    return 'navigation';
  }
  return 'unknown';
}
