import { COLUMNS } from '@/lib/roster';
import { writeTable, xlsxResponse } from '@/lib/excel';
export const GET = async () => xlsxResponse(await writeTable('명단', COLUMNS.map((c) => c[1]), [COLUMNS.map((c) => c[2])]), '명단 양식.xlsx');
