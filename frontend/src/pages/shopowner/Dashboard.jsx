import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { TONES, LANGUAGES } from '../../constants';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editTone, setEditTone] = useState('');
  const [editLanguage, setEditLanguage] = useState('');

  useEffect(() => {
    api.get('/shop/my-shop').then(({ data }) => {
      setData(data);
      setEditTone(data.shop.reviewTone);
      setEditLanguage(data.shop.language || 'english');
    }).catch(console.error).finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put('/shop/my-shop', { reviewTone: editTone, language: editLanguage });
      toast.success('Settings updated! New reviews are being generated.');
      const { data: fresh } = await api.get('/shop/my-shop');
      setData(fresh);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  const copyLink = () => {
    if (!data?.reviewLink) return;
    navigator.clipboard.writeText(data.reviewLink);
    toast.success('Review link copied! Share it with your customers.');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin h-10 w-10 border-4 border-blue-600 border-t-transparent rounded-full mx-auto mb-4" />
          <p className="text-gray-500">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center p-12 bg-red-50 rounded-2xl">
          <p className="text-red-600 font-medium">Unable to load dashboard</p>
          <p className="text-red-400 text-sm mt-1">Please contact admin</p>
        </div>
      </div>
    );
  }

  const { shop, stats, reviewLink } = data;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center text-white font-bold text-sm">QR</div>
          <div>
            <h1 className="font-semibold text-gray-900 text-sm">QR Review</h1>
            <p className="text-xs text-gray-400">{user?.name}</p>
          </div>
        </div>
        <button
          onClick={() => { logout(); navigate('/login'); }}
          className="px-4 py-2 text-sm text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
        >
          Logout
        </button>
      </header>

      <div className="p-6 max-w-3xl mx-auto">
        <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500 rounded-2xl p-8 mb-6 shadow-xl">
          <div className="relative">
            <span className="inline-block px-3 py-1 bg-white/20 backdrop-blur rounded-full text-xs font-medium text-white mb-3">
              {shop.isActive ? 'Active' : 'Inactive'}
            </span>
            <h1 className="text-3xl font-bold text-white mb-1">{shop.shopName}</h1>
            <p className="text-purple-200">{shop.businessName}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow p-8 mb-6">
          <p className="text-5xl font-extrabold text-gray-900">{stats.totalCopied}</p>
          <p className="text-gray-500 text-sm mt-1">Reviews copied by your customers</p>
          <div className="grid grid-cols-3 gap-4 mt-6">
            <MiniStat label="Posted on Google" value={stats.totalPosted} />
            <MiniStat label="Reviews Ready" value={stats.availableReviews} />
            <MiniStat label="Total Generated" value={stats.totalReviews} />
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow p-8 mb-6">
          <h3 className="text-lg font-bold text-gray-900 mb-2">Your Customer Review Link</h3>
          <p className="text-sm text-gray-400 mb-4">
            Share this link with your customers (or ask admin for your printed QR code). When they open it, they can copy a ready-made review and paste it on Google.
          </p>
          <div className="flex items-center gap-2">
            <input readOnly value={reviewLink} className="flex-1 px-3 py-2 border rounded-lg bg-gray-50 text-sm" />
            <button onClick={copyLink} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">Copy Link</button>
            <a href={reviewLink} target="_blank" rel="noopener noreferrer"
              className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">Open</a>
          </div>
        </div>

        {shop.canOwnerSetTone ? (
          <div className="bg-white rounded-2xl shadow p-8">
            <h3 className="text-lg font-bold text-gray-900 mb-1">Review Settings</h3>
            <p className="text-sm text-gray-400 mb-6">Admin has allowed you to customize tone &amp; language. Changing these regenerates all reviews.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Review Tone</label>
                <select value={editTone} onChange={(e) => setEditTone(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none bg-white">
                  {TONES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Review Language</label>
                <select value={editLanguage} onChange={(e) => setEditLanguage(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-purple-500 outline-none bg-white">
                  {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
              </div>
            </div>
            <button onClick={handleSave} disabled={saving}
              className="mt-6 px-6 py-3 bg-gradient-to-r from-purple-600 to-pink-600 text-white rounded-xl font-semibold hover:from-purple-700 hover:to-pink-700 disabled:opacity-50 transition-all">
              {saving ? 'Updating...' : 'Update Settings'}
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl shadow p-6 text-center">
            <p className="text-sm text-gray-400">Tone &amp; language settings are managed by admin for your shop.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="bg-gray-50 rounded-xl p-4">
      <p className="text-2xl font-bold text-gray-800">{value}</p>
      <p className="text-xs text-gray-400 mt-1">{label}</p>
    </div>
  );
}
