// The portal returns flat sessions. Some older gateways wrap them in upload.
export function readUploadSession(body: any, expectedId?: string) {
  const session = body?.upload ?? body;
  if (body?.ok !== true || typeof session?.upload_id !== 'string' || !session.upload_id.trim()) return null;
  if (expectedId && (session.upload_id !== expectedId || session.state !== 'ready')) return null;
  return session;
}
