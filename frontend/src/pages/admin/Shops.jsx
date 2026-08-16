import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';

export default function Shops() {
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api.get('/admin/shops')
      .then(({ data }) => setShops(data.shops))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const filtered = shops.filter((s) => {
    const q = search.toLowerCase();
    return (
      s.shopName.toLowerCase().includes(q) ||
      s.businessName.toLowerCase().includes(q) ||
      (s.owner?.name || '').toLowerCase().includes(q) ||
      (s.category?.name || '').toLowerCase().includes(q)
    );
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin h-8 w-8 border-4 border-blue-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">Shops ({shops.length})</h2>
        <Link to="/admin/shops/add" className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
          + Add New Shop
        </Link>
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by shop, owner or category..."
        className="w-full max-w-md px-4 py-2 border border-gray-300 rounded-lg mb-4 focus:ring-2 focus:ring-blue-500 outline-none"
      />

      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Shop</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Owner</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Category</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Language</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Tone</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Copied</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Posted</th>
              <th className="text-left px-6 py-3 text-sm font-medium text-gray-500">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {filtered.map((shop) => (
              <tr key={shop._id} className="hover:bg-gray-50">
                <td className="px-6 py-4">
                  <Link to={`/admin/shops/${shop._id}`} className="font-medium text-blue-600 hover:underline">
                    {shop.shopName}
                  </Link>
                  <p className="text-xs text-gray-400">{shop.businessName}</p>
                </td>
                <td className="px-6 py-4 text-sm text-gray-600">
                  {shop.owner?.name}
                  <p className="text-xs text-gray-400">{shop.owner?.email}</p>
                </td>
                <td className="px-6 py-4 text-sm text-gray-600">{shop.category?.name || '-'}</td>
                <td className="px-6 py-4 text-sm capitalize">{shop.language}</td>
                <td className="px-6 py-4 text-sm capitalize">{shop.reviewTone}</td>
                <td className="px-6 py-4 text-sm">{shop.totalReviewsCopied}</td>
                <td className="px-6 py-4 text-sm">{shop.totalReviewsPosted}</td>
                <td className="px-6 py-4">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${shop.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                    {shop.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-6 py-8 text-center text-gray-500">No shops found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
