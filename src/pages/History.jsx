import { useState } from 'react';
import { Download, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { getStationConfig } from '../config/stations';
import { useTableHistory, DEFAULT_ROWS_PER_PAGE } from '../hooks/useTableHistory';
import { formatDateTime } from '../utils/date';
import { exportSensorDataToCSV } from '../utils/csvExporter';
import { fetchAllPaginated } from '../utils/supabasePagination';
import { supabase } from '../lib/supabaseClient';

export default function History({ activeStation = 1 }) {
  const [currentPage, setCurrentPage] = useState(1);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(null);

  const stationConfig = getStationConfig(activeStation);
  const { tableData, totalPages, isLoading } = useTableHistory(stationConfig, currentPage);

  const p3 = stationConfig.parameter3;

  const handleDownloadFilteredCSV = async () => {
    try {
      setIsDownloading(true);
      setDownloadError(null);
      const { tableName } = stationConfig;
      let dataToExport = [];

      if (startDate && endDate) {
        const start = new Date(`${startDate}T00:00:00`).toISOString();
        const end = new Date(`${endDate}T23:59:59`).toISOString();

        const data = await fetchAllPaginated((includeCount) =>
          supabase
            .from(tableName)
            .select('*', includeCount ? { count: 'exact' } : undefined)
            .gte('created_at', start)
            .lte('created_at', end)
            .order('created_at', { ascending: true })
        );

        if (!data || data.length === 0) {
          alert('No data recorded for the selected date range.');
          return;
        }
        dataToExport = data;
      } else {
        // Fetch up to 1000 latest records if date filter is empty
        const { data, error } = await supabase
          .from(tableName)
          .select('*')
          .order('created_at', { ascending: false })
          .limit(1000);

        if (error) throw error;
        if (!data || data.length === 0) {
          alert(`No data recorded yet for ${stationConfig.name}.`);
          return;
        }
        dataToExport = data;
      }

      const fileName = startDate && endDate
        ? `Report_${stationConfig.shortName.replace(/\s+/g, '_')}_${startDate}_${endDate}.csv`
        : `Data_${stationConfig.shortName.replace(/\s+/g, '_')}_Latest.csv`;

      exportSensorDataToCSV({
        data: dataToExport,
        stationConfig,
        filename: fileName
      });
    } catch (error) {
      console.error('Failed to export CSV:', error);
      alert('A network error occurred while downloading the CSV report.');
      setDownloadError(error.message);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <>
      <p className="mb-4 text-gray-600">
        Displaying operational data history for <b>{stationConfig.name}</b>. Use pagination controls below the table to navigate, or filter by date range to download full reports.
      </p>

      {downloadError && (
        <div className="alert alert-danger py-2 mb-3" role="alert">
          {downloadError}
        </div>
      )}

      <div className="card shadow-sm border-0 mb-4">
        {/* TABLE HEADER & DATE FILTER */}
        <div className="card-header py-3 bg-white d-flex flex-column flex-md-row justify-content-between align-items-md-center">
          <h6 className="m-0 font-weight-bold text-primary mb-3 mb-md-0">
            Measurement Data Table ({stationConfig.sensor})
          </h6>
          <div className="d-flex flex-column flex-md-row align-items-md-center">
            <div className="d-flex align-items-center mb-2 mb-md-0 mr-md-3">
              <small className="text-muted mr-2 d-none d-md-inline">Start:</small>
              <input
                type="date"
                className="form-control form-control-sm"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Start Date"
              />
              <span className="mx-2">-</span>
              <small className="text-muted mr-2 d-none d-md-inline">End:</small>
              <input
                type="date"
                className="form-control form-control-sm"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="End Date"
              />
            </div>
            <button
              onClick={handleDownloadFilteredCSV}
              disabled={isDownloading}
              className="btn btn-sm btn-success shadow-sm w-100 d-flex align-items-center justify-content-center"
            >
              {isDownloading ? (
                <Loader2 size={16} className="mr-2 animate-spin" />
              ) : (
                <Download size={16} className="mr-2" />
              )}
              {isDownloading ? 'Processing...' : 'Export CSV'}
            </button>
          </div>
        </div>

        {/* TABLE BODY */}
        <div className="card-body p-0">
          <div className="table-responsive table-scrollable-container m-0">
            <table className="table table-bordered table-hover table-striped table-sticky-header mb-0" width="100%" cellSpacing="0">
              <thead className="thead-light">
                <tr>
                  <th>No</th>
                  <th>Temperature (°C)</th>
                  <th>Humidity (%)</th>
                  <th>{p3.label} ({p3.unit})</th>
                  <th>Recorded Time</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan="5" className="text-center py-5">
                      <Loader2 size={24} className="animate-spin d-inline mr-2 text-primary" />
                      Loading {stationConfig.shortName} data...
                    </td>
                  </tr>
                ) : tableData.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="text-center py-5">
                      No data available for {stationConfig.name}
                    </td>
                  </tr>
                ) : (
                  tableData.map((row, index) => (
                    <tr key={row.id}>
                      <td>{(currentPage - 1) * DEFAULT_ROWS_PER_PAGE + index + 1}</td>
                      <td>{row.temperature ?? '--'}</td>
                      <td>{row.humidity ?? '--'}</td>
                      <td>{row[p3.key] ?? '--'}</td>
                      <td>{formatDateTime(row.created_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* TABLE FOOTER / PAGINATION */}
        <div className="card-footer bg-white d-flex justify-content-between align-items-center py-3">
          <small className="text-muted font-weight-bold">
            Page {currentPage} of {totalPages}
          </small>
          <div className="d-flex align-items-center">
            <button
              onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              disabled={currentPage === 1 || isLoading}
              className="btn btn-sm btn-outline-primary mr-2 font-weight-bold d-flex align-items-center"
            >
              <ChevronLeft size={16} className="mr-1" /> Previous
            </button>
            <button
              onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
              disabled={currentPage === totalPages || isLoading}
              className="btn btn-sm btn-outline-primary font-weight-bold d-flex align-items-center"
            >
              Next <ChevronRight size={16} className="ml-1" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}