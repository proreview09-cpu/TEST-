const router = require('express').Router();
const auth = require('../middleware/auth');
const {
  getDashboard,
  getShops,
  createShop,
  updateShop,
  deleteShop,
  getShop,
  getShopReviews,
  regenerateShopReviews,
  getLogs,
  getSettings,
  updateSettings,
  createOwner,
} = require('../controllers/adminController');

router.use(auth(['admin']));

const categoryRoutes = require('./category');
router.use('/categories', categoryRoutes);

router.get('/dashboard', getDashboard);
router.get('/shops', getShops);
router.post('/shops', createShop);
router.get('/shops/:id', getShop);
router.get('/shops/:id/reviews', getShopReviews);
router.post('/shops/:id/regenerate', regenerateShopReviews);
router.put('/shops/:id', updateShop);
router.delete('/shops/:id', deleteShop);
router.get('/settings', getSettings);
router.put('/settings', updateSettings);
router.get('/logs', getLogs);
router.post('/owners', createOwner);

module.exports = router;
