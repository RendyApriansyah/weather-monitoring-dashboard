import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';
import { formatTimeShort, formatDateShort } from '../utils/date';
import { fetchAllPaginated } from '../utils/supabasePagination';

/**
 * Custom Hook to load summary statistics (RPC) and historical trend chart data
 */
export function useHistoricalData(stationConfig, days = 1) {
  const [stats, setStats] = useState(null);
  const [chartData, setChartData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    const { tableName, rpcName, parameter3 } = stationConfig;
    const p3Key = parameter3.key;

    const fetchHistorical = async () => {
      setIsLoading(true);
      setError(null);

      try {
        // 1. Call RPC for statistics (Max / Avg / Min)
        // Use a large interval (36500 days / ~100 years) when All Time (days === 0) is selected
        const { data: statsData, error: rpcError } = await supabase.rpc(rpcName, {
          interval_days: days > 0 ? days : 36500
        });

        if (rpcError) {
          console.warn(`[useHistoricalData] RPC warning (${rpcName}):`, rpcError);
        }

        if (isMounted && statsData && statsData.length > 0) {
          setStats(statsData[0]);
        }

        // 2. Fetch time series data for charts (paginated to bypass Supabase 1000-row default limit)
        const selectQuery = `created_at, temperature, humidity, ${p3Key}`;
        const fromDate = days > 0
          ? new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
          : null;

        const rawChart = await fetchAllPaginated(
          (includeCount) => {
            let query = supabase
              .from(tableName)
              .select(selectQuery, includeCount ? { count: 'exact' } : undefined)
              .order('created_at', { ascending: true });
            if (fromDate) {
              query = query.gte('created_at', fromDate);
            }
            return query;
          },
          { shouldAbort: () => !isMounted }
        );
        if (!isMounted) return;

        if (isMounted && rawChart) {
          // Downsample large datasets so Recharts renders smoothly across long ranges
          const maxChartPoints = 1000;
          let sampled = rawChart;
          if (rawChart.length > maxChartPoints) {
            const step = (rawChart.length - 1) / (maxChartPoints - 1);
            sampled = Array.from({ length: maxChartPoints }, (_, idx) =>
              rawChart[Math.round(idx * step)]
            );
          }

          const formatted = sampled.map((item) => ({
            ...item,
            timeLabel: days === 1 ? formatTimeShort(item.created_at) : formatDateShort(item.created_at),
            parameter3_value: item[p3Key]
          }));
          setChartData(formatted);
        }
      } catch (err) {
        console.error(`[useHistoricalData] Failed to load chart data (${tableName}):`, err);
        if (isMounted) setError(err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchHistorical();

    return () => {
      isMounted = false;
    };
  }, [stationConfig, days]);

  return { stats, chartData, isLoading, error };
}

