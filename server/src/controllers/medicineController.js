const { groups, browseCategories } = require('../services/browseCategories');
const { findDeliveryPharmacies, calculateETA } = require('../services/smartRoutingService');
const { quoteItem } = require('../services/cartQuote');
const Medicine = require('../models/Medicine');
const { getCatalogInventory, eligiblePharmacy, stockFilter } = require('../services/purchasableInventory');
const Pharmacy = require('../models/Pharmacy');
const { calculateDistance } = require('../utils/geo');
const ApiResponse = require('../utils/ApiResponse');
const ApiError = require('../utils/ApiError');
const { getActivePromotionsMap, getPromotionForMedicine, calculatePromotionalPrice, findPromotionInMap, resolveEffectivePrice } = require('../services/discountService');

// Use the same delivery area and quantity limits on the listing and detail pages.
function deliverySummary(offers, nearbyIds, lat, lng, mrp) {
  const pricedOffers = nearbyIds
    ? offers.filter(offer => nearbyIds.has(String(offer.pharmacyId._id))) : offers;
  const lowestPrice = pricedOffers.length ? Math.min(...pricedOffers.map(offer => offer.price)) : mrp;
  if (!nearbyIds) return { lowestPrice, deliveryOptions: null, isAvailableNearby: null };

  const distances = pricedOffers.map(offer => {
    const [storeLng, storeLat] = offer.pharmacyId.location.coordinates;
    return calculateDistance(lat, lng, storeLat, storeLng);
  });
  return {
    lowestPrice,
    isAvailableNearby: pricedOffers.length > 0,
    deliveryOptions: pricedOffers.map((offer, index) => ({
      maxQuantity: Math.min(offer.stockQuantity, 100),
      etaMinutes: calculateETA(distances[index]).totalMinutes
    })),
    ...(distances.length ? { nearestDistanceKm: Math.min(...distances) } : {})
  };
}

