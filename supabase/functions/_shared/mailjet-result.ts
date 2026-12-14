export function isMailjetSendAccepted(
  httpOk: boolean,
  result: unknown
): boolean {
  if (!httpOk || typeof result !== 'object' || result === null) return false;
  const messages = 'Messages' in result ? result.Messages : null;
  if (!Array.isArray(messages) || messages.length !== 1) return false;

  const firstMessage: unknown = messages[0];
  return (
    typeof firstMessage === 'object' &&
    firstMessage !== null &&
    'Status' in firstMessage &&
    firstMessage.Status === 'success'
  );
}
