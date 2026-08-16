import { useState, useEffect } from 'react';
import api from '../../services/api';

const ACTIONS = ['', 'CREATE', 'UPDATE', 'DELETE', 'COPY', 'POSTED', 'GENERATE', 'REGENERATE', 'LOGIN', 'SETTINGS', 'IMPORT', 'ERROR'];

export default function Logs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [action, setAction] = useState('');

  const fetchLogs = (p = 1, a = action) => {
    setLoading(true);
    api.get(`/admin/logs?page=${p}&limit=30${a ? `&action=${a}` : ''}`)
      .then(({ data }) => {
        setLogs(data.logs);
        setPages(data.pages);
        setTotal(data.total);
        setPage(data.page);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchLogs(1); }, [action]);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">Activity Logs ({total})</h2>
        <select value={action} onChange={(e) => setAction(e.target.value)}
          className="px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white">
          {ACTIONS.map((a) => <option key={a} value={a}>{a || 'All actions'}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Time</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Action</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Description</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {loading ? (
              <tr><td colSpan={4} className="px-6 py-8 text-center text-gray-500">Loading...</td></tr>
            ) : logs.length === 0 ? (
              <tr><td colSpan={4} className="px-6 py-8 text-center text-gray-500">No logs found.</td></tr>
            ) : logs.map((log) => (
              <tr key={log._id} className="hover:bg-gray-50">
                <td className="px-6 py-3 text-sm text-gray-500 whitespace-nowrap">{new Date(log.timestamp).toLocaleString()}</td>
                <td className="px-6 py-3">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${actionColor(log.action)}`}>{log.action}</span>
                </td>
                <td className="px-6 py-3 text-sm">{log.description}</td>
                <td className="px-6 py-3 text-sm text-gray-500">{log.performedBy || 'system'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <button disabled={page <= 1} onClick={() => fetchLogs(page - 1)}
            className="px-3 py-1 text-sm border rounded disabled:opacity-30 hover:bg-gray-50">&laquo; Prev</button>
          <span className="px-3 py-1 text-sm text-gray-500">Page {page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => fetchLogs(page + 1)}
            className="px-3 py-1 text-sm border rounded disabled:opacity-30 hover:bg-gray-50">Next &raquo;</button>
        </div>
      )}
    </div>
  );
}

function actionColor(action) {
  const map = {
    CREATE: 'bg-green-100 text-green-800',
    UPDATE: 'bg-blue-100 text-blue-800',
    DELETE: 'bg-red-100 text-red-800',
    COPY: 'bg-purple-100 text-purple-800',
    POSTED: 'bg-teal-100 text-teal-800',
    GENERATE: 'bg-indigo-100 text-indigo-800',
    REGENERATE: 'bg-indigo-100 text-indigo-800',
    LOGIN: 'bg-gray-100 text-gray-800',
    SETTINGS: 'bg-yellow-100 text-yellow-800',
    IMPORT: 'bg-cyan-100 text-cyan-800',
    ERROR: 'bg-red-100 text-red-800',
  };
  return map[action] || 'bg-gray-100 text-gray-800';
}
