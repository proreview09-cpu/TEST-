import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { TONES, LANGUAGES } from '../../constants';

const blankForm = {
  ownerEmail: '', ownerName: '', ownerPassword: '',
  businessName: '', shopName: '', address: '', phone: '',
  googleReviewUrl: '', reviewTone: 'friendly', language: 'english',
  canOwnerSetTone: false, reviewPoolMin: 50, reviewBatchSize: 50,
  category: '', customCategoryName: '', aiPrompt: '',
  promptMode: 'override', captureFields: [],
};

export default function AddShop() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState([]);
  const [catsLoading, setCatsLoading] = useState(true);
  const [showOtherCategory, setShowOtherCategory] = useState(false);
  const [form, setForm] = useState({ ...blankForm });
  const [result, setResult] = useState(null);
  const [generatingPrompt, setGeneratingPrompt] = useState(false);

  useEffect(() => {
    api.get('/admin/categories?activeOnly=true')
      .then(({ data }) => setCategories(data.categories))
      .catch(() => toast.error('Failed to load categories'))
      .finally(() => setCatsLoading(false));
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  const handleCategoryChange = (e) => {
    const value = e.target.value;
    if (value === 'other') {
      setShowOtherCategory(true);
      setForm({ ...form, category: '', customCategoryName: '' });
    } else {
      setShowOtherCategory(false);
      setForm({ ...form, category: value === '' ? '' : value, customCategoryName: '' });
    }
  };

  const handleGeneratePrompt = async () => {
    if (!form.shopName.trim()) {
      toast.error('Please enter the shop name first');
      return;
    }
    setGeneratingPrompt(true);
    try {
      const selectedCat = form.category ? categories.find((c) => c._id === form.category) : null;
      const { data } = await api.post('/admin/categories/generate-prompt', {
        shopName: form.shopName,
        businessName: form.businessName,
        categoryName: selectedCat?.name || form.customCategoryName || '',
        description: selectedCat?.description || '',
        tone: form.reviewTone,
        language: form.language,
      });
      setForm({ ...form, aiPrompt: data.prompt });
      toast.success('AI prompt generated');
    } catch {
      toast.error('Failed to generate prompt');
    } finally {
      setGeneratingPrompt(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = { ...form };
      if (!payload.category && payload.customCategoryName.trim()) {
        const { data: catData } = await api.post('/admin/categories', {
          name: payload.customCategoryName,
          description: '',
          isActive: true,
        });
        payload.category = catData.category._id;
        toast.success(`Category "${payload.customCategoryName}" created`);
      }
      delete payload.customCategoryName;
      const { data } = await api.post('/admin/shops', payload);
      toast.success('Shop created successfully!');
      setResult(data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create shop');
    } finally {
      setLoading(false);
    }
  };

  if (result) {
    return (
      <div>
        <h2 className="text-2xl font-bold mb-6">Shop Created</h2>
        <div className="bg-white rounded-lg shadow p-6 max-w-2xl">
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-6">
            <p className="text-green-800 font-medium">Shop created successfully! Reviews are being generated in the background.</p>
          </div>
          <div className="mb-4">
            <p className="text-sm text-gray-500 mb-1">Customer Review Link (share / QR this)</p>
            <div className="flex items-center gap-2">
              <input readOnly value={result.reviewLink} className="flex-1 px-3 py-2 border rounded-lg bg-gray-50 text-sm" />
              <button onClick={() => { navigator.clipboard.writeText(result.reviewLink); toast.success('Link copied!'); }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">Copy</button>
            </div>
          </div>
          {result.warnings?.length > 0 && (
            <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
              {result.warnings.map((w, i) => <p key={i} className="text-yellow-800 text-sm">{w}</p>)}
            </div>
          )}
          <div className="flex gap-3">
            <Link to={`/admin/shops/${result.shop._id}`} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">View Shop</Link>
            <button onClick={() => { setResult(null); setForm({ ...blankForm }); setShowOtherCategory(false); }}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50">Add Another</button>
          </div>
        </div>
      </div>
    );
  }

  if (catsLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin h-8 w-8 border-4 border-blue-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <h2 className="text-2xl font-bold mb-6">Add New Shop</h2>
      <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow p-6 space-y-6">
        <div>
          <h3 className="text-lg font-semibold mb-3 border-b pb-2">Owner Details</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Owner Name *</label>
              <input name="ownerName" value={form.ownerName} onChange={handleChange} required
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Owner Email *</label>
              <input name="ownerEmail" type="email" value={form.ownerEmail} onChange={handleChange} required
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
              <input name="ownerPassword" type="password" value={form.ownerPassword} onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Leave empty for default password" />
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-lg font-semibold mb-3 border-b pb-2">Business Details</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Business Name *</label>
              <input name="businessName" value={form.businessName} onChange={handleChange} required
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="ABC Stores Pvt Ltd" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Shop Display Name *</label>
              <input name="shopName" value={form.shopName} onChange={handleChange} required
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="ABC Stores" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
              <input name="phone" value={form.phone} onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="+91 9876543210" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Address</label>
              <input name="address" value={form.address} onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Shop 12, Main Road, City" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Google Review URL *</label>
              <input name="googleReviewUrl" value={form.googleReviewUrl} onChange={handleChange} required
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                placeholder="https://search.google.com/local/writereview?placeid=..." />
              <p className="text-xs text-gray-400 mt-1">Google Business Profile &gt; Ask for reviews &gt; Copy link</p>
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-lg font-semibold mb-3 border-b pb-2">Category &amp; Review Settings</h3>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <select value={showOtherCategory ? 'other' : form.category} onChange={handleCategoryChange}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white">
                <option value="">Select a category</option>
                {categories.map((cat) => (
                  <option key={cat._id} value={cat._id}>{cat.name}</option>
                ))}
                <option value="other">Other (create new)</option>
              </select>
            </div>

            {showOtherCategory && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">New Category Name</label>
                <input
                  name="customCategoryName" value={form.customCategoryName} onChange={handleChange}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="Enter new category name"
                />
                <p className="text-xs text-gray-400 mt-1">A new category will be created automatically</p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Review Tone</label>
                <select name="reviewTone" value={form.reviewTone} onChange={handleChange}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white">
                  {TONES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Review Language</label>
                <select name="language" value={form.language} onChange={handleChange}
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white">
                  {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
                <p className="text-xs text-gray-400 mt-1">Reviews are generated in native script (ગુજરાતી / हिन्दी / English)</p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-gray-700">Review Generation Prompt</label>
                <button
                  type="button"
                  onClick={handleGeneratePrompt}
                  disabled={generatingPrompt || !form.shopName.trim()}
                  className="px-3 py-1 text-xs bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-colors"
                >
                  {generatingPrompt ? 'Generating...' : 'Generate with AI'}
                </button>
              </div>
              <textarea
                name="aiPrompt" value={form.aiPrompt} onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                rows={4}
                placeholder="Custom prompt for this shop. Click 'Generate with AI' or write your own. Use [SHOP_NAME] as placeholder."
              />
              <p className="text-xs text-gray-400 mt-1">
                Uses category default prompt if left empty. <code className="bg-gray-100 px-1 rounded">[SHOP_NAME]</code> is replaced with the shop name while generating reviews.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Prompt Mode</label>
              <select name="promptMode" value={form.promptMode} onChange={handleChange}
                className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none bg-white">
                <option value="override">Override (use this shop prompt only)</option>
                <option value="merge">Merge (default prompt + this shop prompt)</option>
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
                      checked={form.captureFields.includes(f.value)}
                      onChange={(e) => {
                        const fields = form.captureFields;
                        if (e.target.checked) {
                          if (!fields.includes(f.value)) fields.push(f.value);
                        } else {
                          form.captureFields.splice(fields.indexOf(f.value), 1);
                        }
                        setForm({ ...form, captureFields: [...fields] });
                      }}
                      className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                    />
                    {f.label}
                  </label>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-1">Customer will be asked for these details before receiving a review.</p>
            </div>

            <div className="flex items-center gap-3 bg-gray-50 rounded-lg p-3">
              <input type="checkbox" name="canOwnerSetTone" checked={form.canOwnerSetTone} onChange={handleChange}
                className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500" />
              <div>
                <label className="text-sm font-medium text-gray-700">Allow owner to change tone/language</label>
                <p className="text-xs text-gray-400">If unchecked, only admin can modify review tone &amp; language</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Review Pool Size</label>
                <input type="number" name="reviewPoolMin" value={form.reviewPoolMin} onChange={handleChange} min="10" max="500"
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                <p className="text-xs text-gray-400 mt-1">Minimum reviews always available for customers</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Generate Batch Size</label>
                <input type="number" name="reviewBatchSize" value={form.reviewBatchSize} onChange={handleChange} min="10" max="200"
                  className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                <p className="text-xs text-gray-400 mt-1">How many reviews ChatGPT generates at once</p>
              </div>
            </div>
          </div>
        </div>

        <button type="submit" disabled={loading}
          className="w-full py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors">
          {loading ? 'Creating...' : 'Create Shop'}
        </button>
      </form>
    </div>
  );
}
