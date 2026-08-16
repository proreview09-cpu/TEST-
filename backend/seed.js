require('dotenv').config();
const connectDB = require('./config/db');
const User = require('./models/User');
const Category = require('./models/Category');
const Setting = require('./models/Setting');
const ActivityLog = require('./models/ActivityLog');

const DEFAULT_CATEGORIES = [
  { name: 'Restaurant', description: 'Food and dining establishments' },
  { name: 'Retail Store', description: 'Retail shops and boutiques' },
  { name: 'Beauty Salon', description: 'Beauty and wellness services' },
  { name: 'Medical', description: 'Clinics, hospitals and pharmacies' },
  { name: 'Grocery Store', description: 'Kirana and grocery shops' },
];

async function seed() {
  await connectDB();

  const adminExists = await User.findOne({ email: 'pro.review09@gmail.com' });
  if (!adminExists) {
    await User.create({
      name: 'Admin',
      email: 'pro.review09@gmail.com',
      password: '09.Pro_review',
      role: 'admin',
    });
    console.log('Admin created: pro.review09@gmail.com / 09.Pro_review');
  } else {
    console.log('Admin already exists: pro.review09@gmail.com');
  }

  for (const key of ['openaiApiKey', 'defaultTone', 'defaultLanguage']) {
    const exists = await Setting.findOne({ key });
    if (!exists) {
      const value = key === 'openaiApiKey' ? '' : key === 'defaultTone' ? 'friendly' : 'english';
      await Setting.create({ key, value });
    }
  }

  const provExists = await Setting.findOne({ key: 'aiProviders' });
  if (!provExists) {
    await Setting.create({ key: 'aiProviders', value: [] });
  }
  const promptExists = await Setting.findOne({ key: 'defaultPrompt' });
  if (!promptExists) {
    await Setting.create({ key: 'defaultPrompt', value: '' });
  }

  for (const cat of DEFAULT_CATEGORIES) {
    const exists = await Category.findOne({ name: cat.name });
    if (!exists) {
      await Category.create(cat);
      console.log(`Category created: ${cat.name}`);
    }
  }

  await ActivityLog.create({
    action: 'SEED',
    entity: 'system',
    description: 'Database seeded with admin user and default categories',
    performedBy: 'system',
  });

  console.log('Seed complete');
  process.exit(0);
}

seed();
