/**
 * Fetches all rows for a Supabase query by paginating in batches to bypass
 * PostgREST's default 1,000-row limit.
 *
 * @param {Function} buildQuery - Factory receiving `includeCount` boolean and returning a Supabase query
 * @param {Object} [options]
 * @param {number} [options.pageSize=1000] - Rows per batch
 * @param {number} [options.chunkSize=6] - Concurrent batch requests per wave
 * @param {Function} [options.shouldAbort] - Optional callback returning true to cancel remaining batches
 * @returns {Promise<Array>} All fetched rows
 */
export async function fetchAllPaginated(
  buildQuery,
  { pageSize = 1000, chunkSize = 6, shouldAbort } = {}
) {
  const { data: firstBatch, count, error: firstError } = await buildQuery(true).range(0, pageSize - 1);
  if (firstError) throw firstError;
  if (shouldAbort?.()) return [];

  let allRows = firstBatch || [];
  const totalRows = count ?? allRows.length;

  if (totalRows <= pageSize) {
    return allRows;
  }

  const offsets = [];
  for (let offset = pageSize; offset < totalRows; offset += pageSize) {
    offsets.push(offset);
  }

  for (let i = 0; i < offsets.length; i += chunkSize) {
    if (shouldAbort?.()) return [];
    const chunk = offsets.slice(i, i + chunkSize);
    const results = await Promise.all(
      chunk.map((offset) =>
        buildQuery(false)
          .range(offset, offset + pageSize - 1)
          .then(({ data, error }) => {
            if (error) throw error;
            return data || [];
          })
      )
    );
    for (const batch of results) {
      allRows = allRows.concat(batch);
    }
  }

  return allRows;
}
