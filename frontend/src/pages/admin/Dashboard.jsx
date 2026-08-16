import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/admin/dashboard')
      .then(({ data }) => setData(data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin h-8 w-8 border-4 border-blue-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  const { stats, recentShops } = data;

  return (
    <div>
      <h2 className="text-2xl font-bold mb-6">Dashboard</h2>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <StatCard label="Total Shops" value={stats.totalShops} color="blue" />
        <StatCard label="Active Shops" value={stats.activeShops} color="green" />
        <StatCard label="Shop Owners" value={stats.totalShopOwners} color="purple" />
        <StatCard label="Categories" value={stats.totalCategories} color="pink" />
        <StatCard label="Reviews Generated" value={stats.totalReviewsGenerated} color="teal" />
        <StatCard label="Reviews Copied" value={stats.totalReviewsCopied} color="orange" />
        <StatCard label="Reviews Posted" value={stats.totalReviewsPosted} color="indigo" />
        <StatCard label="ChatGPT Tokens Used" value={stats.tokenUsage.totalTokens?.toLocaleString() || 0} color="amber" />
      </div>

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center justify-between">
          <h3 className="text-lg font-semibold">Recent Shops</h3>
          <Link to="/admin/shops/add" className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">
            + Add Shop
          </Link>
        </div>
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Shop</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Owner</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Category</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Language</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Copied</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {recentShops.map((shop) => (
              <tr key={shop._id} className="hover:bg-gray-50">
                <td className="px-6 py-4">
                  <Link to={`/admin/shops/${shop._id}`} className="font-medium text-blue-600 hover:underline">
                    {shop.shopName}
                  </Link>
                  <p className="text-xs text-gray-400">{shop.businessName}</p>
                </td>
                <td className="px-6 py-4 text-sm text-gray-600">{shop.owner?.name}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{shop.category?.name || '-'}</td>
                <td className="px-6 py-4 text-sm capitalize">{shop.language}</td>
                <td className="px-6 py-4 text-sm">{shop.totalReviewsCopied}</td>
                <td className="px-6 py-4">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${shop.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                    {shop.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
              </tr>
            ))}
            {recentShops.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-gray-500">No shops yet. Add your first shop to get started.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatCard({ label, value, color }) {
  const colors = {
    blue: 'bg-blue-50 text-blue-700', green: 'bg-green-50 text-green-700',
    purple: 'bg-purple-50 text-purple-700', orange: 'bg-orange-50 text-orange-700',
    teal: 'bg-teal-50 text-teal-700', indigo: 'bg-indigo-50 text-indigo-700',
    pink: 'bg-pink-50 text-pink-700', amber: 'bg-amber-50 text-amber-700',
  };
  return (
    <div className={`rounded-lg p-4 ${colors[color] || colors.blue}`}>
      <p className="text-sm font-medium opacity-75">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </div>
  );
}
