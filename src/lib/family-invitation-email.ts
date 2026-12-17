type InvitationFunctionInvoker = {
  functions: {
    invoke(
      name: string,
      options: { body: { familyId: string; email: string } }
    ): Promise<{
      data: { ok?: boolean; message?: string } | null;
      error: { message: string; context?: unknown } | null;
    }>;
  };
};

export async function sendFamilyInvitationEmail(
  client: InvitationFunctionInvoker,
  familyId: string,
  email: string
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Entre une adresse e-mail valide.');
  }

  const { data, error } = await client.functions.invoke(
    'send-family-invitation',
    { body: { familyId, email: normalizedEmail } }
  );
  if (error) {
    if (error.context instanceof Response) {
      const payload: unknown = await error.context
        .clone()
        .json()
        .catch(() => null);
      if (
        typeof payload === 'object' &&
        payload !== null &&
        'message' in payload &&
        typeof payload.message === 'string'
      ) {
        const detail =
          'providerMessage' in payload
            ? typeof payload.providerMessage === 'string'
              ? payload.providerMessage
              : JSON.stringify(payload.providerMessage)
            : '';
        const status =
          'providerStatus' in payload
            ? String(payload.providerStatus)
            : '';
        throw new Error(
          detail
            ? payload.message + ' (Mailjet ' + status + ' : ' + detail + ')'
            : payload.message
        );
      }
    }
    throw new Error(error.message);
  }
  if (!data?.ok) {
    throw new Error(
      data?.message || 'Le service n’a pas confirmé l’envoi de l’invitation.'
    );
  }
}
