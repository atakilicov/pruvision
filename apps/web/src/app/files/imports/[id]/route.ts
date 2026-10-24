import { proxyFile } from '@/lib/api/file-proxy';

/** SCN-06: the rows an import did not take, to correct in the source system. */
export async function GET(_request: Request, { params }: RouteContext<'/files/imports/[id]'>) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found', { status: 404 });
  return proxyFile(`/api/v1/imports/${id}/skipped-rows.csv`);
}
