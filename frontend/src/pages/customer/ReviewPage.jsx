import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import api from '../../services/api';
import toast from 'react-hot-toast';

export default function ReviewPage() {
  const { shopId } = useParams();
  const [shop, setShop] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState(null);
  const [postedIds, setPostedIds] = useState(new Set());

  const [wizardStep, setWizardStep] = useState('start');
  const [customerDetails, setCustomerDetails] = useState({});

  useEffect(() => {
    loadShop();
  }, [shopId]);

  const loadShop = async () => {
    try {
      const { data } = await api.get(`/public/shop/${shopId}`);
      setShop(data.shop);
      setReviews(data.reviews);
    } catch {
      setShop(null);
    } finally {
      setLoading(false);
    }
  };

  const handleDetailChange = (field, value) => {
    setCustomerDetails((prev) => ({ ...prev, [field]: value }));
  };

  const startReviewFlow = () => {
    if (shop.captureFields && shop.captureFields.length > 0) {
      setWizardStep('details');
    } else {
      setWizardStep('reviews');
    }
  };

  const copyText = (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    return Promise.resolve();
  };

  const handleCopy = useCallback(async (review) => {
    try {
      await copyText(review.content);
      setCopiedId(review._id);
      setReviews((prev) => prev.filter((r) => r._id !== review._id));
      toast.success('Review copied! Google review page opening...');

      const { data } = await api.post(`/public/review/${review._id}/copy`);

      setTimeout(() => {
        if (data.googleReviewUrl) window.open(data.googleReviewUrl, '_blank');
      }, 400);

      api.post(`/public/shop/${shopId}/generate`)
        .then(() => api.get(`/public/shop/${shopId}`))
        .then(({ data: fresh }) => {
          setReviews(fresh.reviews.filter((r) => r._id !== review._id && !postedIds.has(r._id)));
        })
        .catch(() => {});
    } catch (err) {
      if (err.response?.status === 400) {
        toast.error('This review was already used');
        setReviews((prev) => prev.filter((r) => r._id !== review._id));
      } else {
        toast.error('Failed to copy review');
      }
    }
  }, [shopId, postedIds]);

  const handlePosted = useCallback(async (reviewId) => {
    try {
      await api.post(`/public/review/${reviewId}/posted`);
      const newPosted = new Set(postedIds);
      newPosted.add(reviewId);
      setPostedIds(newPosted);
      setCopiedId(null);
      toast.success('Thanks for posting the review!');
      api.get(`/public/shop/${shopId}`)
        .then(({ data: fresh }) => setReviews(fresh.reviews.filter((r) => !newPosted.has(r._id))))
        .catch(() => {});
    } catch {
      toast.error('Failed to confirm');
    }
  }, [postedIds, shopId]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-600 to-purple-700">
        <div className="text-center text-white">
          <div className="animate-spin h-12 w-12 border-4 border-white border-t-transparent rounded-full mx-auto mb-4" />
          <p className="text-lg">Loading reviews...</p>
        </div>
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-600 via-purple-600 to-teal-500">
        <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md text-center">
          <h2 className="text-xl font-bold text-gray-900">Shop Not Found</h2>
          <p className="text-gray-500 mt-2">This shop may be inactive or does not exist.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-600 via-purple-600 to-teal-500">
      <div className="max-w-2xl mx-auto px-4 py-8">
        <div className="text-center text-white mb-8">
          <h1 className="text-3xl md:text-4xl font-bold mb-2">{shop.shopName}</h1>
          {wizardStep === 'reviews' && (
            <>
              <p className="text-blue-100 text-lg">Tap any review to copy, then paste it on Google</p>
              <p className="text-blue-200 text-sm mt-1">{reviews.length} reviews available</p>
            </>
          )}
        </div>

        {wizardStep === 'start' && (
          <WelcomeWizard shop={shop} onProceed={startReviewFlow} />
        )}

        {wizardStep === 'details' && (
          <CustomerDetailsForm
            fields={shop.captureFields || []}
            values={customerDetails}
            onChange={handleDetailChange}
            onComplete={() => setWizardStep('reviews')}
          />
        )}

        {wizardStep === 'reviews' && (
          <>
            <div className="space-y-3">
              {reviews.map((review) => (
                <ReviewCard
                  key={review._id}
                  review={review}
                  onCopy={handleCopy}
                  onPosted={handlePosted}
                  isCopied={copiedId === review._id}
                />
              ))}
            </div>

            {reviews.length === 0 && (
              <div className="bg-white rounded-2xl shadow-2xl p-8 text-center">
                <h3 className="text-lg font-semibold text-gray-900">All reviews used</h3>
                <p className="text-gray-500 mt-1">New reviews are being generated. Refresh in a moment.</p>
                <button onClick={() => { setLoading(true); loadShop(); }}
                  className="mt-4 px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors">
                  Refresh Reviews
                </button>
              </div>
            )}

            <div className="text-center mt-8 text-blue-200 text-sm">
              <p>How it works:</p>
              <ol className="space-y-1 mt-2">
                <li>1. Tap "Copy" on any review you like</li>
                <li>2. Google review page will open automatically</li>
                <li>3. Paste and submit your review!</li>
              </ol>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function WelcomeWizard({ shop, onProceed }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => setVisible(true), []);
  return (
    <div className={`bg-white rounded-2xl shadow-2xl p-8 max-w-xl mx-auto text-center transition-all duration-300 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
      <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
        <svg className="w-8 h-8 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.83A1 1 0 0112 7v10a1 1 0 01-1 1l-4 2a1 1 0 01-1.5-.82V9.5a1 1 0 01.5-1l3-1.5a1 1 0 011.5.32z" />
        </svg>
      </div>
      <h2 className="text-2xl font-bold text-gray-900 mb-3">Thanks for visiting {shop.shopName}!</h2>
      <p className="text-gray-600 mb-6">Tap below to see a ready-made review you can copy and share.</p>
      <button
        onClick={onProceed}
        className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-xl font-semibold text-lg hover:from-purple-700 hover:to-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 transition-all active:scale-95"
      >
        Continue to Reviews
      </button>
    </div>
  );
}

const FIELD_LABELS = {
  customerName: 'Customer Name',
  customerPhone: 'Phone Number',
  customerEmail: 'Email',
  customerLocation: 'Location',
  customerGender: 'Gender',
  customerAge: 'Age',
  visitPurpose: 'Visit Purpose',
  visitDate: 'Visit Date',
};

function CustomerDetailsForm({ fields, values, onChange, onComplete }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => setVisible(true), []);

  if (!fields || fields.length === 0) return null;

  return (
    <div className={`bg-white rounded-2xl shadow-2xl p-8 max-w-xl mx-auto transition-all duration-300 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
      <h2 className="text-2xl font-bold text-gray-900 mb-2">One more thing…</h2>
      <p className="text-gray-500 mb-6">Just fill in a few details, then we'll show you your review.</p>
      <div className="space-y-4">
        {fields.map((f) => (
          <div key={f}>
            <label className="block text-sm font-medium text-gray-700 mb-1">{FIELD_LABELS[f] || f}</label>
            <input
              type={f.includes('email') ? 'email' : f === 'customerAge' ? 'number' : f === 'visitDate' ? 'date' : 'text'}
              value={values[f] || ''}
              onChange={(e) => onChange(f, e.target.value)}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
              placeholder={FIELD_LABELS[f] || ''}
            />
          </div>
        ))}
      </div>
      <button
        onClick={onComplete}
        className="w-full mt-6 py-3 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-xl font-semibold hover:from-purple-700 hover:to-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-purple-500 transition-all active:scale-95"
      >
        Next
      </button>
    </div>
  );
}

function ReviewCard({ review, onCopy, isCopied, onPosted }) {
  if (isCopied) {
    return (
      <div className="bg-white rounded-xl shadow-lg p-5 border-2 border-green-300">
        <p className="text-gray-800 leading-relaxed">{review.content}</p>
        <div className="mt-3 flex items-center justify-between">
          <div className="flex text-yellow-400 gap-0.5">{'★'.repeat(5)}</div>
          <button
            onClick={() => onPosted(review._id)}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-green-500 text-white hover:bg-green-600 active:scale-95 transition-all"
          >
            I Posted It!
          </button>
        </div>
        <p className="text-xs text-gray-400 mt-2 text-center">Tap after posting the review on Google</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-lg p-5 transition-all hover:shadow-xl">
      <p className="text-gray-800 leading-relaxed">{review.content}</p>
      <div className="mt-3 flex items-center justify-between">
        <div className="flex text-yellow-400 gap-0.5">{'★'.repeat(5)}</div>
        <button
          onClick={() => onCopy(review)}
          className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 active:scale-95 transition-all"
        >
          Copy Review
        </button>
      </div>
    </div>
  );
}