// @desc    Search medicines with filters, pagination, and stock checks
// @route   GET /api/medicines
// @access  Public
const searchMedicines = async (req, res, next) => {
  try {
    const {
      q,
      category,
      requiresPrescription,
      page = 1,
      limit = 20,
      sort = 'popular',
      lat,
      lng
    } = req.query;

    const query = {
      active: true,
      isMerged: { $ne: true },
      verificationStatus: { $ne: 'MERGED' }
    };

    if (q) {
      const searchRegex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { name: searchRegex },
        { genericName: searchRegex },
        { brand: searchRegex },
        { composition: searchRegex },
        { aliases: searchRegex },
        { manufacturer: searchRegex },
        { category: searchRegex }
      ];
    }

    if (category && category !== 'All') {
      const catTrimmed = category.trim();
      const catEscaped = catTrimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

      if (Object.hasOwn(groups, catTrimmed)) {
        query.category = { $in: groups[catTrimmed] };
      } else if (catTrimmed === 'Pain & Fever' || catTrimmed === 'Fever & Pain' || catTrimmed === 'Pain Relief') {
        query.category = { $in: ['Pain & Fever', 'Fever & Pain', 'Pain Relief'] };
      } else if (catTrimmed === 'Oral Rehydration & Electrolytes') {
        query.category = { $in: ['Oral Rehydration & Electrolytes', 'Digestive Care'] };
      } else if (catTrimmed === 'Gastrointestinal Care' || catTrimmed === 'Digestive Care' || catTrimmed === 'Digestive') {
        query.category = { $in: ['Gastrointestinal Care', 'Digestive Care', 'Digestive'] };
      } else if (catTrimmed === 'Acidity & Reflux') {
        query.category = { $in: ['Acidity & Reflux', 'Digestive Care'] };
      } else if (catTrimmed === 'Constipation & Diarrhoea') {
        query.category = { $in: ['Constipation & Diarrhoea', 'Digestive Care'] };
      } else if (catTrimmed === 'Allergy & Antihistamines') {
        query.category = { $in: ['Allergy & Antihistamines', 'Cold & Cough'] };
      } else if (catTrimmed === 'Respiratory & Asthma' || catTrimmed === 'Cold & Cough' || catTrimmed === 'Respiratory') {
        query.category = { $in: ['Respiratory & Asthma', 'Cold & Cough', 'Respiratory'] };
      } else if (catTrimmed === 'Diabetes Care' || catTrimmed === 'Diabetes') {
        query.category = { $in: ['Diabetes Care', 'Diabetes', 'Cardiac & Diabetes'] };
      } else if (catTrimmed === 'Cardiovascular Care' || catTrimmed === 'Cardiac') {
        query.category = { $in: ['Cardiovascular Care', 'Cardiac', 'Cardiac & Diabetes'] };
      } else if (catTrimmed === 'Dermatological & Skin Care' || catTrimmed === 'Skin Care' || catTrimmed === 'Skin & Personal Care') {
        query.category = { $in: ['Dermatological & Skin Care', 'Skin Care', 'Skin & Personal Care'] };
      } else if (catTrimmed === 'Wound Care & Antiseptics' || catTrimmed === 'First Aid & Surgical' || catTrimmed === 'First Aid') {
        query.category = { $in: ['Wound Care & Antiseptics', 'First Aid & Surgical', 'First Aid'] };
      } else if (catTrimmed === 'Eye, Ear & Nasal Care' || catTrimmed === 'Eye & Ear Drops') {
        query.category = { $in: ['Eye, Ear & Nasal Care', 'Eye & Ear Drops'] };
      } else if (catTrimmed === 'Vitamins & Mineral Supplements' || catTrimmed === 'Vitamins & Supplements' || catTrimmed === 'Vitamins') {
        query.category = { $in: ['Vitamins & Mineral Supplements', 'Vitamins & Supplements', 'Vitamins'] };
      } else if (catTrimmed === 'Bone & Nutritional Support') {
        query.category = { $in: ['Bone & Nutritional Support', 'Vitamins & Supplements'] };
      } else if (catTrimmed === 'Women Health & Hygiene' || catTrimmed === 'Women Care & Hygiene' || catTrimmed === 'Women Care') {
        query.category = { $in: ['Women Health & Hygiene', 'Women Care & Hygiene', 'Women Care', 'Menstrual Care', 'Comfort & Relief', 'Hygiene Essentials'] };
      } else if (catTrimmed === 'Pediatric Care' || catTrimmed === 'Pediatric') {
        query.category = { $in: ['Pediatric Care', 'Pediatric'] };
      } else if (catTrimmed === 'Essential Outpatient Medicines' || catTrimmed === 'Antibiotics & Anti-infectives' || catTrimmed === 'Antibiotics') {
        query.category = { $in: ['Essential Outpatient Medicines', 'Antibiotics & Anti-infectives', 'Antibiotics'] };
      } else {
        query.category = new RegExp(`^${catEscaped}$`, 'i');
      }
    }

    if (requiresPrescription !== undefined) {
      query.requiresPrescription = requiresPrescription === 'true';
    }

    let sortOptions = { name: 1 };
    if (sort === 'price_asc') sortOptions = { mrp: 1 };
    if (sort === 'price_desc') sortOptions = { mrp: -1 };
    if (sort === 'popular') sortOptions = { createdAt: -1 };

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const hasAddress = lat !== undefined && lng !== undefined;
    const [total, nearby, categoryCountsAgg] = await Promise.all([
      Medicine.countDocuments(query),
      hasAddress ? findDeliveryPharmacies(Number(lng), Number(lat)) : null,
      Medicine.aggregate([
        { $match: { active: true, isMerged: { $ne: true }, verificationStatus: { $ne: 'MERGED' } } },
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ])
    ]);
    const nearbyIds = nearby ? new Set(nearby.map(p => String(p._id))) : null;
    let medicines;
    if (sort === 'popular') {
      const pharmacyIds = nearby ? nearby.map(p => p._id) : await Pharmacy.distinct('_id', eligiblePharmacy);
      const rows = await Medicine.aggregate([
        { $match: query },
        { $lookup: {
          from: 'pharmacyinventories', localField: '_id', foreignField: 'medicineId',
          pipeline: [
            { $match: { pharmacyId: { $in: pharmacyIds }, ...stockFilter() } },
            { $limit: 1 }, { $project: { _id: 1 } }
          ], as: 'matchingOffers'
        } },
        { $set: { stocked: { $gt: [{ $size: '$matchingOffers' }, 0] } } },
        { $sort: { stocked: -1, createdAt: -1, _id: 1 } },
        { $skip: skip }, { $limit: Number(limit) }, { $unset: ['matchingOffers', 'stocked'] }
      ]);
      medicines = rows.map(row => Medicine.hydrate(row));
    } else {
      medicines = await Medicine.find(query).sort({ ...sortOptions, _id: 1 }).skip(skip).limit(Number(limit));
    }

    const categoryCounts = {};
    categoryCountsAgg.forEach((c) => {
      if (c._id) categoryCounts[c._id] = c.count;
    });

    // Check available pharmacies count for each medicine
    const medicineIds = medicines.map((m) => m._id);
    const medCategories = [...new Set(medicines.map(m => m.category).filter(Boolean))];
    const [{ offers: inventories, stockStatus }, promoMap] = await Promise.all([
      getCatalogInventory(medicineIds), getActivePromotionsMap(medicineIds, medCategories)
    ]);

    const results = medicines.map((med) => {
      const medObj = med.toObject();

      // Exclude demo stores and suspicious prices from lowestPrice and available count
      const activeInventories = inventories.filter(inv => inv.medicineId.equals(med._id));

      medObj.stockStatus = stockStatus(med._id);
      medObj.availablePharmaciesCount = activeInventories.length;
      Object.assign(medObj, deliverySummary(activeInventories, nearbyIds, Number(lat), Number(lng), med.mrp));

      // Apply platform promotion if available
      const promo = findPromotionInMap(promoMap, med._id.toString(), med.category);
      if (promo) {
        const promoResult = calculatePromotionalPrice(med.mrp, promo);
        if (promoResult) {
          medObj.promotion = {
            id: promoResult.promotionId,
            name: promoResult.promotionName,
            discountPercentage: promoResult.discountPercentage,
            promotionalPrice: promoResult.promotionalPrice,
            discountAmount: promoResult.discountAmount
          };
          // If promotional price is lower than current lowestPrice, use it
          if (promoResult.promotionalPrice < medObj.lowestPrice) {
            medObj.lowestPrice = promoResult.promotionalPrice;
          }
        }
      }

      return medObj;
    });

    return ApiResponse.success(res, {
      medicines: results,
      pagination: {
        total,
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        pages: Math.ceil(total / limit)
      },
      categoryCounts,
      browseCategories: browseCategories(categoryCounts)
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get medicine details and available pharmacies stocking it
// @route   GET /api/medicines/:id
// @access  Public
const getMedicineById = async (req, res, next) => {
  try {
    const { lat, lng } = req.query;
    let medicine = await Medicine.findById(req.params.id);

    if (!medicine) {
      throw ApiError.notFound('Medicine not found');
    }

    // Seamlessly forward merged duplicates to canonical record
    if (medicine.isMerged && medicine.canonicalMedicineId) {
      const canonical = await Medicine.findById(medicine.canonicalMedicineId);
      if (canonical) {
        medicine = canonical;
      }
    }

    if (!medicine.active || medicine.isMerged || medicine.verificationStatus === 'MERGED') throw ApiError.notFound('Medicine not found');

    const userLat = typeof lat === 'string' && lat.trim() ? Number(lat) : null;
    const userLng = typeof lng === 'string' && lng.trim() ? Number(lng) : null;
    const hasAddress = Number.isFinite(userLat) && Math.abs(userLat) <= 90 &&
      Number.isFinite(userLng) && Math.abs(userLng) <= 180;
    const [{ offers: inventoryList, stockStatus }, nearby, promo] = await Promise.all([
      getCatalogInventory([medicine._id]),
      hasAddress ? findDeliveryPharmacies(userLng, userLat) : null,
      getPromotionForMedicine(medicine._id, medicine.category)
    ]);
    const nearbyIds = nearby ? new Set(nearby.map(p => String(p._id))) : null;
    const delivery = deliverySummary(inventoryList, nearbyIds, userLat, userLng, medicine.mrp);
    const promoResult = promo ? calculatePromotionalPrice(medicine.mrp, promo) : null;
    if (promoResult && promoResult.promotionalPrice < delivery.lowestPrice) {
      delivery.lowestPrice = promoResult.promotionalPrice;
    }

    const pharmaciesWithStock = inventoryList
      .filter((item) => item.pharmacyId)
      .map((item) => {
        const pharmacy = item.pharmacyId;
        let distanceKm = null;
        if (userLat !== null && userLng !== null && pharmacy.location && pharmacy.location.coordinates) {
          const [pLng, pLat] = pharmacy.location.coordinates;
          distanceKm = calculateDistance(userLat, userLng, pLat, pLng);
        }

        const discountPercentage =
          medicine.mrp > 0 && item.price < medicine.mrp
            ? Math.round(((medicine.mrp - item.price) / medicine.mrp) * 100)
            : (item.discountPercentage || 0);

        // Apply platform promotion if it offers a better price
        let effectivePrice = item.price;
        let effectiveDiscount = discountPercentage;
        let promoApplied = null;
        if (promoResult && promoResult.promotionalPrice < item.price) {
          effectivePrice = promoResult.promotionalPrice;
          effectiveDiscount = promoResult.discountPercentage;
          promoApplied = {
            id: promoResult.promotionId,
            name: promoResult.promotionName
          };
        }

        const isDemo = Boolean(pharmacy.isDemo);
        const isPriceSuspicious = Boolean(item.isPriceSuspicious);

        return {
          inventoryId: item._id,
          pharmacyId: pharmacy._id,
          name: pharmacy.name,
          address: pharmacy.address,
          phone: pharmacy.phone,
          rating: pharmacy.rating || 4.5,
          totalRatings: pharmacy.totalRatings || 0,
          isOpen: pharmacy.isOpen !== false,
          is24x7: Boolean(pharmacy.is24x7),
          price: item.price,
          effectivePrice,
          effectiveDiscount,
          promotionApplied: promoApplied,
          mrp: medicine.mrp,
          discountPercentage,
          stockQuantity: item.stockQuantity,
          batchNumber: item.batchNumber,
          expiryDate: item.expiryDate,
          distanceKm: distanceKm === null ? null : parseFloat(distanceKm.toFixed(1)),
          estimatedMinutes: distanceKm === null ? null : calculateETA(distanceKm).totalMinutes,
          isPriceSuspicious,
          isDemo,
          isRecommended: !isDemo && !isPriceSuspicious && (pharmacy.rating >= 4.5 || distanceKm < 3)
        };
      })
      .sort((a, b) => {
        // Genuine non-demo first
        if (a.isDemo !== b.isDemo) return a.isDemo ? 1 : -1;
        // Clean non-suspicious prices first
        if (a.isPriceSuspicious !== b.isPriceSuspicious) return a.isPriceSuspicious ? 1 : -1;
        // Lowest price first
        if (a.price !== b.price) return a.price - b.price;
        // Nearest distance
        return a.distanceKm - b.distanceKm;
      });

    return ApiResponse.success(res, {
      medicine: { ...medicine.toObject(), ...delivery, stockStatus: stockStatus(medicine._id), availablePharmaciesCount: inventoryList.length },
      pharmacies: pharmaciesWithStock,
      promotion: promoResult ? {
        id: promoResult.promotionId,
        name: promoResult.promotionName,
        discountPercentage: promoResult.discountPercentage,
        promotionalPrice: promoResult.promotionalPrice,
        discountAmount: promoResult.discountAmount
      } : null
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all medicine categories
// @route   GET /api/medicines/categories
// @access  Public
const getCategories = async (req, res, next) => {
  try {
    const categories = await Medicine.aggregate([
      { $match: { active: true, isMerged: { $ne: true }, verificationStatus: { $ne: 'MERGED' } } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    const formatted = categories.map((c) => ({
      name: c._id,
      count: c.count
    }));

    const counts = Object.fromEntries(formatted.filter(c => c.name).map(c => [c.name, c.count]));
    return ApiResponse.success(res, { categories: formatted, browseCategories: browseCategories(counts) });
  } catch (error) {
    next(error);
  }
};

// @desc    Get popular / emergency essential medicines
// @route   GET /api/medicines/popular
// @access  Public
const getPopularMedicines = async (req, res, next) => {
  try {
    const medicines = await Medicine.find({
      active: true,
      isMerged: { $ne: true },
      verificationStatus: { $ne: 'MERGED' }
    })
      .limit(8)
      .sort({ createdAt: 1 });

    const medicineIds = medicines.map((m) => m._id);
    const medCategories = [...new Set(medicines.map((m) => m.category).filter(Boolean))];
    const [{ offers: inventories, stockStatus }, promoMap] = await Promise.all([
      getCatalogInventory(medicineIds),
      getActivePromotionsMap(medicineIds, medCategories)
    ]);

    const results = medicines.map((med) => {
      const medObj = med.toObject();
      const activeInventories = inventories.filter(inv => inv.medicineId.equals(med._id));

      medObj.stockStatus = stockStatus(med._id);
      medObj.availablePharmaciesCount = activeInventories.length;
      medObj.lowestPrice = activeInventories.length > 0
        ? Math.min(...activeInventories.map((i) => i.price))
        : med.mrp;

      const promo = findPromotionInMap(promoMap, med._id.toString(), med.category);
      if (promo) {
        const promoResult = calculatePromotionalPrice(med.mrp, promo);
        if (promoResult) {
          medObj.promotion = {
            id: promoResult.promotionId,
            name: promoResult.promotionName,
            discountPercentage: promoResult.discountPercentage,
            promotionalPrice: promoResult.promotionalPrice,
            discountAmount: promoResult.discountAmount
          };
          if (promoResult.promotionalPrice < medObj.lowestPrice) {
            medObj.lowestPrice = promoResult.promotionalPrice;
          }
        }
      }
      return medObj;
    });

    return ApiResponse.success(res, { medicines: results });
  } catch (error) {
    next(error);
  }
};

// @desc    Admin: Create new medicine catalog entry
// @route   POST /api/medicines
// @access  Private (ADMIN)
const createMedicine = async (req, res, next) => {
  try {
    const medicine = await Medicine.create(req.body);
    return ApiResponse.created(res, { medicine }, 'Medicine created in catalog');
  } catch (error) {
    next(error);
  }
};

// @desc    Admin: Update medicine
// @route   PUT /api/medicines/:id
// @access  Private (ADMIN)
const updateMedicine = async (req, res, next) => {
  try {
    const medicine = await Medicine.findByIdAndUpdate(req.params.id, req.body, {
      returnDocument: 'after',
      runValidators: true
    });
    if (!medicine) {
      throw ApiError.notFound('Medicine not found');
    }
    return ApiResponse.success(res, { medicine }, 'Medicine updated');
  } catch (error) {
    next(error);
  }
};

// @desc    Get curated SOS / Emergency Essentials catalog
// @route   GET /api/medicines/emergency-essentials
// @access  Public
const getEmergencyEssentials = async (req, res, next) => {
  try {
    const { lat, lng } = req.query;
    const nearby = lat !== undefined && lng !== undefined
      ? await findDeliveryPharmacies(Number(lng), Number(lat)) : null;
    const nearbyIds = nearby ? new Set(nearby.map(p => String(p._id))) : null;

    const query = {
      active: true,
      isMerged: { $ne: true },
      verificationStatus: { $ne: 'MERGED' },
      $or: [
        { sosEligible: true },
        {
          name: {
            $in: [
              'Sanitary Pads – Regular (Whisper Choice)',
              'Sanitary Pads – XL (Whisper Ultra Clean)',
              'Tampons (O.B. ProComfort Regular)',
              'Menstrual Cup (Sirona Reusable Medium)',
              'Heating Pad / Hot Water Bottle (Flamingo)',
              'Heat Patch (Nua Cramp Comfort 3 Patches)',
              'Electral ORS Powder (21.8g Sachet)',
              'Dolo 650mg Tablet',
              'Combiflam Tablet',
              'Unscented Wet Wipes (Himalaya Gentle 72s)',
              'Tissues (Paseo Soft Facial Tissue Box)',
              'Disposable Sanitary-Waste Bags (Sirona 15s)',
              'Hand Sanitizer (Dettol Instant 100ml)',
              'VWash Plus Intimate Hygiene Wash (200ml)'
            ]
          }
        }
      ]
    };

    const medicines = await Medicine.find(query);

    // Map each item to its SOS category
    const categoryMapping = {
      // 1. Menstrual Care
      'Sanitary Pads – Regular (Whisper Choice)': 'MENSTRUAL_CARE',
      'Sanitary Pads – XL (Whisper Ultra Clean)': 'MENSTRUAL_CARE',
      'Tampons (O.B. ProComfort Regular)': 'MENSTRUAL_CARE',
      'Menstrual Cup (Sirona Reusable Medium)': 'MENSTRUAL_CARE',
      // 2. Comfort & Relief
      'Heating Pad / Hot Water Bottle (Flamingo)': 'COMFORT_RELIEF',
      'Heat Patch (Nua Cramp Comfort 3 Patches)': 'COMFORT_RELIEF',
      'Electral ORS Powder (21.8g Sachet)': 'COMFORT_RELIEF',
      'Dolo 650mg Tablet': 'COMFORT_RELIEF',
      'Combiflam Tablet': 'COMFORT_RELIEF',
      // 3. Hygiene Essentials
      'Unscented Wet Wipes (Himalaya Gentle 72s)': 'HYGIENE_ESSENTIALS',
      'Tissues (Paseo Soft Facial Tissue Box)': 'HYGIENE_ESSENTIALS',
      'Disposable Sanitary-Waste Bags (Sirona 15s)': 'HYGIENE_ESSENTIALS',
      'Hand Sanitizer (Dettol Instant 100ml)': 'HYGIENE_ESSENTIALS',
      'VWash Plus Intimate Hygiene Wash (200ml)': 'HYGIENE_ESSENTIALS'
    };

    // Populate inventory lowest prices and active promotions
    const medicineIds = medicines.map((m) => m._id);
    const medCategories = [...new Set(medicines.map((m) => m.category).filter(Boolean))];
    const [{ offers: inventories, stockStatus }, promoMap] = await Promise.all([
      getCatalogInventory(medicineIds),
      getActivePromotionsMap(medicineIds, medCategories)
    ]);

    const userLat = lat ? parseFloat(lat) : null;
    const userLng = lng ? parseFloat(lng) : null;

    const formatted = medicines.map((m) => {
      const obj = m.toObject();
      const catKey = m.sosCategory || categoryMapping[m.name] || 'COMFORT_RELIEF';

      const activeInventories = inventories.filter(inv => inv.medicineId.equals(m._id));

      const delivery = deliverySummary(activeInventories, nearbyIds, Number(lat), Number(lng), m.mrp);
      let lowestPrice = delivery.lowestPrice;

      const promo = findPromotionInMap(promoMap, m._id.toString(), m.category);
      let promoApplied = null;
      if (promo) {
        const promoResult = calculatePromotionalPrice(m.mrp, promo);
        if (promoResult) {
          promoApplied = {
            id: promoResult.promotionId,
            name: promoResult.promotionName,
            discountPercentage: promoResult.discountPercentage,
            promotionalPrice: promoResult.promotionalPrice,
            discountAmount: promoResult.discountAmount
          };
          if (promoResult.promotionalPrice < lowestPrice) {
            lowestPrice = promoResult.promotionalPrice;
          }
        }
      }

      return {
        ...obj,
        ...delivery,
        sosCategory: catKey,
        lowestPrice,
        promotion: promoApplied,
        stockStatus: stockStatus(m._id),
        availablePharmaciesCount: activeInventories.length,
        availabilityStatus: delivery.isAvailableNearby ? 'Delivery available to this address' :
          stockStatus(m._id) === 'OUT_OF_STOCK' ? 'Out of stock' :
          delivery.isAvailableNearby === false ? 'No confirmed delivery to this address' : 'Availability Unknown'
      };
    });

    const categories = {
      MENSTRUAL_CARE: formatted.filter((m) => m.sosCategory === 'MENSTRUAL_CARE'),
      COMFORT_RELIEF: formatted.filter((m) => m.sosCategory === 'COMFORT_RELIEF'),
      HYGIENE_ESSENTIALS: formatted.filter((m) => m.sosCategory === 'HYGIENE_ESSENTIALS')
    };

    return ApiResponse.success(
      res,
      {
        categories,
        medicines: formatted,
        totalCount: formatted.length
      },
      'Curated SOS Emergency Essentials fetched successfully'
    );
  } catch (error) {
    next(error);
  }
};

async function getItemQuote(req, res, next) {
  try {
    const medicine = await Medicine.findOne({ _id: req.params.id, active: true, isMerged: { $ne: true } });
    if (!medicine) throw ApiError.notFound('Medicine unavailable');
    const { quantity, lng, lat } = req.query;
    const offer = await quoteItem(medicine, quantity, [lng, lat]);
    return ApiResponse.success(res, offer);
  } catch (error) { next(error); }
}

module.exports = {
  getItemQuote,
  searchMedicines,
  getMedicineById,
  getCategories,
  getPopularMedicines,
  getEmergencyEssentials,
  createMedicine,
  updateMedicine
};
