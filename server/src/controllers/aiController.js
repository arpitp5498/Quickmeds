const aiAssistantService = require('../services/aiAssistantService');
const ApiResponse = require('../utils/ApiResponse');
const ApiError = require('../utils/ApiError');
const Medicine = require('../models/Medicine');

exports.chat = async (req, res, next) => {
  try {
    const { message, conversationHistory = [] } = req.body;

    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      throw ApiError.badRequest('Enter a message of up to 2000 characters');
    }

    // Get a few popular medicines as context for grounding
    const medicines = await Medicine.find({ active: true, isMerged: { $ne: true } }).limit(20).select('name category');

    const response = await aiAssistantService.generateResponse(message, conversationHistory, medicines);

    return ApiResponse.success(res, { response });
  } catch (error) {
    next(error);
  }
};
