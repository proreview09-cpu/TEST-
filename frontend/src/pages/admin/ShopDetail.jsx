import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { TONES, LANGUAGES } from '../../constants';

export default function ShopDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [changed, setChanged] = useState(false);
  const [categories, setCategories] = useState([]);
  const [showOtherCategory, setShowOtherCategory] = useState(false);
  const [generatingPrompt, setGeneratingPrompt] = useState(false);
  const [reviewTab, setReviewTab] = useState('available');
  const [reviewList, setReviewList] = useState([]);
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewTotal, setReviewTotal] = useState(0);

  const fetchShop = () => {
    api.get(`/admin/shops/${id}`)
      .then(({ data }) => {
        setData(data);
        setEditForm({
          shopName: data.shop.shopName, businessName: data.shop.businessName,
          ownerName: data.shop.ownerName || '', address: data.shop.address || '',
          phone: data.shop.phone || '', googleReviewUrl: data.shop.googleReviewUrl,
          reviewTone: data.shop.reviewTone, language: data.shop.language || 'english',
          isActive: data.shop.isActive, canOwnerSetTone: data.shop.canOwnerSetTone || false,
          reviewPoolMin: data.shop.reviewPoolMin || 50, reviewBatchSize: data.shop.reviewBatchSize || 50,
          category: data.shop.category?._id || '',
          customCategoryName: '',
          aiPrompt: data.shop.aiPrompt || '',
          promptMode: data.shop.promptMode || 'override',
          captureFields: data.shop.captureFields || [],
        });
        setChanged(false);
      })
      .catch(() => toast.error('Failed to load shop'))
      .finally(() => setLoading(false));
  };

  const fetchCategories = () => {
    api.get('/admin/categories?activeOnly=true')
      .then(({ data }) => setCategories(data.categories))
      .catch(() => {});
  };

  const fetchReviews = (tab = reviewTab, page = 1) => {
    const filter = tab === 'available' ? 'available' : 'used';
    api.get(`/admin/shops/${id}/reviews?filter=${filter}&page=${page}&limit=15`)
      .then(({ data }) => {
        setReviewList(data.reviews);
        setReviewTotal(data.total);
        setReviewPage(data.page);
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchShop();
    fetchCategories();
    fetchReviews('available', 1);
  }, [id]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setEditForm({ ...editForm, [name]: type === 'checkbox' ? checked : value });
    setChanged(true);
  };

  const handleCategoryChange = (e) => {
    const value = e.target.value;
    if (value === 'other') {
      setShowOtherCategory(true);
      setEditForm({ ...editForm, category: '', customCategoryName: '' });
    } else {
      setShowOtherCategory(false);
      setEditForm({ ...editForm, category: value, customCategoryName: '' });
    }
    setChanged(true);
  };

  const handleGeneratePrompt = async () => {
    if (!editForm.shopName?.trim()) {
      toast.error('Please enter the shop name first');
      return;
    }
    setGeneratingPrompt(true);
    try {
      const selectedCat = editForm.category ? categories.find((c) => c._id === editForm.category) : null;
      const { data } = await api.post('/admin/categories/generate-prompt', {
        shopName: editForm.shopName,
        businessName: editForm.businessName,
        categoryName: selectedCat?.name || editForm.customCategoryName || data?.shop?.category?.name || '',
        description: selectedCat?.description || '',
        tone: editForm.reviewTone,
        language: editForm.language,
      });
      setEditForm({ ...editForm, aiPrompt: data.prompt });
      setChanged(true);
      toast.success('AI prompt generated');
    } catch {
      toast.error('Failed to generate prompt');
    } finally {
      setGeneratingPrompt(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = { ...editForm };
      if (!payload.category && payload.customCategoryName?.trim()) {
        const { data: catData } = await api.post('/admin/categories', {
          name: payload.customCategoryName,
          description: '',
          isActive: true,
        });
        payload.category = catData.category._id;
        toast.success(`Category "${payload.customCategoryName}" created`);
      }
      delete payload.customCategoryName;
      await api.put(`/admin/shops/${id}`, payload);
      toast.success('Shop updated. Reviews are being regenerated.');
      fetchShop();
      setTimeout(() => fetchReviews(reviewTab, 1), 3000);
    } catch {
      toast.error('Failed to update shop');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    try {
      const { data } = await api.post(`/admin/shops/${id}/regenerate`);
      toast.success(data.message || 'Reviews regenerated');
      fetchShop();
      fetchReviews(reviewTab, 1);
    } catch {
      toast.error('Failed to regenerate reviews');
    } finally {
      setRegenerating(false);
    }
  };

  const switchTab = (tab) => {
    setReviewTab(tab);
    fetchReviews(tab, 1);
  };

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin h-8 w-8 border-4 border-blue-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  const { shop, stats, tokenUsage } = data;
  const reviewLink = `${window.location.origin}/review/${shop._id}`;

  return (
    <div className="max-w-4xl">
      <div className="flex items-center gap-4 mb-6">
        <Link to="/admin/shops" className="text-gray-400 hover:text-gray-600">&larr; Back</Link>
        <h2 className="text-2xl font-bold">{shop.shopName}</h2>
        <span className={`px-2 py-1 rounded-full text-xs font-medium ${shop.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
          {shop.isActive ? 'Active' : 'Inactive'}
        </span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
        <StatCard label="Generated Reviews" value={stats.totalReviews} color="teal" />
        <StatCard label="Available" value={stats.availableReviews} color="green" />
        <StatCard label="Copied" value={stats.usedReviews} color="orange" />
        <StatCard label="Posted on Google" value={stats.postedReviews} color="purple" />
        <StatCard label="ChatGPT Tokens" value={tokenUsage?.totalTokens?.toLocaleString() || 0} color="pink" />
      </div>

      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <h3 className="text-lg font-semibold mb-4">Business Details</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Business Name</label>
            <input name="businessName" value={editForm.businessName || ''} onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Shop Display Name</label>
            <input name="shopName" value={editForm.shopName || ''} onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Contact Person</label>
            <input name="ownerName" value={editForm.ownerName || ''} onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
            <input name="phone" value={editForm.phone || ''} onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Address</label>
            <input name="address" value={editForm.address || ''} onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Google Review URL</label>
            <input name="googleReviewUrl" value={editForm.googleReviewUrl || ''} onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <h3 className="text-lg font-semibold mb-4">Category &amp; Review Settings</h3>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
            <select
              value={showOtherCategory ? 'other' : (editForm.category || '')}
              onChange={handleCategoryChange}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
            >
              <option value="">No category</option>
              {categories.map((cat) => (
                <option key={cat._id} value={cat._id}>{cat.name}</option>
              ))}
              <option value="other">Other (create new)</option>
            </select>
            {shop.category && !showOtherCategory && editForm.category === shop.category._id && (
              <p className="text-xs text-gray-400 mt-1">
                Current: <span className="font-medium text-gray-700">{shop.category.name}</span>
              </p>
            )}
          </div>

          {showOtherCategory && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">New Category Name</label>
              <input
                name="customCategoryName" value={editForm.customCategoryName || ''} onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                placeholder="Enter new category name"
              />
              <p className="text-xs text-gray-400 mt-1">A new category will be created</p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Review Tone</label>
              <select name="reviewTone" value={editForm.reviewTone || 'friendly'} onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white">
                {TONES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Review Language</label>
              <select name="language" value={editForm.language || 'english'} onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white">
                {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
              <p className="text-xs text-gray-400 mt-1">Native script reviews (ગુજરાતી / हिन्दी / English)</p>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-gray-700">Review Generation Prompt</label>
              <button
                type="button"
                onClick={handleGeneratePrompt}
                disabled={generatingPrompt}
                className="px-3 py-1 text-xs bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-colors"
              >
                {generatingPrompt ? 'Generating...' : 'Generate with AI'}
              </button>
            </div>
            <textarea
              name="aiPrompt" value={editForm.aiPrompt || ''} onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              rows={4}
              placeholder="Custom prompt for review generation. Use [SHOP_NAME] for the shop name."
            />
            <p className="text-xs text-gray-400 mt-1">
              <code className="bg-gray-100 px-1 rounded">[SHOP_NAME]</code> is replaced with the shop name while generating. Empty = system default prompt.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Prompt Mode</label>
            <select name="promptMode" value={editForm.promptMode || 'override'} onChange={handleChange}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none bg-white">
              <option value="override">Override (use this shop prompt only)</option>
              <option value="merge">Merge (admin default + this shop prompt)</option>
            </select>
            <p className="text-xs text-gray-400 mt-1">When merged, the admin default prompt is prepended to this shop's prompt.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Customer Detail Capture Fields</label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
              {[
                { value: 'customerName', label: 'Customer Name' },
                { value: 'customerPhone', label: 'Phone Number' },
                { value: 'customerEmail', label: 'Email' },
                { value: 'customerLocation', label: 'Location' },
                { value: 'customerGender', label: 'Gender' },
                { value: 'customerAge', label: 'Age' },
                { value: 'visitPurpose', label: 'Visit Purpose' },
                { value: 'visitDate', label: 'Visit Date' },
              ].map((f) => (
                <label key={f.value} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editForm.captureFields?.includes(f.value) || false}
                    onChange={(e) => {
                      const fields = editForm.captureFields || [];
                      if (e.target.checked) {
                        if (!fields.includes(f.value)) fields.push(f.value);
                      } else {
                        fields.splice(fields.indexOf(f.value), 1);
                      }
                      setEditForm({ ...editForm, captureFields: [...fields] });
                      setChanged(true);
                    }}
                    className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                  />
                  {f.label}
                </label>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-1">Customer will be asked for these details before receiving a review.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Review Pool Size</label>
              <input type="number" name="reviewPoolMin" value={editForm.reviewPoolMin || 50} onChange={handleChange} min="10"
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
              <p className="text-xs text-gray-400 mt-1">Minimum reviews always in queue</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Generate Batch Size</label>
              <input type="number" name="reviewBatchSize" value={editForm.reviewBatchSize || 50} onChange={handleChange} min="10"
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
              <p className="text-xs text-gray-400 mt-1">Reviews per generation batch</p>
            </div>
          </div>

          <div className="flex items-center gap-3 bg-gray-50 rounded-lg p-3">
            <input type="checkbox" name="isActive" checked={editForm.isActive !== false} onChange={handleChange}
              className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500" />
            <div className="flex-1">
              <label className="text-sm font-medium text-gray-700">Shop is active</label>
              <p className="text-xs text-gray-400">Inactive shops are hidden from customers</p>
            </div>
          </div>

          <div className="flex items-center gap-3 bg-gray-50 rounded-lg p-3">
            <input type="checkbox" name="canOwnerSetTone" checked={editForm.canOwnerSetTone || false} onChange={handleChange}
              className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500" />
            <div>
              <label className="text-sm font-medium text-gray-700">Allow owner to change tone/language</label>
              <p className="text-xs text-gray-400">Owner can modify review settings if enabled</p>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button onClick={handleSave} disabled={saving}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
          <button onClick={handleRegenerate} disabled={regenerating}
            className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm disabled:opacity-50">
            {regenerating ? 'Generating...' : 'Regenerate Reviews'}
          </button>
          {changed && <span className="text-sm text-amber-600">Unsaved changes</span>}
        </div>
      </div>

      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <h3 className="text-lg font-semibold mb-4">QR Code &amp; Customer Link</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="text-center">
            {shop.qrCodeData ? (
              <>
                <img src={shop.qrCodeData} alt={`QR Code for ${shop.shopName}`} className="mx-auto w-56 h-56 border rounded-lg" />
                <a href={shop.qrCodeData} download={`qrcode-${shop.shopName}.png`}
                  className="inline-block mt-2 text-sm text-blue-600 hover:underline">
                  Download QR Code
                </a>
              </>
            ) : (
              <p className="text-gray-400 italic">QR code not generated yet.</p>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Customer Review Page Link</label>
            <div className="flex items-center gap-2">
              <input readOnly value={reviewLink} className="flex-1 px-3 py-2 border rounded-lg bg-gray-50 text-sm" />
              <button onClick={() => { navigator.clipboard.writeText(reviewLink); toast.success('Link copied!'); }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">Copy</button>
            </div>
            <a href={reviewLink} target="_blank" rel="noopener noreferrer"
              className="inline-block mt-2 text-sm text-blue-600 hover:underline">Open review page</a>
            <p className="text-xs text-gray-400 mt-3">
              Print the QR and keep it at the shop counter, or share the link. Customers scan, pick a review, copy it and paste on Google.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <h3 className="text-lg font-semibold mb-3">Owner Account</h3>
        <p><span className="text-gray-500">Name:</span> {shop.owner?.name}</p>
        <p><span className="text-gray-500">Email:</span> {shop.owner?.email}</p>
        <p className="text-sm text-gray-400 mt-2">Created: {new Date(shop.createdAt).toLocaleDateString()}</p>
      </div>

      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">Generated Reviews</h3>
          <div className="flex rounded-lg border overflow-hidden">
            <button
              onClick={() => switchTab('available')}
              className={`px-4 py-2 text-sm font-medium ${reviewTab === 'available' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
            >
              Available Pool ({stats.availableReviews})
            </button>
            <button
              onClick={() => switchTab('used')}
              className={`px-4 py-2 text-sm font-medium ${reviewTab === 'used' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
            >
              Copy History ({stats.usedReviews})
            </button>
          </div>
        </div>

        {reviewList.length === 0 ? (
          <p className="text-gray-400 text-sm">
            {reviewTab === 'available' ? 'No reviews in the pool yet. Click "Regenerate Reviews".' : 'No reviews copied yet.'}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="text-left px-4 py-2 font-medium text-gray-500">Review</th>
                    {reviewTab === 'available' ? (
                      <th className="text-left px-4 py-2 font-medium text-gray-500">Generated At</th>
                    ) : (
                      <>
                        <th className="text-left px-4 py-2 font-medium text-gray-500">Copied At</th>
                        <th className="text-center px-4 py-2 font-medium text-gray-500">Posted</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {reviewList.map((r) => (
                    <tr key={r._id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 max-w-lg">{r.content}</td>
                      {reviewTab === 'available' ? (
                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{new Date(r.createdAt).toLocaleString()}</td>
                      ) : (
                        <>
                          <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{r.usedAt ? new Date(r.usedAt).toLocaleString() : '-'}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.isPosted ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                              {r.isPosted ? 'Posted' : 'Pending'}
                            </span>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {reviewTotal > 15 && (
              <div className="flex justify-center gap-2 mt-4">
                <button disabled={reviewPage <= 1} onClick={() => fetchReviews(reviewTab, reviewPage - 1)}
                  className="px-3 py-1 text-sm border rounded disabled:opacity-30 hover:bg-gray-50">&laquo; Prev</button>
                <span className="px-3 py-1 text-sm text-gray-500">Page {reviewPage} / {Math.ceil(reviewTotal / 15)}</span>
                <button disabled={reviewPage * 15 >= reviewTotal} onClick={() => fetchReviews(reviewTab, reviewPage + 1)}
                  className="px-3 py-1 text-sm border rounded disabled:opacity-30 hover:bg-gray-50">Next &raquo;</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value, color }) {
  const colors = {
    blue: 'bg-blue-50 text-blue-700', green: 'bg-green-50 text-green-700',
    purple: 'bg-purple-50 text-purple-700', orange: 'bg-orange-50 text-orange-700',
    teal: 'bg-teal-50 text-teal-700', pink: 'bg-pink-50 text-pink-700',
  };
  return (
    <div className={`rounded-lg p-4 ${colors[color] || colors.blue}`}>
      <p className="text-sm font-medium opacity-75">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </div>
  );
}
