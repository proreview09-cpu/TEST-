const Category = require('../models/Category');
const Shop = require('../models/Shop');
const xlsx = require('xlsx');
const { generateAIPrompt } = require('../services/openaiService');
const { log } = require('../services/logService');

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeCategoryData(row = {}) {
  return {
    name: String(row.name || '').trim(),
    description: String(row.description || '').trim(),
    isActive: row.isActive === undefined ? true : !!row.isActive,
  };
}

async function getShopCounts() {
  const counts = await Shop.aggregate([
    { $match: { category: { $ne: null } } },
    { $group: { _id: '$category', count: { $sum: 1 } } },
  ]);
  const map = {};
  for (const c of counts) map[c._id.toString()] = c.count;
  return map;
}

exports.getCategories = async (req, res) => {
  try {
    const { search, isActive, activeOnly } = req.query;
    const query = {};

    if (search) {
      query.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { description: { $regex: escapeRegex(search), $options: 'i' } },
      ];
    }

    if (activeOnly === 'true') query.isActive = true;
    else if (isActive !== undefined) query.isActive = isActive === 'true';

    const categories = await Category.find(query).sort({ name: 1 });
    const shopCounts = await getShopCounts();

    res.json({
      categories: categories.map((c) => ({
        ...c.toObject(),
        shopCount: shopCounts[c._id.toString()] || 0,
      })),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getCategory = async (req, res) => {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) return res.status(404).json({ message: 'Category not found' });
    res.json({ category });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.createCategory = async (req, res) => {
  try {
    const data = normalizeCategoryData(req.body);
    if (!data.name) return res.status(400).json({ message: 'Category name is required' });

    const existing = await Category.findOne({ name: { $regex: `^${escapeRegex(data.name)}$`, $options: 'i' } });
    if (existing) return res.status(400).json({ message: 'Category with this name already exists' });

    const category = await Category.create(data);
    log('CREATE', 'category', `Created category "${category.name}"`, { performedBy: req.user.email, performedByRole: 'admin', entityId: category._id });
    res.status(201).json({ category });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.updateCategory = async (req, res) => {
  try {
    const current = await Category.findById(req.params.id);
    if (!current) return res.status(404).json({ message: 'Category not found' });

    const data = normalizeCategoryData({ ...current.toObject(), ...req.body });
    const category = await Category.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });

    log('UPDATE', 'category', `Updated category "${category.name}"`, { performedBy: req.user.email, performedByRole: 'admin', entityId: category._id });
    res.json({ category });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.deleteCategory = async (req, res) => {
  try {
    const category = await Category.findByIdAndDelete(req.params.id);
    if (!category) return res.status(404).json({ message: 'Category not found' });

    await Shop.updateMany({ category: category._id }, { $set: { category: null } });

    log('DELETE', 'category', `Deleted category "${category.name}"`, { performedBy: req.user.email, performedByRole: 'admin', entityId: category._id });
    res.json({ message: 'Category deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.downloadTemplate = async (req, res) => {
  try {
    const sampleData = [
      { 'Category Name': 'Restaurant', 'Description': 'Food and dining establishments', 'Active': 'Yes' },
      { 'Category Name': 'Retail Store', 'Description': 'Retail shops and boutiques', 'Active': 'Yes' },
      { 'Category Name': 'Beauty Salon', 'Description': 'Beauty and wellness services', 'Active': 'Yes' },
      { 'Category Name': 'Medical', 'Description': 'Clinics, hospitals and pharmacies', 'Active': 'Yes' },
      { 'Category Name': 'Grocery Store', 'Description': 'Kirana and grocery shops', 'Active': 'Yes' },
    ];

    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(sampleData);
    xlsx.utils.book_append_sheet(workbook, worksheet, 'Categories');

    const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=category-template.xlsx');
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.importCategories = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!worksheet) return res.status(400).json({ message: 'Excel file has no sheets' });

    const rows = xlsx.utils.sheet_to_json(worksheet, { defval: '' });
    const results = { created: 0, updated: 0, errors: [] };

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const name = String(row['Category Name'] ?? '').trim();
      if (!name) {
        results.errors.push(`Row ${i + 2}: missing "Category Name"`);
        continue;
      }

      try {
        const activeRaw = String(row['Active'] ?? '').toLowerCase();
        const data = {
          name,
          description: String(row['Description'] ?? '').trim(),
          isActive: activeRaw === '' ? true : ['yes', 'true', '1'].includes(activeRaw),
        };

        const existing = await Category.findOne({ name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' } });
        if (existing) {
          Object.assign(existing, data);
          await existing.save();
          results.updated++;
        } else {
          await Category.create(data);
          results.created++;
        }
      } catch (err) {
        results.errors.push(`Row ${i + 2} (${name}): ${err.message}`);
      }
    }

    log('IMPORT', 'category', `Excel import completed: ${results.created} created, ${results.updated} updated`, {
      performedBy: req.user.email,
      performedByRole: 'admin',
      details: { errors: results.errors },
    });

    res.json(results);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.exportCategories = async (req, res) => {
  try {
    const categories = await Category.find().sort({ name: 1 });
    const data = categories.map((cat) => ({
      'Category Name': cat.name,
      'Description': cat.description || '',
      'Active': cat.isActive ? 'Yes' : 'No',
    }));

    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet(data), 'Categories');
    const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=categories.xlsx');
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.generatePrompt = async (req, res) => {
  try {
    const { shopName, businessName, categoryName, name, description, tone, language, generic } = req.body;
    const catName = (categoryName || name || '').trim();

    if (!generic && !shopName?.trim() && !catName) {
      return res.status(400).json({ message: 'Shop name or category name is required' });
    }

    const prompt = await generateAIPrompt({
      shopName: generic ? '' : (shopName || '').trim(),
      businessName: generic ? '' : (businessName || '').trim(),
      categoryName: generic ? '' : catName,
      description: generic ? '' : (description || '').trim(),
      tone: tone || 'friendly',
      language: language || 'english',
    });

    res.json({ prompt });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
