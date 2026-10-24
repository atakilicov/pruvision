import { proxyFile } from '@/lib/api/file-proxy';

/** Download of a READY export (UC-10 step 4, UC-17). */
export async function GET(_request: Request, { params }: RouteContext<'/files/exports/[id]'>) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found', { status: 404 });
  return proxyFile(`/api/v1/reports/exports/${id}/file`);
}
